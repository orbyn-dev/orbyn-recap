//! Orbyn Recap server: the HTTP app, split from `main.rs` so tests can run the
//! real router against a fake GitHub.

mod github;
mod limit;
mod recap;

use axum::{
    Json, Router,
    extract::{ConnectInfo, Path, Query, Request, State},
    http::{HeaderValue, StatusCode, header},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::get,
};
use github::{FetchError, GitHub};
use limit::RateLimiter;
use recap::Recap;
use serde::Deserialize;
use serde_json::json;
use std::{
    collections::HashMap,
    net::{IpAddr, Ipv4Addr, SocketAddr},
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};
use tokio::sync::watch;
use tower_http::{
    compression::CompressionLayer,
    services::{ServeDir, ServeFile},
    trace::TraceLayer,
};

const CACHE_MAX: usize = 1_000;
/// How long an expired entry is kept to answer when GitHub fails.
const STALE_MAX: Duration = Duration::from_secs(24 * 60 * 60);
const FIRST_YEAR: i32 = 2008;

/// Everything the app reads from its environment.
///
/// No `Debug` on purpose: it holds the GitHub token.
#[derive(Clone)]
pub struct Config {
    /// Without a token only the sample recap works.
    pub github_token: Option<String>,
    pub github_api_url: String,
    pub static_dir: String,
    /// How long a recap is served without asking GitHub again.
    pub cache_ttl: Duration,
    /// Requests one client may send at once. `0` turns the limit off.
    pub rate_limit_burst: u32,
    /// Requests per minute a client earns back.
    pub rate_limit_per_minute: u32,
    /// Read the client address from `X-Forwarded-For` (set only behind a proxy).
    pub trust_proxy: bool,
}

impl Default for Config {
    fn default() -> Self {
        Self {
            github_token: None,
            github_api_url: github::DEFAULT_ENDPOINT.into(),
            static_dir: "../web/dist".into(),
            cache_ttl: Duration::from_secs(15 * 60),
            rate_limit_burst: 20,
            rate_limit_per_minute: 30,
            trust_proxy: false,
        }
    }
}

impl Config {
    pub fn from_env() -> Self {
        let d = Self::default();
        Self {
            github_token: std::env::var("GITHUB_TOKEN")
                .ok()
                .filter(|t| !t.trim().is_empty()),
            github_api_url: std::env::var("GITHUB_API_URL")
                .ok()
                .filter(|u| !u.trim().is_empty())
                .unwrap_or(d.github_api_url),
            static_dir: std::env::var("STATIC_DIR").unwrap_or(d.static_dir),
            cache_ttl: Duration::from_secs(env_number("CACHE_TTL_SECS", d.cache_ttl.as_secs())),
            rate_limit_burst: env_number("RATE_LIMIT_BURST", d.rate_limit_burst),
            rate_limit_per_minute: env_number("RATE_LIMIT_PER_MINUTE", d.rate_limit_per_minute),
            trust_proxy: std::env::var("TRUST_PROXY").is_ok_and(|v| v == "1"),
        }
    }
}

/// Reads a number from the environment; a value that does not parse is reported and ignored.
fn env_number<T: std::str::FromStr>(name: &str, default: T) -> T {
    match std::env::var(name) {
        Ok(v) => v.trim().parse().unwrap_or_else(|_| {
            tracing::warn!("{name} is not a valid number; using the default");
            default
        }),
        Err(_) => default,
    }
}

type Key = (String, i32);
type Cache = Mutex<HashMap<Key, (Instant, Arc<Recap>)>>;
type Outcome = Result<Arc<Recap>, FetchError>;
/// Listens for the result of a fetch that is already running.
type Flight = watch::Receiver<Option<Outcome>>;

