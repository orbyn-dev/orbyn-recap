//! Black-box tests for `/api/avatar/{login}`: the real router against a fake avatar host.

use axum::{
    Router,
    extract::{Path, Query, State},
    http::{HeaderMap, StatusCode, header},
    response::{IntoResponse, Redirect, Response},
    routing::get,
};
use orbyn_recap_server::{Config, app};
use serde_json::Value;
use std::{
    collections::HashMap,
    net::SocketAddr,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, AtomicUsize, Ordering::SeqCst},
    },
    time::Duration,
};
use tokio::net::TcpListener;

const PNG: &[u8] = b"\x89PNG\r\n\x1a\n-pixels-";

/// A stand-in for github.com/{login}.png and the CDN behind it.
struct Fake {
    /// Requests to `/{login}.png`, the entry point the server is configured with.
    calls: AtomicUsize,
    sizes: Mutex<Vec<String>>,
    saw_credentials: AtomicBool,
    delay: Duration,
}

async fn entry(
    State(f): State<Arc<Fake>>,
    Path(file): Path<String>,
    Query(q): Query<HashMap<String, String>>,
    headers: HeaderMap,
) -> Response {
    f.calls.fetch_add(1, SeqCst);
    f.sizes
        .lock()
        .unwrap()
        .push(q.get("size").cloned().unwrap_or_default());
    if headers.contains_key(header::AUTHORIZATION) {
        f.saw_credentials.store(true, SeqCst);
    }
    tokio::time::sleep(f.delay).await;
    let login = file.trim_end_matches(".png");
    match login {
        "ghost" => StatusCode::NOT_FOUND.into_response(),
        "boom" => StatusCode::INTERNAL_SERVER_ERROR.into_response(),
        "huge" => image("image/png", vec![0; 1024 * 1024 + 1]),
        "page" => image("text/html", b"<html></html>".to_vec()),
        "loop" => Redirect::temporary("/hop/1").into_response(),
        // Like GitHub: the entry point redirects to the CDN.
        _ => Redirect::temporary("/cdn/image").into_response(),
    }
}

fn image(content_type: &str, body: Vec<u8>) -> Response {
    ([(header::CONTENT_TYPE, content_type.to_string())], body).into_response()
}

async fn cdn() -> Response {
    image("image/png", PNG.to_vec())
}

async fn hop(Path(n): Path<u32>) -> Response {
    Redirect::temporary(&format!("/hop/{}", n + 1)).into_response()
}

async fn serve(router: Router) -> String {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    tokio::spawn(async move {
        axum::serve(
            listener,
            router.into_make_service_with_connect_info::<SocketAddr>(),
        )
        .await
        .unwrap();
    });
    format!("http://{addr}")
}

struct Harness {
    base: String,
    fake: Arc<Fake>,
    http: reqwest::Client,
}

impl Harness {
    async fn start(delay: Duration, tweak: impl FnOnce(&mut Config)) -> Self {
        let fake = Arc::new(Fake {
            calls: AtomicUsize::new(0),
            sizes: Mutex::new(Vec::new()),
            saw_credentials: AtomicBool::new(false),
            delay,
        });
        let host = serve(
            Router::new()
                .route("/cdn/image", get(cdn))
                .route("/hop/{n}", get(hop))
                .route("/{file}", get(entry))
                .with_state(fake.clone()),
        )
        .await;
        let mut config = Config {
            github_token: Some("secret-token".into()),
            avatar_base_url: host,
            static_dir: "tests/no-such-dir".into(),
            rate_limit_burst: 0,
            ..Config::default()
        };
        tweak(&mut config);
        Self {
            base: serve(app(config)).await,
            fake,
            http: reqwest::Client::new(),
        }
    }

    async fn plain() -> Self {
        Self::start(Duration::ZERO, |_| {}).await
    }

    async fn get(&self, path: &str) -> reqwest::Response {
        self.http
            .get(format!("{}{path}", self.base))
            .send()
            .await
            .unwrap()
    }

    fn calls(&self) -> usize {
        self.fake.calls.load(SeqCst)
    }
}

fn assert_failure(res: &reqwest::Response, status: u16) {
    assert_eq!(res.status(), status);
    assert_eq!(res.headers()["cache-control"], "no-store");
}

#[tokio::test]
async fn serves_the_picture_same_origin_without_our_token() {
    let h = Harness::plain().await;
    let res = h.get("/api/avatar/octocat?s=128").await;
    assert_eq!(res.status(), 200);
    assert_eq!(res.headers()["content-type"], "image/png");
    assert_eq!(res.headers()["cache-control"], "public, max-age=86400");
    assert_eq!(res.headers()["x-content-type-options"], "nosniff");
    assert_eq!(res.bytes().await.unwrap().as_ref(), PNG);
    assert!(
        !h.fake.saw_credentials.load(SeqCst),
        "the token reached the avatar host"
    );
}

