import type { PageId, ThemeMode } from '../types';
import { PAGE_LABEL } from '../types';

export function Topbar({
  page,
  theme,
  focusMode,
  onToggleTheme,
  onExitFocus,
}: {
  page: PageId;
  theme: ThemeMode;
  focusMode: boolean;
  onToggleTheme: () => void;
  onExitFocus: () => void;
}) {
  const today = new Date().toLocaleDateString('zh-CN', {
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  });
  const dark = theme === 'dark';

  return (
    <header className="topbar">
      <div>
        {focusMode ? (
          <>
            <i className="live" /> 专注模式
          </>
        ) : (
          <>
            FocusFlow <em>/</em> <b>{PAGE_LABEL[page]}</b>
          </>
        )}
      </div>
      <section>
        {!focusMode && <span className="date-chip">◷　{today}</span>}
        <button
          className="icon-btn"
          title={dark ? '切换到浅色主题' : '切换到深色主题'}
          aria-label={dark ? '切换到浅色主题' : '切换到深色主题'}
          onClick={onToggleTheme}
        >
          {dark ? '☼' : '☾'}
        </button>
        {focusMode && (
          <button className="btn soft" onClick={onExitFocus}>
            退出专注模式
          </button>
        )}
      </section>
    </header>
  );
}