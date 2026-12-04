# Design

The design record for Orbyn Recap. Build to this; change it only in its own pull request.

## Direction: your year, made of days

The site draws a person's year as one cell per day, on one canvas. The same cells re-form for every scene: a waveform, the calendar, bars stacked from days, a lit streak, a language waffle, repository bars and a ring. That move is the product's one memorable idea. Everything else stays quiet so it can carry the story.

Checked against the swap test: rename the product and the main visual still only works for this data.

## Foundations

- **Tokens:** the Orbyn house style, `web/src/tokens.css`, copied unchanged from `skills/orbyn-ui-design/references/house-style/tokens.css`. Refer to `--th-*` and `--st-*` by name. Never hard-code a colour, except data colours from GitHub.
- **Themes:** Light, Dark (pure black) and Dim (`#101010`, lime). Set `data-theme` on `<html>`. The first visit follows `prefers-color-scheme` (Light or Dark). A three-way switch in the header (Light, Dark, Dim) remembers the choice in `localStorage`, with try/catch.
- **Colour:** ink is monochrome, from `--th-text-*` and `--th-on-*`. Colour comes only from content: language and repository colours. Each theme has one highlight, `--hl`, used for the busiest group or day and the launch button:
  - Light `oklch(62.3% 0.214 259.815)`
  - Dark `oklch(70.5% 0.213 47.604)`
  - Dim `hsl(82 64% 72%)`
- **Cells:** `--cell-ink` is the theme's `--th-text-heading`. Empty days draw at `--cell-ghost-alpha` (Light 0.07, Dark 0.10, Dim 0.10). Four ink levels by quartile of active days: 0.30, 0.52, 0.76, 1.
- **Type:** Geist 400 and 500 only; JetBrains Mono 400 for numbers in axes and tags. Headings are 500, never bold. Set `font-synthesis: none`.
  - Display (name, persona): clamp(40px, 7vw, 84px), line height 1, letter spacing -0.035em
  - Headline: clamp(28px, 4.6vw, 52px), line height 1.05, letter spacing -0.03em
  - Figure (big numbers): clamp(64px, 14vw, 160px), weight 500, tabular numerals, letter spacing -0.05em
  - Lede: 18px, `--th-text-body`
  - Caption: 14px, `--th-text-muted`
  - Eyebrow: 13px, sentence case, `--th-text-muted`. Not uppercase, not tracked.
- **Surfaces:** the page is `--th-bg-page`. No cards in scenes; the type sits on the page. The summary poster is the only surface: `--th-card-bg`, radius 24px, no border, no shadow.
- **Controls:** house buttons. Primary: `--th-btn-bg` and `--th-btn-text`, 40px tall, radius 12px. Launch is the one accent button, filled `--hl`. Ghost buttons use `--th-btn-ghost-*`. Inputs are 44px tall, `--th-input-*`, radius 12px. Icon buttons are 36px. Focus is a 2px ring offset 2px.
- **Banned:** gradients on text or surfaces, `backdrop-filter`, glows and coloured shadows, starfields and particles, orbit art, uppercase tracked labels, emoji, exclamation marks.

## Layout

One centred column, max 960px wide, 16px side gutters on phones. Each scene is a full-viewport stack: eyebrow, then headline or figure, then the field slot, then a caption. The field slot is a plain element; the canvas reads its rectangle. Nothing scrolls inside a scene. At 375px wide, every scene fits 375×740 with no overlap.

## Screens

- **Landing:** header has the wordmark "Orbyn Recap" (Geist 500) and the theme switch. The headline reads "Your year on GitHub, one day at a time." Below it, a field slot holds the sample year's calendar with an idle shimmer, a band of light sweeping across every 4.2s. Then the form: `@` prefix, username input, year select (this year and the five before) and Launch. Under the form, "Or watch a sample." The footer reads "Public GitHub data only. Nothing is stored." plus the GitHub link.
- **Loading:** the cells line up in one row at mid-screen, with a scan shimmer. The line reads "Reading 2026 for @login".
- **Errors:** back on the landing page with the name kept, with a message under the form:
  - Not found: "We couldn't find that GitHub user."
  - Rate limited: "GitHub is asking us to slow down. Try again in a few minutes."
  - No token: "This server can't reach GitHub right now. Try the sample."
  - Invalid name: "Use a GitHub username: letters, numbers and single hyphens."
  - Network: "We couldn't reach the server. Check your connection."

  Use `--st-danger-fg` text with an icon. No shake.
