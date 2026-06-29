import { useQuery } from '@tanstack/react-query';
import { NavLink, Navigate, Routes, Route } from 'react-router-dom';
import { api } from './api';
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
  const profile = useQuery({ queryKey: ['profile'], queryFn: api.profile });

  return (
    <div className="app">
      <header>
        <h1>Custie</h1>
        <span className="profile">profile: {profile.data?.profile ?? '…'}</span>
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
          <Route path="/automations" element={<AutomationsView />} />
          <Route path="/automations/:type/new" element={<AutomationForm />} />
          <Route path="/automations/:type/:name/edit" element={<AutomationForm />} />
          <Route path="/profiles" element={<ProfilesView />} />
          <Route path="/sessions" element={<SessionsView />} />
          <Route path="/logs" element={<LogsView />} />
        </Routes>
      </main>
    </div>
  );
}
