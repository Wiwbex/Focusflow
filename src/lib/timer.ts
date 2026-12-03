import type { AppData, Phase, Settings, TimerState } from '../types';
import { dateKey } from './date';
import { uid } from './id';

export function phaseDuration(phase: Phase, settings: Settings): number {
  if (phase === 'focus') return settings.focus;
  if (phase === 'short') return settings.short;
  return settings.long;
}

/**
 * 这一轮专注实际计入的任务：优先用开始时锁定的 focusTaskId，
 * 只有尚未锁定时（旧数据、还没开始）才回落到当前下拉关联的任务。
 */
export function attributedTaskId(timer: TimerState): string {
  return timer.focusTaskId ?? timer.activeTaskId;
}

/**
 * 进行中的专注已经过的整分钟数，用于让「专注时长」实时增长。
 * 未开始、已完成或处于休息阶段时返回 0；番茄完成后由 session 记录接管，不会重复计数。
 */
export function elapsedFocusMinutes(timer: TimerState, left: number): number {
  if (timer.phase !== 'focus' || left <= 0) return 0;
  const total = Math.max(1, timer.minutes * 60);
  return left < total ? Math.floor((total - left) / 60) : 0;
}

/**
 * 跨自然日后把番茄轮次归零。
 * 只重置「本轮已完成 N 个」的计数，不打断正在进行的专注，也不改动任务与历史记录。
 */
export function rolloverDay(data: AppData, now = Date.now()): AppData {
  const today = dateKey(new Date(now));
  if (data.timer.roundDate === today) return data;
  return { ...data, timer: { ...data.timer, round: 0, roundDate: today } };
}

export interface CompleteResult {
  data: AppData;
  finished: Phase;
}

/** Advance from a naturally finished phase, recording focus sessions and task progress. */
export function completePhase(data: AppData, now: number): CompleteResult | null {
  const timer = data.timer;
  if (!timer.running || timer.endAt === null) return null;

  const finished = timer.phase;
  const settings = data.settings;

  if (finished === 'focus') {
    const sessionDate = dateKey(new Date(timer.endAt));
    // 跨天后的第一轮从 0 开始，昨天的轮次不会延续到今天的进度点与长休息节奏里。
    const baseRound = timer.roundDate === sessionDate ? timer.round : 0;
    const rounded = baseRound + 1;
    const next: Phase = rounded >= settings.longBreakEvery ? 'long' : 'short';
    // 结算用的是开始时就锁定的任务，而不是此刻下拉里选中的任务。
    const taskId = attributedTaskId(timer);
    const tasks = taskId
      ? data.tasks.map((task) =>
          task.id === taskId
            ? {
                ...task,
                completed: task.completed + 1,
                minutes: task.minutes + timer.minutes,
                updatedAt: now,
              }
            : task,
        )
      : data.tasks;

    return {
      finished,
      data: {
        ...data,
        tasks,
        sessions: [
          ...data.sessions,
          {
            id: uid(),
            taskId,
            date: sessionDate,
            minutes: timer.minutes,
            phase: 'focus',
            finishedAt: timer.endAt,
          },
        ],
        timer: {
          ...timer,
          phase: next,
          running: false,
          endAt: null,
          remaining: phaseDuration(next, settings) * 60,
          minutes: phaseDuration(next, settings),
          round: rounded,
          roundDate: sessionDate,
          focusTaskId: null,
        },
      },
    };
  }

  const nowDate = dateKey(new Date(now));
  const nextRound = finished === 'long' ? 0 : timer.roundDate === nowDate ? timer.round : 0;
  return {
    finished,
    data: {
      ...data,
      timer: {
        ...timer,
        phase: 'focus',
        running: false,
        endAt: null,
        remaining: settings.focus * 60,
        minutes: settings.focus,
        round: nextRound,
        roundDate: nowDate,
        focusTaskId: null,
      },
    },
  };
}

/** Skip the current phase without crediting a pomodoro. */
export function skipPhase(data: AppData): AppData {
  const timer = data.timer;
  const settings = data.settings;
  const next: Phase = timer.phase === 'focus' ? 'short' : 'focus';
  const nowDate = dateKey(new Date());
  const round = timer.phase === 'long' ? 0 : timer.roundDate === nowDate ? timer.round : 0;
  return {
    ...data,
    timer: {
      ...timer,
      phase: next,
      running: false,
      endAt: null,
      remaining: phaseDuration(next, settings) * 60,
      minutes: phaseDuration(next, settings),
      round,
      roundDate: nowDate,
      focusTaskId: null,
    },
  };
}