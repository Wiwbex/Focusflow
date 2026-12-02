import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useApp } from '../store/AppStore';
import { completePhase, phaseDuration, skipPhase } from '../lib/timer';
import { playChime } from '../lib/sound';
import { showNotification } from '../lib/notify';
import { useUI } from '../components/UIProvider';

interface TimerValue {
  left: number;
  running: boolean;
  toggle: () => void;
  reset: () => void;
  skip: () => void;
}

const TimerContext = createContext<TimerValue | null>(null);

export function TimerProvider({ children }: { children: ReactNode }) {
  const { data, update } = useApp();
  const { toast } = useUI();
  const [now, setNow] = useState(() => Date.now());
  const dataRef = useRef(data);
  dataRef.current = data;
  const handledRef = useRef<number | null>(null);
  const { timer } = data;

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), timer.running ? 250 : 1000);
    const sync = () => setNow(Date.now());
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('focus', sync);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('focus', sync);
    };
  }, [timer.running]);

  const left =
    timer.running && timer.endAt !== null
      ? Math.max(0, Math.ceil((timer.endAt - now) / 1000))
      : Math.max(0, timer.remaining);

  useEffect(() => {
    if (!timer.running || timer.endAt === null || now < timer.endAt) return;
    if (handledRef.current === timer.endAt) return;
    handledRef.current = timer.endAt;

    const current = dataRef.current;
    const result = completePhase(current, Date.now());
    if (!result) return;
    update(() => result.data);

    const finishedAt = timer.endAt;
    const late = Date.now() - finishedAt;
    const settings = current.settings;
    if (late < 5 * 60_000) {
      if (settings.sound) playChime(settings.volume);
      if (settings.notifications) {
        showNotification(
          result.finished === 'focus' ? '专注完成' : '休息结束',
          result.finished === 'focus' ? '阶段性专注完成，起来活动一下吧。' : '休息结束，准备进入下一个专注阶段。',
        );
      }
      toast(result.finished === 'focus' ? '专注完成，休息一下吧。' : '休息结束，准备继续专注。');
    } else {
      toast('已补记离线期间完成的番茄。');
    }
  }, [now, timer, update, toast]);

  const toggle = useCallback(() => {
    update((prev) => {
      const t = prev.timer;
      if (t.running) {
        const leftNow = t.endAt ? Math.max(0, Math.ceil((t.endAt - Date.now()) / 1000)) : t.remaining;
        return { ...prev, timer: { ...t, running: false, endAt: null, remaining: leftNow } };
      }
      const seconds = t.remaining > 0 ? t.remaining : phaseDuration(t.phase, prev.settings) * 60;
      return {
        ...prev,
        timer: { ...t, running: true, endAt: Date.now() + seconds * 1000, remaining: seconds },
      };
    });
  }, [update]);

  const reset = useCallback(() => {
    update((prev) => {
      const minutes = phaseDuration(prev.timer.phase, prev.settings);
      return {
        ...prev,
        timer: {
          ...prev.timer,
          running: false,
          endAt: null,
          remaining: minutes * 60,
          minutes,
        },
      };
    });
    toast('当前阶段已重置。');
  }, [update, toast]);

  const skip = useCallback(() => {
    update((prev) => skipPhase(prev));
    toast('已跳到下一阶段。');
  }, [update, toast]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== 'Space' && event.key !== ' ') return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, button, [contenteditable="true"]')) return;
      event.preventDefault();
      toggle();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle]);

  return (
    <TimerContext.Provider value={{ left, running: timer.running, toggle, reset, skip }}>
      {children}
    </TimerContext.Provider>
  );
}

export function useTimer(): TimerValue {
  const value = useContext(TimerContext);
  if (!value) throw new Error('useTimer must be used inside TimerProvider');
  return value;
}