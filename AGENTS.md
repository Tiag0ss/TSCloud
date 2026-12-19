<!-- cursor-ai-kit: generated -->
<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# Agent context

Cursor agents: read scoped rules under `.cursor/rules/` and skills under `.cursor/skills/`.

## Language (mandatory)

- **Assistant replies: European Portuguese (PT-PT).** The user explicitly requires PT-PT.
- Never use Brazilian Portuguese.
- UI strings already exist in PT, EN, ES and FR. Keep that catalog when adding copy.

## Applied packs

- `common`
- `web-next`
- `docker`
- `testing`
- `database`

## Rules and skills by pack

## Common

Always-on: language/workflow (includes structure discipline), security. Glob: types/errors, React components.

| Rule | When |
|------|------|
| `language-and-workflow.mdc` | Always — EN, YAGNI, **follow stack structure rules** |
| `security.mdc` | Always |
| `types-and-errors.mdc` | `**/*.{ts,tsx,js}` |
| `react-components.mdc` | `**/*.{tsx,jsx}` — small reusable components |

| Skill | When |
|-------|------|
| `git-commit` | User asks to commit |
| `new-change` | Implementing a change (definition of done) |
| `code-review` | Reviewing diffs or PRs |

**Structure policy:** greenfield → kit canonical folders. Existing consistent layout → match it; do not mass-migrate unless asked.

## Web — Next.js

| Rule | When |
|------|------|
| `web-next-structure.mdc` | **Folders & placement** — `app/`, `components/`, `lib/`, feature `_components/` |
| `web-next.mdc` | Conventions — RSC, actions, caching, metadata |

| Skill | When |
|-------|------|
| `new-ui-feature` | New or changed UI feature / page |
| `new-route-handler` | Route Handlers / Server Actions |

Canonical: `app/<feature>/page.tsx` orchestrates; feature UI in `app/<feature>/_components/`; shared in `components/`; helpers in `lib/`. Do **not** combine with `web-generic`.

## Docker

| Rule | When |
|------|------|
| `docker.mdc` | `Dockerfile*`, `compose*.yml`, `docker-compose*.yml` |

| Skill | When |
|-------|------|
| `deploy-docker` | Containerising or deploying with Docker |

Copied into the destination:

| Path | Contents |
|------|----------|
| `deploy/scripts/deploy.sh` | Local build + compose up (env: `IMAGE`, `COMPOSE_FILE`, `SKIP_BUILD`, `SKIP_UP`) |
| `deploy/templates/nextjs/` | Next.js standalone Dockerfile + compose |
| `deploy/templates/node/` | Node/Express TypeScript multi-stage |
| `deploy/templates/csharp/` | .NET publish (set `PROJECT` / `DLL` build args) |
| `deploy/templates/static-nginx/` | Non-root nginx on 8080 |

Adapt a template into the project root; do not invent unused services.

## Testing

| Rule | When |
|------|------|
| `testing.mdc` | Test files and `tests/` / `__tests__/` trees |

| Skill | When |
|-------|------|
| `add-tests` | Adding or updating tests |

Use the repo’s existing runner. Do not introduce a new test framework unasked.

## Database

| Rule | When |
|------|------|
| `database.mdc` | Persistence, migrations, ORM/SQL usage |

| Skill | When |
|-------|------|
| `new-data-access` | New or changed repository / query / migration |

Keep SQL/ORM in the data layer. Use the project’s existing ORM and migration tool.

## Notes

- Prefer minimal diffs. Commit only when the user asks.
- Product-specific conventions belong in project rules — keep them out of copied kit defaults when customizing.
- Pack list is recorded in `.cursor/kit-manifest.txt`. Re-apply with the same or updated `--packs` to refresh kit-managed files.
