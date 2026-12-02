import type { PageId } from '../types';

const NAV: { id: PageId; label: string; icon: string }[] = [
  { id: 'home', label: '首页', icon: '⌂' },
  { id: 'tasks', label: '任务', icon: '☷' },
  { id: 'calendar', label: '日历', icon: '▦' },
  { id: 'stats', label: '统计', icon: '▥' },
  { id: 'settings', label: '设置', icon: '⚙' },
];

export function Sidebar({
  page,
  onNavigate,
  activeTasks,
  todayPomodoros,
}: {
  page: PageId;
  onNavigate: (page: PageId) => void;
  activeTasks: number;
  todayPomodoros: number;
}) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <span className="brandmark">✦</span>
        <div>
          <b>FocusFlow</b>
          <small>专注当下，稳步前进</small>
        </div>
      </div>
      <div className="nav-caption">工作空间</div>
      <nav aria-label="主导航">
        {NAV.map((item) => (
          <button
            key={item.id}
            className={`nav ${page === item.id ? 'selected' : ''}`}
            onClick={() => onNavigate(item.id)}
            aria-current={page === item.id ? 'page' : undefined}
          >
            <span>{item.icon}</span>
            {item.label}
            {item.id === 'tasks' && activeTasks > 0 && <i>{activeTasks}</i>}
          </button>
        ))}
      </nav>
      <div className="sidebar-bottom">
        <div className="side-note">
          <span>✧</span>
          <p>
            每一份专注
            <br />
            都会有回响
          </p>
          <small>{todayPomodoros} 个番茄 · 今日</small>
        </div>
        <button className="profile" onClick={() => onNavigate('settings')}>
          <span>F</span>
          <div>
            <b>我的空间</b>
            <small>仅保存于此设备</small>
          </div>
        </button>
      </div>
    </aside>
  );
}