struct AppState {
    github: Option<GitHub>,
    cache: Cache,
    inflight: Mutex<HashMap<Key, Flight>>,
    limiter: RateLimiter,
    cache_ttl: Duration,
    trust_proxy: bool,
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

/// The address the rate limit counts. Behind a trusted proxy that is the last
/// `X-Forwarded-For` entry, the one the proxy itself added; earlier entries
/// are whatever the client claimed.
fn client_ip(req: &Request, trust_proxy: bool) -> IpAddr {
    if trust_proxy
        && let Some(ip) = req
            .headers()
            .get("x-forwarded-for")
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.rsplit(',').next())
            .and_then(|v| v.trim().parse().ok())
    {
        return ip;
    }
    req.extensions()
        .get::<ConnectInfo<SocketAddr>>()
        .map_or(IpAddr::V4(Ipv4Addr::UNSPECIFIED), |c| c.0.ip())
}

/// Successful answers may be cached by a CDN for five minutes; anything else
/// (a 404 for an account that may exist a minute later, a GitHub outage) must not be.
/// A handler's own `Cache-Control` wins.
async fn cache_control(mut res: Response) -> Response {
    if !res.headers().contains_key(header::CACHE_CONTROL) {
        let value = if res.status().is_success() {
            "public, max-age=300"
        } else {
            "no-store"
        };
        res.headers_mut()
            .insert(header::CACHE_CONTROL, HeaderValue::from_static(value));
    }
    res
}

async fn rate_limit(State(state): State<Arc<AppState>>, req: Request, next: Next) -> Response {
    match state.limiter.check(client_ip(&req, state.trust_proxy)) {
        Ok(()) => next.run(req).await,
        Err(wait) => {
            let mut res = error(
                StatusCode::TOO_MANY_REQUESTS,
                "You're going a bit fast. Try again in a moment.",
            );
            let headers = res.headers_mut();
            headers.insert(header::RETRY_AFTER, wait.as_secs().max(1).into());
            headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
            res
        }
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
        && at.elapsed() < state.cache_ttl
    {
        return Json(hit.as_ref()).into_response();
    }

    if state.github.is_none() {
        return error(
            StatusCode::SERVICE_UNAVAILABLE,
            "This server has no GitHub token. Try the sample instead.",
        );
    }

    match fetch_shared(&state, key.clone(), login).await {
        Ok(recap) => Json(recap.as_ref()).into_response(),
        Err(e) => {
            // A missing user is an answer, not an outage; anything else may be
            // covered by an older copy.
            if !matches!(e, FetchError::NotFound)
                && let Some((at, old)) = state.cache.lock().expect("cache lock").get(&key)
            {
                tracing::warn!(
                    "serving a recap {}s old for {}/{}: {e}",
                    at.elapsed().as_secs(),
                    key.0,
                    key.1
                );
                let mut res = Json(old.as_ref()).into_response();
                res.headers_mut().insert(
                    header::CACHE_CONTROL,
                    HeaderValue::from_static("public, max-age=30"),
                );
                return res;
            }
            fetch_error(e)
        }
    }
}

/// Fetches a recap, sharing one upstream fetch between all requests for the
/// same key. The fetch runs in its own task, so a client that disconnects
/// neither cancels it for the others nor loses the cached result.
async fn fetch_shared(state: &Arc<AppState>, key: Key, login: String) -> Outcome {
    // A fetch task that dies (a panic) closes its channel without a result.
    // Its entry is already gone, so one more attempt starts a fresh fetch.
    for _ in 0..2 {
        let mut flight = {
            let mut inflight = state.inflight.lock().expect("inflight lock");
            match inflight.get(&key) {
                Some(running) => running.clone(),
                None => {
                    let (tx, rx) = watch::channel(None);
                    inflight.insert(key.clone(), rx.clone());
                    let state = state.clone();
                    let (key, login) = (key.clone(), login.clone());
                    tokio::spawn(async move {
                        // Drops before `tx` on a panic, so waiters never see a stale entry.
                        let guard = InflightEntry {
                            state: &state,
                            key: &key,
                        };
                        let outcome = fetch_and_cache(&state, &key, &login).await;
                        drop(guard);
                        tx.send_replace(Some(outcome));
                    });
                    rx
                }
            }
        };
        if let Ok(done) = flight.wait_for(Option::is_some).await {
            return done.clone().expect("waited for a result");
        }
    }
    Err(FetchError::Upstream("fetch task ended early".into()))
}

/// Removes a key's in-flight entry however the fetch task exits.
struct InflightEntry<'a> {
    state: &'a AppState,
    key: &'a Key,
}

