import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { AppData, EventDraft, Settings, Task, TaskDraft, TimerState } from '../types';
import { createDefaultData } from '../types';
import { clearStorage, loadData, saveData } from '../lib/storage';
import { rolloverDay } from '../lib/timer';
import { clearChimeFile, hasCustomChime, initChime } from '../lib/chime';
import { uid } from '../lib/id';

interface AppStoreValue {
  data: AppData;
  ready: boolean;
  update: (updater: (prev: AppData) => AppData) => void;
  setSettings: (patch: Partial<Settings>) => void;
  setTimer: (patch: Partial<TimerState>) => void;
  upsertTask: (id: string | null, draft: TaskDraft) => void;
  toggleTaskDone: (id: string) => void;
  deleteTask: (id: string) => void;
  upsertEvent: (id: string | null, draft: EventDraft) => void;
  toggleEventDone: (id: string) => void;
  deleteEvent: (id: string) => void;
  replaceData: (next: AppData) => void;
  clearAll: () => void;
}

const AppStoreContext = createContext<AppStoreValue | null>(null);

export function AppStoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AppData>(() => createDefaultData());
  const [ready, setReady] = useState(false);
  const dataRef = useRef(data);
  dataRef.current = data;

  useEffect(() => {
    let alive = true;
    void (async () => {
      const stored = await loadData();
      await initChime();
      if (!alive) return;
      const next = stored ?? createDefaultData();
      // 选了自定义提示音但音频已丢失（换了浏览器、清了数据）时回落到内置音。
      const settings =
        next.settings.chime === 'custom' && !hasCustomChime()
          ? { ...next.settings, chime: 'builtin' as const, chimeName: '' }
          : next.settings;
      setData({ ...rolloverDay(next), settings });
      setReady(true);
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    const timeout = window.setTimeout(() => {
      void saveData(data);
    }, 250);
    return () => window.clearTimeout(timeout);
  }, [data, ready]);

  useEffect(() => {
    const flush = () => {
      if (ready) void saveData(dataRef.current);
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', flush);
    };
  }, [ready]);

  // 跨自然日自动归零「今日」数据：页面一直开着也能在零点后翻篇。
  useEffect(() => {
    if (!ready) return;
    const rollover = () => setData((prev) => rolloverDay(prev));
    const timer = window.setInterval(rollover, 30_000);
    const onWake = () => rollover();
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('focus', onWake);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('focus', onWake);
    };
  }, [ready]);

  const update = useCallback((updater: (prev: AppData) => AppData) => {
    setData((prev) => updater(prev));
  }, []);

  const setSettings = useCallback((patch: Partial<Settings>) => {
    setData((prev) => {
      const settings = { ...prev.settings, ...patch };
      let timer = prev.timer;
      if (!timer.running) {
        const minutes =
          timer.phase === 'focus' ? settings.focus : timer.phase === 'short' ? settings.short : settings.long;
        if (patch[timer.phase] !== undefined) {
          timer = { ...timer, remaining: minutes * 60, minutes };
        }
      }
      return { ...prev, settings, timer };
    });
  }, []);

  const setTimer = useCallback((patch: Partial<TimerState>) => {
    setData((prev) => {
      // 已完成或已删除的任务不允许成为当前专注对象，任何入口都从这里兜底。
      if (patch.activeTaskId) {
        const target = prev.tasks.find((task) => task.id === patch.activeTaskId);
        if (!target || target.done) return prev;
      }
      return { ...prev, timer: { ...prev.timer, ...patch } };
    });
  }, []);

  const upsertTask = useCallback((id: string | null, draft: TaskDraft) => {
    const now = Date.now();
    setData((prev) => {
      if (id) {
        return {
          ...prev,
          tasks: prev.tasks.map((task) =>
            task.id === id ? { ...task, ...draft, updatedAt: now } : task,
          ),
        };
      }
      const task: Task = {
        id: uid(),
        ...draft,
        done: false,
        completed: 0,
        minutes: 0,
        createdAt: now,
        updatedAt: now,
        completedAt: null,
      };
      return { ...prev, tasks: [task, ...prev.tasks] };
    });
  }, []);

  const toggleTaskDone = useCallback((id: string) => {
    setData((prev) => {
      const target = prev.tasks.find((task) => task.id === id);
      const nextDone = target ? !target.done : false;
      return {
        ...prev,
        tasks: prev.tasks.map((task) => {
          if (task.id !== id) return task;
          const done = !task.done;
          return { ...task, done, completedAt: done ? Date.now() : null, updatedAt: Date.now() };
        }),
        // 任务完成后不再作为计时器关联对象，避免已完成的任务继续累计番茄。
        timer:
          nextDone && prev.timer.activeTaskId === id
            ? { ...prev.timer, activeTaskId: '' }
            : prev.timer,
      };
    });
  }, []);

  const deleteTask = useCallback((id: string) => {
    setData((prev) => ({
      ...prev,
      tasks: prev.tasks.filter((task) => task.id !== id),
      events: prev.events.map((event) => (event.taskId === id ? { ...event, taskId: '' } : event)),
      timer:
        prev.timer.activeTaskId === id || prev.timer.focusTaskId === id
          ? {
              ...prev.timer,
              activeTaskId: prev.timer.activeTaskId === id ? '' : prev.timer.activeTaskId,
              focusTaskId: prev.timer.focusTaskId === id ? null : prev.timer.focusTaskId,
            }
          : prev.timer,
    }));
  }, []);

  const upsertEvent = useCallback((id: string | null, draft: EventDraft) => {
    const now = Date.now();
    setData((prev) => {
      if (id) {
        return {
          ...prev,
          events: prev.events.map((event) =>
            event.id === id ? { ...event, ...draft, updatedAt: now } : event,
          ),
        };
      }
      const eventId = uid();
      return {
        ...prev,
        events: [
          ...prev.events,
          {
            id: eventId,
            uid: `${eventId}@focusflow.local`,
            ...draft,
            done: false,
            createdAt: now,
            updatedAt: now,
          },
        ],
      };
    });
  }, []);

  const toggleEventDone = useCallback((id: string) => {
    setData((prev) => ({
      ...prev,
      events: prev.events.map((event) =>
        event.id === id ? { ...event, done: !event.done, updatedAt: Date.now() } : event,
      ),
    }));
  }, []);

  const deleteEvent = useCallback((id: string) => {
    setData((prev) => ({ ...prev, events: prev.events.filter((event) => event.id !== id) }));
  }, []);

  const replaceData = useCallback((next: AppData) => {
    setData({
      ...next,
      timer: { ...next.timer, running: false, endAt: null },
    });
  }, []);

  const clearAll = useCallback(() => {
    setData(createDefaultData());
    void clearChimeFile();
    void clearStorage();
  }, []);

  const value = useMemo<AppStoreValue>(
    () => ({
      data,
      ready,
      update,
      setSettings,
      setTimer,
      upsertTask,
      toggleTaskDone,
      deleteTask,
      upsertEvent,
      toggleEventDone,
      deleteEvent,
      replaceData,
      clearAll,
    }),
    [
      data,
      ready,
      update,
      setSettings,
      setTimer,
      upsertTask,
      toggleTaskDone,
      deleteTask,
      upsertEvent,
      toggleEventDone,
      deleteEvent,
      replaceData,
      clearAll,
    ],
  );

  return <AppStoreContext.Provider value={value}>{children}</AppStoreContext.Provider>;
}

export function useApp(): AppStoreValue {
  const value = useContext(AppStoreContext);
  if (!value) throw new Error('useApp must be used inside AppStoreProvider');
  return value;
}