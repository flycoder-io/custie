# Automation CRUD Forms — Design

Date: 2026-06-30
Status: Approved (brainstorming)

## Goal

Turn the dashboard's read-only automation **Modal** (currently just renders a
prompt as `<pre>`) into a full **create / read / update / delete** experience.
Every field of each automation type is editable in a form. The prompt is edited
with a TipTap rich-text editor constrained to **plain text** (output is fed
verbatim to the Claude CLI, so no markdown/HTML pollution).

Stack additions: `react-router-dom`, `react-hook-form`, `@tiptap/react` +
`@tiptap/starter-kit`.

## Scope

- Full CRUD for all three automation types: `schedule`, `trigger`,
  `mention-trigger`.
- Complete REST routes on the dashboard server.
- Complete client-side routing (deep-linkable URLs, refresh-safe).
- Plain-text prompt editing via TipTap.

Out of scope: channel overrides (`channels.yml`-scoped automations via
`addToChannel`), auth on the dashboard (still tailnet-trusted only).

## Backend — REST API

Reuse existing building blocks:

- `AutomationManager` (`src/automations/manager.ts`): `addSchedule`,
  `addTrigger`, `addMentionTrigger`, `remove`, `enable`, `disable`, `get`,
  `list`. **Add** an `update(name, type, automation)` method (remove + add while
  preserving YAML array order; rename = body `name` differs from path `name`).
- `validateSchedule` / `validateTrigger` / `validateMentionTrigger`
  (`src/automations/config.ts`) for server-side validation.
- `saveAutomations` already writes `automations.yml`; the running bot watches the
  file and hot-reloads, so no restart is needed.

New routes (mounted in `createApiRouter`, `src/dashboard/api.ts`). `:type` ∈
`schedule | trigger | mention-trigger`:

| Method | Path | Behaviour |
|--------|------|-----------|
| GET | `/api/automations/:type/:name` | Single automation (404 if absent) |
| POST | `/api/automations/:type` | Create. 409 if name exists, 400 on validation error |
| PUT | `/api/automations/:type/:name` | Update (supports rename via body.name). 400 on validation error, 404 if absent |
| DELETE | `/api/automations/:type/:name` | Delete (404 if absent) |

- Validation failures return `400 { errors: string[] }` using the existing
  `validate*` functions.
- Names are unique across the whole config (manager keys by name), so
  create/rename must reject collisions with `409`.
- `created_by` / `created_at` are server-managed metadata: set on create, never
  taken from the client; preserved on update.
- The existing `GET /api/channels` feeds channel `<select>` dropdowns.

## Frontend — Routing

Replace the `useState` tab switch in `App.tsx` with `react-router-dom`
(`createBrowserRouter` / `<NavLink>`). The dashboard is served at `/` by the
Hono static handler with SPA fallback (`web/dist/index.html`), so client routes
work on refresh.

Routes:

- `/` → redirect to `/channels`
- `/channels`, `/automations`, `/profiles`, `/sessions`, `/logs` (tabs → routes)
- `/automations/:type/new` → empty `AutomationForm`
- `/automations/:type/:name/edit` → populated `AutomationForm`

Clicking an automation row navigates to its `…/edit` route (this replaces the
old Modal). Each list section gets a **New** button → `…/new`.

## Frontend — Components

### `PromptEditor` (TipTap, plain text)

- Wraps `@tiptap/react` `useEditor` with `StarterKit` (paragraphs + hard breaks
  are enough; no bold/lists needed for plain text).
- Integrated with react-hook-form via `<Controller>`.
- **Out:** `editor.getText()` (plain string, newlines preserved).
- **In:** `setContent` from the stored plain string on load.
- Renders a bordered editable area styled like the existing `.prompt` block.

### `AutomationForm`

- One component, driven by `react-hook-form` (`useForm`), branching field sets by
  `type`. Submits via react-query `useMutation`; on success invalidates
  `['automations']` and navigates back to `/automations`.
- Inline field errors from RHF; server 400 `errors[]` surfaced at form top.
- Edit mode loads via `GET /api/automations/:type/:name`; create mode starts from
  type defaults (`enabled: true`, `timezone: Australia/Sydney`, `cooldown: 300`,
  etc.).
- A **Delete** button (edit mode only) with a confirm step → `DELETE`.

Field sets (every field shown; `created_by`/`created_at` read-only if present):

- **Schedule**: `name`, `enabled` (checkbox), `cron` (text + live `cronstrue`
  preview), `channel` (select), `timezone` (text, default `Australia/Sydney`),
  `model` (select: default/sonnet/opus/haiku), `cwd` (text), `catchup`
  (checkbox), `silent` (checkbox), `prompt` (PromptEditor).
- **Trigger**: `name`, `enabled`, `patterns` (string-list editor; `*` allowed),
  `channels` (string-list editor; `*` allowed), `require_mention` (checkbox),
  `cooldown` (number, seconds), `model` (select), `prompt`.
- **Mention trigger**: `name`, `enabled`, `user` (text; `owner` or `U…`),
  `target_channel` (select), `react_with` (text, no leading colon),
  `include_thread_replies` (checkbox, default true), `dedup_per_thread`
  (checkbox, default true), `source_channels` (string-list, empty = everywhere),
  `model` (select), `prompt`.

### `api.ts` additions

Typed `create/update/remove/getOne` helpers per type, plus a shared `mutate`
wrapper that throws on non-2xx surfacing the server `errors[]`.

## Data Flow

```
Form (RHF state, TipTap prompt)
  → useMutation → POST/PUT/DELETE /api/automations/:type[/:name]
    → AutomationManager.add/update/remove → saveAutomations (automations.yml)
      → bot file-watcher hot-reloads
  → invalidate ['automations'] → list refetch → navigate /automations
```

## Error Handling

- Client: RHF required/format validation before submit (name non-empty, cron
  non-empty, cooldown ≥ 0, etc.).
- Server: authoritative `validate*` → `400 { errors }`; name collision `409`;
  missing `404`. The form shows server errors at the top.

## Testing

- Backend: unit-test the new routes against a temp `automations.yml`
  (create → list → update → rename → delete; validation 400; collision 409).
- `AutomationManager.update` unit test (order preserved, rename works).
- Frontend: manual verification via the running dashboard (create each type,
  edit, rename, delete; confirm prompt round-trips as plain text).

## Build Order

1. `AutomationManager.update` + unit test.
2. REST routes + tests.
3. `api.ts` client helpers.
4. react-router scaffold (tabs → routes), keep existing views working.
5. `PromptEditor` (TipTap plain text).
6. `AutomationForm` + per-type field sets, wired to mutations.
7. Replace row-click Modal with navigation; add New/Delete.
8. Manual end-to-end verification on the tailnet dashboard.
