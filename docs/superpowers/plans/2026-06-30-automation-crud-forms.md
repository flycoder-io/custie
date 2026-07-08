# Automation CRUD Forms Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the dashboard's read-only automation Modal with full create/read/update/delete forms backed by REST routes, with client-side routing, react-hook-form, and a plain-text TipTap prompt editor.

**Architecture:** A new write layer on the existing Hono dashboard API reuses `AutomationManager` + `validate*` to mutate `automations.yml` (the bot's file watcher hot-reloads). The React SPA gains `react-router-dom` routes; each automation type renders a `react-hook-form` form whose prompt field is a TipTap editor serialized as plain text via `editor.getText()`.

**Tech Stack:** TypeScript (ESM), Hono, js-yaml, vitest (new, backend tests), React 19, @tanstack/react-query, react-router-dom, react-hook-form, @tiptap/react + @tiptap/starter-kit, Vite.

## Global Constraints

- All paths below are relative to the repo root `/Users/josephj/Workspaces/Flycoder/Repos/custie/.claude/worktrees/dev`.
- Scope is `automations.yml` ONLY — channel-scoped (`channels.yml`) automations are out of scope. Do NOT call `manager.addToChannel`.
- Automation `name` is unique across the whole effective config; create/rename must reject collisions.
- `created_by` / `created_at` are server-managed: set on create, preserved on update, never read from the client request body.
- Prompt is stored as PLAIN TEXT (newlines preserved). No markdown/HTML serialization.
- `:type` path segment is exactly one of `schedule | trigger | mention-trigger`.
- Code style: 2-space indent, single quotes, trailing commas, semicolons, 100-char width; no `.js` suffix on relative imports; use `export * from` for re-exports.
- Run `pnpm run lint` and `pnpm run format:check` clean before each backend commit.
- TipTap must stay plain text: editor uses StarterKit, value out = `editor.getText()`, value in = `editor.commands.setContent(text)`.

---

### Task 1: Add vitest test infrastructure (backend)

**Files:**
- Modify: `package.json` (add devDeps + `test` script)
- Create: `vitest.config.ts`
- Create: `src/automations/manager.test.ts` (smoke test proving the harness runs)

**Interfaces:**
- Produces: `pnpm test` (one-shot, non-watch) runs `*.test.ts` under `src/`.

- [ ] **Step 1: Install dev dependencies**

```bash
cd .claude/worktrees/dev
pnpm add -D vitest@^3 @vitest/coverage-v8@^3
```

- [ ] **Step 2: Add the test script**

In `package.json` `scripts`, add (note `run` = no watch mode):

```json
    "test": "vitest run",
    "test:watch": "vitest"
```

- [ ] **Step 3: Create `vitest.config.ts`**

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
```

- [ ] **Step 4: Write a smoke test**

`src/automations/manager.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { AutomationManager } from './manager';

describe('AutomationManager', () => {
  it('constructs', () => {
    expect(new AutomationManager()).toBeInstanceOf(AutomationManager);
  });
});
```

- [ ] **Step 5: Run the test, expect PASS**

Run: `pnpm test`
Expected: 1 passed.

- [ ] **Step 6: Commit**

```bash
git add package.json pnpm-lock.yaml vitest.config.ts src/automations/manager.test.ts
git commit -m "test: add vitest harness"
```

---

### Task 2: `AutomationManager.update()` (automations.yml only)

Update by name within `automations.yml`, replacing the existing item in place (preserving array position), supporting rename, and rejecting a rename that collides with a different automation.

**Files:**
- Modify: `src/automations/manager.ts` (add `update` method)
- Test: `src/automations/manager.test.ts`

**Interfaces:**
- Consumes: `loadAutomations`, `saveAutomations`, `validateSchedule/Trigger/MentionTrigger`, types from `./config`.
- Produces:
  `update(type: 'schedule' | 'trigger' | 'mention-trigger', name: string, next: AnyAutomation): void`
  - throws `Error` if `name` not found in automations.yml
  - throws `Error` if `next.name !== name` and `next.name` already exists
  - throws `Error` with `Invalid …:` prefix on validation failure
  - replaces the item at its original index; calls `onChange`.

- [ ] **Step 1: Write failing tests**

Append to `src/automations/manager.test.ts`. These tests write to a temp config dir via the `CUSTIE_CONFIG_DIR`-equivalent. NOTE: `saveAutomations` writes to `paths.AUTOMATIONS_FILE`; tests must redirect it. Inspect `src/paths.ts` for the env var that overrides the config dir (e.g. `XDG_CONFIG_HOME`) and set it in a `beforeEach` to a fresh `mkdtempSync` dir, then `delete require.cache`-free ESM: re-import is not needed since `paths` reads env lazily — VERIFY by reading `src/paths.ts` first. If `paths` caches at import, set the env var in `vitest.config.ts` `test.env` to a temp dir and clean files per-test instead.

```ts
import { describe, it, expect, beforeEach } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AutomationManager } from './manager';
import { loadAutomations, saveAutomations } from './config';

