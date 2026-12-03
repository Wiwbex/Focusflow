/** Local-date helpers. All dates are handled as local calendar dates (YYYY-MM-DD). */

export function dateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function todayKey(): string {
  return dateKey(new Date());
}

/** Timestamp → local calendar date key, used for「今天完成的任务」这类按天归属的判断。 */
export function dayKeyOf(timestamp: number): string {
  return dateKey(new Date(timestamp));
}

export function fromKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date.getTime());
  next.setDate(next.getDate() + days);
  return next;
}

export function addMonths(date: Date, months: number): Date {
  const next = new Date(date.getFullYear(), date.getMonth() + months, 1, 12);
  return next;
}

/** Monday-first start of week. */
export function startOfWeek(date: Date): Date {
  const day = (date.getDay() + 6) % 7;
  return addDays(new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12), -day);
}

export function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1, 12);
}

/** Current month's days, Monday-first, padded with blanks so every row stays full. */
export function monthCells(date: Date): Array<Date | null> {
  const first = startOfMonth(date);
  const offset = (first.getDay() + 6) % 7;
  const total = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  const cells: Array<Date | null> = Array.from({ length: offset }, () => null);
  for (let day = 1; day <= total; day += 1) {
    cells.push(new Date(date.getFullYear(), date.getMonth(), day, 12));
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

export function weekDays(date: Date): Date[] {
  const start = startOfWeek(date);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

export function isSameMonth(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
}

export function isSameDay(a: Date, b: Date): boolean {
  return dateKey(a) === dateKey(b);
}

export function formatLong(key: string): string {
  return fromKey(key).toLocaleDateString('zh-CN', {
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  });
}

export function formatMedium(date: Date): string {
  return date.toLocaleDateString('zh-CN', { month: 'long', day: 'numeric' });
}

export function formatMonthTitle(date: Date): string {
  return date.toLocaleDateString('zh-CN', { year: 'numeric', month: 'long' });
}

export function formatWeekTitle(date: Date): string {
  const days = weekDays(date);
  const a = days[0];
  const b = days[6];
  const sameMonth = a.getMonth() === b.getMonth();
  const left = a.toLocaleDateString('zh-CN', { month: 'long', day: 'numeric' });
  const right = b.toLocaleDateString('zh-CN', sameMonth ? { day: 'numeric' } : { month: 'long', day: 'numeric' });
  return `${left} – ${right}`;
}

export function formatDayTitle(date: Date): string {
  return date.toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  });
}

export const WEEKDAY_SHORT = ['一', '二', '三', '四', '五', '六', '日'];

export function minutesText(total: number): string {
  if (total < 60) return `${total} 分钟`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m === 0 ? `${h} 小时` : `${h} 小时 ${m} 分`;
}

export function hoursMinutes(total: number): { hours: number; minutes: number } {
  return { hours: Math.floor(total / 60), minutes: total % 60 };
}

/** Consecutive days with at least one focus session, ending today or yesterday. */
export function streakDays(sessions: { date: string }[]): number {
  if (sessions.length === 0) return 0;
  const set = new Set(sessions.map((s) => s.date));
  let cursor = new Date();
  if (!set.has(dateKey(cursor))) cursor = addDays(cursor, -1);
  let count = 0;
  while (set.has(dateKey(cursor))) {
    count += 1;
    cursor = addDays(cursor, -1);
  }
  return count;
}

export function lastNDays(n: number): string[] {
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i -= 1) out.push(dateKey(addDays(new Date(), -i)));
  return out;
}

export function weeksBack(n: number): Date[] {
  const out: Date[] = [];
  const thisWeek = startOfWeek(new Date());
  for (let i = n - 1; i >= 0; i -= 1) out.push(addDays(thisWeek, -7 * i));
  return out;
}