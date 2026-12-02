import { useEffect, useState } from 'react';
import { AppStoreProvider, useApp } from './store/AppStore';
import { UIProvider } from './components/UIProvider';
import { TimerProvider } from './hooks/TimerProvider';
import { useTheme } from './hooks/useTheme';
import { Sidebar } from './components/Sidebar';
import { Topbar } from './components/Topbar';
import { HomePage } from './pages/HomePage';
import { TasksPage } from './pages/TasksPage';
import { CalendarPage } from './pages/CalendarPage';
import { StatsPage } from './pages/StatsPage';
import { SettingsPage } from './pages/SettingsPage';
import type { PageId } from './types';
import { todayKey } from './lib/date';

export default function App() {
  return (
    <AppStoreProvider>
      <UIProvider>
        <TimerProvider>
          <Shell />
        </TimerProvider>
      </UIProvider>
    </AppStoreProvider>
  );
}

function Shell() {
  const { data, ready, setSettings } = useApp();
  const [page, setPage] = useState<PageId>('home');
  const [focusMode, setFocusMode] = useState(false);
  useTheme(data.settings.theme);

  useEffect(() => {
    const onChange = () => {
      if (!document.fullscreenElement) setFocusMode(false);
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const enterFocus = async () => {
    setFocusMode(true);
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
    } catch {
      /* fullscreen is optional; the immersive layout still works */
    }
  };

  const exitFocus = async () => {
    setFocusMode(false);
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
    } catch {
      /* ignore */
    }
  };

  const toggleTheme = () => {
    const dark = document.documentElement.dataset.theme === 'dark';
    setSettings({ theme: dark ? 'light' : 'dark' });
  };

  if (!ready) {
    return (
      <div className="loading-screen">
        <span className="brandmark">✦</span>
        <b>FocusFlow</b>
        <small>正在读取此设备上的数据…</small>
      </div>
    );
  }

  const activeTasks = data.tasks.filter((task) => !task.done).length;
  const todayPomodoros = data.sessions.filter((session) => session.date === todayKey()).length;

  return (
    <div className={`shell${focusMode ? ' focus-mode' : ''}`}>
      {!focusMode && (
        <Sidebar
          page={page}
          onNavigate={(next) => {
            setPage(next);
            window.scrollTo({ top: 0 });
          }}
          activeTasks={activeTasks}
          todayPomodoros={todayPomodoros}
        />
      )}
      <main className="main">
        <Topbar
          page={page}
          theme={data.settings.theme}
          focusMode={focusMode}
          onToggleTheme={toggleTheme}
          onExitFocus={() => void exitFocus()}
        />
        {page === 'home' && (
          <HomePage onEnterFocus={() => void enterFocus()} goTasks={() => setPage('tasks')} />
        )}
        {page === 'tasks' && <TasksPage goHome={() => setPage('home')} />}
        {page === 'calendar' && <CalendarPage />}
        {page === 'stats' && <StatsPage />}
        {page === 'settings' && <SettingsPage />}
      </main>
    </div>
  );
}