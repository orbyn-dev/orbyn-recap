//! GitHub GraphQL client. Only the fields the recap needs are fetched.

use serde::Deserialize;
use serde_json::json;

/// The public GraphQL endpoint, used unless `GITHUB_API_URL` says otherwise.
pub const DEFAULT_ENDPOINT: &str = "https://api.github.com/graphql";
/// Star history pages read at most (100 stars each).
const MAX_STAR_PAGES: usize = 10;

#[derive(Debug, Clone)]
pub enum FetchError {
    NotFound,
    RateLimited,
    Upstream(String),
}

impl std::fmt::Display for FetchError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::NotFound => write!(f, "user not found"),
            Self::RateLimited => write!(f, "GitHub rate limit reached"),
            Self::Upstream(msg) => write!(f, "GitHub request failed: {msg}"),
        }
    }
}

#[derive(Clone)]
pub struct GitHub {
    http: reqwest::Client,
    token: String,
    endpoint: String,
}

#[derive(Debug, Deserialize)]
pub struct RawUser {
    pub login: String,
    pub name: Option<String>,
    #[serde(rename = "avatarUrl")]
    pub avatar_url: String,
    pub followers: Count,
    #[serde(rename = "contributionsCollection")]
    pub contributions: RawContributions,
}

#[derive(Debug, Deserialize)]
pub struct Count {
    #[serde(rename = "totalCount")]
    pub total_count: u64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RawContributions {
    pub total_commit_contributions: u64,
    pub total_issue_contributions: u64,
    pub total_pull_request_contributions: u64,
    pub total_pull_request_review_contributions: u64,
    pub restricted_contributions_count: u64,
    pub total_repositories_with_contributed_commits: u64,
    pub contribution_calendar: RawCalendar,
    pub commit_contributions_by_repository: Vec<RawRepoContribution>,
}

#[derive(Debug, Deserialize)]
pub struct RawCalendar {
    #[serde(rename = "totalContributions")]
    pub total_contributions: u64,
    pub weeks: Vec<RawWeek>,
}

#[derive(Debug, Deserialize)]
pub struct RawWeek {
    #[serde(rename = "contributionDays")]
    pub days: Vec<RawDay>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RawDay {
    pub date: String,
    pub contribution_count: u64,
    pub weekday: u8,
}

#[derive(Debug, Deserialize)]
pub struct RawRepoContribution {
    pub repository: RawRepo,
    pub contributions: Count,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RawRepo {
    pub name_with_owner: String,
    pub stargazer_count: u64,
    pub is_private: bool,
    pub primary_language: Option<RawLanguage>,
    pub languages: RawLanguages,
}

#[derive(Debug, Clone, Deserialize)]
pub struct RawLanguage {
    pub name: String,
    pub color: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct RawLanguages {
    #[serde(rename = "totalSize")]
    pub total_size: u64,
    pub edges: Vec<RawLanguageEdge>,
}

#[derive(Debug, Deserialize)]
pub struct RawLanguageEdge {
    pub size: u64,
    pub node: RawLanguage,
}

const RECAP_QUERY: &str = r#"
query($login: String!, $from: DateTime!, $to: DateTime!) {
  user(login: $login) {
    login name avatarUrl
    followers { totalCount }
    contributionsCollection(from: $from, to: $to) {
      totalCommitContributions totalIssueContributions
      totalPullRequestContributions totalPullRequestReviewContributions
      restrictedContributionsCount totalRepositoriesWithContributedCommits
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount weekday } }
      }
      commitContributionsByRepository(maxRepositories: 25) {
        contributions { totalCount }
        repository {
          nameWithOwner stargazerCount isPrivate
          primaryLanguage { name color }
          languages(first: 6, orderBy: {field: SIZE, direction: DESC}) {
            totalSize
            edges { size node { name color } }
          }
        }
      }
    }
  }
}"#;

const STARS_QUERY: &str = r#"
query($login: String!, $after: String) {
  user(login: $login) {
    starredRepositories(first: 100, after: $after, orderBy: {field: STARRED_AT, direction: DESC}) {
      edges { starredAt }
      pageInfo { hasNextPage endCursor }
    }
  }
}"#;

#[derive(Deserialize)]
struct Envelope<T> {
    data: Option<T>,
    errors: Option<Vec<GraphQlError>>,
}

#[derive(Deserialize)]
struct GraphQlError {
    #[serde(rename = "type")]
    kind: Option<String>,
    message: String,
}

#[derive(Deserialize)]
struct UserData<T> {
    user: Option<T>,
}

#[derive(Deserialize)]
struct StarsUser {
    #[serde(rename = "starredRepositories")]
    starred: StarPage,
}

#[derive(Deserialize)]
struct StarPage {
    edges: Vec<StarEdge>,
    #[serde(rename = "pageInfo")]
    page_info: PageInfo,
}

#[derive(Deserialize)]
struct StarEdge {
    #[serde(rename = "starredAt")]
    starred_at: String,
}

#[derive(Deserialize)]
struct PageInfo {
    #[serde(rename = "hasNextPage")]
    has_next_page: bool,
    #[serde(rename = "endCursor")]
    end_cursor: Option<String>,
}

impl GitHub {
    pub fn new(token: String, endpoint: String) -> Self {
        let http = reqwest::Client::builder()
            .user_agent("orbyn-recap")
            .timeout(std::time::Duration::from_secs(20))
            .build()
            .expect("HTTP client builds with static settings");
        Self {
            http,
            token,
            endpoint,
        }
    }

