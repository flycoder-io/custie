import { describe, it, expect, beforeEach } from 'vitest';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';
import { Hono } from 'hono';
import { paths } from '../paths';
import { createAutomationWriteRouter } from './automations-routes';

let app: Hono;

beforeEach(() => {
  const file = paths.AUTOMATIONS_FILE;
  mkdirSync(dirname(file), { recursive: true });
  rmSync(paths.CHANNELS_FILE, { force: true });
  writeFileSync(file, 'schedules: []\ntriggers: []\nmention_triggers: []\n', 'utf-8');
  app = new Hono().route('/automations', createAutomationWriteRouter());
});

const schedule = { name: 's1', enabled: true, cron: '0 6 * * *', prompt: 'hi', channel: '#x' };

function post(body: unknown) {
  return app.request('/automations/schedule', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('automation write routes', () => {
  it('creates a schedule (201)', async () => {
    const res = await post(schedule);
    expect(res.status).toBe(201);
  });

  it('rejects invalid schedule (400 with errors)', async () => {
    const res = await post({ ...schedule, cron: '' });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { errors: string[] };
    expect(body.errors.length).toBeGreaterThan(0);
  });

  it('409 on duplicate name', async () => {
    await post(schedule);
    const res = await post(schedule);
    expect(res.status).toBe(409);
  });

  it('updates then deletes', async () => {
    await post(schedule);
    const put = await app.request('/automations/schedule/s1', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...schedule, cron: '0 9 * * *' }),
    });
    expect(put.status).toBe(200);
    const del = await app.request('/automations/schedule/s1', { method: 'DELETE' });
    expect(del.status).toBe(200);
    const get = await app.request('/automations/schedule/s1');
    expect(get.status).toBe(404);
  });
});
