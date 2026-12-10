# 🤖 Rules for coding agents

## ▶️ Commands

- 🧪 `npm run check` - types, lint and tests. A change is done only when it is green.
- 🎭 `npm run demo` - page on saved data, no keys, no network.
- 🔴 `npm run collect` - one live collection run.

## 🗂️ Map

- 📥 `src/sources` - one adapter per source, same interface.
- 🧹 `src/filters`, `src/dedupe` - same-named games, studio channels, one key per material.
- 🧠 `src/ai` - providers, response validation, claim labels.
- 🔁 `src/pipeline` - collect, analyze, save the issue.
- 📮 `src/web` - server-rendered pages; `brief.ts` decides the order of cards and how much text the default view keeps.
- 🎨 `public/style.css` - colour and type tokens, inlined into every page.
- 🌄 `public/art/backdrop-*.webp` - the scenery behind the page, night for the dark theme and morning for the light one.
- ⚙️ `config/` - studio channels, game names, source queries.

## 🚧 Rules

| 📏 Rule | 🔍 Check |
|---|---|
| Strict TypeScript, no `any`, no build step | `npm run typecheck`, `npm run lint` |
| Studio channels live in `config/official.json`, not in code | `npm test` |
| A failed source or an exhausted quota never removes saved data | `npm test` |
| A claim without a real source link is not shown | `npm test` |
| External text is HTML-escaped on every page | `npm test` |
| A closed card is a title, one sentence of at most 25 words, badges and one link | `npm test` |
| The default view holds 7 cards, the full view (`?all=1`) keeps every link to an original | `npm test` |
| No client scripts, no third-party fonts (Noto Serif Display and Manrope are served from public/art), no runtime dependencies | `package.json`, the content security policy in `src/web/app.ts` |
| Text on badges and buttons has contrast 4.5:1 or higher in both themes | compute it when a colour token changes |
| Keys come only from the environment | `git grep -nE "sk-[A-Za-z0-9_-]{20,}"` returns nothing |