function seedSchedule(name: string) {
  const m = new AutomationManager();
  m.addSchedule({
    name, enabled: true, cron: '0 6 * * *', prompt: 'hi', channel: '#x',
  });
  return m;
}

describe('AutomationManager.update', () => {
  it('replaces a schedule in place', () => {
    const m = seedSchedule('s1');
    m.update('schedule', 's1', {
      name: 's1', enabled: false, cron: '0 7 * * *', prompt: 'bye', channel: '#y',
    });
    const s = loadAutomations().schedules.find((x) => x.name === 's1');
    expect(s?.cron).toBe('0 7 * * *');
    expect(s?.enabled).toBe(false);
  });

  it('supports rename', () => {
    const m = seedSchedule('s1');
    m.update('schedule', 's1', {
      name: 's2', enabled: true, cron: '0 6 * * *', prompt: 'hi', channel: '#x',
    });
    const cfg = loadAutomations();
    expect(cfg.schedules.find((x) => x.name === 's1')).toBeUndefined();
    expect(cfg.schedules.find((x) => x.name === 's2')).toBeDefined();
  });

  it('rejects rename onto an existing name', () => {
    const m = seedSchedule('s1');
    m.addSchedule({ name: 's2', enabled: true, cron: '0 6 * * *', prompt: 'p', channel: '#x' });
    expect(() =>
      m.update('schedule', 's1', {
        name: 's2', enabled: true, cron: '0 6 * * *', prompt: 'hi', channel: '#x',
      }),
    ).toThrow(/already exists/);
  });

  it('throws when the target is missing', () => {
    const m = new AutomationManager();
    expect(() =>
      m.update('schedule', 'nope', {
        name: 'nope', enabled: true, cron: '0 6 * * *', prompt: 'p', channel: '#x',
      }),
    ).toThrow(/not found/);
  });
});
```

Add a `beforeEach` that points the config dir at a fresh temp directory and writes an empty `automations.yml` (`schedules: []\ntriggers: []\nmention_triggers: []\n`). The exact env var comes from reading `src/paths.ts` (Step 0 below).

- [ ] **Step 0 (do first): Read `src/paths.ts`** to learn how to redirect the config dir in tests. Set that env var in `vitest.config.ts` `test.env` to a temp path, and in `beforeEach` write a fresh empty `automations.yml` there.

- [ ] **Step 2: Run tests, expect FAIL** (`update` undefined)

Run: `pnpm test`
Expected: FAIL — `m.update is not a function`.

- [ ] **Step 3: Implement `update`**

Add to `src/automations/manager.ts` inside the class, after `addMentionTrigger`:

```ts
  /**
   * Replace an automation in `automations.yml` by name, in place (preserving
   * array position). Supports rename via `next.name`; rejects a rename that
   * collides with a different automation. Channel-scoped automations are out
   * of scope here — use the CLI for those.
   */
  update(
    type: 'schedule' | 'trigger' | 'mention-trigger',
    name: string,
    next: AnyAutomation,
  ): void {
    if (type === 'schedule') {
      const errors = validateSchedule(next as ScheduleAutomation);
      if (errors.length) throw new Error(`Invalid schedule: ${errors.join(', ')}`);
    } else if (type === 'trigger') {
      const errors = validateTrigger(next as TriggerAutomation);
      if (errors.length) throw new Error(`Invalid trigger: ${errors.join(', ')}`);
    } else {
      const errors = validateMentionTrigger(next as MentionTrigger);
      if (errors.length) throw new Error(`Invalid mention trigger: ${errors.join(', ')}`);
    }

    if (next.name !== name && this.allNames().has(next.name)) {
      throw new Error(`An automation named "${next.name}" already exists`);
    }

    const config = loadAutomations();
    const list =
      type === 'schedule'
        ? config.schedules
        : type === 'trigger'
          ? config.triggers
          : config.mention_triggers;
    const idx = (list as AnyAutomation[]).findIndex((a) => a.name === name);
    if (idx === -1) throw new Error(`Automation "${name}" not found in automations.yml`);
    (list as AnyAutomation[])[idx] = next;
    saveAutomations(config);
    this.onChange?.();
  }
