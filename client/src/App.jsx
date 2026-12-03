import { useEffect, useState } from 'react';
import { AppProvider, useApp, useHash } from './store.jsx';
import { api } from './api.js';
import { Icon } from './components/ui.jsx';
import { Sprite } from './components/pixel.jsx';
import Login from './components/Login.jsx';
import TaskEditor from './components/TaskEditor.jsx';
import Home from './pages/Home.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Tasks from './pages/Tasks.jsx';
import Calendar from './pages/Calendar.jsx';
import Projects, { ProjectDetail } from './pages/Projects.jsx';
import Resources from './pages/Resources.jsx';
import Insights from './pages/Insights.jsx';
import Settings from './pages/Settings.jsx';

const NAV = [
  ['/', 'Home', 'home'],
  ['/dashboard', 'Dashboard', 'dashboard'],
  ['/tasks', 'My Tasks', 'tasks'],
  ['/calendar', 'Calendar', 'calendar'],
  ['/projects', 'Projects', 'projects'],
  ['/resources', 'Library', 'resources'],
  ['/insights', 'Insights', 'insights'],
  ['/settings', 'Settings', 'settings'],
];

const LOGO = ['########', '#......#', '#.....##', '#.#..#.#', '#.##.#.#', '#..#...#', '#......#', '########'];

export default function App() {
  const [auth, setAuth] = useState(null); // { required, authed, misconfigured }
  const check = () => api.auth.status().then(setAuth).catch(() => setAuth({ authed: true })); // unreachable server: let Shell show its own error
  useEffect(() => {
    check();
    window.addEventListener('auth-required', check);
    return () => window.removeEventListener('auth-required', check);
  }, []);
  if (!auth) return <div className="loading-screen"><span className="loading-text">Loading</span></div>;
  if (!auth.authed) return <Login onDone={check} misconfigured={auth.misconfigured} />;
  return <AppProvider><Shell /></AppProvider>;
}

function Shell() {
  const { settings, error, editing, openTask, closeTask, toast, reloadSettings } = useApp();
  const { path, params } = useHash();

  // Deep link: #/tasks?task=12 (used by notifications) opens the task.
  useEffect(() => { if (params.task) openTask(Number(params.task)); }, [params.task, openTask]);

  // Reminders: poll the server (works on serverless hosting). First poll only learns the position, so no backlog floods in.
  useEffect(() => {
    let since = null;
    const poll = async () => {
      try {
        const r = await api.reminders(since);
        for (const x of r.items) {
          toast(x.body, 'reminder', { title: x.title, task_id: x.task_id });
          if ('Notification' in window && Notification.permission === 'granted') {
            try {
              const n = new Notification(x.title, { body: x.body, tag: x.key });
              n.onclick = () => { window.focus(); if (x.task_id) openTask(x.task_id); };
            } catch { /* notifications unavailable in this context */ }
          }
        }
        since = r.next;
      } catch { /* offline or logged out: try again next tick */ }
    };
    poll();
    const timer = setInterval(poll, 30000);
    const wake = () => { if (document.visibilityState === 'visible') poll(); };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('reminders-poll', poll);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', wake); window.removeEventListener('reminders-poll', poll); };
  }, [toast, openTask]);

  if (!settings && !error) return <div className="loading-screen"><span className="loading-text">Loading</span></div>;

  let page;
  if (path.startsWith('/projects/')) page = <ProjectDetail id={Number(path.split('/')[2])} />;
  else page = { '/': <Home />, '/dashboard': <Dashboard />, '/tasks': <Tasks />, '/calendar': <Calendar />, '/projects': <Projects />, '/resources': <Resources />, '/insights': <Insights />, '/settings': <Settings /> }[path] || <Home />;

  // Read the live attribute at click time: it is stamped in an effect, so a render-time read can be one step stale.
  const toggleTheme = async () => {
    const dark = document.documentElement.dataset.theme === 'dark';
    try { await api.settings.update({ theme: dark ? 'light' : 'dark' }); await reloadSettings(); } catch { /* offline: ignore */ }
  };

  return (
    <div className="app">
      <button className="theme-toggle" onClick={toggleTheme} title="Switch light / dark theme" aria-label="Toggle theme">
        <Icon name="sun" className="sun" /><Icon name="moon" className="moon" /><i />
      </button>
      <Sidebar path={path} settings={settings} />
      <main className="main" key={path.split('/')[1] || 'home'}>
        {error && <div className="error-box" style={{ marginBottom: 16 }}>{error} — start the server with <code>npm start</code> (or start.bat) and reload.</div>}
        {page}
      </main>
      {editing && <TaskEditor target={editing} onClose={closeTask} />}
      <Toasts />
    </div>
  );
}

function Sidebar({ path, settings }) {
  return (
    <aside className="sidebar">
      <a className="brand" href="#/"><Sprite rows={LOGO} size={28} className="logo" title="Command Center" /><span>Command<br />Center</span></a>
      <nav className="nav">
        {NAV.map(([href, label, icon]) => (
          <a key={href} href={`#${href}`} className={(href === '/' ? path === '/' : path.startsWith(href)) ? 'active' : ''}>
            <Icon name={icon} /><span>{label}</span>
          </a>
        ))}
      </nav>
      <div className="sidebar-foot">
        <span className="tz">{settings?.timezone || ''}</span>
      </div>
    </aside>
  );
}

function Toasts() {
  const { toasts, dismiss, openTask } = useApp();
  if (!toasts.length) return null;
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`} onClick={() => { if (t.kind === 'reminder') { if (t.task_id) openTask(t.task_id); dismiss(t.id); } }}>
          {t.kind === 'reminder' && <Icon name="bell" style={{ color: 'var(--accent)', marginTop: 2 }} />}
          <div className="body">{t.title && <b>{t.title}</b>}{t.message}</div>
          <button className="icon-btn" onClick={(e) => { e.stopPropagation(); dismiss(t.id); }} aria-label="Dismiss"><Icon name="x" /></button>
        </div>
      ))}
    </div>
  );
}
