import { useMemo } from 'react';
import { useApp } from '../store/AppStore';
import { useTimer } from '../hooks/TimerProvider';
import { useUI } from '../components/UIProvider';
import { Chart, PageTitle, Progress, Stat } from '../components/ui';
import { buildSessionsCsv } from '../lib/csv';
import { downloadFile } from '../lib/download';
import { elapsedFocusMinutes } from '../lib/timer';
import {
  addDays,
  dateKey,
  fromKey,
  hoursMinutes,
  lastNDays,
  minutesText,
  startOfWeek,
  streakDays,
  todayKey,
  weeksBack,
} from '../lib/date';

export function StatsPage() {
  const { data } = useApp();
  const { left } = useTimer();
  const { toast } = useUI();
  const { sessions, tasks, settings, timer } = data;
  const today = todayKey();
  // 进行中的专注同样计入统计，避免首页与统计页口径不一致；番茄完成后由 session 接管。
  const liveMinutes = elapsedFocusMinutes(timer, left);

  const weekStart = startOfWeek(new Date());
  const weekKeys = new Set(Array.from({ length: 7 }, (_, i) => dateKey(addDays(weekStart, i))));
  const todayMinutes =
    sessions.filter((session) => session.date === today).reduce((total, session) => total + session.minutes, 0) +
    liveMinutes;
  const weekMinutes =
    sessions.filter((session) => weekKeys.has(session.date)).reduce((total, session) => total + session.minutes, 0) +
    liveMinutes;
  const monthMinutes =
    sessions
      .filter((session) => session.date.slice(0, 7) === today.slice(0, 7))
      .reduce((total, session) => total + session.minutes, 0) + liveMinutes;
  const streak = streakDays(sessions);
  const doneTasks = tasks.filter((task) => task.done).length;
  const rate = tasks.length ? Math.round((doneTasks / tasks.length) * 100) : 0;

  const daily = useMemo(
    () =>
      lastNDays(14).map((key) => ({
        key,
        label: key === today ? '今天' : fromKey(key).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' }),
        mins:
          sessions.filter((session) => session.date === key).reduce((total, session) => total + session.minutes, 0) +
          (key === today ? liveMinutes : 0),
      })),
    [sessions, today, liveMinutes],
  );

  const weekly = useMemo(
    () =>
      weeksBack(8).map((start) => {
        const keys = new Set(Array.from({ length: 7 }, (_, i) => dateKey(addDays(start, i))));
        return {
          label: start.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' }),
          mins:
            sessions.filter((session) => keys.has(session.date)).reduce((total, session) => total + session.minutes, 0) +
            (keys.has(today) ? liveMinutes : 0),
        };
      }),
    [sessions, today, liveMinutes],
  );

  const spends = useMemo(() => {
    const totals = new Map<string, number>();
    for (const session of sessions) {
      const key = session.taskId || 'none';
      totals.set(key, (totals.get(key) ?? 0) + session.minutes);
    }
    if (liveMinutes > 0) {
      const key = timer.activeTaskId || 'none';
      totals.set(key, (totals.get(key) ?? 0) + liveMinutes);
    }
    return [...totals.entries()]
      .map(([id, minutes]) => ({
        id,
        minutes,
        title: tasks.find((task) => task.id === id)?.title ?? '未关联任务',
      }))
      .sort((a, b) => b.minutes - a.minutes)
      .slice(0, 5);
  }, [sessions, tasks, liveMinutes, timer.activeTaskId]);
  const maxSpend = Math.max(1, ...spends.map((item) => item.minutes));

  const exportCsv = () => {
    if (sessions.length === 0) {
      toast('还没有可导出的专注记录。');
      return;
    }
    downloadFile('focusflow-statistics.csv', buildSessionsCsv(sessions, tasks), 'text/csv;charset=utf-8');
    toast('统计数据已导出为 CSV。');
  };

  return (
    <div className="content">
      <PageTitle eyebrow="YOUR PROGRESS" title="统计" desc="看见每一份投入，持续走得更远。" />

      <div className="stats-hero">
        <span>今日专注时长</span>
        <b>
          {hoursMinutes(todayMinutes).hours}
          <small>小时</small> {hoursMinutes(todayMinutes).minutes}
          <small>分钟</small>
        </b>
        <i>
          今日 {sessions.filter((session) => session.date === today).length}/{settings.dailyGoal} 个番茄 · 本地记录，只有你能看见
        </i>
      </div>

      <div className="stat-grid">
        <Stat label="本周专注" value={minutesText(weekMinutes)} sub="本周一至今" />
        <Stat label="本月专注" value={minutesText(monthMinutes)} sub="本自然月" />
        <Stat label="完成番茄" value={`${sessions.length} 个`} sub="累计完成" />
        <Stat label="任务完成率" value={`${rate}%`} sub={`${doneTasks} / ${tasks.length} 个任务`} />
        <Stat label="连续专注" value={`${streak} 天`} sub={streak > 0 ? '保持这个节奏' : '从今天开始'} />
      </div>

      <Chart title="每日专注趋势" hint="近 14 天 · 分钟" values={daily} />
      <Chart title="每周专注趋势" hint="近 8 周 · 分钟" values={weekly} />

      <section className="card spend-card">
        <div className="card-title">
          <h3>任务投入分布</h3>
          <small>累计专注时长</small>
        </div>
        {spends.length === 0 ? (
          <p className="muted spend-empty">完成第一个番茄后，这里会显示你的时间花在了哪里。</p>
        ) : (
          spends.map((item) => (
            <div className="spend-row" key={item.id}>
              <b>{item.title}</b>
              <span>{minutesText(item.minutes)}</span>
              <Progress value={(item.minutes / maxSpend) * 100} />
            </div>
          ))
        )}
      </section>

      <div className="stats-actions">
        <button className="btn soft" onClick={exportCsv}>
          ↓　导出 CSV 数据
        </button>
        <small>专注时长包含进行中的这一段，番茄个数按已完成统计；不会上传任何数据。</small>
      </div>
    </div>
  );
}