```

- [ ] **Step 4: Run tests, expect PASS**

Run: `pnpm test`
Expected: all `update` tests pass.

- [ ] **Step 5: Lint + commit**

```bash
pnpm run lint && pnpm run format:check
git add src/automations/manager.ts src/automations/manager.test.ts vitest.config.ts
git commit -m "feat(automations): AutomationManager.update with rename + collision guard"
```

---

### Task 3: REST write routes on the dashboard API

**Files:**
- Create: `src/dashboard/automations-routes.ts` (the write router)
- Modify: `src/dashboard/api.ts` (mount the write router; export a helper)
- Test: `src/dashboard/automations-routes.test.ts`

**Interfaces:**
- Consumes: `AutomationManager` (Task 2), `validate*` from `../automations/config`.
- Produces: `createAutomationWriteRouter(): Hono` mounted under `/automations` in `createApiRouter`, providing:
  - `GET /automations/:type/:name`
  - `POST /automations/:type`
  - `PUT /automations/:type/:name`
  - `DELETE /automations/:type/:name`
  - Status codes: 200 ok, 201 created, 400 `{ errors: string[] }`, 404 `{ error }`, 409 `{ error }`.

- [ ] **Step 1: Write failing tests**

`src/dashboard/automations-routes.test.ts` — drive the router directly with `app.request()` (Hono's built-in test entry), using the temp-config-dir setup from Task 2:

```ts
import { describe, it, expect, beforeEach } from 'vitest';
import { Hono } from 'hono';
import { createAutomationWriteRouter } from './automations-routes';

let app: Hono;
beforeEach(() => {
  // beforeEach config-dir reset identical to Task 2 (empty automations.yml).
  app = new Hono().route('/automations', createAutomationWriteRouter());
});

const schedule = {
  name: 's1', enabled: true, cron: '0 6 * * *', prompt: 'hi', channel: '#x',
};

describe('automation write routes', () => {
  it('creates a schedule (201)', async () => {
    const res = await app.request('/automations/schedule', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(schedule),
    });
    expect(res.status).toBe(201);
  });

  it('rejects invalid schedule (400 with errors)', async () => {
    const res = await app.request('/automations/schedule', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...schedule, cron: '' }),
    });
    expect(res.status).toBe(400);
    expect((await res.json()).errors.length).toBeGreaterThan(0);
  });

  it('409 on duplicate name', async () => {
    await app.request('/automations/schedule', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(schedule),
    });
    const res = await app.request('/automations/schedule', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(schedule),
    });
    expect(res.status).toBe(409);
  });

  it('updates then deletes', async () => {
    await app.request('/automations/schedule', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(schedule),
    });
    const put = await app.request('/automations/schedule/s1', {
      method: 'PUT', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...schedule, cron: '0 9 * * *' }),
    });
    expect(put.status).toBe(200);
    const del = await app.request('/automations/schedule/s1', { method: 'DELETE' });
    expect(del.status).toBe(200);
    const get = await app.request('/automations/schedule/s1');
    expect(get.status).toBe(404);
  });
});
```

- [ ] **Step 2: Run tests, expect FAIL** (module missing)

Run: `pnpm test src/dashboard/automations-routes.test.ts`
Expected: FAIL — cannot find `./automations-routes`.

- [ ] **Step 3: Implement the write router**

`src/dashboard/automations-routes.ts`:

```ts
import { Hono } from 'hono';
import { AutomationManager } from '../automations/manager';
import type { AnyAutomation } from '../automations/manager';

type Type = 'schedule' | 'trigger' | 'mention-trigger';
const TYPES: Type[] = ['schedule', 'trigger', 'mention-trigger'];

function isType(t: string): t is Type {
  return (TYPES as string[]).includes(t);
}

/** Strip client-controlled metadata; server owns these. */
function sanitize(body: Record<string, unknown>): Record<string, unknown> {
  const { created_by: _b, created_at: _a, ...rest } = body;
  void _b;
  void _a;
  return rest;
}

/** Map a manager error message to an HTTP status. */
function statusFor(message: string): 400 | 404 | 409 {
  if (/already exists/.test(message)) return 409;
  if (/not found/.test(message)) return 404;
  return 400;
}

