import { describe, it, expect, beforeEach } from 'vitest';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';
import { paths } from '../paths';
import { AutomationManager } from './manager';
import { loadAutomations } from './config';

// Start every test from an empty automations.yml in the temp config dir
// (XDG_CONFIG_HOME is redirected in vitest.config.ts).
beforeEach(() => {
  const file = paths.AUTOMATIONS_FILE;
  mkdirSync(dirname(file), { recursive: true });
  rmSync(paths.CHANNELS_FILE, { force: true });
  writeFileSync(file, 'schedules: []\ntriggers: []\nmention_triggers: []\n', 'utf-8');
});

function seedSchedule(name: string) {
  const m = new AutomationManager();
  m.addSchedule({ name, enabled: true, cron: '0 6 * * *', prompt: 'hi', channel: '#x' });
  return m;
}

describe('AutomationManager', () => {
  it('constructs', () => {
    expect(new AutomationManager()).toBeInstanceOf(AutomationManager);
  });
});

describe('AutomationManager.update', () => {
  it('replaces a schedule in place', () => {
    const m = seedSchedule('s1');
    m.update('schedule', 's1', {
      name: 's1',
      enabled: false,
      cron: '0 7 * * *',
      prompt: 'bye',
      channel: '#y',
    });
    const s = loadAutomations().schedules.find((x) => x.name === 's1');
    expect(s?.cron).toBe('0 7 * * *');
    expect(s?.enabled).toBe(false);
  });

  it('supports rename', () => {
    const m = seedSchedule('s1');
    m.update('schedule', 's1', {
      name: 's2',
      enabled: true,
      cron: '0 6 * * *',
      prompt: 'hi',
      channel: '#x',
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
        name: 's2',
        enabled: true,
        cron: '0 6 * * *',
        prompt: 'hi',
        channel: '#x',
      }),
    ).toThrow(/already exists/);
  });

  it('throws when the target is missing', () => {
    const m = new AutomationManager();
    expect(() =>
      m.update('schedule', 'nope', {
        name: 'nope',
        enabled: true,
        cron: '0 6 * * *',
        prompt: 'p',
        channel: '#x',
      }),
    ).toThrow(/not found/);
  });
});
