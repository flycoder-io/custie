import Database from 'better-sqlite3';

export interface Session {
  channelId: string;
  threadTs: string;
  sessionId: string;
  createdAt: string;
  updatedAt: string;
}

export class SessionStore {
  private db: Database.Database;

  constructor(dbPath: string) {
    this.db = new Database(dbPath);
    this.db.pragma('journal_mode = WAL');
    this.init();
  }

  private init(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS sessions (
        channel_id TEXT NOT NULL,
        thread_ts TEXT NOT NULL,
        session_id TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (channel_id, thread_ts)
      )
    `);

    // Per-thread `!model <name>` override (see commands.ts `parseModelCommand`).
    // Deliberately a separate table, not a column on `sessions` — a `!model`
    // command can be the very first message in a thread, before any session
    // (and its NOT NULL session_id) exists yet.
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS model_overrides (
        channel_id TEXT NOT NULL,
        thread_ts TEXT NOT NULL,
        model TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (channel_id, thread_ts)
      )
    `);
  }

  getSession(channelId: string, threadTs: string): Session | undefined {
    const row = this.db
      .prepare('SELECT * FROM sessions WHERE channel_id = ? AND thread_ts = ?')
      .get(channelId, threadTs) as
      | {
          channel_id: string;
          thread_ts: string;
          session_id: string;
          created_at: string;
          updated_at: string;
        }
      | undefined;

    if (!row) return undefined;

    return {
      channelId: row.channel_id,
      threadTs: row.thread_ts,
      sessionId: row.session_id,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  saveSession(channelId: string, threadTs: string, sessionId: string): void {
    this.db
      .prepare(
        `INSERT INTO sessions (channel_id, thread_ts, session_id)
         VALUES (?, ?, ?)
         ON CONFLICT (channel_id, thread_ts)
         DO UPDATE SET session_id = excluded.session_id, updated_at = datetime('now')`,
      )
      .run(channelId, threadTs, sessionId);
  }

  /** All sessions, newest activity first. Read-only listing for the dashboard. */
  listSessions(): Session[] {
    const rows = this.db
      .prepare('SELECT * FROM sessions ORDER BY updated_at DESC')
      .all() as {
      channel_id: string;
      thread_ts: string;
      session_id: string;
      created_at: string;
      updated_at: string;
    }[];

    return rows.map((row) => ({
      channelId: row.channel_id,
      threadTs: row.thread_ts,
      sessionId: row.session_id,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }

  deleteSession(channelId: string, threadTs: string): void {
    this.db
      .prepare('DELETE FROM sessions WHERE channel_id = ? AND thread_ts = ?')
      .run(channelId, threadTs);
  }

  getModelOverride(channelId: string, threadTs: string): string | undefined {
    const row = this.db
      .prepare('SELECT model FROM model_overrides WHERE channel_id = ? AND thread_ts = ?')
      .get(channelId, threadTs) as { model: string } | undefined;
    return row?.model;
  }

  setModelOverride(channelId: string, threadTs: string, model: string): void {
    this.db
      .prepare(
        `INSERT INTO model_overrides (channel_id, thread_ts, model)
         VALUES (?, ?, ?)
         ON CONFLICT (channel_id, thread_ts)
         DO UPDATE SET model = excluded.model, updated_at = datetime('now')`,
      )
      .run(channelId, threadTs, model);
  }

  clearModelOverride(channelId: string, threadTs: string): void {
    this.db
      .prepare('DELETE FROM model_overrides WHERE channel_id = ? AND thread_ts = ?')
      .run(channelId, threadTs);
  }

  close(): void {
    this.db.close();
  }
}