    async fn query<T: serde::de::DeserializeOwned>(
        &self,
        query: &str,
        variables: serde_json::Value,
    ) -> Result<T, FetchError> {
        let response = self
            .http
            .post(&self.endpoint)
            .bearer_auth(&self.token)
            .json(&json!({ "query": query, "variables": variables }))
            .send()
            .await
            .map_err(|e| FetchError::Upstream(e.without_url().to_string()))?;

        let status = response.status();
        if status == reqwest::StatusCode::FORBIDDEN
            || status == reqwest::StatusCode::TOO_MANY_REQUESTS
        {
            return Err(FetchError::RateLimited);
        }
        if !status.is_success() {
            return Err(FetchError::Upstream(format!("status {status}")));
        }

        let envelope: Envelope<T> = response
            .json()
            .await
            .map_err(|e| FetchError::Upstream(format!("bad response: {e}")))?;

        if let Some(errors) = envelope.errors {
            if errors
                .iter()
                .any(|e| e.kind.as_deref() == Some("NOT_FOUND"))
            {
                return Err(FetchError::NotFound);
            }
            if errors
                .iter()
                .any(|e| e.kind.as_deref() == Some("RATE_LIMITED"))
            {
                return Err(FetchError::RateLimited);
            }
            let first = errors
                .into_iter()
                .next()
                .map(|e| e.message)
                .unwrap_or_default();
            return Err(FetchError::Upstream(first));
        }
        envelope
            .data
            .ok_or_else(|| FetchError::Upstream("empty response".into()))
    }

    pub async fn user_year(&self, login: &str, year: i32) -> Result<RawUser, FetchError> {
        let vars = json!({
            "login": login,
            "from": format!("{year}-01-01T00:00:00Z"),
            "to": format!("{year}-12-31T23:59:59Z"),
        });
        let data: UserData<RawUser> = self.query(RECAP_QUERY, vars).await?;
        data.user.ok_or(FetchError::NotFound)
    }

    /// Counts stars the user gave during `year`, reading newest first.
    pub async fn stars_given(&self, login: &str, year: i32) -> Result<u64, FetchError> {
        let prefix = year.to_string();
        let mut after: Option<String> = None;
        let mut count = 0;
        for _ in 0..MAX_STAR_PAGES {
            let data: UserData<StarsUser> = self
                .query(STARS_QUERY, json!({ "login": login, "after": after }))
                .await?;
            let Some(user) = data.user else {
                return Err(FetchError::NotFound);
            };
            let page = user.starred;
            for edge in &page.edges {
                // RFC 3339 timestamps compare by year prefix.
                match edge.starred_at.get(..4).unwrap_or("").cmp(prefix.as_str()) {
                    std::cmp::Ordering::Equal => count += 1,
                    std::cmp::Ordering::Less => return Ok(count),
                    std::cmp::Ordering::Greater => {}
                }
            }
            if !page.page_info.has_next_page {
                break;
            }
            after = page.page_info.end_cursor;
        }
        Ok(count)
    }
}
