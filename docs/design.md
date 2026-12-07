# Design

The design record for Orbyn Recap. Build to this; change it only in its own pull request. See [orbyn-designs](https://github.com/orbyn-dev/orbyn-designs) for the open-source design library and [orbyn-doc](https://github.com/orbyn-dev/orbyn-doc) for product-line setup and architecture.

## Direction: your year, made of days

The site draws a person's year as one cell per day, on one canvas. The same cells re-form for every scene: twelve month grids, the calendar, bars stacked from days, a lit streak, a language waffle, repository bars, and every day sorted. Cells stay squares on a grid. They never become thin spectrum lines. That move is the product's one memorable idea. Everything else stays quiet so it can carry the story.

Checked against the swap test: rename the product and the main visual still only works for this data.

## Foundations

- **Tokens:** the Orbyn house style, `web/src/styles/tokens.css`, copied unchanged from `skills/orbyn-ui-design/references/house-style/tokens.css` in `orbyn-engineering`. Refer to `--th-*` and `--st-*` by name. Never hard-code a colour, except data colours from GitHub.
- **Themes:** Light, Dark (pure black) and Dim (`#101010`, lime). Set `data-theme` on `<html>`. The first visit follows `prefers-color-scheme` (Light or Dark). The theme button (see Theme switch) remembers the choice in `localStorage`, with try/catch.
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
- **Banned:** spectrum and audio-visualizer forms (waveforms, thin vertical lines per day, radial bars, rings of ticks), gradients on text or surfaces, `backdrop-filter`, glows and coloured shadows, starfields and particles, orbit art, uppercase tracked labels, emoji, exclamation marks.

## Control rulings

- **Launch** is 44px tall when it sits beside the 44px input. Other buttons stay 40px.
- **Launch is disabled while the username is empty:** `disabled` attribute, `--th-text-hint` text, no hover state. The same applies to Compare while either name is empty.
- **Accent fill:** hover is opacity 0.88 and pressed is 0.72. No colour shift.
- **Focus ring:** 2px in the title ink colour (`--th-text-title`), offset 2px, on every control.
- **No-token error:** shows its message. There is no fallback action.
- **No sample:** the product has no sample or demo year. There is no `/sample` route, no "Watch a sample", no Sample nav link, no "Sample data" tag and no `/api/demo`. Every story is a real GitHub user.

## Layout

One centred column, max 960px wide, 16px side gutters on phones. Each scene is a full-viewport stack: eyebrow, then headline or figure, then the field slot, then a caption. The field slot is a plain element; the canvas reads its rectangle. Nothing scrolls inside a scene. At 375px wide, every scene fits 375×740 with no overlap.

**Any screen:** every scene fits every window from 320×568 up to 2560×1440, phones on their side included. Type sizes and fixed rooms (headline, figures, stat numbers, row bars, slot minimums, gaps) are multiplied by a scene variable `--k`. A scene is laid out at `--k: 1`. While it overflows the stage, or leaves a field slot less than min(72px, 16% of the stage), `--k` steps down by 0.1 to a floor of 0.6, and the slots are fitted again at each step. The studio pages scroll the document and are left alone. Month grids drop their month names when a month is narrower than its name (30px) and give those rows to the squares. Short screens (height 500px or less) get a 44px nav bar, and the compare scorecard there sits in two columns of three. Stat numbers never pass 10vw, so a figure like "4,344" stays inside a third of a phone.

## Screens

- **Landing:** header has the wordmark "Orbyn Recap" (Geist 500) and the theme switch. The headline reads "Your year on GitHub, one day at a time." Below it, a field slot holds this year's empty calendar: every day a ghost cell, with the idle shimmer, a band of light sweeping across every 4.2s. Then the form: `@` prefix, username input, year select (this year and the five before) and Launch. Under the form, the quiet link "Compare two people". The footer reads "Public GitHub data only. No cookies." plus the GitHub link.
  - **Phones:** the page never scrolls or overlaps. The headline is `clamp(40px, 12vw, 56px)`. The calendar is two stacked half-years sized to the room the headline, form and footer leave (fit, not fill), so it shrinks on short screens instead of pushing the form down. The empty error line takes no room until there is an error. The footer keeps to one line and drops its GitHub link, which is already in the nav bar.
- **Loading:** the cells line up in one row at mid-screen, with a scan shimmer. The line reads "Reading 2026 for @login".
- **Errors:** back on the landing page with the name kept, with a message under the form:
  - Not found: "We couldn't find that GitHub user."
  - Rate limited: "GitHub is asking us to slow down. Try again in a few minutes."
  - No token: "This server can't reach GitHub right now. Try again later."
  - Invalid name: "Use a GitHub username: letters, numbers and single hyphens."
  - Network: "We couldn't reach the server. Check your connection."

  Use `--st-danger-fg` text with an icon. No shake.
- **Story chrome:** segmented progress (2px, `--th-on-12`, fill `--th-text-title`), a pause or play icon button and a close button. On phones, a hint row hides. Tap the right 70% to go forward, the left 30% to go back. Hold to pause. Keys: ← → Space Escape, whatever has focus, except inside a text field, select or slider. A pointer click on a chrome button doesn't leave keyboard focus on it (it blurs on pointer up; keyboard focus stays visible). Space on a focused pause button toggles pause once, never twice.

## Scenes and field layouts

| # | Scene | Words | Field |
| --- | --- | --- | --- |
| 1 | Hello | Display name; lede "@login · 2026 on GitHub"; caption "Every square is one day of your year." | Twelve month grids, like a wall calendar, in a 6×2 grid (3×4 on phones). Each month is a 7-column grid of its days, shaded by level. Cells assemble month by month. |
| 2 | Total | Figure (odometer) of contributions; lede "contributions in 2026"; caption "N active days · N commits" | Calendar, 53×7, ink by quartile |
| 3 | Weekdays | Eyebrow "By weekday"; "Sundays were your busiest day."; mono axis Sun to Sat, busiest in `--th-text-title` | Seven bars, each stacked from its days; busiest bar `--hl` |
| 4 | Months | Eyebrow "By month"; "November was your busiest month."; axis J to D | Twelve stacked bars; busiest `--hl` |
| 5 | Streak | Eyebrow "Longest streak"; figure of days; lede with dates; key with ink and `--hl` swatches | Calendar: streak days ink 1, busiest day `--hl` at 1.7× on top, the rest ghost |
| 6 | Languages | Eyebrow "Languages"; "Mostly TypeScript." | Labelled rows: swatch and name, a run of cells in the language colour (one cell per 5%, at least 1), then the share in mono, 16px after the longest run, in one column aligned for every row. Never pushed to the far right edge. Top 5 plus Other. See Labels. |
| 7 | Together | Eyebrow "With others"; "The work you shared."; three stats (pull requests, reviews, issues) in a row; caption with stars, repos, followers | Three square unit grids, one under each stat, sized by count on one shared unit. The caption names the unit ("Each square is 10 pull requests"). Spare cells fade. |
| 8 | Repositories | Eyebrow "Repositories"; "Where your commits went."; five rows: name and meta, bar slot, commit count | Each row's bar is a run of day cells in the repo's colour, length by commits; spare cells fade |
| 9 | Persona | Left: eyebrow "2026 in one word", display title, lede line | Right: every day of the year sorted from busiest to quietest, in one square grid, read left to right and top to bottom. The busiest day is `--hl`, and the empty days end the grid as ghosts. Caption: "Your 365 days, busiest first." On phones it stacks under the words. |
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

## Clean

Every scene holds at most four things: an eyebrow, one statement (a headline or a figure), the field, and one caption. Labels sit on the data, not in a separate legend. There are no boxes, borders or dividers inside scenes; space does the separating. A scene uses at most two text sizes besides its figure. If a scene needs more words, it is two scenes.

## Composition

One centred stage, max 1120px wide, side gutters clamp(16px, 5vw, 64px). The progress bar and every scene line up with it. Inside a scene, top to bottom: the words, then the field slot filling the remaining height (at least 55% of the viewport on desktop), then the caption directly under the field.

**3D view (comparison scene and Depth template):** the projected year (its on-screen bounding box, bars included) is centred in the space below the words, and scaled so its longer side fills 90% of that space.

**Fit, not fill:** a field is drawn at its natural size, with the cell size its grid needs to fit the width and the height left over, capped at 28px on desktop and 14px on phones. It is not stretched to fill the slot. Then the words and the drawn field are centred together as one block in the space under the chrome:
- The gap between the words and the field is 40px on desktop and 24px on phones.
- No empty band taller than 64px may sit inside the block.
- The block never starts higher than 24px below the chrome.

Only the 2D contribution calendars, and fields built the same way as dense grids of day cells, get a clear area. That means the landing calendar, the loader row, the Hello month grids, Total, Streak, the poster calendar, the Persona grid (every day sorted busiest first) and the Hello portrait, plus their compare equivalents. Behind each of them, the ambient grid isn't drawn inside the calendar's box (its cells plus its month or date labels), inflated by one ambient pitch. Every other field (language rows, weekday and month bars, unit grids, repository runs and every 3D view) gets no clear area: the ambient grid continues behind it at rest alpha, like it does behind text.

Type sizes:

- Headline: clamp(36px, 5.5vw, 72px)
- Figure: clamp(96px, 18vw, 220px)
- Display: clamp(56px, 9vw, 120px)
- Eyebrow: 15px

Story chrome is the progress bar, then on the right the theme button, pause and close.

Annotations come from the layout geometry and are placed at real cell coordinates, recomputed on resize:

- Axis labels sit under bar centres, and the busiest bar shows its total above it.
- The streak shows its start and end dates under its first and last cells.
- The busiest day gets a callout with a 1px leader line.
- Repository counts sit at the end of each bar.

## The year in depth (3D)

**Not in the story.** The single-person story has no "Your year in depth." scene. The 3D view stays only in the Depth share template and the comparison's In depth scene. In those, the calendar tilts into an isometric view, and every day rises into a column whose height follows √(count / max). The busiest day is `--hl`; every other column is ink. The field draws it on the same 2D canvas: three shaded faces per column (top at full tone, the two sides at 0.72 and 0.5), drawn back to front. No WebGL and no new dependency.

It is a working surface, not decoration:

- Drag horizontally to turn it, from yaw -60° to 60°, and vertically to tilt it, from pitch 25° to 65°. With the scene focused, the arrow keys do the same.
- Hovering or tapping a column shows "Mon, Nov 25 · 1,060".
- Interacting pauses the story's auto-advance until the person moves on.
- On release, it springs to the nearest of yaw -30°, 0° and 30°.
- It never rotates on its own.
- With reduced motion, the view tilts without animating, and drag and hover still work.

Default view: yaw -30°, pitch 45°, with the slot fitting the whole year.

## Final pages

- **Summary:** the last story scene: the share studio (see Final page: layout).
- **Card page:** `/{login}/card?year=` shows the poster on its own, without the story, so a shared link opens straight on it. It has the same actions, and "Watch the story" replaces Watch again. The poster PNG and the card use the same layout.

## Comparison

Compare two people's years for the same year.

- **Entry points:** "Compare with someone" on the final pages opens a second username field. On the landing page, "Compare two people" adds one.
- **Route:** `/compare/{a}/{b}?year=`. Both recaps load in parallel. An error names the login that failed and keeps both names in the form.
- **Colour:** person A is ink and person B is `--hl` in every compare scene, chart and label. The names are always shown next to their colour.
- **Field:** the compare field holds two years of cells (2 × 366), on its own field instance.
- **Copy:** neutral. "More contributions: @a", never winner or loser language.

Scenes:

| # | Scene | Words | Field |
| --- | --- | --- | --- |
| 1 | Face-off | Both names, with "2026 on GitHub" | Two sets of twelve month grids side by side, A in ink and B in `--hl` (stacked on phones) |
| 2 | Totals | Two figures side by side | Two calendars stacked, A over B, on one scale |
| 3 | In depth | "Side by side, day by day." | Two 3D years side by side on one shared height scale. The same drag turns both. |
| 4 | Rhythm | "When you each work." | Paired weekday bars, A then B, per day |
| 5 | Languages | Shared languages named in the headline, for example "You both write TypeScript." | Two waffles. Shared languages are in full colour; one person's own languages are at 0.4 alpha. |
| 6 | Scorecard | Rows: contributions, active days, longest streak, pull requests, reviews, stars given. Each row has a bar extending to each side and "More: @a" in the caption. | Row bars built from cells |
| 7 | Final | A compare poster (both names, the scorecard and both mini calendars), plus Save image, Copy link, Swap, Compare others and Back to @a. | Calendars inside the poster |

The compare poster PNG is 1080×1350, in the same style as the single poster.

## Profile picture

- **Source:** the avatar loads through our server: `GET /api/avatar/{login}?s=<px>`, where s is 32 to 512 and defaults to 256. The server fetches it from GitHub, caches it for 24 hours, sends `Cache-Control: public, max-age=86400`, and serves it same-origin, so the canvas can read its pixels and the viewer's IP never reaches GitHub. An unknown login returns 404.
- **Fallback:** if there is no avatar, show a monogram: the first letter of the name in Geist 500, `--th-text-title` on `--th-sf-05`.
- **Shape:** always a circle, with no border or shadow.
- **Where it shows:**
  - Hello, 88px desktop / 64px phone, left of the display name
  - the loader, 40px
  - the summary poster header, 56px
  - the card page
  - the compare face-off, both people, 64px, next to their colour square
  - the compare poster
  - every PNG template

## Portrait from days (Hello)

Hello opens with the person's face drawn in day-cells. Sample the avatar to a 19×19 grid (361 cells; any spare days start as ghosts), map luminance to the four ink levels, and draw it as a square portrait in the field slot. After 900ms, the cells leave in day order to form the twelve month grids, taking their real levels as they land. The DOM avatar fades in beside the name as the portrait dissolves.

- **Monogram fallback:** the letter is rasterised to the same grid.
- **Reduced motion:** skip the portrait.

## Theme switch

One 36px icon button cycles Light → Dark → Dim. Its icon shows the current theme (sun, moon or half-disc), with `aria-label="Theme: Dark"`. It sits at the right of the landing header, and in the story and compare chrome as the first of the right-hand icons, before pause and close. Final pages and the card page use the same button in the same place. There is no segmented switch anywhere.

## Final page: layout

The final slide is a share studio, not a poster with buttons hanging under it.

- **Desktop (≥ 960px):** two columns on the stage. On the left is the poster preview, at the exact aspect of the chosen format, scaled to fit the height. On the right is a 320px panel, top to bottom:
  1. "Template": a grid of six template thumbnails, 3 by 2, each drawn live from the person's data, with the selected one ringed in `--th-text-title`.
  2. "Format": chips for Post, Story, Square and Wide.
  3. "Share": the primary button **Share…**, then Save image, Copy image and Copy link as secondary buttons.
  4. "Post to": icon-and-label buttons for X, LinkedIn, Bluesky and Threads.
  5. At the bottom, quiet text links: Compare with someone · Watch again · Try another name.
- **Phone:** the poster on top at full width, then the template thumbnails as a horizontal scroller, then the format chips, then the post-to row. A sticky bottom bar holds **Share…** and Save image, and the text links sit at the end of the page.
- **Alignment:** nothing floats. Every control lines up with the panel's left edge, and the panel's top lines up with the poster's top.

## Templates and formats

Six templates. Each one uses the current theme's tokens and includes the avatar:

- **Calendar:** name, persona, six stats, the year calendar and the language bar.
- **On the poster (every template):** the person picks up to six stats from a fixed list (contributions, change on last year, streak, top language, peak month, best day, pull requests, reviews, issues, commits, active days, repositories, stars on their own repos, stars on repos they work on, stars given). The defaults put "vs last year" in Best day's place when there is a year to compare with. Up to three milestone badges sit under the stats as outlined pills; a layout leaves them out where they would push past its margin. The card link carries a changed pick as `s=` and badges off as `b=0`.
- **Depth:** the 3D year as a still at the default view, plus the name, the persona and three stats.
- **Sorted:** the busiest-first grid, with the persona as the headline and the busiest day called out.
- **Portrait:** the avatar made of day-cells, large, plus the name and contributions.
- **Languages:** the language waffle, with the top language as the headline and the shares labelled.
- **Rhythm:** weekday and month bars side by side, with the busiest day and month as the headline.

Formats:

| Format | Size | For |
| --- | --- | --- |
| Post | 1080×1350 | Instagram and LinkedIn feeds |
| Story | 1080×1920 | Instagram, TikTok and Facebook stories |
| Square | 1080×1080 | X and general use |
| Wide | 1200×630 | link-style posts on X, LinkedIn and Bluesky |

Each template lays itself out for all four formats, restacking rather than scaling. The choice drives the preview, every share action and the card page (`?t=<template>&f=<format>`), and it is remembered for the session.

## Sharing

- **Share…:** uses the Web Share API with the PNG file, the text and the card URL where `navigator.canShare({ files })` is true. Elsewhere it is hidden, and Save image becomes the primary button.
- **Save image:** downloads `orbyn-recap-<login>-<year>-<template>-<format>.png`.
- **Copy image:** writes the PNG with `navigator.clipboard.write`. It is hidden where that isn't supported.
- **Copy link:** copies the card URL with the template and format in it.
- **Post to:** each opens the network's own compose page in a new tab, prefilled with the text and the card URL. Nothing is posted for the person; they post it themselves.
  - X: `https://x.com/intent/post?text=&url=`
  - LinkedIn: `https://www.linkedin.com/sharing/share-offsite/?url=`
  - Bluesky: `https://bsky.app/intent/compose?text=`
  - Threads: `https://www.threads.net/intent/post?text=`
- **Text:** "My 2026 on GitHub: 19,974 contributions, a 46-day streak, mostly TypeScript." It is built from the data in plain words, with no hashtags or emoji.
- **Feedback:** every action confirms inline in `--th-text-muted` beside the button ("Copied", "Saved"). No toasts.
- **Compare:** the compare final page uses the same studio with the compare poster in each format. Its templates are Scorecard and Side by side.
- **Planned:** link previews with the image (server-rendered Open Graph images). Not built yet, and never claimed as available.

## More motion

All of these use the existing tokens:

- **Total:** the calendar lights in day order, in step with the odometer, so the count and the cells finish together.
- **Streak:** the busiest day sends a one-time "ping", a 1px `--hl` square outline growing 1 to 3 times its size while fading over 700ms. Then it stays still.
- **Languages:** cells leave in a seeded shuffle rather than day order, so the regrouping reads as sorting.
- **Persona:** the sorted grid fills busiest first.
- **Summary:** the poster's calendar cells fly in from the field's last positions; the field hands them over.
- **Template and format switch:** the preview cross-fades in 300ms, and the frame animates to the new aspect with the field spring, with no layout jump.
- **Reduced motion:** none of the above; cells snap into place.

## Motion

Motion tokens live in one place (`web/src/ui/anim.ts`):

- **Field spring:** stiffness 140, damping 22, integrated per cell from its presented value. A retarget mid-flight continues from where the cell is.
- **Wave:** each cell starts after `rank × spread`. Rank is day order by default, and spread is 520ms. Hello uses 900ms, Languages 700ms and Persona 1100ms.
- **Colour:** cells cross-fade their colour and tone alpha over about 330ms once they start.
- **Text:** rise 10px and fade in over 420ms, `cubic-bezier(.16,1,.3,1)`. The display title rises 18px. Stagger is 60 to 120ms. No letter-by-letter animation.
- **Figures:** an odometer rolls each digit column, 1200 to 1500ms, with a soft spring. Small stats count up over 900 to 1100ms.
- **Scene exit:** the old text fades out over 200ms with no movement. The field carries the transition.
- **Idle shimmer and loader scan:** only on the landing page and the loader. One linear sweep every 4200ms. The band is 7 columns of flat alpha steps, 0.16, 0.28, 0.42, 0.56, 0.42, 0.28, 0.16, moving one column at a time, with no gradient. The loader scan reveals each cell's level as the band's centre passes, with a 330ms cross-fade, and fades back to ghost over the last 330ms of the loop.
- **Spring mass:** 1.
- **Story dwell:** each scene fills its segment linearly over 6000ms, or 8000ms when its text runs to two lines or more on a phone. Press and hold pauses the fill, and the segment dims to 40%. Tap the right 70% to go forward, the left 30% to go back.
- **Weekdays:** the old columns lower first, then the cells regroup.
- **Error:** a 150ms linear opacity fade. No shake, no movement, no colour pulse.
- **Per-transition numbers:** `artifacts/recap-motion.html` in [orbyn-designs](https://github.com/orbyn-dev/orbyn-designs) (`main`) has the numbers table for each transition. It is the source for the timings this section doesn't give, including inventions I1 to I27. Where it conflicts with this document, this document wins. Known differences: Hello starts from the portrait (see Portrait from days), Languages uses labelled rows (see Labels), and the ambient field is added on every page.
- **Reduced motion:** cells snap to their targets, text fades over 150ms, no shimmer, and the story waits for input.
- **Performance:** one canvas, drawn only while something moves. Hold 60fps with 366 cells at 2× DPR.

## Story length

The story has nine scenes plus the Summary, so the progress bar has ten segments: Hello, Total, Weekdays, Months, Streak, Languages, With others, Repositories, Persona, Summary. The comparison keeps its own count.

## Labels

Every colour that means something has its name next to it. No legend-only colour and no colour without a label. Language and repository cells are labelled rows (swatch, name, cells, share). In comparisons, shared rows sit at the top on the same row index. Only a row that just one person has carries a tag, "Only @login". The other person's column shows that row as ghost cells.

## Copy confirmations

Inline, in `--th-text-muted`, for 2.4s: "Link copied", "Image copied", "Image saved". Never a bare "Copied".

## Poster text

All poster text is at least 32px at the 1080px export (about 11px at 375 wide). If the content doesn't fit a format at that size, the template restacks for that format, for example by moving stats to two columns, dropping the language list to the top 3, or shortening the calendar to half-years. It never shrinks below 32px.

## Borders and focus

- **One border:** inputs, selects, ghost buttons, thumbnails and the poster frame use 1px `--th-bd-default`. Hover raises it to `--th-bd-strong`. A control never draws a thicker border.
- **Focus:** a 2px `--th-text-title` outline with a 2px offset (`outline`, not `border` or `box-shadow`), drawn outside the control. No ancestor of a focusable control may clip it: no `overflow: hidden` within 4px of a control. The input wrapper shows focus with `:focus-within` on the wrapper, and the inner input has no ring of its own.
- **Joined controls:** in the landing form, input, year select and Launch are separate controls with an 8px gap. A ring never overlaps its neighbour, and no border bleeds onto the next control.
- **Selected thumbnail:** a 2px `--th-text-title` outline, offset 3px, following the thumbnail's radius (8px). The thumbnail image fills its frame edge to edge, with no grey bands inside. Unselected thumbnails have the 1px border.
- **Radii:** inputs, selects and buttons 12px; chips are pills; thumbnails 8px; the poster preview 16px. A ring's radius is the control's radius plus its offset.

## Ambient field (background motion)

Every page has a quiet background made of days. It is the same idea as the scenes, never particles, stars or gradients.

- **Grid:** one full-viewport canvas behind the content, `position: fixed`, `pointer-events: none`. It is a grid of square cells on a 16px pitch (12px on phones) with 10px cells (8px on phones), radius 24% of the cell. At rest every cell is ghost, at a per-theme alpha: Light 0.05, Dark 0.09, Dim 0.08. Dark and Dim need more, because light ink on a near-black page reads weaker than dark ink on white.
- **Year wave:** every 9s, a diagonal wave crosses the grid from top left to bottom right in 2.4s. Each cell the wave passes takes the ink level of a day of the year being shown (the user's calendar; on the landing page and the error states, a fixed seeded pattern that isn't presented as anyone's data; on compare pages, both people alternating), mapped by column. It rises for 300ms, holds for 600ms and falls for 1600ms. The wave is a diagonal band about 30% of the viewport wide, never the whole screen at once. The peak alpha is 0.12 in Light, 0.16 in Dark and 0.15 in Dim. It is visible, but quieter than the scene's own field. Once per wave, the busiest day flashes `--hl` at 0.35 as a single 3×3 block of cells where the band crosses its column, never a whole column of `--hl` cells.
- **Pointer:** desktop only (`pointer: fine`). Cells within 96px of the pointer lift to the theme's wave peak × 0.8 on the spring (stiffness 140, damping 22) and fall back over 600ms. Touch does nothing.
- **Story:** on each scene change, a ring of cells ripples out once from the centre of the field slot (700ms, peak 0.08). The scene's own field stays in front.
- **Loader:** the wave runs every 2.4s while loading.
- **Field slots:** the ambient grid never draws inside a field slot (the calendar, a scene's field, the poster's calendar) or within one ambient pitch of its edge. The slot's own cells fill that area, so two grids of different sizes never overlap. Since the slot is already full of cells, this leaves no visible gap.
- **Under content:** the grid is continuous, with no cut-outs, boxes or blank rectangles anywhere else. Under text blocks, the calendar slot and controls (plus 12px around them), cells stay at the rest alpha: the wave, the `--hl` flash and the pointer lift skip them. At rest you can't see where content sits. During a wave, the band simply passes behind the content without brightening. Controls (inputs, selects, buttons, chips) have their own opaque fill, so the grid doesn't show through a control. The poster and the panel are surfaces with their own fill. Nothing else gets a fill.
- **Theme:** colours come from `--cell-ink` and `--hl`, re-read on a theme change.
- **Cost:** one canvas, devicePixelRatio capped at 2. Draw only while a wave, ripple or pointer lift is active, and idle otherwise with no requestAnimationFrame loop. Pause on `visibilitychange`. Each frame takes at most 2ms on a mid laptop.
- **Reduced motion:** the static ghost grid only, with no wave, ripple or pointer lift.
- **Where:** landing, loader, story, card and summary pages, the compare pages and the error states.

## Share logos

The Post to buttons use each network's own mark, never a stand-in icon: X (the X logo, not a close cross), LinkedIn ("in"), Bluesky (the butterfly) and Threads (the @-like mark). Take the paths from the Simple Icons set (CC0) at a pinned version. Where a mark is missing there (Simple Icons has dropped some brands, LinkedIn among them), use the brand's official downloadable asset. Vendor each as SVG path data, with its source and version noted in a comment. No runtime dependency. Draw them in one colour, `currentColor`, 16px, which the brands allow for monochrome share buttons. Do not redraw, recolour per brand, or distort them. Each button's label is the network's name.

## Brand

**The Recap mark is a rising streak.** It is a 4×4 grid of contribution days whose ink climbs diagonally, from ghost at the bottom left to full at the top right. The top-right day, the busiest one, is the accent. It reads as "a year of days, building up", the product in one glyph. It uses only squares, no ring, so it is Recap's own and not a member of the ring family.

- **Geometry (512 grid):** 4×4 squares, each 104 wide with a 24 gap and radius 22, so the grid spans 12 to 500 on both axes. A cell's level is `col + (3 − row)`, from 0 to 6, with row 0 at the top. Fill by level:
  - 0 and 1: ghost at alpha 0.14
  - 2: 0.30
  - 3: 0.52
  - 4: 0.76
  - 5: 1
  - 6 (the single top-right cell): the accent
- **Colour:**
  - Ink is `#1a1a1a` on light and `#f4f3ee` on dark.
  - The accent is fixed in the files: `#3b82f6` on light and `#fb923c` on dark, matching the Light and Dark `--hl` hues.
  - In the app, the 24px nav mark draws the accent with the live `--hl` and the ink with `--th-text-heading`, so it follows Dim too.
- **Small sizes:**
  - `symbol-24.svg` and `symbol-16.svg` are hand-set on the pixel grid. At 16px they use a 3×3 grid of 4px cells with a 2px gap and radius 1, levels `col + (2 − row)` from 0 to 4, and the top right is the accent.
  - Levels at 16px: 0 is ghost at 0.18, then 0.45, 0.75, 1, and the accent.
- **Files:** in `web/public/brand/`:
  - `symbol.svg`, `symbol-dark.svg`, `symbol-mono.svg` (`currentColor`, accent `var(--logo-accent, currentColor)`), `symbol-24.svg` and `symbol-16.svg`
  - `favicon.svg`: a 32 tile with radius 7 on `#f4f3ee`, or `#101010` in dark through `prefers-color-scheme`, holding the 3×3 version
  - `apple-touch-icon.png` at 180
  - The Orbyn ring favicon is replaced.
- **Use:**
  - The nav's home link is the mark at 24px, then "Orbyn Recap" (Geist 500, 15px).
  - The story chrome's home link is the mark at 20px, then the wordmark at 14px.
  - Rules: no rotation, no other colours, no outline or shadow. The clear space is one cell. The smallest size is 16px.
- **Motion:** on hover or focus of the home link, the cells light in level order: each cell steps up one level, then back, with a 40ms stagger, 480ms in all, ending with a 1-cell `--hl` pulse at the top right. It also plays once when the page loads. Reduced motion: none.

## Nav bar

Every page except the running story has one floating nav bar.

- **Shape:**
  - A pill, 56px tall, radius 999px.
  - Fill: opaque `--th-card-bg` with a 1px `--th-bd-default` border. No shadow or blur.
  - Sticky at 12px from the top. Max width 1120px, centred, with 16px side gutters.
  - The ambient field stays clear around it.
- **Left:** the Recap mark at 24px, then the wordmark "Orbyn Recap" (Geist 500, 15px). Together they are one link to `/` with `aria-label="Orbyn Recap home"`. Hover shows `--th-on-6` behind the link at radius 999, and focus is the standard ring.
- **Right, in order:**
  - A GitHub icon link to `https://github.com/orbyn-dev/orbyn-recap`.
  - The theme button.
- **Phones:** the same bar: the wordmark, then GitHub and the theme button. No menu.
- **Story:** the bar is replaced by the story chrome. The chrome's left side gets the Recap mark at 20px and the wordmark "Orbyn Recap" (Geist 500, 14px) as a home link, which exits the story (same as close).
- **Card and summary pages:** the bar sits above the studio. The studio panel scrolls under it, with no overlap: content starts below the bar plus 16px.
- **Motion:** the bar fades in with the first text, over 330ms. On scroll down past 80px, the pill tightens to 48px over 200ms. Under reduced motion it doesn't tighten.

## Checking the user

Recap checks that a name belongs to a real GitHub person before it starts. A story never begins for a name that doesn't exist.

- **API:** `GET /api/user/{login}` makes one cheap GraphQL lookup (`repositoryOwner`):
  - A person: 200 `{login, name, created_year}`. `login` is GitHub's canonical casing, and `created_year` is the year the account was created. Cached `public, max-age=3600, s-maxage=86400`.
  - Unknown: 404 `{"error": "We couldn't find that GitHub user.", "code": "user_not_found"}`.
  - An organization: 404 `{"error": "That's an organization. Use a person's username.", "code": "is_organization"}`.
  - Errors are `no-store`. The same login validation and 400 `invalid_login` as recaps apply.
  - `/api/recap/{login}` returns the same two codes for unknown users and organizations.
- **While typing** (landing, compare, and the summary's compare field): once the text is a valid login, wait 400ms after the last keystroke, then check it. Remember each answer in the tab, so a name is never checked twice. Under the field, in one caption line that doesn't move the layout:
  - Checking: "Checking @name" in `--th-text-muted`.
  - Found: the 20px avatar, then the display name and "@login" in GitHub's casing.
  - Not found or organization: the API message, in `--st-danger-fg` with the alert icon.
  - Invalid format: "Use a GitHub username: letters, numbers and single hyphens."
- **Launch and Compare** stay disabled until every name in the form is found. Compare also needs two different people; otherwise it shows "Pick two different people." Pressing Enter while a check is running waits for it. If the check itself fails because of the network or a 5xx, the form doesn't block: it launches, and the story's own error handling takes over.
- **Year select:** once a person is found, the year list runs from this year back to `max(created_year, 2008)`. If the chosen year is before the account existed, it changes to the newest year and the caption says "@name joined GitHub in 2021."
- **Routes:** opening `/{login}` or `/compare/{a}/{b}` directly skips the form. The recap's 404 codes go back to the landing page with the name kept and the matching message.
- **Reduced motion:** the caption swaps without its 150ms fade.

## Searching for people

The username field is a search box too, so you can find someone by name instead of knowing their exact username.

- **API:** `GET /api/search?q=` runs one GraphQL `search(type: USER, first: 8)` and returns people only (organizations are dropped), up to 6: `{results: [{login, name}]}`.
  - `q` is trimmed. It must be 2 to 64 characters, or the answer is 400 `invalid_query`.
  - Cached `public, max-age=300, s-maxage=3600`. Errors are `no-store`. No token: 503.
- **Combobox:** the username input becomes an ARIA combobox (`role="combobox"`, `aria-expanded`, `aria-controls`, `aria-activedescendant`) with a listbox under the field.
  - After 2 or more characters, wait 250ms after the last keystroke, then search. Results are cached per query for the tab, and only the newest request's answer is shown.
  - Each option shows the 20px avatar, the display name (or the login when there's no name) and "@login" in mono.
  - The text matching the query is in `--th-text-title`, and the rest of the line is muted.
  - At most 6 options. With none, one muted row reads "No people match".
- **Keys:**
  - ↓ ↑ move through the options.
  - Enter picks the active option. With no active option, Enter submits the typed name as before.
  - Escape closes the list.
  - Tab closes it and keeps the text.
  - A tap or click picks an option.
- **Picking an option** fills the field with the login. It also counts as a found user, so it skips the "Checking the user" step and uses the same year clamp.
- **Surface:** the list is an opaque popover, `--th-card-bg` over the page with a 1px `--th-bd-default` border and radius 12. Rows are 44px tall, and the active row gets `--th-on-6`. No shadow and no blur. On phones it is full width, with at most 5 rows.
- **Fields:** this applies to every username field: the landing form, both compare fields and the summary's compare field. Picking the same person in both compare fields gives "Pick two different people."
- **Reduced motion:** the list appears without its 150ms fade.

## Guess your year

A way to watch the story as a game: before a scene reveals a fact, you guess it. The scene then plays as usual and shows how close you were. The plain story stays the default.

- **Start:** on the landing page, next to Launch, a quiet second button "Guess first" (same height, ghost style). On phones the year, Launch and Guess first share one row under the name. It goes to `/{login}?guess` (with `&year=` when a past year is picked). Opening that URL directly also starts the game. The final page's "Watch again" keeps the mode it was played in. Compare pages have no game.
- **Rounds:** one question card before each of these scenes, in story order. A round is skipped when its data can't make a fair question.
  1. Total: "How many contributions did you make in {year}?" Slider, log scale from 0 to 50,000, with the number shown live above the thumb in the figure style. Skipped when the total is 0.
  2. Weekdays: "Which day of the week were you busiest?" Seven choices, Sun to Sat.
  3. Months: "Which month was your busiest?" Twelve choices, Jan to Dec, in a 4×3 grid (6×2 on desktop).
  4. Streak: "How many days in a row was your longest streak?" Slider, linear from 0 to the days in the year. Skipped when the streak is 0.
  5. Languages: "What was your top language?" Four choices: the real one, then the person's next languages, filled up from a fixed list (TypeScript, Python, JavaScript, Go, Rust, Java), in a shuffled order seeded by the login, so a replay asks the same question. Skipped when there are no languages.
  6. Repositories: "Which repository got most of your commits?" Up to four of the person's top public repositories, shuffled the same way. Skipped with fewer than two public ones.
- **Card:** the card takes the scene's place: eyebrow "Guess 2 of 6", the question as a headline, the control, then one primary button "Lock it in" (Enter also locks it in). The story is held while a card is up: the progress bar doesn't run, and tap-to-advance and the arrow keys are off, but Escape still exits. A slider has keyboard steps (arrows; Page Up and Page Down move ten times as far). Choices are a radio group with arrow keys. The field's cells give way while a card is up (they draw above the page and would cross its controls); only the ambient grid stays behind the card.
- **Scoring:** 100 points a round.
  - Choices: 100 for the right answer, 0 otherwise. Weekdays and months give 50 for a neighbour (the day or month either side, wrapping round).
  - Sliders: `round(100 × max(0, 1 − |ln(guess + 1) − ln(actual + 1)| / ln 4))`. Within a factor of 4 scores something, and exact scores 100.
- **Reveal:** the scene then plays as usual, with one result line under its caption, in `--th-text-body`: "You guessed 12,000 · 82 points" or "You picked Python · 0 points". On an exact or right answer the points are `--hl`. No confetti, no shake.
- **Final:** the summary shows a score row above the share studio: "Guess score 412 / 600", with each round as a small square that is filled by its points (ink alpha = points / 100). The share text gets " · I scored 412/600 guessing my year" when played. The best score per login and year is kept in localStorage (try/catch; nothing breaks without it) and shown as "Best 455" when the new score is lower.
- **Reduced motion:** the same rounds, with no slider spring or number roll.
- **Code:** the scoring and the question set are pure functions in `web/src/game/guess-score.ts` (no DOM), tested in `tests/guess.test.ts`. The cards and the flow live in `web/src/game/guess.ts`, wired into the story player.
- **Data:** everything comes from the recap already loaded. Nothing new is sent to the server, and guesses are never sent anywhere.

## Search and sharing

The goal is to be found for what people search and quoted correctly by AI answers. Crawlers and people get the same pages.

- **Words people search:** "GitHub Wrapped" with the year first, then "GitHub year in review" and "GitHub recap" (search results and launch listings, December 2026; no keyword-volume data). Titles lead with "GitHub Wrapped {year}"; the home page's year comes from the page function, so it never goes stale. The landing says it once, quietly, above the headline (hidden under 600px of height). The site says it is not made by GitHub.

- **One address:** `SITE_URL` in `lib/seo.ts` is the site's only address. The page function uses it, and Vite writes it into the static pages as `%SITE_URL%`.
- **Indexed:** the home page (served by the page function with this year in its title), `/about`, `/stats`, and each person's year `/{login}` (with `?year=` for a past year). The sitemap lists `/`, `/about` and `/stats`. People's pages are found through links.
- **Not indexed** (`noindex, follow`): comparisons, card pages (canonical to the person's page), unknown paths and people GitHub doesn't know. The last two answer 404 and still show the app. Preview deployments are `noindex, nofollow`, and their robots.txt disallows everything.
- **Head tags:** every page has one title, a description, a canonical, Open Graph and Twitter tags, and `/og.png` (1200×630). The home page carries `WebApplication` JSON-LD (free, no ratings). `/about` carries `FAQPage` JSON-LD whose questions and answers are the page's own headings and paragraphs, word for word.
- **First text:** `#app` holds a plain heading and paragraph in the HTML (for a person, the same facts the story shows), which the app replaces when it starts. Crawlers that run no script still read what the page is.
- **Crawlers:** robots.txt allows all, AI answer crawlers included, and `/llms.txt` summarises the site.
- **Tab title:** follows the page inside the app with the same wording the server writes.
- **Phone keyboard:** while it is up, the page fits the visible part of the window. The landing keeps just the nav and the form, so the field and its suggestions are never under the keyboard. Username fields are search fields, so phones don't offer saved passwords.

## Analytics

Anonymous counts with PostHog (US cloud), so we learn what is used without learning who. Code: `web/src/data/analytics.ts`; the username filter is `web/src/data/analytics-sanitize.ts` (tested in `tests/analytics-sanitize.test.ts`).

- **No key, no PostHog.** `VITE_POSTHOG_KEY` and `VITE_POSTHOG_HOST` (`/ingest`) come from `web/.env.production` (the project token is public); without a key every call is a no-op and builds and tests still pass.
- **Loaded late.** The SDK is a lazy chunk fetched after `load` and an idle moment, so paint and layout are untouched. Events queue until it is there.
- **No storage.** `persistence: 'memory'`: no cookies, no localStorage. `person_profiles: 'identified_only'` and `identify` is never called. Session recording is off. Autocapture masks all text and attributes.
- **No usernames.** A `before_send` rewrites every URL, path, referrer and title on every event (also `$set`, `$set_once`, heatmaps and web vitals): `/octocat` becomes `/:login`, `/octocat/card` `/:login/card`, `/compare/a/b` `/compare/:a/:b`. Of the query only `year`, `guess`, `t` and `f` stay. Titles become `Person`, `Card` or `Compare`. Other sites' referrers shrink to their origin. No event property holds a name or a repository.
- **Proxy.** `vercel.json` rewrites `/ingest/static`, `/ingest/array` and `/ingest` to PostHog's US hosts, so requests go to our own address.
- **Events:** `recap_launched`, `recap_failed`, `scene_viewed`, `story_completed`, `game_finished`, `compare_launched`, `poster_template_selected`, `poster_shared`, plus pageviews, pageleaves, exceptions and web vitals.
- **Experiment** `studio-default-template`: `control` opens the studio on Calendar, `test` on Depth. Read only for one person's studio when no template was chosen by the address or earlier in the session.
- **Survey** (`api` type, drawn by us): "How was your recap?", 1 to 5, shown once per page load under the final page's links, only after playing a story to its end. It sends `survey shown`, `survey sent` or `survey dismissed`; nothing is written to storage.
