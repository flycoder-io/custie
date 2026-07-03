// Typed fetch helpers for the read-only dashboard API (Phase 1).

export interface ChannelRow {
  id: string;
  name: string;
  purpose?: string;
  member: boolean;
  configured: boolean;
  cwd?: string;
  access?: unknown;
  model?: string;
}

export interface Schedule {
  name: string;
  enabled: boolean;
  cron: string;
  channel: string;
  channelLabel: string;
  timezone?: string;
  model?: string;
  prompt: string;
}

export interface Trigger {
  name: string;
  enabled: boolean;
  patterns: string[];
  channels: string[];
  cooldown: number;
  prompt: string;
}

export interface MentionTrigger {
  name: string;
  enabled: boolean;
  user: string;
  target_channel: string;
  prompt: string;
}

export interface ProfileRow {
  name: string;
  active: boolean;
  running: boolean;
}

export interface SessionRow {
  channelId: string;
  channelLabel: string;
  threadTs: string;
  sessionId: string;
  createdAt: string;
  updatedAt: string;
}

// The profile the dashboard is currently viewing. A single dashboard process
// serves every profile; the header dropdown sets this, and each request carries
// it as `?profile=` so the backend reads the matching config/db. `null` means
// "let the server use its default profile". Seeded from localStorage so the
// first render already targets the last-viewed profile.
let activeProfile: string | null =
  typeof localStorage !== 'undefined' ? localStorage.getItem('custie.profile') : null;

export function getActiveProfile(): string | null {
  return activeProfile;
}

export function setActiveProfile(profile: string | null): void {
  activeProfile = profile;
  if (typeof localStorage === 'undefined') return;
  if (profile) localStorage.setItem('custie.profile', profile);
  else localStorage.removeItem('custie.profile');
}

/** Append the active profile as a query param, preserving any existing query. */
function withProfile(path: string): string {
  if (!activeProfile) return path;
  const sep = path.includes('?') ? '&' : '?';
  return `${path}${sep}profile=${encodeURIComponent(activeProfile)}`;
}

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`/api${withProfile(path)}`);
  if (!res.ok) throw new Error(`${path} → ${res.status}`);
  return res.json() as Promise<T>;
}

export type AutomationType = 'schedule' | 'trigger' | 'mention-trigger';

async function mutate<T>(path: string, method: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${withProfile(path)}`, {
    method,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    let msg = `${path} → ${res.status}`;
    try {
      const j = (await res.json()) as { errors?: string[]; error?: string };
      msg = Array.isArray(j.errors) ? j.errors.join('; ') : (j.error ?? msg);
    } catch {
      /* non-JSON error body */
    }
    throw new Error(msg);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

export const api = {
  profile: () => get<{ profile: string }>('/profile'),
  channels: () => get<{ channels: ChannelRow[]; defaultModel: string }>('/channels'),
  automations: () =>
    get<{
      schedules: Schedule[];
      triggers: Trigger[];
      mention_triggers: MentionTrigger[];
      defaultModel: string;
    }>('/automations'),
  profiles: () => get<{ profiles: ProfileRow[] }>('/profiles'),
  sessions: () => get<{ sessions: SessionRow[] }>('/sessions'),
  logs: (error: boolean) =>
    get<{ file: string; exists: boolean; size: number; lines: string[] }>(
      `/logs?limit=400&error=${error}`,
    ),
  getAutomation: (type: AutomationType, name: string) =>
    get<Schedule | Trigger | MentionTrigger>(`/automations/${type}/${encodeURIComponent(name)}`),
  createAutomation: (type: AutomationType, body: unknown) =>
    mutate(`/automations/${type}`, 'POST', body),
  updateAutomation: (type: AutomationType, name: string, body: unknown) =>
    mutate(`/automations/${type}/${encodeURIComponent(name)}`, 'PUT', body),
  deleteAutomation: (type: AutomationType, name: string) =>
    mutate(`/automations/${type}/${encodeURIComponent(name)}`, 'DELETE'),
};
