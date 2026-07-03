import { describe, it, expect, beforeEach } from 'vitest';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';
import { Hono } from 'hono';
import { paths } from '../paths';
import { createApiRouter } from './api';

// Mirror how server.ts wires the app: the JSON API under `/api`, then a
// catch-all that serves the SPA. This is exactly the shape where a missing or
// unmounted route silently falls through to `index.html` instead of erroring —
// the failure mode that made the edit form load blank. These tests assert every
// automation CRUD endpoint is actually reachable *through the /api mount* and is
// never shadowed by the SPA fallback.
let app: Hono;

beforeEach(() => {
  const file = paths.AUTOMATIONS_FILE;
  mkdirSync(dirname(file), { recursive: true });
  rmSync(paths.CHANNELS_FILE, { force: true });
  writeFileSync(file, 'schedules: []\ntriggers: []\nmention_triggers: []\n', 'utf-8');
  app = new Hono();
  app.route('/api', createApiRouter());
  app.get('*', (c) => c.text('SPA_FALLBACK', 200));
});

const json = (method: string, path: string, body?: unknown) =>
  app.request(path, {
    method,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });

const schedule = {
  name: 's1',
  enabled: true,
  cron: '0 6 * * *',
  channel: '#x',
  prompt: 'line one\n\nline two',
};
const trigger = { name: 't1', enabled: true, patterns: ['hi'], channels: ['#x'], prompt: 'p' };
const mention = { name: 'm1', enabled: true, user: 'owner', target_channel: '#x', prompt: 'p' };

describe('dashboard API wiring (through /api mount)', () => {
  it('serves the automations collection as JSON, not the SPA fallback', async () => {
    const res = await json('GET', '/api/automations');
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      schedules: unknown[];
      triggers: unknown[];
      mention_triggers: unknown[];
      defaultModel: string;
    };
    expect(body.schedules).toEqual([]);
    expect(body.triggers).toEqual([]);
    expect(body.mention_triggers).toEqual([]);
    expect(typeof body.defaultModel).toBe('string');
  });

  it('runs a full schedule lifecycle: create → read → rename → delete', async () => {
    // Create
    const created = await json('POST', '/api/automations/schedule', schedule);
    expect(created.status).toBe(201);

    // Read the single item back — this is the route that used to fall through to
    // the SPA. It must return JSON, and the multi-line prompt must round-trip.
    const read = await json('GET', '/api/automations/schedule/s1');
    expect(read.status).toBe(200);
    const item = (await read.json()) as { prompt: string; created_at?: string };
    expect(item.prompt).toBe('line one\n\nline two');
    expect(item.created_at).toBeTruthy();

    // Rename via PUT (s1 → s2)
    const renamed = await json('PUT', '/api/automations/schedule/s1', {
      ...schedule,
      name: 's2',
    });
    expect(renamed.status).toBe(200);
    expect((await json('GET', '/api/automations/schedule/s1')).status).toBe(404);
    expect((await json('GET', '/api/automations/schedule/s2')).status).toBe(200);

    // Delete
    expect((await json('DELETE', '/api/automations/schedule/s2')).status).toBe(200);
    expect((await json('GET', '/api/automations/schedule/s2')).status).toBe(404);
  });

  it('creates triggers and mention-triggers through /api and lists them', async () => {
    expect((await json('POST', '/api/automations/trigger', trigger)).status).toBe(201);
    expect((await json('POST', '/api/automations/mention-trigger', mention)).status).toBe(201);

    const list = (await (await json('GET', '/api/automations')).json()) as {
      triggers: { name: string }[];
      mention_triggers: { name: string }[];
    };
    expect(list.triggers.map((t) => t.name)).toContain('t1');
    expect(list.mention_triggers.map((m) => m.name)).toContain('m1');
  });

  it('returns a JSON 404 (not the SPA fallback) for a missing automation', async () => {
    const res = await json('GET', '/api/automations/schedule/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toContain('application/json');
    expect((await res.json()) as { error: string }).toEqual({ error: 'not found' });
  });

  it('rejects an invalid schedule with 400 + errors', async () => {
    const res = await json('POST', '/api/automations/schedule', { ...schedule, cron: '' });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { errors: string[] };
    expect(body.errors.length).toBeGreaterThan(0);
  });

  it('rejects an unknown automation type with 400', async () => {
    const res = await json('POST', '/api/automations/bogus', schedule);
    expect(res.status).toBe(400);
  });
});
