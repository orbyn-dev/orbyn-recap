//! Black-box tests: the real router, served on an ephemeral port, talking to a
//! fake GitHub served on another.

use axum::{
    Json, Router,
    extract::State,
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    routing::post,
};
use orbyn_recap_server::{Config, app};
use reqwest::header::RETRY_AFTER;
use serde_json::{Value, json};
use std::{
    net::SocketAddr,
    sync::{
        Arc,
        atomic::{AtomicBool, AtomicU16, AtomicUsize, Ordering::SeqCst},
    },
    time::Duration,
};
use tokio::net::TcpListener;

const TOKEN: &str = "test-token";
const YEAR: i32 = 2024;

/// A stand-in for api.github.com/graphql that counts what it is asked.
struct Fake {
    recap_calls: AtomicUsize,
    star_calls: AtomicUsize,
    /// 0 answers normally; any other value is returned as the HTTP status.
    fail_with: AtomicU16,
    /// Once set, GitHub no longer knows any user.
    vanished: AtomicBool,
    delay: Duration,
}

impl Fake {
    fn new(delay: Duration) -> Arc<Self> {
        Arc::new(Self {
            recap_calls: AtomicUsize::new(0),
            star_calls: AtomicUsize::new(0),
            fail_with: AtomicU16::new(0),
            vanished: AtomicBool::new(false),
            delay,
        })
    }

    fn upstream_calls(&self) -> (usize, usize) {
        (self.recap_calls.load(SeqCst), self.star_calls.load(SeqCst))
    }
}

