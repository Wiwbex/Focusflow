import { useEffect } from 'react';
import { useApp } from '../store/AppStore';
import { useTimer } from '../hooks/TimerProvider';
import { useUI } from '../components/UIProvider';
import { Metric, PriorityBadge, Progress } from '../components/ui';
import { dayKeyOf, minutesText, todayKey } from '../lib/date';
import { elapsedFocusMinutes, attributedTaskId } from '../lib/timer';
import type { Priority } from '../types';

const PHASE_TITLE = { focus: '专注时刻', short: '短暂休息', long: '好好放松' } as const;
const PHASE_DESC = {
  focus: '专注当下，把一件事做好。',
  short: '离开屏幕，给自己一点空间。',
  long: '做得很好，彻底放松一会儿。',
} as const;

const ORDER: Record<Priority, number> = { high: 0, medium: 1, low: 2 };

export function HomePage({
  onEnterFocus,
  goCalendar,
}: {
  onEnterFocus: () => void;
  goCalendar: () => void;
}) {
  const { data, setTimer, toggleTaskDone } = useApp();
  const { left, running, toggle, reset, skip } = useTimer();
  const { toast, confirm } = useUI();
  const { timer, settings, tasks, sessions } = data;

  const today = todayKey();
  const todaySessions = sessions.filter((session) => session.date === today);
  // 只统计今天完成的任务；昨天完成的任务保留在列表与历史里，但不计入「今日概览」。
  const doneToday = tasks.filter(
    (task) => task.done && task.completedAt !== null && dayKeyOf(task.completedAt) === today,
  ).length;
  const recordedMinutes = todaySessions.reduce((total, session) => total + session.minutes, 0);
  const totalSeconds = Math.max(1, timer.minutes * 60);
  // 本轮专注归属的任务：开始后即锁定，中途改下拉只影响下一轮，不会把这些分钟搬走。
  const focusTask = attributedTaskId(timer);
  const activeTask = tasks.find((task) => task.id === focusTask);
  // 专注已经开始（含暂停中），此时不允许更换归属任务。
  const focusInProgress = timer.phase === 'focus' && (running || left < totalSeconds);
  // 进度点跟随关联任务的「预计番茄」数；未关联任务时回落到长休息节奏。
  const estimateTotal = activeTask ? Math.max(1, Math.round(activeTask.estimate)) : 0;
  const roundTotal = activeTask ? Math.min(12, estimateTotal) : settings.longBreakEvery;
  const roundDone = activeTask ? Math.min(roundTotal, Math.max(0, activeTask.completed)) : timer.round;
  // 关联任务的番茄已全部完成、且当前没有进行中的专注时，切到「任务已完成」，不再默认再开一个番茄。
  const taskCleared = !!activeTask && activeTask.completed >= estimateTotal;
  const showTaskDone = taskCleared && timer.phase === 'focus' && !running && left >= totalSeconds;
  const ratio = showTaskDone ? 1 : Math.min(1, Math.max(0, left / Math.max(1, totalSeconds)));
  const circumference = 2 * Math.PI * 105;
  // 进行中的专注也要实时计入今日时长：按已过去的整分钟数累加，番茄完成后再由 session 接管。
  const liveFocusMinutes = elapsedFocusMinutes(timer, left);
  const minutesToday = recordedMinutes + liveFocusMinutes;

  // 首页与关联下拉都只使用当天未完成任务；其他日期与未排期任务到日历里查看。
  const todayOpenTasks = tasks
    .filter((task) => !task.done && task.due === today)
    .sort((a, b) => ORDER[a.priority] - ORDER[b.priority] || (a.due || '9999').localeCompare(b.due || '9999'));
  const focusTasks = todayOpenTasks.slice(0, 4);

  // 非当天任务不再作为首页关联对象；正在进行的专注不打断，结束后自动清理。
  useEffect(() => {
    if (focusInProgress || !timer.activeTaskId) return;
    const active = tasks.find((task) => task.id === timer.activeTaskId);
    if (!active || active.done || active.due !== today) {
      setTimer({ activeTaskId: '' });
    }
  }, [focusInProgress, setTimer, tasks, timer.activeTaskId, today]);

  const selectableFocusTask = todayOpenTasks.some((task) => task.id === focusTask) ? focusTask : '';

  const paused = !running && left < totalSeconds;
  const status = showTaskDone
    ? '任务已完成'
    : running
      ? timer.phase === 'focus'
        ? '正在专注'
        : '正在休息'
      : paused
        ? '已暂停'
        : '准备开始';
  const primaryLabel = showTaskDone
    ? '✓　完成任务'
    : running
      ? 'Ⅱ　暂停'
      : paused
        ? '▶　继续'
        : timer.phase === 'focus'
          ? '▶　开始专注'
          : '▶　开始休息';
  const roundText = activeTask
    ? activeTask.completed >= estimateTotal
      ? `已完成 ${activeTask.completed} 个番茄`
      : `第 ${activeTask.completed + 1} 个番茄 · 共 ${estimateTotal} 个`
    : timer.phase === 'focus'
      ? `第 ${Math.min(timer.round + 1, settings.longBreakEvery)} 个番茄`
      : `本轮已完成 ${timer.round}/${settings.longBreakEvery} 个番茄`;

  const finishTask = () => {
    if (!activeTask) return;
    toggleTaskDone(activeTask.id);
    toast(`「${activeTask.title}」已标记完成。`);
  };

  // 重置会把当前任务的番茄进度清零；有进度时先确认，避免误点丢进度。
  const handleReset = async () => {
    if (activeTask && activeTask.completed > 0) {
      const ok = await confirm({
        title: '重置本轮专注',
        message: `将把「${activeTask.title}」已完成的番茄清零，从第 1 个重新开始；专注历史仍会保留。`,
        confirmText: '重置',
      });
      if (!ok) return;
    }
    reset();
  };

  return (
    <div className="content home">
      <div className="welcome">
        <div>
          <span className="eyebrow">
            {new Date().toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' })}　✦
          </span>
          <h1>
            把注意力，留给<span>此刻。</span>
          </h1>
          <p>稳稳开始，比匆忙抵达更重要。</p>
        </div>
        <button className="btn soft" onClick={onEnterFocus}>
          ⛶　专注模式
        </button>
      </div>

      <div className="home-grid">
        <section className="timer-card" aria-live="polite">
          <div className="timer-head">
            <div>
              <span className={`pill${showTaskDone ? ' done' : ''}`}>
                <i className={running ? 'blink' : ''} />
                {status}
              </span>
              <h2>{showTaskDone ? '任务已完成' : PHASE_TITLE[timer.phase]}</h2>
              <p>
                {showTaskDone
                  ? `「${activeTask?.title ?? ''}」的 ${activeTask?.completed ?? 0} 个番茄已全部完成。`
                  : PHASE_DESC[timer.phase]}
              </p>
            </div>
            <button className="icon-btn" title="重置本轮专注" aria-label="重置本轮" onClick={handleReset}>
              ↻
            </button>
          </div>

          <div className="ring-wrap">
            <svg
              viewBox="0 0 240 240"
              role="img"
              aria-label={showTaskDone ? '关联任务的番茄已全部完成' : `剩余 ${left} 秒`}
            >
              <circle className="track" cx="120" cy="120" r="105" />
              <circle
                className="arc"
                cx="120"
                cy="120"
                r="105"
                style={{ strokeDashoffset: circumference * (1 - ratio) }}
              />
            </svg>
            <div className="digits">
              {showTaskDone ? (
                <>
                  <b>✓</b>
                  <small>全部完成</small>
                </>
              ) : (
                <>
                  <b>
                    {String(Math.floor(left / 60)).padStart(2, '0')}
                    <i>:</i>
                    {String(left % 60).padStart(2, '0')}
                  </b>
                  <small>{timer.phase === 'focus' ? '专注时间' : '休息时间'}</small>
                </>
              )}
            </div>
          </div>

          <div className="rounds">
            {Array.from({ length: roundTotal }, (_, index) => (
              <i key={index} className={index < roundDone ? 'filled' : ''}>
                {index < roundDone ? '✓' : '·'}
              </i>
            ))}
            <span>{roundText}</span>
          </div>

          <div className="controls">
            <button className="btn primary" onClick={showTaskDone ? finishTask : toggle}>
              {primaryLabel}
            </button>
            <button className="btn ghost" onClick={showTaskDone ? toggle : skip}>
              {showTaskDone ? '再专注一个' : '跳过 →'}
            </button>
          </div>
          <p className="key-hint">{showTaskDone ? '空格键 再专注一个' : '空格键 开始 / 暂停'}</p>

          <div className="associate">
            ◉
            <select
              value={selectableFocusTask}
              aria-label="将番茄关联到任务"
              disabled={focusInProgress}
              title={
                focusInProgress
                  ? `本次专注已锁定「${activeTask?.title ?? '未关联任务'}」，结束后可切换`
                  : '选择这一轮专注要计入的任务'
              }
              onChange={(event) => {
                if (focusInProgress) return;
                setTimer({ activeTaskId: event.target.value });
                const task = tasks.find((item) => item.id === event.target.value);
                if (task) toast(`当前番茄已关联「${task.title}」`);
              }}
            >
              <option value="">将番茄关联到任务</option>
              {todayOpenTasks.map((task) => (
                <option key={task.id} value={task.id}>
                  {task.title}
                </option>
              ))}
            </select>
            {activeTask && (
              <small className="associate-meta">
                {focusInProgress ? '本次已锁定' : `${activeTask.completed}/${activeTask.estimate} 个`}
              </small>
            )}
          </div>
        </section>

        <div className="right-stack">
          <section className="card">
            <div className="card-title">
              <div>
                <small className="eyebrow">TODAY AT A GLANCE</small>
                <h3>今日概览</h3>
              </div>
            </div>
            <div className="metrics">
              <Metric
                icon="◷"
                tint="peach"
                value={minutesText(minutesToday)}
                label="专注时长"
              />
              <Metric icon="✳" tint="lav" value={`${todaySessions.length} 个`} label="完成番茄" />
              <Metric
                icon="✓"
                tint="mint"
                value={`${doneToday} 个`}
                label="完成任务"
              />
            </div>
            <div className="goal">
              <span>每日专注目标</span>
              <b>
                {todaySessions.length}/{settings.dailyGoal} 个番茄
              </b>
            </div>
            <Progress value={(todaySessions.length / Math.max(1, settings.dailyGoal)) * 100} />
          </section>

          <section className="card task-preview">
            <div className="card-title">
              <div>
                <small className="eyebrow">YOUR FOCUS LIST</small>
                <h3>接下来要做</h3>
              </div>
              <button className="text-btn" onClick={goCalendar}>
                查看日历 ↗
              </button>
            </div>
            {focusTasks.map((task) => (
              <div className="preview-row" key={task.id}>
                <button
                  className="empty-check"
                  aria-label={`完成 ${task.title}`}
                  onClick={() => toggleTaskDone(task.id)}
                />
                <button
                  className="preview-title"
                  title="设为当前专注任务"
                  onClick={() => {
                    if (focusInProgress) {
                      toast(
                        `专注进行中，本次时长已计入「${activeTask?.title ?? '未关联任务'}」，结束后再切换。`,
                      );
                      return;
                    }
                    setTimer({ activeTaskId: task.id });
                    toast(`当前番茄已关联「${task.title}」`);
                  }}
                >
                  {task.title}
                </button>
                <PriorityBadge value={task.priority} />
                <span>
                  ◉ {task.completed}/{task.estimate}
                </span>
              </div>
            ))}
            {focusTasks.length === 0 && (
              <p className="empty-mini">
                今天还没有安排任务
                <br />
                <button className="text-btn" onClick={goCalendar}>
                  添加第一个任务 ＋
                </button>
              </p>
            )}
          </section>
        </div>
      </div>

      <div className="footnote">
        ✦　专注的每一分钟，都在为更好的自己积累力量。
        <span>本地保存 · 无需账号 · 完全私密</span>
      </div>
    </div>
  );
}
