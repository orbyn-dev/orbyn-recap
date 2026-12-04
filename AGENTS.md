# Orbyn Recap: agent instructions

Orbyn Recap turns a GitHub user's year into an animated story on the web. It is being built; nothing has launched. Follow CONTRIBUTING.md, and these rules:

- **Shape:** a website only. The backend is TypeScript Vercel Functions in `api/` with shared code in `lib/`, which read GitHub; `web/` is the Vite and TypeScript front end, served statically. All of it deploys as one Vercel project. No mobile or desktop app.
- **Motion:** every animation is ours, written with the Web Animations API, CSS and canvas. Never copy code, scenes, art, music or fonts from github-unwrapped or any other project; ideas only. Every scene has a reduced-motion path. Animations hold 60 fps.
- **Data:** the GitHub token stays on the server and is never logged or sent to the browser. Private repository names never leave the server. Only public profile data and contribution counts are shown.
- **Claims:** never present a feature as available before it ships; mark it Planned.
- **Identity:** GitHub links use `orbyn-dev`. Contact is hello@orbyn.dev.
- **Licence:** PolyForm Strict 1.0.0 with "Required Notice: Copyright (c) 2026 Anh Dang".
- **Commits:** no AI attribution trailers in commits, titles or branch names; record AI use in the pull request's AI usage section. Write merge messages by hand.
- **Performance:** Largest Contentful Paint under 2.5 s; no layout shift.
