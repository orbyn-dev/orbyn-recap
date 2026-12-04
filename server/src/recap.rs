//! Turns raw GitHub data into the recap the web client animates.
//! Everything here is pure so it can be tested without the network.

use crate::github::{RawDay, RawUser};
use serde::Serialize;
use std::collections::HashMap;

const TOP_LANGUAGES: usize = 6;
const TOP_REPOS: usize = 5;
const FALLBACK_COLOR: &str = "#8b8fa3";

#[derive(Debug, Clone, Serialize)]
pub struct Recap {
    pub login: String,
    pub name: Option<String>,
    pub avatar_url: String,
    pub year: i32,
    pub totals: Totals,
    pub calendar: Vec<Day>,
    /// Sunday first, like GitHub's calendar.
    pub weekdays: [u64; 7],
    pub months: [u64; 12],
    /// Days with contributions per weekday, indexed like `weekdays`.
    pub weekday_active_days: [u32; 7],
    /// Days with contributions per month, January first.
    pub month_active_days: [u32; 12],
    pub active_days: u32,
    pub busiest_day: Option<Day>,
    pub longest_streak: Streak,
    pub languages: Vec<Language>,
    pub top_repos: Vec<Repo>,
    pub persona: Persona,
}

#[derive(Debug, Clone, Serialize)]
pub struct Totals {
    pub contributions: u64,
    pub commits: u64,
    pub pull_requests: u64,
    pub issues: u64,
    pub reviews: u64,
    pub private_contributions: u64,
    pub repositories: u64,
    pub stars_given: u64,
    pub followers: u64,
}

#[derive(Debug, Clone, Serialize)]
pub struct Day {
    pub date: String,
    pub count: u64,
    pub weekday: u8,
}

