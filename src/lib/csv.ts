import type { FocusSession, Task } from '../types';

function escapeCell(value: string): string {
  const text = value.replace(/"/g, '""');
  return /[",\n]/.test(text) ? `"${text}"` : text;
}

export function buildSessionsCsv(sessions: FocusSession[], tasks: Task[]): string {
  const header = ['日期', '任务', '专注分钟', '完成时间'];
  const rows = [...sessions]
    .sort((a, b) => a.finishedAt - b.finishedAt)
    .map((session) => {
      const task = tasks.find((item) => item.id === session.taskId);
      const time = session.finishedAt
        ? new Date(session.finishedAt).toLocaleString('zh-CN')
        : '';
      return [session.date, task?.title ?? '未关联任务', String(session.minutes), time];
    });
  return '\uFEFF' + [header, ...rows].map((row) => row.map(escapeCell).join(',')).join('\r\n');
}