import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { NavLink, Navigate, Routes, Route } from 'react-router-dom';
import Select, { type StylesConfig } from 'react-select';
import { api, getActiveProfile, setActiveProfile } from './api';
import { ChannelsView, AutomationsView, ProfilesView, SessionsView, LogsView } from './views';
import { AutomationForm } from './AutomationForm';

const TABS = [
  { to: '/channels', label: 'Channels' },
  { to: '/automations', label: 'Automations' },
  { to: '/profiles', label: 'Profiles' },
  { to: '/sessions', label: 'Sessions' },
  { to: '/logs', label: 'Logs' },
] as const;

interface ProfileOption {
  value: string;
  label: string;
  running: boolean;
}

// react-select themed to match the dashboard's dark palette (see styles.css).
const selectStyles: StylesConfig<ProfileOption, false> = {
  control: (base) => ({
    ...base,
    minWidth: 160,
    minHeight: 30,
    background: 'var(--panel)',
    borderColor: 'var(--border)',
    boxShadow: 'none',
    ':hover': { borderColor: 'var(--accent)' },
  }),
  menu: (base) => ({ ...base, background: 'var(--panel)', border: '1px solid var(--border)' }),
  option: (base, state) => ({
    ...base,
    background: state.isSelected
      ? 'var(--accent)'
      : state.isFocused
        ? 'var(--border)'
        : 'transparent',
    color: 'var(--text)',
    cursor: 'pointer',
  }),
  singleValue: (base) => ({ ...base, color: 'var(--text)' }),
  dropdownIndicator: (base) => ({ ...base, color: 'var(--muted)', padding: 4 }),
  indicatorSeparator: (base) => ({ ...base, background: 'var(--border)' }),
};

// A profile row: coloured dot (green = service running, grey = stopped) + name.
function ProfileLabel({ label, running }: ProfileOption) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
      <span
        title={running ? 'service running' : 'service stopped'}
        style={{
          width: 8,
          height: 8,
          borderRadius: '50%',
          background: running ? 'var(--on)' : 'var(--off)',
        }}
      />
      {label}
    </span>
  );
}

export function App() {
  const qc = useQueryClient();
  const profiles = useQuery({ queryKey: ['profiles'], queryFn: api.profiles });
  const [selected, setSelected] = useState<string | null>(getActiveProfile());

  // With no explicit selection yet, reflect the server's default profile in the
  // dropdown (display only — requests stay on the default until the user picks).
  useEffect(() => {
    if (selected || !profiles.data) return;
    const active = profiles.data.profiles.find((p) => p.active)?.name;
    if (active) setSelected(active);
  }, [profiles.data, selected]);

  // Switch the viewed profile: point the API helper at it, then refetch every
  // query so the whole dashboard reloads from the new profile's data.
  const onSwitch = (name: string) => {
    setSelected(name);
    setActiveProfile(name);
    qc.invalidateQueries();
  };

  const options: ProfileOption[] = (profiles.data?.profiles ?? []).map((p) => ({
    value: p.name,
    label: p.name,
    running: p.running,
  }));
  const value = options.find((o) => o.value === selected) ?? null;

  return (
    <div className="app">
      <header>
        <h1>Custie</h1>
        <label className="profile">
          profile:{' '}
          <Select<ProfileOption>
            classNamePrefix="profile-select"
            styles={selectStyles}
            options={options}
            value={value}
            onChange={(opt) => opt && onSwitch(opt.value)}
            isSearchable={false}
            formatOptionLabel={(opt) => <ProfileLabel {...opt} />}
            placeholder="…"
          />
        </label>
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
          <Route path="/automations" element={<AutomationsView />}>
            <Route path=":type/new" element={<AutomationForm />} />
            <Route path=":type/:name/edit" element={<AutomationForm />} />
          </Route>
          <Route path="/profiles" element={<ProfilesView />} />
          <Route path="/sessions" element={<SessionsView />} />
          <Route path="/logs" element={<LogsView />} />
        </Routes>
      </main>
    </div>
  );
}