#[tokio::test]
async fn size_is_clamped_to_32_through_512_and_defaults_to_256() {
    let h = Harness::plain().await;
    for query in ["", "?s=1", "?s=100", "?s=9999", "?s=nope"] {
        assert_eq!(
            h.get(&format!("/api/avatar/octocat{query}")).await.status(),
            200
        );
    }
    assert_eq!(*h.fake.sizes.lock().unwrap(), ["256", "32", "100", "512"]);
    assert_eq!(h.calls(), 4, "`nope` fell back to 256, which was cached");
}

#[tokio::test]
async fn unknown_user_is_404() {
    let h = Harness::plain().await;
    let res = h.get("/api/avatar/ghost").await;
    assert_failure(&res, 404);
    assert!(res.json::<Value>().await.unwrap()["error"].is_string());
}

#[tokio::test]
async fn invalid_login_is_400_without_asking_the_host() {
    let h = Harness::plain().await;
    for login in ["-a", "a--b", "a.b"] {
        assert_failure(&h.get(&format!("/api/avatar/{login}")).await, 400);
    }
    assert_eq!(h.calls(), 0);
}

#[tokio::test]
async fn upstream_failures_are_502() {
    let h = Harness::plain().await;
    for (login, why) in [
        ("boom", "server error"),
        ("huge", "over 1 MB"),
        ("page", "not an image"),
        ("loop", "more than 2 redirects"),
    ] {
        let res = h.get(&format!("/api/avatar/{login}")).await;
        assert_eq!(res.status(), 502, "{why}");
        assert_eq!(res.headers()["cache-control"], "no-store", "{why}");
    }
}

#[tokio::test]
async fn a_second_request_comes_from_the_cache() {
    let h = Harness::plain().await;
    for login in ["octocat", "OctoCat"] {
        assert_eq!(
            h.get(&format!("/api/avatar/{login}?s=64")).await.status(),
            200
        );
    }
    assert_eq!(h.calls(), 1);
    assert_eq!(h.get("/api/avatar/octocat?s=65").await.status(), 200);
    assert_eq!(h.calls(), 2, "another size is another entry");
}

#[tokio::test]
async fn failures_are_not_cached() {
    let h = Harness::plain().await;
    for _ in 0..2 {
        assert_eq!(h.get("/api/avatar/ghost").await.status(), 404);
    }
    assert_eq!(h.calls(), 2);
}

#[tokio::test]
async fn concurrent_requests_make_one_upstream_call() {
    let h = Harness::start(Duration::from_millis(300), |_| {}).await;
    let url = format!("{}/api/avatar/octocat?s=64", h.base);
    let requests: Vec<_> = (0..8)
        .map(|_| {
            let (http, url) = (h.http.clone(), url.clone());
            tokio::spawn(async move { http.get(url).send().await.unwrap() })
        })
        .collect();
    for r in requests {
        let res = r.await.unwrap();
        assert_eq!(res.status(), 200);
        assert_eq!(res.bytes().await.unwrap().as_ref(), PNG);
    }
    assert_eq!(h.calls(), 1);
}

#[tokio::test]
async fn the_byte_cap_drops_the_oldest_picture() {
    // Room for one picture and a little more.
    let h = Harness::start(Duration::ZERO, |c| c.avatar_cache_bytes = PNG.len() + 4).await;
    for login in ["octocat", "monalisa", "monalisa", "octocat"] {
        assert_eq!(h.get(&format!("/api/avatar/{login}")).await.status(), 200);
    }
    // octocat, monalisa (evicts octocat), monalisa cached, octocat again.
    assert_eq!(h.calls(), 3);
}

#[tokio::test]
async fn pictures_have_their_own_rate_limit() {
    let h = Harness::start(Duration::ZERO, |c| {
        c.rate_limit_burst = 1;
        c.rate_limit_per_minute = 1;
        c.github_token = None;
    })
    .await;
    // The picture bucket is twice the recap one: 2 allowed, the third is limited.
    assert_eq!(h.get("/api/avatar/octocat").await.status(), 200);
    assert_eq!(h.get("/api/avatar/octocat").await.status(), 200);
    let limited = h.get("/api/avatar/octocat").await;
    assert_failure(&limited, 429);
    assert!(limited.headers().contains_key("retry-after"));
    // The recap allowance is untouched (no token here, so 503, not 429).
    let recap = h.get("/api/recap/octocat").await;
    assert_ne!(recap.status(), 429);
}