export function createAutomationWriteRouter(): Hono {
  const app = new Hono();
  const manager = () => new AutomationManager();

  app.get('/:type/:name', (c) => {
    const item = manager().get(c.req.param('name'));
    if (!item) return c.json({ error: 'not found' }, 404);
    return c.json(item);
  });

  app.post('/:type', async (c) => {
    const type = c.req.param('type');
    if (!isType(type)) return c.json({ error: 'unknown type' }, 400);
    const body = sanitize(await c.req.json());
    const next = { ...body, created_at: new Date().toISOString() } as unknown as AnyAutomation;
    try {
      const m = manager();
      if (type === 'schedule') m.addSchedule(next as never);
      else if (type === 'trigger') m.addTrigger(next as never);
      else m.addMentionTrigger(next as never);
      return c.json(next, 201);
    } catch (e) {
      const msg = (e as Error).message;
      const status = statusFor(msg);
      return c.json(status === 400 ? { errors: [msg] } : { error: msg }, status);
    }
  });

  app.put('/:type/:name', async (c) => {
    const type = c.req.param('type');
    if (!isType(type)) return c.json({ error: 'unknown type' }, 400);
    const name = c.req.param('name');
    const body = sanitize(await c.req.json());
    try {
      const m = manager();
      const existing = m.get(name);
      const next = {
        ...body,
        created_at: (existing as { created_at?: string })?.created_at,
      } as unknown as AnyAutomation;
      m.update(type, name, next);
      return c.json(next, 200);
    } catch (e) {
      const msg = (e as Error).message;
      const status = statusFor(msg);
      return c.json(status === 400 ? { errors: [msg] } : { error: msg }, status);
    }
  });

  app.delete('/:type/:name', (c) => {
    try {
      manager().remove(c.req.param('name'));
      return c.json({ ok: true }, 200);
    } catch (e) {
      return c.json({ error: (e as Error).message }, 404);
    }
  });

  return app;
}
```

- [ ] **Step 4: Mount it in `src/dashboard/api.ts`**

Add the import near the top:

```ts
import { createAutomationWriteRouter } from './automations-routes';
```

Inside `createApiRouter`, after the existing `api.get('/automations', …)` block:

```ts
  api.route('/automations', createAutomationWriteRouter());
```

(The collection `GET /automations` and the sub-routes coexist — Hono matches `/automations/:type/:name` to the sub-router.)

- [ ] **Step 5: Run tests, expect PASS**

Run: `pnpm test src/dashboard/automations-routes.test.ts`
Expected: all pass.

- [ ] **Step 6: Lint + commit**

```bash
pnpm run lint && pnpm run format:check
git add src/dashboard/automations-routes.ts src/dashboard/api.ts src/dashboard/automations-routes.test.ts
git commit -m "feat(dashboard): REST CRUD routes for automations"
```

---

### Task 4: Frontend deps + typed API client

**Files:**
- Modify: `web/package.json` (deps)
- Modify: `web/src/api.ts` (add CRUD helpers + a `mutate` wrapper)

**Interfaces:**
- Produces in `web/src/api.ts`:
  - `type AutomationType = 'schedule' | 'trigger' | 'mention-trigger'`
  - `api.getAutomation(type, name): Promise<Schedule | Trigger | MentionTrigger>`
  - `api.createAutomation(type, body): Promise<unknown>`
  - `api.updateAutomation(type, name, body): Promise<unknown>`
  - `api.deleteAutomation(type, name): Promise<unknown>`
  - On non-2xx, throws `Error` whose `.message` is the joined server `errors[]` or `error`.

- [ ] **Step 1: Install deps**

```bash
cd .claude/worktrees/dev/web
pnpm add react-router-dom@^7 react-hook-form@^7 @tiptap/react@^2 @tiptap/starter-kit@^2 @tiptap/pm@^2
```

- [ ] **Step 2: Add CRUD helpers to `web/src/api.ts`**

After the existing `get<T>` helper add:

```ts
export type AutomationType = 'schedule' | 'trigger' | 'mention-trigger';

async function mutate<T>(path: string, method: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    let msg = `${path} → ${res.status}`;
    try {
      const j = await res.json();
      msg = Array.isArray(j.errors) ? j.errors.join('; ') : (j.error ?? msg);
    } catch {
      /* non-JSON error body */
    }
    throw new Error(msg);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}
```

Then add to the `api` object:

```ts
  getAutomation: (type: AutomationType, name: string) =>
    get<Schedule | Trigger | MentionTrigger>(`/automations/${type}/${encodeURIComponent(name)}`),
  createAutomation: (type: AutomationType, body: unknown) =>
    mutate(`/automations/${type}`, 'POST', body),
  updateAutomation: (type: AutomationType, name: string, body: unknown) =>
    mutate(`/automations/${type}/${encodeURIComponent(name)}`, 'PUT', body),
  deleteAutomation: (type: AutomationType, name: string) =>
    mutate(`/automations/${type}/${encodeURIComponent(name)}`, 'DELETE'),
