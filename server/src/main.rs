mod github;
mod recap;

use axum::{
    Json, Router,
    extract::{Path, Query, State},
    http::{HeaderValue, StatusCode, header},
    response::{IntoResponse, Response},
    routing::get,
};
use github::{FetchError, GitHub};
use recap::Recap;
use serde::Deserialize;
use serde_json::json;
use std::{
    collections::HashMap,
    net::SocketAddr,
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};
use tower_http::{
    compression::CompressionLayer,
    services::{ServeDir, ServeFile},
    set_header::SetResponseHeaderLayer,
    trace::TraceLayer,
};

const CACHE_TTL: Duration = Duration::from_secs(15 * 60);
const CACHE_MAX: usize = 1_000;
const FIRST_YEAR: i32 = 2008;

type Cache = Mutex<HashMap<(String, i32), (Instant, Arc<Recap>)>>;

struct AppState {
    github: Option<GitHub>,
    cache: Cache,
}

#[derive(Deserialize)]
struct YearQuery {
    year: Option<i32>,
}

fn current_year() -> i32 {
    time::OffsetDateTime::now_utc().year()
}

fn error(status: StatusCode, message: &str) -> Response {
    (status, Json(json!({ "error": message }))).into_response()
}

/// GitHub logins: 1 to 39 letters, digits or single hyphens, no leading or trailing hyphen.
fn valid_login(login: &str) -> bool {
    let bytes = login.as_bytes();
    !bytes.is_empty()
        && bytes.len() <= 39
        && bytes
            .iter()
            .all(|b| b.is_ascii_alphanumeric() || *b == b'-')
        && bytes[0] != b'-'
        && bytes[bytes.len() - 1] != b'-'
        && !login.contains("--")
}

fn resolve_year(q: &YearQuery) -> Result<i32, Response> {
    let now = current_year();
    let year = q.year.unwrap_or(now);
    if (FIRST_YEAR..=now).contains(&year) {
        Ok(year)
    } else {
        Err(error(
            StatusCode::BAD_REQUEST,
            &format!("Pick a year from {FIRST_YEAR} to {now}."),
        ))
    }
}

async fn recap_handler(
    State(state): State<Arc<AppState>>,
    Path(login): Path<String>,
    Query(q): Query<YearQuery>,
) -> Response {
    if !valid_login(&login) {
        return error(
            StatusCode::BAD_REQUEST,
            "That isn't a valid GitHub username.",
        );
    }
    let year = match resolve_year(&q) {
        Ok(y) => y,
        Err(r) => return r,
    };
    let key = (login.to_ascii_lowercase(), year);

    if let Some((at, hit)) = state.cache.lock().expect("cache lock").get(&key)
        && at.elapsed() < CACHE_TTL
    {
        return Json(hit.as_ref()).into_response();
    }

    let Some(gh) = &state.github else {
        return error(
            StatusCode::SERVICE_UNAVAILABLE,
            "This server has no GitHub token. Try the sample instead.",
        );
    };

    let (user, stars) = tokio::join!(gh.user_year(&login, year), gh.stars_given(&login, year));
    let user = match user {
        Ok(u) => u,
        Err(e) => return fetch_error(e),
    };
    // Stars are a nice-to-have: a failure there should not sink the recap.
    let stars = stars.unwrap_or_else(|e| {
        tracing::warn!("stars lookup failed: {e}");
        0
    });

    let recap = Arc::new(recap::build(user, year, stars));
    {
        let mut cache = state.cache.lock().expect("cache lock");
        if cache.len() >= CACHE_MAX {
            cache.retain(|_, (at, _)| at.elapsed() < CACHE_TTL);
            if cache.len() >= CACHE_MAX {
                cache.clear();
            }
        }
        cache.insert(key, (Instant::now(), recap.clone()));
    }
    Json(recap.as_ref()).into_response()
}

fn fetch_error(e: FetchError) -> Response {
    match e {
        FetchError::NotFound => error(StatusCode::NOT_FOUND, "We couldn't find that GitHub user."),
        FetchError::RateLimited => error(
            StatusCode::TOO_MANY_REQUESTS,
            "GitHub is asking us to slow down. Try again in a few minutes.",
        ),
        FetchError::Upstream(msg) => {
            tracing::error!("GitHub upstream error: {msg}");
            error(
                StatusCode::BAD_GATEWAY,
                "GitHub didn't answer. Try again shortly.",
            )
        }
    }
}

async fn demo_handler(Query(q): Query<YearQuery>) -> Response {
    match resolve_year(&q) {
        Ok(year) => Json(recap::demo(year)).into_response(),
        Err(r) => r,
    }
}

async fn health(State(state): State<Arc<AppState>>) -> impl IntoResponse {
    Json(json!({ "ok": true, "github": state.github.is_some(), "year": current_year() }))
}

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "orbyn_recap_server=info,tower_http=warn".into()),
        )
        .init();

    let token = std::env::var("GITHUB_TOKEN")
        .ok()
        .filter(|t| !t.trim().is_empty());
    if token.is_none() {
        tracing::warn!("GITHUB_TOKEN is not set: only the sample recap will work");
    }
    let state = Arc::new(AppState {
        github: token.map(GitHub::new),
        cache: Mutex::new(HashMap::new()),
    });

    let static_dir = std::env::var("STATIC_DIR").unwrap_or_else(|_| "../web/dist".into());
    let index = format!("{static_dir}/index.html");

    let api = Router::new()
        .route("/api/health", get(health))
        .route("/api/demo", get(demo_handler))
        .route("/api/recap/{login}", get(recap_handler))
        .layer(SetResponseHeaderLayer::overriding(
            header::CACHE_CONTROL,
            HeaderValue::from_static("public, max-age=300"),
        ));

    let app = api
        .fallback_service(ServeDir::new(&static_dir).fallback(ServeFile::new(index)))
        .layer(CompressionLayer::new())
        .layer(TraceLayer::new_for_http())
        .with_state(state);

    let port: u16 = std::env::var("PORT")
        .ok()
        .and_then(|p| p.parse().ok())
        .unwrap_or(8787);
    let bind_all = std::env::var("BIND_ALL").is_ok_and(|v| v == "1");
    let ip = if bind_all {
        [0, 0, 0, 0]
    } else {
        [127, 0, 0, 1]
    };
    let addr = SocketAddr::from((ip, port));
    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .expect("bind port");
    tracing::info!("Orbyn Recap on http://{addr}");
    axum::serve(listener, app).await.expect("server runs");
}

#[cfg(test)]
mod tests {
    use super::valid_login;

    #[test]
    fn logins() {
        for ok in ["a", "octocat", "kinqs-radio", "a1b2"] {
            assert!(valid_login(ok), "{ok}");
        }
        for bad in [
            "",
            "-a",
            "a-",
            "a--b",
            "a b",
            "../x",
            "a.b",
            &"x".repeat(40),
        ] {
            assert!(!valid_login(bad), "{bad}");
        }
    }
}
