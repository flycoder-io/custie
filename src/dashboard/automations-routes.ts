import { Hono } from 'hono';
import { AutomationManager } from '../automations/manager';
import type { AnyAutomation } from '../automations/manager';

type Type = 'schedule' | 'trigger' | 'mention-trigger';
const TYPES: Type[] = ['schedule', 'trigger', 'mention-trigger'];

function isType(t: string): t is Type {
  return (TYPES as string[]).includes(t);
}

/** Strip client-controlled metadata; the server owns these. */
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

/**
 * Write routes for automations (CRUD over `automations.yml`). Mounted under
 * `/automations` alongside the read-only collection GET. Reuses
 * `AutomationManager`, so the bot's file watcher hot-reloads after every write.
 */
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
        created_at: (existing as { created_at?: string } | undefined)?.created_at,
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