async fn graphql(
    State(fake): State<Arc<Fake>>,
    headers: HeaderMap,
    Json(body): Json<Value>,
) -> Response {
    let is_recap = body["query"]
        .as_str()
        .is_some_and(|q| q.contains("contributionsCollection"));
    if is_recap {
        &fake.recap_calls
    } else {
        &fake.star_calls
    }
    .fetch_add(1, SeqCst);

    tokio::time::sleep(fake.delay).await;

    let authorised = headers
        .get("authorization")
        .is_some_and(|v| v == format!("Bearer {TOKEN}").as_str());
    if !authorised {
        return StatusCode::UNAUTHORIZED.into_response();
    }
    let failure = fake.fail_with.load(SeqCst);
    if failure != 0 {
        return StatusCode::from_u16(failure).unwrap().into_response();
    }
    if body["variables"]["login"] == "ghost" || fake.vanished.load(SeqCst) {
        return Json(json!({ "data": { "user": null } })).into_response();
    }
    if is_recap {
        let login = body["variables"]["login"].as_str().unwrap_or_default();
        let (total, days) = match login {
            "rhythm" => (
                53,
                json!([
                    { "date": "2024-01-01", "contributionCount": 50, "weekday": 1 },
                    { "date": "2024-01-02", "contributionCount": 1, "weekday": 2 },
                    { "date": "2024-01-03", "contributionCount": 0, "weekday": 3 },
                    { "date": "2024-01-09", "contributionCount": 1, "weekday": 2 },
                    { "date": "2024-02-05", "contributionCount": 1, "weekday": 1 },
                    { "date": "2024-02-06", "contributionCount": 1, "weekday": 2 },
                    { "date": "2024-03-03", "contributionCount": 0, "weekday": 0 }
                ]),
            ),
            "quiet" => (
                0,
                json!([{ "date": "2024-01-01", "contributionCount": 0, "weekday": 1 }]),
            ),
            _ => (
                5,
                json!([
                    { "date": "2024-01-01", "contributionCount": 2, "weekday": 1 },
                    { "date": "2024-01-02", "contributionCount": 3, "weekday": 2 },
                    { "date": "2024-01-03", "contributionCount": 0, "weekday": 3 }
                ]),
            ),
        };
        Json(json!({ "data": { "user": {
            "login": "octocat",
            "name": "The Octocat",
            "avatarUrl": "https://example.test/octocat.png",
            "followers": { "totalCount": 7 },
            "contributionsCollection": {
                "totalCommitContributions": 4,
                "totalIssueContributions": 1,
                "totalPullRequestContributions": 0,
                "totalPullRequestReviewContributions": 0,
                "restrictedContributionsCount": 0,
                "totalRepositoriesWithContributedCommits": 1,
                "contributionCalendar": {
                    "totalContributions": total,
                    "weeks": [{ "contributionDays": days }]
                },
                "commitContributionsByRepository": [{
                    "contributions": { "totalCount": 4 },
                    "repository": {
                        "nameWithOwner": "octocat/hello-world",
                        "stargazerCount": 12,
                        "isPrivate": false,
                        "primaryLanguage": { "name": "Rust", "color": "#dea584" },
                        "languages": {
                            "totalSize": 100,
                            "edges": [{ "size": 100, "node": { "name": "Rust", "color": "#dea584" } }]
                        }
                    }
                }]
            }
        } } }))
        .into_response()
    } else {
        Json(json!({ "data": { "user": { "starredRepositories": {
            "edges": [{ "starredAt": "2024-03-01T00:00:00Z" }, { "starredAt": "2023-03-01T00:00:00Z" }],
            "pageInfo": { "hasNextPage": false, "endCursor": null }
        } } } }))
        .into_response()
    }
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
        let fake = Fake::new(delay);
        let github = serve(
            Router::new()
                .route("/graphql", post(graphql))
                .with_state(fake.clone()),
        )
        .await;
        let mut config = Config {
            github_token: Some(TOKEN.into()),
            github_api_url: format!("{github}/graphql"),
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
}

async fn error_message(res: reqwest::Response) -> String {
    let body: Value = res.json().await.unwrap();
    body["error"].as_str().expect("an error body").to_string()
}

#[tokio::test]
async fn serves_a_recap_and_then_the_cached_copy() {
    let h = Harness::plain().await;
    let res = h.get(&format!("/api/recap/octocat?year={YEAR}")).await;
    assert_eq!(res.status(), 200);
    assert_eq!(res.headers()["cache-control"], "public, max-age=300");
    let body: Value = res.json().await.unwrap();
    assert_eq!(body["login"], "octocat");
    assert_eq!(body["year"], YEAR);
    assert_eq!(body["totals"]["contributions"], 5);
    assert_eq!(
        body["totals"]["stars_given"], 1,
        "only the 2024 star counts"
    );
    assert_eq!(body["calendar"].as_array().unwrap().len(), 3);
    assert_eq!(body["top_repos"][0]["name"], "octocat/hello-world");

    let again = h.get(&format!("/api/recap/OctoCat?year={YEAR}")).await;
    assert_eq!(again.status(), 200);
    assert_eq!(again.json::<Value>().await.unwrap(), body);
    assert_eq!(
        h.fake.upstream_calls(),
        (1, 1),
        "the second answer came from the cache"
    );
}

#[tokio::test]
async fn unknown_user_is_404() {
    let h = Harness::plain().await;
    let res = h.get(&format!("/api/recap/ghost?year={YEAR}")).await;
    assert_eq!(res.status(), 404);
    assert_eq!(
        error_message(res).await,
        "We couldn't find that GitHub user."
    );
}

#[tokio::test]
async fn invalid_login_is_400_without_asking_github() {
    let h = Harness::plain().await;
    for login in ["-octocat", "octo--cat", "octocat-", "octo.cat"] {
        let res = h.get(&format!("/api/recap/{login}?year={YEAR}")).await;
        assert_eq!(res.status(), 400, "{login}");
        assert_eq!(res.headers()["cache-control"], "no-store");
        assert_eq!(
            error_message(res).await,
            "That isn't a valid GitHub username."
        );
    }
    assert_eq!(h.fake.upstream_calls(), (0, 0));
}

#[tokio::test]
async fn bad_year_is_400_without_asking_github() {
    let h = Harness::plain().await;
    for year in ["2007", "9999"] {
        let res = h.get(&format!("/api/recap/octocat?year={year}")).await;
        assert_eq!(res.status(), 400, "{year}");
        assert!(
            error_message(res)
                .await
                .starts_with("Pick a year from 2008 to ")
        );
    }
    assert_eq!(h.fake.upstream_calls(), (0, 0));
}

#[tokio::test]
async fn identical_concurrent_requests_make_one_upstream_fetch() {
    let h = Harness::start(Duration::from_millis(300), |_| {}).await;
    let url = format!("{}/api/recap/octocat?year={YEAR}", h.base);
    let requests: Vec<_> = (0..8)
        .map(|_| {
            let (http, url) = (h.http.clone(), url.clone());
            tokio::spawn(async move { http.get(url).send().await.unwrap() })
        })
        .collect();
    let mut bodies = Vec::new();
    for r in requests {
        let res = r.await.unwrap();
        assert_eq!(res.status(), 200);
        bodies.push(res.json::<Value>().await.unwrap());
    }
    assert!(bodies.iter().all(|b| *b == bodies[0]));
    assert_eq!(h.fake.upstream_calls(), (1, 1));
}

#[tokio::test]
async fn concurrent_requests_share_the_same_error() {
    let h = Harness::start(Duration::from_millis(300), |_| {}).await;
    h.fake.fail_with.store(500, SeqCst);
    let url = format!("{}/api/recap/octocat?year={YEAR}", h.base);
    let requests: Vec<_> = (0..4)
        .map(|_| {
            let (http, url) = (h.http.clone(), url.clone());
            tokio::spawn(async move { http.get(url).send().await.unwrap().status() })
        })
        .collect();
    for r in requests {
        assert_eq!(r.await.unwrap(), 502);
    }
    assert_eq!(h.fake.upstream_calls().0, 1, "one user query for all four");

    // A failure is not remembered: the next request tries GitHub again.
    h.fake.fail_with.store(0, SeqCst);
    assert_eq!(
        h.get(&format!("/api/recap/octocat?year={YEAR}"))
            .await
            .status(),
        200
    );
}

#[tokio::test]
async fn rate_limit_answers_429_with_retry_after() {
    let h = Harness::start(Duration::ZERO, |c| {
        c.rate_limit_burst = 3;
        c.rate_limit_per_minute = 1;
    })
    .await;
    let path = format!("/api/recap/octocat?year={YEAR}");
    for _ in 0..3 {
        assert_eq!(h.get(&path).await.status(), 200);
    }
    let limited = h.get(&path).await;
    assert_eq!(limited.status(), 429);
    let wait: u64 = limited.headers()[RETRY_AFTER]
        .to_str()
        .unwrap()
        .parse()
        .unwrap();
    assert!((1..=60).contains(&wait), "Retry-After was {wait}");
    assert_eq!(limited.headers()["cache-control"], "no-store");
    assert!(!error_message(limited).await.is_empty());

    assert_eq!(
        h.get("/api/health").await.status(),
        200,
        "only recaps are limited"
    );
}

#[tokio::test]
async fn forwarded_for_is_ignored_unless_the_proxy_is_trusted() {
    for trust in [false, true] {
        let h = Harness::start(Duration::ZERO, |c| {
            c.rate_limit_burst = 1;
            c.rate_limit_per_minute = 1;
            c.trust_proxy = trust;
        })
        .await;
        let status_for = |client: &'static str| {
            let h = &h;
            async move {
                h.http
                    .get(format!("{}/api/recap/octocat?year={YEAR}", h.base))
                    .header("x-forwarded-for", client)
                    .send()
                    .await
                    .unwrap()
                    .status()
            }
        };
        assert_eq!(status_for("203.0.113.1").await, 200);
        let second_client = status_for("203.0.113.2").await;
        assert_eq!(
            second_client,
            if trust { 200 } else { 429 },
            "trust_proxy={trust}"
        );
        assert_eq!(
            status_for("203.0.113.2").await,
            429,
            "same client, trust_proxy={trust}"
        );
    }
}

