import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import cronstrue from 'cronstrue';
import { api, getActiveProfile } from './api';
import type { ChannelRow, MentionTrigger, Schedule, SessionRow, Trigger } from './api';
import { DataTable, TableSkeleton, type ColumnDef } from './DataTable';

/** Capitalise the first character, e.g. "sonnet" → "Sonnet". */
function cap(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

/** Human-readable cron, e.g. "0 6 * * 6" → "At 06:00 AM, only on Saturday". */
function humanCron(expr: string): string {
  try {
    return cronstrue.toString(expr, { verbose: false });
  } catch {
    return expr;
  }
}

/** Generic async-state wrapper so every view handles loading/error uniformly. */
function Async<T>({
  q,
  skeleton,
  children,
}: {
  q: { isLoading: boolean; error: unknown; data: T | undefined };
  skeleton?: React.ReactNode;
  children: (data: T) => React.ReactNode;
}) {
  if (q.isLoading) return <>{skeleton ?? <p className="muted">Loading…</p>}</>;
  if (q.error) return <p className="error">{String((q.error as Error).message ?? q.error)}</p>;
  if (!q.data) return null;
  return <>{children(q.data)}</>;
}

function Badge({ on, label }: { on: boolean; label?: string }) {
  return <span className={`badge ${on ? 'on' : 'off'}`}>{label ?? (on ? 'yes' : 'no')}</span>;
}

/** Model cell: explicit model shown plainly, fallback to the profile default (dimmed). */
function modelCell(model: string | undefined, defaultModel: string) {
  return model ? cap(model) : <span className="small">{cap(defaultModel)}</span>;
}

export function ChannelsView() {
  const q = useQuery({ queryKey: [getActiveProfile(), 'channels'], queryFn: api.channels });
  return (
    <Async q={q} skeleton={<TableSkeleton cols={4} />}>
      {(d) => {
        const configured = d.channels.filter((c) => c.configured).length;
        return (
          <ChannelsTable
            channels={d.channels}
            defaultModel={d.defaultModel}
            configured={configured}
          />
        );
      }}
    </Async>
  );
}

function ChannelsTable({
  channels,
  defaultModel,
  configured,
}: {
  channels: ChannelRow[];
  defaultModel: string;
  configured: number;
}) {
  const columns = useMemo<ColumnDef<ChannelRow>[]>(
    () => [
      {
        id: 'status',
        accessorFn: (c) => (c.configured ? 'Configured' : 'On defaults'),
        header: 'Status',
        cell: (i) => i.getValue() as string,
      },
      {
        accessorKey: 'name',
        header: 'Channel',
        cell: (i) => `#${i.getValue()}`,
      },
      {
        id: 'cwd',
        accessorFn: (c) => c.cwd ?? '—',
        header: 'cwd',
        cell: (i) => <span className="mono small">{i.getValue() as string}</span>,
      },
      {
        id: 'model',
        accessorFn: (c) => c.model ?? defaultModel,
        header: 'Model',
        cell: (i) => modelCell(i.row.original.model, defaultModel),
      },
      {
        id: 'access',
        accessorFn: (c) => (c.access ? JSON.stringify(c.access) : '—'),
        header: 'Access',
        cell: (i) => i.getValue() as string,
      },
    ],
    [defaultModel],
  );

  return (
    <>
      <p className="muted">
        {channels.length} channels · {configured} configured · {channels.length - configured} on
        defaults
      </p>
      <DataTable
        columns={columns}
        data={channels}
        getRowId={(c) => c.id}
        initialGrouping={['status']}
        hiddenColumns={['status']}
        initialSorting={[{ id: 'status', desc: false }]}
        searchPlaceholder="Search channels…"
      />
    </>
  );
}

export function AutomationsView() {
  const q = useQuery({ queryKey: [getActiveProfile(), 'automations'], queryFn: api.automations });
  const navigate = useNavigate();
  return (
    <Async q={q} skeleton={<TableSkeleton cols={4} />}>
      {(d) => (
        <>
          <div className="row">
            <h3>Schedules ({d.schedules.length})</h3>
            <button onClick={() => navigate('/automations/schedule/new')}>New schedule</button>
          </div>
          <p className="caption">
            Run a prompt on a cron schedule, posting the result to a channel. Click a row to edit it.
          </p>
          <SchedulesTable schedules={d.schedules} defaultModel={d.defaultModel} navigate={navigate} />

          <div className="row">
            <h3>Triggers ({d.triggers.length})</h3>
            <button onClick={() => navigate('/automations/trigger/new')}>New trigger</button>
          </div>
          <p className="caption">
            Fire when a message's text matches a pattern (top-level messages only) and respond in
            the same channel.
          </p>
          <TriggersTable triggers={d.triggers} navigate={navigate} />

          <div className="row">
            <h3>Mention triggers ({d.mention_triggers.length})</h3>
            <button onClick={() => navigate('/automations/mention-trigger/new')}>
              New mention trigger
            </button>
          </div>
          <p className="caption">
            Fire when a specific user is @-mentioned (any channel, including thread replies) and
            forward a summary to a separate channel.
          </p>
          <MentionTriggersTable triggers={d.mention_triggers} navigate={navigate} />

          <Outlet />
        </>
      )}
    </Async>
  );
}

type Nav = ReturnType<typeof useNavigate>;

function SchedulesTable({
  schedules,
  defaultModel,
  navigate,
}: {
  schedules: Schedule[];
  defaultModel: string;
  navigate: Nav;
}) {
  const columns = useMemo<ColumnDef<Schedule>[]>(
    () => [
      { id: 'channel', accessorFn: (s) => s.channelLabel, header: 'Channel', cell: (i) => i.getValue() as string },
      { accessorKey: 'name', header: 'Name', cell: (i) => i.getValue() as string },
      { id: 'enabled', accessorFn: (s) => s.enabled, header: 'Enabled', cell: (i) => <Badge on={i.getValue() as boolean} /> },
      {
        id: 'when',
        accessorFn: (s) => s.cron,
        header: 'When',
        cell: (i) => (
          <>
            <div>{humanCron(i.row.original.cron)}</div>
            <div className="mono small">{i.row.original.cron}</div>
          </>
        ),
      },
      { id: 'model', accessorFn: (s) => s.model ?? defaultModel, header: 'Model', cell: (i) => modelCell(i.row.original.model, defaultModel) },
    ],
    [defaultModel],
  );
  return (
    <DataTable
      columns={columns}
      data={schedules}
      getRowId={(s) => s.name}
      initialGrouping={['channel']}
      hiddenColumns={['channel']}
      onRowClick={(s) => navigate(`/automations/schedule/${encodeURIComponent(s.name)}/edit`)}
      searchPlaceholder="Search schedules…"
    />
  );
}

function TriggersTable({ triggers, navigate }: { triggers: Trigger[]; navigate: Nav }) {
  const columns = useMemo<ColumnDef<Trigger>[]>(
    () => [
      { accessorKey: 'name', header: 'Name', cell: (i) => i.getValue() as string },
      { id: 'enabled', accessorFn: (t) => t.enabled, header: 'Enabled', cell: (i) => <Badge on={i.getValue() as boolean} /> },
      { id: 'patterns', accessorFn: (t) => t.patterns.join(', '), header: 'Patterns', cell: (i) => <span className="small">{i.getValue() as string}</span> },
      { id: 'channels', accessorFn: (t) => t.channels.join(', '), header: 'Channels', cell: (i) => <span className="mono small">{i.getValue() as string}</span> },
      { id: 'cooldown', accessorFn: (t) => t.cooldown, header: 'Cooldown', cell: (i) => `${i.getValue()}s` },
    ],
    [],
  );
  return (
    <DataTable
      columns={columns}
      data={triggers}
      getRowId={(t) => t.name}
      onRowClick={(t) => navigate(`/automations/trigger/${encodeURIComponent(t.name)}/edit`)}
      searchPlaceholder="Search triggers…"
    />
  );
}

function MentionTriggersTable({ triggers, navigate }: { triggers: MentionTrigger[]; navigate: Nav }) {
  const columns = useMemo<ColumnDef<MentionTrigger>[]>(
    () => [
      { accessorKey: 'name', header: 'Name', cell: (i) => i.getValue() as string },
      { id: 'enabled', accessorFn: (m) => m.enabled, header: 'Enabled', cell: (i) => <Badge on={i.getValue() as boolean} /> },
      { accessorKey: 'user', header: 'User', cell: (i) => <span className="mono">{i.getValue() as string}</span> },
      { accessorKey: 'target_channel', header: 'Target', cell: (i) => <span className="mono">{i.getValue() as string}</span> },
    ],
    [],
  );
  return (
    <DataTable
      columns={columns}
      data={triggers}
      getRowId={(m) => m.name}
      onRowClick={(m) => navigate(`/automations/mention-trigger/${encodeURIComponent(m.name)}/edit`)}
      searchPlaceholder="Search mention triggers…"
    />
  );
}

export function ProfilesView() {
  const q = useQuery({ queryKey: ['profiles'], queryFn: api.profiles });
  return (
    <Async q={q}>
      {(d) => (
        <table>
          <thead>
            <tr>
              <th>Profile</th>
              <th>Active</th>
              <th>Service</th>
            </tr>
          </thead>
          <tbody>
            {d.profiles.map((p) => (
              <tr key={p.name}>
                <td>{p.name}</td>
                <td>
                  <Badge on={p.active} label={p.active ? 'viewing' : '—'} />
                </td>
                <td>
                  <Badge on={p.running} label={p.running ? 'running' : 'stopped'} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Async>
  );
}

export function SessionsView() {
  const q = useQuery({ queryKey: [getActiveProfile(), 'sessions'], queryFn: api.sessions });
  const columns = useMemo<ColumnDef<SessionRow>[]>(
    () => [
      { id: 'channel', accessorFn: (s) => s.channelLabel, header: 'Channel', cell: (i) => i.getValue() as string },
      { accessorKey: 'threadTs', header: 'Thread', cell: (i) => <span className="mono small">{i.getValue() as string}</span> },
      { id: 'session', accessorFn: (s) => s.sessionId, header: 'Session', cell: (i) => <span className="mono small">{(i.getValue() as string).slice(0, 8)}…</span> },
      { accessorKey: 'updatedAt', header: 'Updated', cell: (i) => <span className="small">{i.getValue() as string}</span> },
    ],
    [],
  );
  return (
    <Async q={q} skeleton={<TableSkeleton cols={4} />}>
      {(d) => (
        <>
          <p className="muted">{d.sessions.length} sessions</p>
          <DataTable
            columns={columns}
            data={d.sessions}
            getRowId={(s) => `${s.channelId}:${s.threadTs}`}
            initialGrouping={['channel']}
            hiddenColumns={['channel']}
            initialSorting={[{ id: 'updatedAt', desc: true }]}
            searchPlaceholder="Search sessions…"
          />
        </>
      )}
    </Async>
  );
}

export function LogsView() {
  const [error, setError] = useState(false);
  const [filter, setFilter] = useState('');
  const q = useQuery({ queryKey: [getActiveProfile(), 'logs', error], queryFn: () => api.logs(error) });
  return (
    <>
      <div className="row">
        <button className={error ? '' : 'active'} onClick={() => setError(false)}>
          custie.log
        </button>
        <button className={error ? 'active' : ''} onClick={() => setError(true)}>
          custie-error.log
        </button>
        <input
          className="dt-search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter lines…"
        />
      </div>
      <Async q={q} skeleton={<TableSkeleton cols={1} rows={10} />}>
        {(d) => {
          if (!d.exists) return <p className="muted">No log file at {d.file}</p>;
          const needle = filter.toLowerCase();
          const lines = needle
            ? d.lines.filter((l) => l.toLowerCase().includes(needle))
            : d.lines;
          return (
            <pre className="logs">
              {lines.length ? lines.join('\n') : '(no matching lines)'}
            </pre>
          );
        }}
      </Async>
    </>
  );
}
