export type Priority = 'high' | 'medium' | 'low';
export type Phase = 'focus' | 'short' | 'long';
export type ThemeMode = 'light' | 'dark' | 'system';
export type ChimeSource = 'builtin' | 'custom';
export type PageId = 'home' | 'tasks' | 'calendar' | 'stats' | 'settings';

export interface Task {
  id: string;
  title: string;
  notes: string;
  priority: Priority;
  estimate: number;
  due: string;
  done: boolean;
  completed: number;
  minutes: number;
  createdAt: number;
  updatedAt: number;
  completedAt: number | null;
}

export interface CalendarEvent {
  id: string;
  uid: string;
  title: string;
  notes: string;
  date: string;
  start: string;
  end: string;
  taskId: string;
  done: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface FocusSession {
  id: string;
  taskId: string;
  date: string;
  minutes: number;
  phase: 'focus';
  finishedAt: number;
}

export interface TimerState {
  phase: Phase;
  running: boolean;
  endAt: number | null;
  remaining: number;
  minutes: number;
  round: number;
  activeTaskId: string;
}

export interface Settings {
  focus: number;
  short: number;
  long: number;
  longBreakEvery: number;
  dailyGoal: number;
  sound: boolean;
  volume: number;
  notifications: boolean;
  theme: ThemeMode;
  /** 阶段结束提示音取自内置合成音还是用户导入的本地音频。 */
  chime: ChimeSource;
  /** 自定义提示音的文件名，仅用于展示；音频本体存在 IndexedDB。 */
  chimeName: string;
}

export interface AppData {
  version: 2;
  tasks: Task[];
  events: CalendarEvent[];
  sessions: FocusSession[];
  timer: TimerState;
  settings: Settings;
}

export interface TaskDraft {
  title: string;
  notes: string;
  priority: Priority;
  estimate: number;
  due: string;
}

export interface EventDraft {
  title: string;
  notes: string;
  date: string;
  start: string;
  end: string;
  taskId: string;
}

export const DEFAULT_SETTINGS: Settings = {
  focus: 25,
  short: 5,
  long: 15,
  longBreakEvery: 4,
  dailyGoal: 8,
  sound: true,
  volume: 0.7,
  notifications: false,
  theme: 'system',
  chime: 'builtin',
  chimeName: '',
};

export function createDefaultData(): AppData {
  return {
    version: 2,
    tasks: [],
    events: [],
    sessions: [],
    timer: {
      phase: 'focus',
      running: false,
      endAt: null,
      remaining: DEFAULT_SETTINGS.focus * 60,
      minutes: DEFAULT_SETTINGS.focus,
      round: 0,
      activeTaskId: '',
    },
    settings: { ...DEFAULT_SETTINGS },
  };
}

export const PRIORITY_LABEL: Record<Priority, string> = {
  high: '高',
  medium: '中',
  low: '低',
};

export const PAGE_LABEL: Record<PageId, string> = {
  home: '首页',
  tasks: '任务',
  calendar: '日历',
  stats: '统计',
  settings: '设置',
};