- **Story chrome:** segmented progress (2px, `--th-on-12`, fill `--th-text-title`), a pause or play icon button and a close button. On phones, a hint row hides. Tap the right 70% to go forward, the left 30% to go back. Hold to pause. Keys: ← → Space Escape.

## Scenes and field layouts

| # | Scene | Words | Field |
| --- | --- | --- | --- |
| 1 | Hello | Eyebrow "Orbyn Recap"; display name; lede "@login · 2026 on GitHub"; caption "Every mark below is one day of your year." | Waveform: one bar per day, height √(count/max) |
| 2 | Total | Figure (odometer) of contributions; lede "contributions in 2026"; caption "N active days · N commits" | Calendar, 53×7, ink by quartile |
| 3 | Weekdays | Eyebrow "By weekday"; "Sundays were your busiest day."; mono axis Sun to Sat, busiest in `--th-text-title` | Seven bars, each stacked from its days; busiest bar `--hl` |
| 4 | Months | Eyebrow "By month"; "November was your busiest month."; axis J to D | Twelve stacked bars; busiest `--hl` |
| 5 | Streak | Eyebrow "Longest streak"; figure of days; lede with dates; key with ink and `--hl` swatches | Calendar: streak days ink 1, busiest day `--hl` at 1.7× on top, the rest ghost |
| 6 | Languages | Eyebrow "Languages"; "Mostly TypeScript."; legend of swatch, name and share | Waffle: days regroup into language blocks, largest remainder |
| 7 | Together | Eyebrow "With others"; "The work you shared."; three stats (pull requests, reviews, issues) in a row; caption with stars, repos, followers | Waveform at the bottom, alpha 0.45 |
| 8 | Repositories | Eyebrow "Repositories"; "Where your commits went."; five rows: name and meta, bar slot, commit count | Each row's bar is a run of day cells in the repo's colour, length by commits; spare cells fade |
| 9 | Persona | Centre: eyebrow "2026 in one word", display title, lede line | Ring: January at the top, clockwise, cells lift outward by level |
| 10 | Summary | Poster: wordmark and year, name, persona, six stats, mini calendar slot. Actions: Save image, Copy link, Watch again, Try another name | Calendar inside the poster slot |

Persona titles (server copy) are plain. Each title has its line:

| Persona | Line |
| --- | --- |
| Steady | You showed up almost every day. |
| Reviewer | You reviewed more than you opened. |
| Weekend builder | You did your best work when the week went quiet. |
| Long streak | Once you started, you kept going for weeks. |
| Big day | One day outweighed the rest. |
| Explorer | You moved between projects and kept finding new ground. |
| Quiet year | A quiet year. Next year is yours. |

The poster PNG is 1080×1350. It uses the current theme's page and ink, Geist, the calendar in cells, and a language bar of flat segments. No stars, no gradients.

## Motion

Motion tokens live in one place (`web/src/anim.ts`):

- **Field spring:** stiffness 140, damping 22, integrated per cell from its presented value. A retarget mid-flight continues from where the cell is.
- **Wave:** each cell starts after `rank × spread`. Rank is day order by default, and spread is 520ms. Hello uses 900ms, Languages 700ms and Persona 1100ms.
- **Colour:** cells cross-fade their colour and tone alpha over about 330ms once they start.
- **Text:** rise 10px and fade in over 420ms, `cubic-bezier(.16,1,.3,1)`. The display title rises 18px. Stagger is 60 to 120ms. No letter-by-letter animation.
- **Figures:** an odometer rolls each digit column, 1200 to 1500ms, with a soft spring. Small stats count up over 900 to 1100ms.
- **Scene exit:** the old text fades out over 200ms with no movement. The field carries the transition.
- **Idle shimmer:** only on the landing page and the loader.
- **Reduced motion:** cells snap to their targets, text fades over 150ms, no shimmer, and the story waits for input.
- **Performance:** one canvas, drawn only while something moves. Hold 60fps with 366 cells at 2× DPR.