```

- [ ] **Step 3: Type-check**

Run: `cd .claude/worktrees/dev/web && pnpm exec tsc --noEmit`
Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add web/package.json web/pnpm-lock.yaml web/src/api.ts
git commit -m "feat(dashboard-web): CRUD api client + router/form/tiptap deps"
```

---

### Task 5: react-router scaffold (tabs → routes)

**Files:**
- Modify: `web/src/main.tsx` (wrap in `<BrowserRouter>`)
- Modify: `web/src/App.tsx` (replace `useState` tabs with `<NavLink>` + `<Routes>`)

**Interfaces:**
- Consumes: existing view components from `./views`.
- Produces: working routes `/channels`, `/automations`, `/profiles`, `/sessions`, `/logs`, with `/` redirecting to `/channels`. Nav highlights the active route. Refresh-safe (Hono SPA fallback already serves `index.html`).

- [ ] **Step 1: Wrap the app in a router** — `web/src/main.tsx`

Find where `<App />` is rendered and wrap it:

```tsx
import { BrowserRouter } from 'react-router-dom';
// …
root.render(
  <BrowserRouter>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </BrowserRouter>,
);
```

(Keep the existing `QueryClientProvider`; only add `BrowserRouter` around it. Read the current file first to match its exact JSX.)

- [ ] **Step 2: Convert `App.tsx` to routes**

Replace the `TABS`/`useState` body with:

```tsx
import { useQuery } from '@tanstack/react-query';
import { NavLink, Navigate, Routes, Route } from 'react-router-dom';
import { api } from './api';
import { ChannelsView, AutomationsView, ProfilesView, SessionsView, LogsView } from './views';

const TABS = [
  { to: '/channels', label: 'Channels' },
  { to: '/automations', label: 'Automations' },
  { to: '/profiles', label: 'Profiles' },
  { to: '/sessions', label: 'Sessions' },
  { to: '/logs', label: 'Logs' },
] as const;

export function App() {
  const profile = useQuery({ queryKey: ['profile'], queryFn: api.profile });
  return (
    <div className="app">
      <header>
        <h1>Custie</h1>
        <span className="profile">profile: {profile.data?.profile ?? '…'}</span>
      </header>
      <nav>
        {TABS.map((t) => (
          <NavLink key={t.to} to={t.to} className={({ isActive }) => (isActive ? 'active' : '')}>
            {t.label}
          </NavLink>
        ))}
      </nav>
      <main>
        <Routes>
          <Route path="/" element={<Navigate to="/channels" replace />} />
          <Route path="/channels" element={<ChannelsView />} />
          <Route path="/automations" element={<AutomationsView />} />
          <Route path="/profiles" element={<ProfilesView />} />
          <Route path="/sessions" element={<SessionsView />} />
          <Route path="/logs" element={<LogsView />} />
        </Routes>
      </main>
    </div>
  );
}
```

- [ ] **Step 3: Verify in the browser**

Rebuild the dashboard and reload (server already running on tailnet; see "Running the dashboard" at the bottom). Click each nav item; confirm the URL changes and refresh keeps the view. Confirm `nav a.active` styling still applies (the CSS targets `.active`).

- [ ] **Step 4: Commit**

```bash
git add web/src/main.tsx web/src/App.tsx
git commit -m "feat(dashboard-web): client-side routing via react-router"
```

---

### Task 6: `PromptEditor` (TipTap, plain text)

**Files:**
- Create: `web/src/PromptEditor.tsx`
- Modify: `web/src/styles.css` (editor border styling)

**Interfaces:**
- Produces: `PromptEditor({ value, onChange }: { value: string; onChange: (v: string) => void })` — a controlled plain-text editor. Emits `editor.getText()` on update; initializes content from `value`.

- [ ] **Step 1: Implement the editor**

`web/src/PromptEditor.tsx`:

```tsx
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { useEffect } from 'react';

export function PromptEditor({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  const editor = useEditor({
    extensions: [StarterKit],
    content: value,
    onUpdate: ({ editor }) => onChange(editor.getText()),
  });

  // Sync external resets (e.g. loading an automation into the form).
  useEffect(() => {
    if (editor && editor.getText() !== value) {
      editor.commands.setContent(value, { emitUpdate: false });
    }
  }, [value, editor]);

  return <EditorContent className="prompt-editor" editor={editor} />;
}
```