#[derive(Debug, Clone, Default, Serialize)]
pub struct Streak {
    pub days: u32,
    pub start: Option<String>,
    pub end: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Language {
    pub name: String,
    pub color: String,
    /// Percent of weighted commits, rounded to one decimal.
    pub share: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct Repo {
    pub name: String,
    pub commits: u64,
    pub stars: u64,
    pub language: Option<String>,
    pub color: String,
    pub private: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct Persona {
    pub id: &'static str,
    pub title: &'static str,
    pub line: &'static str,
}

pub fn build(user: RawUser, year: i32, stars_given: u64) -> Recap {
    let c = &user.contributions;
    let prefix = format!("{year}-");
    let calendar: Vec<Day> = c
        .contribution_calendar
        .weeks
        .iter()
        .flat_map(|w| w.days.iter())
        .filter(|d| d.date.starts_with(&prefix))
        .map(to_day)
        .collect();

    let totals = Totals {
        contributions: c.contribution_calendar.total_contributions,
        commits: c.total_commit_contributions,
        pull_requests: c.total_pull_request_contributions,
        issues: c.total_issue_contributions,
        reviews: c.total_pull_request_review_contributions,
        private_contributions: c.restricted_contributions_count,
        repositories: c.total_repositories_with_contributed_commits,
        stars_given,
        followers: user.followers.total_count,
    };

    let languages = languages(&user);
    let top_repos = top_repos(&user);
    from_parts(
        user.login,
        user.name,
        user.avatar_url,
        year,
        totals,
        calendar,
        languages,
        top_repos,
    )
}

fn to_day(d: &RawDay) -> Day {
    Day {
        date: d.date.clone(),
        count: d.contribution_count,
        weekday: d.weekday.min(6),
    }
}

#[allow(clippy::too_many_arguments)]
pub fn from_parts(
    login: String,
    name: Option<String>,
    avatar_url: String,
    year: i32,
    totals: Totals,
    calendar: Vec<Day>,
    languages: Vec<Language>,
    top_repos: Vec<Repo>,
) -> Recap {
    let mut weekdays = [0u64; 7];
    let mut months = [0u64; 12];
    let mut weekday_active_days = [0u32; 7];
    let mut month_active_days = [0u32; 12];
    let mut active_days = 0;
    for day in &calendar {
        weekdays[day.weekday as usize] += day.count;
        let active = u32::from(day.count > 0);
        weekday_active_days[day.weekday as usize] += active;
        if let Some(m) = day.date.get(5..7).and_then(|m| m.parse::<usize>().ok())
            && (1..=12).contains(&m)
        {
            months[m - 1] += day.count;
            month_active_days[m - 1] += active;
        }
        if day.count > 0 {
            active_days += 1;
        }
    }
    let busiest_day = calendar
        .iter()
        .filter(|d| d.count > 0)
        .max_by(|a, b| a.count.cmp(&b.count).then(b.date.cmp(&a.date)))
        .cloned();
    let longest_streak = longest_streak(&calendar);
    let persona = persona(
        &totals,
        &weekdays,
        active_days,
        &longest_streak,
        busiest_day.as_ref(),
    );

    Recap {
        login,
        name,
        avatar_url,
        year,
        totals,
        calendar,
        weekdays,
        months,
        weekday_active_days,
        month_active_days,
        active_days,
        busiest_day,
        longest_streak,
        languages,
        top_repos,
        persona,
    }
}

/// The calendar is contiguous, so a streak is a run of non-zero days.
fn longest_streak(calendar: &[Day]) -> Streak {
    let mut best = Streak::default();
    let mut run_start: Option<usize> = None;
    for (i, day) in calendar.iter().enumerate() {
        if day.count == 0 {
            run_start = None;
            continue;
        }
        let start = *run_start.get_or_insert(i);
        let len = (i - start + 1) as u32;
        if len > best.days {
            best = Streak {
                days: len,
                start: Some(calendar[start].date.clone()),
                end: Some(day.date.clone()),
            };
        }
    }
    best
}

/// Spreads each repository's commits across its languages by code size.
fn languages(user: &RawUser) -> Vec<Language> {
    let mut weight: HashMap<String, (f64, String)> = HashMap::new();
    for rc in &user.contributions.commit_contributions_by_repository {
        let commits = rc.contributions.total_count as f64;
        let langs = &rc.repository.languages;
        if langs.total_size > 0 && !langs.edges.is_empty() {
            for edge in &langs.edges {
                let part = commits * edge.size as f64 / langs.total_size as f64;
                add(
                    &mut weight,
                    &edge.node.name,
                    edge.node.color.as_deref(),
                    part,
                );
            }
        } else if let Some(lang) = &rc.repository.primary_language {
            add(&mut weight, &lang.name, lang.color.as_deref(), commits);
        }
    }
    let total: f64 = weight.values().map(|(w, _)| w).sum();
    if total <= 0.0 {
        return Vec::new();
    }
    let mut list: Vec<Language> = weight
        .into_iter()
        .map(|(name, (w, color))| Language {
            name,
            color,
            share: w / total * 100.0,
        })
        .collect();
    list.sort_by(|a, b| b.share.total_cmp(&a.share).then(a.name.cmp(&b.name)));
    list.truncate(TOP_LANGUAGES);
    for lang in &mut list {
        lang.share = (lang.share * 10.0).round() / 10.0;
    }
    list
}

fn add(map: &mut HashMap<String, (f64, String)>, name: &str, color: Option<&str>, w: f64) {
    let entry = map
        .entry(name.to_string())
        .or_insert_with(|| (0.0, color.unwrap_or(FALLBACK_COLOR).to_string()));
    entry.0 += w;
}

/// Private repository names never leave the server.
fn top_repos(user: &RawUser) -> Vec<Repo> {
    let mut repos: Vec<Repo> = user
        .contributions
        .commit_contributions_by_repository
        .iter()
        .map(|rc| {
            let r = &rc.repository;
            let lang = r.primary_language.as_ref();
            Repo {
                name: if r.is_private {
                    "Private repository".into()
                } else {
                    r.name_with_owner.clone()
                },
                commits: rc.contributions.total_count,
                stars: if r.is_private { 0 } else { r.stargazer_count },
                language: lang.map(|l| l.name.clone()),
                color: lang
                    .and_then(|l| l.color.clone())
                    .unwrap_or_else(|| FALLBACK_COLOR.into()),
                private: r.is_private,
            }
        })
        .collect();
    repos.sort_by(|a, b| b.commits.cmp(&a.commits).then(a.name.cmp(&b.name)));
    repos.truncate(TOP_REPOS);
    repos
}

fn persona(
    totals: &Totals,
    weekdays: &[u64; 7],
    active_days: u32,
    streak: &Streak,
    busiest: Option<&Day>,
) -> Persona {
    let all: u64 = weekdays.iter().sum();
    let weekend = weekdays[0] + weekdays[6];
    let p = |id, title, line| Persona { id, title, line };
    if all == 0 {
        return p("dormant", "Quiet year", "A quiet year. Next year is yours.");
    }
    if active_days >= 250 {
        return p("steady", "Steady", "You showed up almost every day.");
    }
    if totals.reviews >= 20 && totals.reviews > totals.pull_requests {
        return p("gravity", "Reviewer", "You reviewed more than you opened.");
    }
    if weekend * 100 / all >= 35 {
        return p(
            "comet",
            "Weekend builder",
            "You did your best work when the week went quiet.",
        );
    }
    if streak.days >= 30 {
        return p(
            "longburn",
            "Long streak",
            "Once you started, you kept going for weeks.",
        );
    }
    if busiest.is_some_and(|d| d.count * 10 >= all && all >= 50) {
        return p("supernova", "Big day", "One day outweighed the rest.");
    }
    p(
        "explorer",
        "Explorer",
        "You moved between projects and kept finding new ground.",
    )
}

/// A deterministic sample, so the site can be shown without a GitHub token.
pub fn demo(year: i32) -> Recap {
    let mut seed: u64 = 0x9e37_79b9_7f4a_7c15;
    let mut rand = move || {
        seed ^= seed << 13;
        seed ^= seed >> 7;
        seed ^= seed << 17;
        seed
    };
    let leap = (year % 4 == 0 && year % 100 != 0) || year % 400 == 0;
    let month_len = [
        31,
        if leap { 29 } else { 28 },
        31,
        30,
        31,
        30,
        31,
        31,
        30,
        31,
        30,
        31,
    ];
    // Zeller-style weekday for Jan 1 (0 = Sunday).
    let y = year - 1;
    let mut weekday = ((1 + 5 * (y % 4) + 4 * (y % 100) + 6 * (y % 400)) % 7) as u8;
    let mut calendar = Vec::new();
    for (m, len) in month_len.iter().enumerate() {
        for d in 1..=*len {
            let weekend = weekday == 0 || weekday == 6;
            let r = rand() % 100;
            let count = if r < if weekend { 55 } else { 18 } {
                0
            } else {
                rand() % if weekend { 6 } else { 14 } + 1
            };
            calendar.push(Day {
                date: format!("{year}-{:02}-{d:02}", m + 1),
                count,
                weekday,
            });
            weekday = (weekday + 1) % 7;
        }
    }
    let total: u64 = calendar.iter().map(|d| d.count).sum();
    let totals = Totals {
        contributions: total,
        commits: total * 7 / 10,
        pull_requests: total / 12,
        issues: total / 30,
        reviews: total / 9,
        private_contributions: 0,
        repositories: 14,
        stars_given: 48,
        followers: 312,
    };
    let lang = |name: &str, color: &str, share| Language {
        name: name.into(),
        color: color.into(),
        share,
    };
    let languages = vec![
        lang("Rust", "#dea584", 38.4),
        lang("TypeScript", "#3178c6", 27.1),
        lang("Python", "#3572A5", 12.6),
        lang("CSS", "#663399", 9.8),
        lang("Shell", "#89e051", 7.2),
        lang("Go", "#00ADD8", 4.9),
    ];
    let repo = |name: &str, commits, stars, language: &str, color: &str| Repo {
        name: name.into(),
        commits,
        stars,
        language: Some(language.into()),
        color: color.into(),
        private: false,
    };
    let top_repos = vec![
        repo("orbit-labs/engine", 412, 2840, "Rust", "#dea584"),
        repo("orbit-labs/web", 288, 920, "TypeScript", "#3178c6"),
        repo("you/dotfiles", 131, 44, "Shell", "#89e051"),
        repo("orbit-labs/notebooks", 97, 310, "Python", "#3572A5"),
        repo("you/site", 64, 12, "CSS", "#663399"),
    ];
    from_parts(
        "sample-person-example".into(),
        Some("Sample Developer".into()),
        String::new(),
        year,
        totals,
        calendar,
        languages,
        top_repos,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn day(date: &str, count: u64, weekday: u8) -> Day {
        Day {
            date: date.into(),
            count,
            weekday,
        }
    }

    #[test]
    fn streak_is_longest_run_of_active_days() {
        let cal = vec![
            day("2026-01-01", 1, 4),
            day("2026-01-02", 2, 5),
            day("2026-01-03", 0, 6),
            day("2026-01-04", 3, 0),
            day("2026-01-05", 1, 1),
            day("2026-01-06", 5, 2),
        ];
        let s = longest_streak(&cal);
        assert_eq!(s.days, 3);
        assert_eq!(s.start.as_deref(), Some("2026-01-04"));
        assert_eq!(s.end.as_deref(), Some("2026-01-06"));
    }

    #[test]
    fn demo_is_a_full_year_with_a_persona() {
        let r = demo(2024);
        assert_eq!(r.calendar.len(), 366);
        assert_eq!(r.calendar[0].weekday, 1, "1 Jan 2024 was a Monday");
        assert_eq!(r.months.iter().sum::<u64>(), r.totals.contributions);
        assert!(r.busiest_day.is_some());
    }

    #[test]
    fn empty_year_is_dormant() {
        let totals = Totals {
            contributions: 0,
            commits: 0,
            pull_requests: 0,
            issues: 0,
            reviews: 0,
            private_contributions: 0,
            repositories: 0,
            stars_given: 0,
            followers: 0,
        };
        let r = from_parts(
            "x".into(),
            None,
            String::new(),
            2026,
            totals,
            vec![day("2026-01-01", 0, 4)],
            vec![],
            vec![],
        );
        assert_eq!(r.persona.id, "dormant");
        assert_eq!(r.persona.title, "Quiet year");
        assert!(r.busiest_day.is_none());
        assert_eq!(r.longest_streak.days, 0);
    }
}