#[tokio::test]
async fn expired_cache_answers_when_github_fails() {
    for failure in [500, 403] {
        let h = Harness::start(Duration::ZERO, |c| c.cache_ttl = Duration::ZERO).await;
        let path = format!("/api/recap/octocat?year={YEAR}");
        let fresh: Value = h.get(&path).await.json().await.unwrap();

        h.fake.fail_with.store(failure, SeqCst);
        let res = h.get(&path).await;
        assert_eq!(res.status(), 200, "GitHub answered {failure}");
        assert_eq!(res.headers()["cache-control"], "public, max-age=30");
        assert_eq!(res.json::<Value>().await.unwrap(), fresh);
        assert_eq!(
            h.fake.upstream_calls().0,
            2,
            "GitHub was asked before falling back"
        );
    }
}

#[tokio::test]
async fn without_a_cached_copy_a_github_failure_is_an_error() {
    let h = Harness::plain().await;
    h.fake.fail_with.store(500, SeqCst);
    assert_eq!(
        h.get(&format!("/api/recap/octocat?year={YEAR}"))
            .await
            .status(),
        502
    );
    h.fake.fail_with.store(403, SeqCst);
    assert_eq!(
        h.get(&format!("/api/recap/octocat?year={YEAR}"))
            .await
            .status(),
        429
    );
}

