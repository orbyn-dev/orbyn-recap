//! `GET /api/avatar/{login}?s=<px>`: GitHub profile pictures, served same-origin.
//!
//! The fetch uses `{base}/{login}.png?size={px}` (github.com/{login}.png by default):
//! it is the documented avatar URL, answers 404 for an unknown login and redirects
//! to the CDN. It runs on its own HTTP client with no credentials, so the GitHub
//! token can never reach the avatar host.

use crate::flight::Flights;
use axum::{
    body::Bytes,
    http::{HeaderValue, StatusCode, header},
    response::{IntoResponse, Response},
};
use std::{
    collections::{HashMap, VecDeque},
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};

pub const MIN_SIZE: u32 = 32;
pub const MAX_SIZE: u32 = 512;
pub const DEFAULT_SIZE: u32 = 256;
pub const DEFAULT_BASE: &str = "https://github.com";
pub const DEFAULT_CACHE_BYTES: usize = 32 * 1024 * 1024;

const MAX_IMAGE_BYTES: usize = 1024 * 1024;
const TTL: Duration = Duration::from_secs(24 * 60 * 60);
const TIMEOUT: Duration = Duration::from_secs(10);
const MAX_REDIRECTS: usize = 2;
const TYPES: [&str; 4] = ["image/png", "image/jpeg", "image/webp", "image/gif"];

type Key = (String, u32);

#[derive(Clone)]
struct Image {
    content_type: &'static str,
    bytes: Bytes,
}

#[derive(Clone)]
enum Failure {
    NotFound,
    Upstream(String),
}

type Outcome = Result<Arc<Image>, Failure>;

/// Cached images, oldest first out once the total size passes the cap.
#[derive(Default)]
struct Cache {
    entries: HashMap<Key, (Instant, Arc<Image>)>,
    order: VecDeque<Key>,
    bytes: usize,
}

impl Cache {
    fn get(&self, key: &Key) -> Option<Arc<Image>> {
        self.entries
            .get(key)
            .filter(|(at, _)| at.elapsed() < TTL)
            .map(|(_, image)| image.clone())
    }

    fn insert(&mut self, key: Key, image: Arc<Image>, cap: usize) {
        self.remove(&key);
        self.bytes += image.bytes.len();
        self.order.push_back(key.clone());
        self.entries.insert(key, (Instant::now(), image));
        while self.bytes > cap
            && let Some(oldest) = self.order.front().cloned()
        {
            self.remove(&oldest);
        }
    }

    fn remove(&mut self, key: &Key) {
        if let Some((_, image)) = self.entries.remove(key) {
            self.bytes -= image.bytes.len();
            self.order.retain(|k| k != key);
        }
    }
}

pub struct Avatars {
    client: reqwest::Client,
    base: String,
    cache_bytes: usize,
    cache: Mutex<Cache>,
    flights: Arc<Flights<Key, Outcome>>,
}

impl Avatars {
    pub fn new(base: &str, cache_bytes: usize) -> Self {
        let client = reqwest::Client::builder()
            .user_agent("orbyn-recap")
            .timeout(TIMEOUT)
            .redirect(reqwest::redirect::Policy::limited(MAX_REDIRECTS))
            .build()
            .expect("HTTP client builds with static settings");
        Self {
            client,
            base: base.trim_end_matches('/').to_string(),
            cache_bytes,
            cache: Mutex::new(Cache::default()),
            flights: Flights::new(),
        }
    }

    /// The `s` query value, clamped to the allowed range; absent or unreadable gives the default.
    pub fn size(raw: Option<&str>) -> u32 {
        raw.and_then(|s| s.parse::<u32>().ok())
            .map_or(DEFAULT_SIZE, |s| s.clamp(MIN_SIZE, MAX_SIZE))
    }

    pub async fn serve(self: &Arc<Self>, login: &str, size: u32) -> Response {
        let key = (login.to_ascii_lowercase(), size);
        let hit = self.cache.lock().expect("avatar cache lock").get(&key);
        let outcome = match hit {
            Some(image) => Ok(image),
            None => {
                let this = self.clone();
                let (k, l) = (key.clone(), login.to_string());
                self.flights
                    .run(key, move || {
                        let (this, k, l) = (this.clone(), k.clone(), l.clone());
                        async move { this.fetch_and_cache(k, &l).await }
                    })
                    .await
                    .unwrap_or_else(|| Err(Failure::Upstream("fetch task ended early".into())))
            }
        };
        match outcome {
            Ok(image) => (
                [
                    (
                        header::CONTENT_TYPE,
                        HeaderValue::from_static(image.content_type),
                    ),
                    (
                        header::CACHE_CONTROL,
                        HeaderValue::from_static("public, max-age=86400"),
                    ),
                    (
                        header::X_CONTENT_TYPE_OPTIONS,
                        HeaderValue::from_static("nosniff"),
                    ),
                ],
                image.bytes.clone(),
            )
                .into_response(),
            Err(Failure::NotFound) => crate::error(StatusCode::NOT_FOUND, "No profile picture."),
            Err(Failure::Upstream(msg)) => {
                tracing::warn!("avatar fetch for {login} failed: {msg}");
                crate::error(
                    StatusCode::BAD_GATEWAY,
                    "GitHub didn't send the picture. Try again shortly.",
                )
            }
        }
    }

    async fn fetch_and_cache(&self, key: Key, login: &str) -> Outcome {
        let image = Arc::new(self.fetch(login, key.1).await?);
        self.cache
            .lock()
            .expect("avatar cache lock")
            .insert(key, image.clone(), self.cache_bytes);
        Ok(image)
    }

    async fn fetch(&self, login: &str, size: u32) -> Result<Image, Failure> {
        let url = format!("{}/{login}.png?size={size}", self.base);
        let upstream = |e: reqwest::Error| Failure::Upstream(e.without_url().to_string());
        let mut res = self.client.get(url).send().await.map_err(upstream)?;

        let status = res.status();
        if status == reqwest::StatusCode::NOT_FOUND {
            return Err(Failure::NotFound);
        }
        if !status.is_success() {
            return Err(Failure::Upstream(format!("status {status}")));
        }
        let content_type = res
            .headers()
            .get(header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.split(';').next())
            .map(|v| v.trim().to_ascii_lowercase())
            .and_then(|v| TYPES.into_iter().find(|t| *t == v))
            .ok_or_else(|| Failure::Upstream("not an accepted image type".into()))?;
        let too_big = || Failure::Upstream("image is over 1 MB".into());
        if res
            .content_length()
            .is_some_and(|n| n > MAX_IMAGE_BYTES as u64)
        {
            return Err(too_big());
        }
        // The length header can be absent or wrong, so count what arrives.
        let mut body = Vec::new();
        while let Some(chunk) = res.chunk().await.map_err(upstream)? {
            if body.len() + chunk.len() > MAX_IMAGE_BYTES {
                return Err(too_big());
            }
            body.extend_from_slice(&chunk);
        }
        if body.is_empty() {
            return Err(Failure::Upstream("empty image".into()));
        }
        Ok(Image {
            content_type,
            bytes: body.into(),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::Avatars;

    #[test]
    fn size_is_clamped_with_a_default() {
        for (raw, want) in [
            (None, 256),
            (Some("abc"), 256),
            (Some("-5"), 256),
            (Some("1"), 32),
            (Some("32"), 32),
            (Some("100"), 100),
            (Some("512"), 512),
            (Some("9999"), 512),
        ] {
            assert_eq!(Avatars::size(raw), want, "{raw:?}");
        }
    }
}