- [ ] **Step 2: Style it** — append to `web/src/styles.css`:

```css
.prompt-editor .ProseMirror {
  min-height: 8rem;
  border: 1px solid var(--border, #444);
  border-radius: 6px;
  padding: 0.5rem 0.75rem;
  font-family: ui-monospace, monospace;
  white-space: pre-wrap;
  outline: none;
}
```

- [ ] **Step 3: Type-check**

Run: `cd .claude/worktrees/dev/web && pnpm exec tsc --noEmit`
Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add web/src/PromptEditor.tsx web/src/styles.css
git commit -m "feat(dashboard-web): plain-text TipTap PromptEditor"
```

---

### Task 7: `AutomationForm` + create/edit routes

**Files:**
- Create: `web/src/AutomationForm.tsx`
- Create: `web/src/StringListField.tsx` (comma/list editor for `patterns`, `channels`, `source_channels`)
- Modify: `web/src/App.tsx` (add `/automations/:type/new` and `/automations/:type/:name/edit` routes)

**Interfaces:**
- Consumes: `api.getAutomation/createAutomation/updateAutomation/deleteAutomation`, `PromptEditor`, channel list via `api.channels`, `react-hook-form`, `react-query`, `useNavigate`/`useParams`.
- Produces: `AutomationForm()` route component that reads `:type` and optional `:name` from the URL, renders every field for that type (see Global Constraints + spec field sets), submits via mutation, and on success invalidates `['automations']` and navigates to `/automations`. Edit mode shows a Delete button with a confirm step.

- [ ] **Step 1: `StringListField`**

`web/src/StringListField.tsx` — a controlled comma-separated editor returning `string[]`:

```tsx
export function StringListField({
  value,
  onChange,
  placeholder,
}: {
  value: string[];
  onChange: (v: string[]) => void;
  placeholder?: string;
}) {
  return (
    <input
      type="text"
      placeholder={placeholder}
      value={value.join(', ')}
      onChange={(e) =>
        onChange(
          e.target.value
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        )
      }
    />
  );
}
```

- [ ] **Step 2: `AutomationForm`**

`web/src/AutomationForm.tsx`. Uses `react-hook-form` `useForm` with `defaultValues` from type defaults (create) or `api.getAutomation` (edit, loaded via react-query and `reset()` into the form). `prompt`, list fields, and checkboxes use `Controller`. Full implementation:

```tsx
import { useEffect } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { api, type AutomationType } from './api';
import { PromptEditor } from './PromptEditor';
import { StringListField } from './StringListField';

const TYPES: AutomationType[] = ['schedule', 'trigger', 'mention-trigger'];
const MODELS = ['', 'sonnet', 'opus', 'haiku'];

type FormValues = Record<string, unknown>;

function defaultsFor(type: AutomationType): FormValues {
  if (type === 'schedule')
    return {
      name: '', enabled: true, cron: '', channel: '', timezone: 'Australia/Sydney',
      model: '', cwd: '', catchup: false, silent: false, prompt: '',
    };
  if (type === 'trigger')
    return {
      name: '', enabled: true, patterns: [], channels: [], require_mention: false,
      cooldown: 300, model: '', prompt: '',
    };
  return {
    name: '', enabled: true, user: '', target_channel: '', react_with: '',
    include_thread_replies: true, dedup_per_thread: true, source_channels: [],
    model: '', prompt: '',
  };
}