#[tokio::test]
async fn a_missing_user_is_not_answered_from_the_cache() {
    let h = Harness::start(Duration::ZERO, |c| c.cache_ttl = Duration::ZERO).await;
    let path = format!("/api/recap/octocat?year={YEAR}");
    assert_eq!(h.get(&path).await.status(), 200);
    h.fake.vanished.store(true, SeqCst);
    assert_eq!(h.get(&path).await.status(), 404);
}

#[tokio::test]
async fn a_copy_older_than_the_stale_limit_is_not_served() {
    let h = Harness::start(Duration::ZERO, |c| {
        c.cache_ttl = Duration::ZERO;
        c.stale_max = Duration::ZERO;
    })
    .await;
    let path = format!("/api/recap/octocat?year={YEAR}");
    assert_eq!(h.get(&path).await.status(), 200);
    h.fake.fail_with.store(500, SeqCst);
    assert_eq!(
        h.get(&path).await.status(),
        502,
        "the old copy must not cover an outage"
    );
}

fn sum(v: &Value) -> u64 {
    v.as_array()
        .unwrap()
        .iter()
        .map(|n| n.as_u64().unwrap())
        .sum()
}

#[tokio::test]
async fn active_days_are_counted_apart_from_contributions() {
    let h = Harness::plain().await;
    let body: Value = h
        .get(&format!("/api/recap/rhythm?year={YEAR}"))
        .await
        .json()
        .await
        .unwrap();
    // Monday has the most contributions, Tuesday the most active days.
    assert_eq!(body["weekdays"], json!([0, 51, 3, 0, 0, 0, 0]));
    assert_eq!(body["weekday_active_days"], json!([0, 2, 3, 0, 0, 0, 0]));
    assert_eq!(body["months"], json!([52, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]));
    assert_eq!(
        body["month_active_days"],
        json!([3, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])
    );
}

#[tokio::test]
async fn a_quiet_year_has_no_active_days() {
    let h = Harness::plain().await;
    let body: Value = h
        .get(&format!("/api/recap/quiet?year={YEAR}"))
        .await
        .json()
        .await
        .unwrap();
    assert_eq!(body["weekday_active_days"], json!(vec![0; 7]));
    assert_eq!(body["month_active_days"], json!(vec![0; 12]));
}

#[tokio::test]
async fn active_day_counts_agree_with_the_calendar() {
    let h = Harness::plain().await;
    for path in [
        format!("/api/recap/rhythm?year={YEAR}"),
        format!("/api/recap/octocat?year={YEAR}"),
    ] {
        let body: Value = h.get(&path).await.json().await.unwrap();
        let active = body["calendar"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|d| d["count"].as_u64().unwrap() > 0)
            .count() as u64;
        assert!(active > 0, "{path}");
        assert_eq!(sum(&body["weekday_active_days"]), active, "{path}");
        assert_eq!(sum(&body["month_active_days"]), active, "{path}");
        assert_eq!(body["active_days"], active, "{path}");
    }
}

#[tokio::test]
async fn unknown_api_paths_are_json_404s_not_the_site() {
    let h = Harness::plain().await;
    for path in [
        "/api/demo",
        "/api/nope",
        "/api/recap",
        "/api/recap/",
        "/api",
        "/api/",
    ] {
        let res = h.get(path).await;
        assert_eq!(res.status(), 404, "{path}");
        assert_eq!(res.headers()["cache-control"], "no-store", "{path}");
        assert!(
            res.headers()["content-type"]
                .to_str()
                .unwrap()
                .starts_with("application/json"),
            "{path}"
        );
        assert_eq!(error_message(res).await, "Not found.", "{path}");
    }
}

#[tokio::test]
async fn pages_outside_the_api_still_get_the_site() {
    let dir = std::path::Path::new(env!("CARGO_TARGET_TMPDIR")).join("site");
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(
        dir.join("index.html"),
        "<!doctype html><title>Recap</title>",
    )
    .unwrap();
    let h = Harness::start(Duration::ZERO, |c| {
        c.static_dir = dir.to_str().unwrap().into();
    })
    .await;
    for path in ["/kinqsradio/card", "/"] {
        let res = h.get(path).await;
        assert_eq!(res.status(), 200, "{path}");
        assert!(
            res.headers()["content-type"]
                .to_str()
                .unwrap()
                .starts_with("text/html")
        );
        assert!(res.text().await.unwrap().contains("<title>Recap</title>"));
    }
}
