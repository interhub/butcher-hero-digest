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
- 🗞️ `src/web` - server-rendered pages.
- ⚙️ `config/` - studio channels, game names, source queries.

## 🚧 Rules

| 📏 Rule | 🔍 Check |
|---|---|
| Strict TypeScript, no `any`, no build step | `npm run typecheck`, `npm run lint` |
| Studio channels live in `config/official.json`, not in code | `npm test` |
| A failed source or an exhausted quota never removes saved data | `npm test` |
| A claim without a real source link is not shown | `npm test` |
| External text is HTML-escaped on every page | `npm test` |
| Keys come only from the environment | `git grep -nE "sk-[A-Za-z0-9_-]{20,}"` returns nothing |