export function AutomationForm() {
  const { type, name } = useParams<{ type: AutomationType; name?: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const editing = Boolean(name);
  const t = (type ?? 'schedule') as AutomationType;
  if (!TYPES.includes(t)) return <p className="error">Unknown type: {type}</p>;

  const channels = useQuery({ queryKey: ['channels'], queryFn: api.channels });
  const existing = useQuery({
    queryKey: ['automation', t, name],
    queryFn: () => api.getAutomation(t, name as string),
    enabled: editing,
  });

  const { register, handleSubmit, control, reset, formState } = useForm<FormValues>({
    defaultValues: defaultsFor(t),
  });

  useEffect(() => {
    if (editing && existing.data) reset(existing.data as FormValues);
  }, [editing, existing.data, reset]);

  const save = useMutation({
    mutationFn: (values: FormValues) =>
      editing
        ? api.updateAutomation(t, name as string, values)
        : api.createAutomation(t, values),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['automations'] });
      navigate('/automations');
    },
  });

  const del = useMutation({
    mutationFn: () => api.deleteAutomation(t, name as string),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['automations'] });
      navigate('/automations');
    },
  });

  const channelOptions = channels.data?.channels ?? [];
  const ChannelSelect = ({ field }: { field: string }) => (
    <select {...register(field, { required: true })}>
      <option value="">— select channel —</option>
      {channelOptions.map((c) => (
        <option key={c.id} value={`#${c.name}`}>#{c.name}</option>
      ))}
    </select>
  );

  return (
    <form className="auto-form" onSubmit={handleSubmit((v) => save.mutate(v))}>
      <h3>{editing ? `Edit ${name}` : `New ${t}`}</h3>
      {save.error && <p className="error">{(save.error as Error).message}</p>}

      <label>Name<input {...register('name', { required: true })} /></label>
      <label className="row">
        <input type="checkbox" {...register('enabled')} /> Enabled
      </label>

      {t === 'schedule' && (
        <>
          <label>Cron<input {...register('cron', { required: true })} /></label>
          <label>Channel<ChannelSelect field="channel" /></label>
          <label>Timezone<input {...register('timezone')} /></label>
          <label>cwd<input {...register('cwd')} /></label>
          <label className="row"><input type="checkbox" {...register('catchup')} /> Catchup</label>
          <label className="row"><input type="checkbox" {...register('silent')} /> Silent</label>
        </>
      )}

      {t === 'trigger' && (
        <>
          <label>Patterns
            <Controller name="patterns" control={control} render={({ field }) => (
              <StringListField value={field.value as string[]} onChange={field.onChange}
                placeholder="comma-separated; * = all" />
            )} />
          </label>
          <label>Channels
            <Controller name="channels" control={control} render={({ field }) => (
              <StringListField value={field.value as string[]} onChange={field.onChange}
                placeholder="comma-separated; * = all" />
            )} />
          </label>
          <label className="row">
            <input type="checkbox" {...register('require_mention')} /> Require mention
          </label>
          <label>Cooldown (s)
            <input type="number" {...register('cooldown', { valueAsNumber: true, min: 0 })} />
          </label>
        </>
      )}

      {t === 'mention-trigger' && (
        <>
          <label>User<input {...register('user', { required: true })} placeholder="owner or U…" /></label>
          <label>Target channel<ChannelSelect field="target_channel" /></label>
          <label>React with<input {...register('react_with')} placeholder="emoji, no colon" /></label>
          <label className="row">
            <input type="checkbox" {...register('include_thread_replies')} /> Include thread replies
          </label>
          <label className="row">
            <input type="checkbox" {...register('dedup_per_thread')} /> Dedup per thread
          </label>
          <label>Source channels
            <Controller name="source_channels" control={control} render={({ field }) => (
              <StringListField value={(field.value as string[]) ?? []} onChange={field.onChange}
                placeholder="empty = everywhere" />
            )} />
          </label>
        </>
      )}

      <label>Model
        <select {...register('model')}>
          {MODELS.map((m) => <option key={m || 'default'} value={m}>{m || 'default'}</option>)}
        </select>
      </label>

      <label>Prompt
        <Controller name="prompt" control={control} rules={{ required: true }}
          render={({ field }) => (
            <PromptEditor value={(field.value as string) ?? ''} onChange={field.onChange} />
          )} />
      </label>

      <div className="row">
        <button type="submit" disabled={save.isPending || !formState.isDirty}>
          {editing ? 'Save' : 'Create'}
        </button>
        <button type="button" onClick={() => navigate('/automations')}>Cancel</button>
        {editing && (
          <button type="button" className="danger"
            onClick={() => { if (confirm(`Delete "${name}"?`)) del.mutate(); }}>
            Delete
          </button>
        )}
      </div>
    </form>
  );
}
```

NOTE on empty optional strings: an empty `cwd`/`model`/`timezone`/`react_with` should be sent as-is; if the backend `validate*` rejects empty strings for optional fields, strip empties in the `mutationFn` before submit. VERIFY against `validateSchedule` etc. (read `src/automations/config.ts` lines 107-141) during implementation and add a `compact()` step if needed.

- [ ] **Step 3: Wire routes in `App.tsx`**

Add inside `<Routes>`:

```tsx
          <Route path="/automations/:type/new" element={<AutomationForm />} />
          <Route path="/automations/:type/:name/edit" element={<AutomationForm />} />
