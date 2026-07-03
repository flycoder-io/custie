import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { NavLink, Navigate, Routes, Route } from 'react-router-dom';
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

  return (
    <div className="app">
      <header>
        <h1>Custie</h1>
        <label className="profile">
          profile:{' '}
          <select
            className="profile-select"
            value={selected ?? ''}
            onChange={(e) => onSwitch(e.target.value)}
          >
            {!selected && (
              <option value="" disabled>
                …
              </option>
            )}
            {profiles.data?.profiles.map((p) => (
              <option key={p.name} value={p.name}>
                {p.name}
                {p.running ? ' ●' : ''}
              </option>
            ))}
          </select>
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
