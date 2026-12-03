import { useMemo } from 'react';
import { useApp } from '../store/AppStore';
import { useTimer } from '../hooks/TimerProvider';
import { Chart, PageTitle, Stat } from '../components/ui';
import { elapsedFocusMinutes } from '../lib/timer';
import {
  addDays,
  dateKey,
  dayKeyOf,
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
  // 任务完成率也按当天口径：今天完成的任务 /（今天完成的 + 仍未完成的任务）。
  const doneToday = tasks.filter(
    (task) => task.done && task.completedAt !== null && dayKeyOf(task.completedAt) === today,
  ).length;
  const openTasks = tasks.filter((task) => !task.done).length;
  const dailyTaskTotal = doneToday + openTasks;
  const rate = dailyTaskTotal ? Math.round((doneToday / dailyTaskTotal) * 100) : 0;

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
        <Stat
          label="任务完成率"
          value={dailyTaskTotal ? `${rate}%` : '—'}
          sub={dailyTaskTotal ? `今日 ${doneToday} / ${dailyTaskTotal} 个任务` : '今天还没有任务'}
        />
        <Stat label="连续专注" value={`${streak} 天`} sub={streak > 0 ? '保持这个节奏' : '从今天开始'} />
      </div>

      <Chart title="每日专注趋势" hint="近 14 天 · 分钟" values={daily} />
      <Chart title="每周专注趋势" hint="近 8 周 · 分钟" values={weekly} />

      <div className="stats-actions">
        <small>专注时长包含进行中的这一段，番茄个数按已完成统计；不会上传任何数据。</small>
      </div>
    </div>
  );
}