```

and `import { AutomationForm } from './AutomationForm';`.

- [ ] **Step 4: Style the form** — append to `web/src/styles.css`:

```css
.auto-form { display: flex; flex-direction: column; gap: 0.75rem; max-width: 640px; }
.auto-form label { display: flex; flex-direction: column; gap: 0.25rem; font-size: 0.85rem; }
.auto-form label.row { flex-direction: row; align-items: center; gap: 0.5rem; }
.auto-form .danger { color: #b00; }
```

- [ ] **Step 5: Type-check + commit**

```bash
cd .claude/worktrees/dev/web && pnpm exec tsc --noEmit
git add web/src/AutomationForm.tsx web/src/StringListField.tsx web/src/App.tsx web/src/styles.css
git commit -m "feat(dashboard-web): AutomationForm with full field sets + create/edit routes"
```

---

### Task 8: Replace the Modal with navigation; add New buttons

**Files:**
- Modify: `web/src/views.tsx` (`AutomationsView`: row click → navigate to edit; add New buttons; remove `PromptModal`/`Modal` usage)

**Interfaces:**
- Consumes: `useNavigate`.
- Produces: clicking any automation row navigates to `/automations/<type>/<name>/edit`; each section header has a New button linking to `/automations/<type>/new`. The `Modal` component and `PromptModal` state are removed from `AutomationsView`.

- [ ] **Step 1: Update `AutomationsView`**

- Add `import { useNavigate } from 'react-router-dom';` and `const navigate = useNavigate();`.
- Remove `const [sel, setSel] = useState<PromptModal | null>(null);` and the `{sel && <Modal …>}` block.
- Change each row's `onClick` to navigate, e.g. for schedules:
  `onClick={() => navigate(\`/automations/schedule/${encodeURIComponent(s.name)}/edit\`)}`
  triggers → `/automations/trigger/${…}/edit`; mention rows → `/automations/mention-trigger/${…}/edit`.
- After each `<h3>` add a New button:
  `<button onClick={() => navigate('/automations/schedule/new')}>New schedule</button>` (and trigger / mention-trigger variants).
- The `Modal` function definition may remain in `views.tsx` if unused elsewhere, but remove the `PromptModal` type and `Modal` import usage if now dead. (Check: `Modal` is only used here — delete it and the `PromptModal` type to keep the file clean.)

- [ ] **Step 2: Type-check**

Run: `cd .claude/worktrees/dev/web && pnpm exec tsc --noEmit`
Expected: no errors (no unused-symbol errors for removed `Modal`/`useState`).

- [ ] **Step 3: End-to-end manual verification** (server running on tailnet)

Rebuild (`pnpm --dir web build`) and reload the dashboard. Then, for EACH type:
1. Click New → fill the form → Create → confirm it appears in the list.
2. Click the row → change cron/cooldown + edit the prompt → Save → reopen, confirm persisted.
3. Rename via the Name field → Save → confirm old name gone, new present.
4. Delete → confirm removed.
5. Open `~/.config/custie/automations.yml` and confirm the prompt round-trips as clean plain text (no escaping), and `created_at` is set.

- [ ] **Step 4: Commit**

```bash
git add web/src/views.tsx
git commit -m "feat(dashboard-web): row-click edit + New buttons, drop read-only Modal"
```

---

## Running the dashboard during implementation

The dashboard is served as a single process. After frontend changes, rebuild and the running server picks up `web/dist`:

```bash
cd .claude/worktrees/dev/web && pnpm run build
```

The server is already running on the tailnet (bound to `100.70.219.26:4747`, profile `default`) at
http://josephj-mbp-m1.tailb4cd9.ts.net:4747/ . If it is not running, start it backgrounded:

```bash
cd .claude/worktrees/dev
nohup pnpm exec tsx src/cli.ts dashboard --profile default --no-open --host 100.70.219.26 --port 4747 > /tmp/custie-dash.log 2>&1 & disown
```

For fast frontend iteration you may instead run the Vite dev server (proxies `/api` → 4747) — but the single built server is sufficient for verification.

## Self-Review Notes

- Spec coverage: REST routes (Task 3), react-router (Task 5), react-hook-form form (Task 7), TipTap plain text (Task 6), all three types with every field incl. extras (Task 7), manager.update (Task 2), tests (Tasks 1-3), row-click→form replacing Modal (Task 8). Covered.
- `created_by`: spec says server-managed; current `add*`/CLI set it from a CLI flag, not required. The write router does not set `created_by` (no authenticated user on the dashboard) — acceptable; `created_at` is set. If `created_by` should be `"dashboard"`, add it in the POST handler's `next` object.
- Out of scope confirmed: channel-scoped automations (`addToChannel`) untouched; the form only writes to `automations.yml`.
