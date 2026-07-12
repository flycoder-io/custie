# Custie - Claude Code Project Guide

## What This Is

Slack bot that bridges Slack messages to Claude Code via the Claude CLI. Users mention the bot or DM it; messages are queued per-thread, sent to Claude, and responses are posted back to Slack.

## Architecture

```
Slack (Socket Mode) → listeners.ts → MessageQueue → agent.ts (Claude CLI) → formatters.ts → Slack
                                                        ↕
                                                  session-store.ts (SQLite)
```

- **CLI entry:** `src/cli.ts` — parses commands and delegates to `src/commands/`
- **Server entry:** `src/index.ts` — exports `startServer()` for the `start` command
- **Paths:** `src/paths.ts` — XDG-compliant path management (`~/.config/custie/`, `~/.local/share/custie/`)
- **Config:** `src/config.ts` — loads env files (XDG config.env → repo .env → process env)
- **Slack handling:** `src/slack/listeners.ts` registers `app_mention` and `message` event handlers
- **Claude integration:** `src/claude/agent.ts` spawns the Claude CLI (`claude -p`) as a subprocess
- **Session storage:** `src/store/session-store.ts` uses better-sqlite3 with WAL mode
- **Message queue:** `src/queue/message-queue.ts` ensures serial processing per thread
- **Formatters:** `src/slack/formatters.ts` converts Markdown to Slack mrkdwn and splits long messages

## CLI Commands

```bash
custie start             # Start the Slack bot server
custie setup             # Interactive setup (guided or browser-automated)
custie install           # Install as system service (launchd on macOS, systemd on Linux)
custie uninstall         # Remove the system service
custie upgrade           # Upgrade to the latest version
custie prompt            # Edit the system prompt in $EDITOR
custie config            # Show resolved config (paths, loaded values with tokens masked)
custie config --edit     # Open config.env in $EDITOR
custie config --path     # Print the config file path
custie slack channels    # List channels the bot is in
custie slack users       # List workspace users
custie slack channel-info <name-or-id>  # Channel details
custie slack user-info <name-or-id>     # User details
custie slack history <name-or-id>      # Read channel messages (--today, --limit, --oldest, --latest)
custie slack thread <name-or-id> <ts>  # Read a thread (parent + all replies)
custie slack post --channel <ch> --text <text>  # Post a message
custie slack upload --channel <ch> --file <path>  # Upload an image, resized to a sane display width
custie profiles          # List instances and their service status
```

### Profiles (multiple instances)

Custie can run multiple independent instances on one machine, each with its own
config, database, automations, logs, and system service. Pass `--profile <name>`
(or `-p <name>`) to any command:

```bash
custie setup --profile flycoder      # Configure a second instance
custie install --profile flycoder    # Install its own launchd/systemd service
custie config --profile flycoder     # Inspect its resolved paths
```

The unnamed `default` profile keeps the original flat paths, so existing
single-instance installs need no migration. Named profiles are namespaced under
`profiles/<name>/`. Resolution: `--profile` flag → `CUSTIE_PROFILE` env →
`default`. See `src/profile.ts` and `src/service.ts`.

## Development Commands

```bash
pnpm run dev             # Hot-reload development server (tsx)
pnpm run build           # Compile to dist/ (tsup, ESM)
pnpm start               # Run compiled CLI (custie start)
pnpm run reload          # Rebuild + restart the installed launchd service (macOS)
pnpm run lint            # oxlint
pnpm run format          # Prettier
```

`pnpm run reload` assumes the global `custie` bin is `npm link`-ed to this repo
(so `dist/` changes are picked up without reinstall). If `custie upgrade` has
overwritten the symlink, re-run `npm link` from the repo root.

## Key Patterns

- **Socket Mode** -- no webhooks or public URLs needed
- **Per-thread queuing** -- `MessageQueue` chains promises per `channelId:threadTs` key to prevent race conditions
- **Session resumption** -- Claude sessions are stored in SQLite keyed by `(channel_id, thread_ts)` and resumed via the CLI's `--resume` flag
- **Typing indicator** -- posts a "Thinking..." message first, then updates it with the response
- **Permission gating** -- `ALLOWED_USER_IDS` env var restricts access; empty means open to all
- **Bypass permissions** -- Claude runs with `--dangerously-skip-permissions` so it can operate autonomously
- **XDG paths** -- config in `~/.config/custie/`, data in `~/.local/share/custie/`

## Code Style

- TypeScript strict mode, ES2022 target, ESM modules
- Prettier: 100 char width, 2-space indent, single quotes, trailing commas, semicolons
- Linting: oxlint
- Use `export * from` for re-exports
- No `.js` suffix on relative imports (bundler module resolution)

## Environment Variables

Required: `SLACK_BOT_TOKEN`, `SLACK_APP_TOKEN`, `SLACK_SIGNING_SECRET`
Optional: `CLAUDE_CWD` (working directory for Claude), `ALLOWED_USER_IDS` (comma-separated), `OWNER_USER_ID`, `BOT_NAME`, `CLAUDE_CONFIG_DIR`, `MAX_TURNS`

## File Locations

- **Config file:** `~/.config/custie/config.env` (primary) or repo `.env` (fallback)
- **System prompt:** `~/.config/custie/prompt.md` (user-customized) or `system.default.md` (package default). Capabilities from `system.capabilities.md` are always appended at runtime.
- **Database:** `~/.local/share/custie/custie.db`
- **Logs:** `~/.local/share/custie/logs/`

## Database

SQLite file at `~/.local/share/custie/custie.db`. Single `sessions` table with composite PK `(channel_id, thread_ts)`. WAL journal mode for concurrent reads.

## Important Notes

- The bot only responds in channel threads where it was initially mentioned (won't jump into random threads)
- DMs always create/continue sessions; channel messages require an `@mention` to start
- Large responses are split at ~3900 chars (Slack limit is 4000)
- Bot messages and subtype messages are filtered out to prevent loops
