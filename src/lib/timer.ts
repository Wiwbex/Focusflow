import type { AppData, Phase, Settings, TimerState } from '../types';
import { dateKey } from './date';
import { uid } from './id';

export function phaseDuration(phase: Phase, settings: Settings): number {
  if (phase === 'focus') return settings.focus;
  if (phase === 'short') return settings.short;
  return settings.long;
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
    const rounded = timer.round + 1;
    const next: Phase = rounded >= settings.longBreakEvery ? 'long' : 'short';
    const tasks = timer.activeTaskId
      ? data.tasks.map((task) =>
          task.id === timer.activeTaskId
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
            taskId: timer.activeTaskId,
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
        },
      },
    };
  }

  const nextRound = finished === 'long' ? 0 : timer.round;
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
      },
    },
  };
}

/** Skip the current phase without crediting a pomodoro. */
export function skipPhase(data: AppData): AppData {
  const timer = data.timer;
  const settings = data.settings;
  const next: Phase = timer.phase === 'focus' ? 'short' : 'focus';
  const round = timer.phase === 'long' ? 0 : timer.round;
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
    },
  };
}