impl Drop for InflightEntry<'_> {
    fn drop(&mut self) {
        // Not `expect`: a poisoned lock must not turn an unwind into an abort.
        let mut inflight = self
            .state
            .inflight
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        inflight.remove(self.key);
    }
}

async fn fetch_and_cache(state: &AppState, key: &Key, login: &str) -> Outcome {
    let gh = state.github.as_ref().expect("checked by the handler");
    let year = key.1;
    let (user, stars) = tokio::join!(gh.user_year(login, year), gh.stars_given(login, year));
    let user = user?;
    // Stars are a nice-to-have: a failure there should not sink the recap.
    let stars = stars.unwrap_or_else(|e| {
        tracing::warn!("stars lookup failed: {e}");
        0
    });

    let recap = Arc::new(recap::build(user, year, stars));
    let mut cache = state.cache.lock().expect("cache lock");
    if cache.len() >= CACHE_MAX {
        cache.retain(|_, (at, _)| at.elapsed() < STALE_MAX);
        if cache.len() >= CACHE_MAX {
            cache.clear();
        }
    }
    cache.insert(key.clone(), (Instant::now(), recap.clone()));
    Ok(recap)
}

fn fetch_error(e: FetchError) -> Response {
    match e {
        FetchError::NotFound => error(StatusCode::NOT_FOUND, "We couldn't find that GitHub user."),
        FetchError::RateLimited => {
            tracing::warn!("GitHub rate limit reached");
            error(
                StatusCode::TOO_MANY_REQUESTS,
                "GitHub is asking us to slow down. Try again in a few minutes.",
            )
        }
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

/// Builds the whole app: the API, the rate limit and the built site.
pub fn app(config: Config) -> Router {
    let index = format!("{}/index.html", config.static_dir);
    let state = Arc::new(AppState {
        github: config
            .github_token
            .map(|token| GitHub::new(token, config.github_api_url)),
        cache: Mutex::new(HashMap::new()),
        inflight: Mutex::new(HashMap::new()),
        limiter: RateLimiter::new(config.rate_limit_burst, config.rate_limit_per_minute),
        cache_ttl: config.cache_ttl,
        trust_proxy: config.trust_proxy,
    });

    let recap_route = Router::new()
        .route("/api/recap/{login}", get(recap_handler))
        .route_layer(middleware::from_fn_with_state(state.clone(), rate_limit));

    let api = Router::new()
        .route("/api/health", get(health))
        .route("/api/demo", get(demo_handler))
        .merge(recap_route)
        .layer(middleware::map_response(cache_control));

    api.fallback_service(ServeDir::new(&config.static_dir).fallback(ServeFile::new(index)))
        .layer(CompressionLayer::new())
        .layer(TraceLayer::new_for_http())
        .with_state(state)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn bare_state() -> Arc<AppState> {
        Arc::new(AppState {
            github: None,
            cache: Mutex::new(HashMap::new()),
            inflight: Mutex::new(HashMap::new()),
            limiter: RateLimiter::new(0, 0),
            cache_ttl: Duration::ZERO,
            trust_proxy: false,
        })
    }

    /// With no GitHub client the fetch task panics, as a poisoned lock would make it.
    /// The key must not stay stuck, and callers get an error rather than a hang.
    #[tokio::test]
    async fn a_panicking_fetch_leaves_no_inflight_entry() {
        let state = bare_state();
        let key = ("octocat".to_string(), 2024);
        for _ in 0..2 {
            let out = fetch_shared(&state, key.clone(), "octocat".into()).await;
            assert!(matches!(out, Err(FetchError::Upstream(_))));
            assert!(state.inflight.lock().unwrap().is_empty());
        }
    }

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
