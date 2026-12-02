import { useState } from 'react';
import type { FormEvent } from 'react';
import type { CalendarEvent, EventDraft, Task } from '../types';
import { Modal } from './Modal';

function draftFrom(event: CalendarEvent | null, date: string): EventDraft {
  return {
    title: event?.title ?? '',
    notes: event?.notes ?? '',
    date: event?.date ?? date,
    start: event?.start ?? '09:00',
    end: event?.end ?? '10:00',
    taskId: event?.taskId ?? '',
  };
}

export function EventDialog({
  event,
  defaultDate,
  tasks,
  onClose,
  onSave,
  onDelete,
}: {
  event: CalendarEvent | null;
  defaultDate: string;
  tasks: Task[];
  onClose: () => void;
  onSave: (draft: EventDraft) => void;
  onDelete?: () => void;
}) {
  const [draft, setDraft] = useState<EventDraft>(() => draftFrom(event, defaultDate));
  const [error, setError] = useState('');

  const submit = (submitEvent: FormEvent) => {
    submitEvent.preventDefault();
    const title = draft.title.trim();
    if (!title) {
      setError('请填写日程名称。');
      return;
    }
    if (draft.end <= draft.start) {
      setError('结束时间需要晚于开始时间。');
      return;
    }
    onSave({ ...draft, title, notes: draft.notes.trim() });
  };

  return (
    <Modal title={event ? '编辑日程' : '新建日程'} eyebrow="CALENDAR EVENT" onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <label>
          日程名称
          <input
            autoFocus
            value={draft.title}
            placeholder="例如：线性代数复习"
            maxLength={80}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          />
        </label>
        <label>
          日期
          <input
            type="date"
            value={draft.date}
            onChange={(e) => setDraft({ ...draft, date: e.target.value })}
          />
        </label>
        <div className="form-grid">
          <label>
            开始时间
            <input
              type="time"
              value={draft.start}
              onChange={(e) => setDraft({ ...draft, start: e.target.value })}
            />
          </label>
          <label>
            结束时间
            <input
              type="time"
              value={draft.end}
              onChange={(e) => setDraft({ ...draft, end: e.target.value })}
            />
          </label>
        </div>
        <label>
          关联任务
          <select value={draft.taskId} onChange={(e) => setDraft({ ...draft, taskId: e.target.value })}>
            <option value="">不关联任务</option>
            {tasks.map((task) => (
              <option key={task.id} value={task.id}>
                {task.title}
              </option>
            ))}
          </select>
        </label>
        <label>
          备注
          <textarea
            rows={2}
            value={draft.notes}
            placeholder="地点、资料或提醒（可选）"
            onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
          />
        </label>
        {error && <p className="form-error">{error}</p>}
        <div className="dialog-actions">
          {onDelete && (
            <button type="button" className="btn ghost danger-text" onClick={onDelete}>
              删除日程
            </button>
          )}
          <span className="spacer" />
          <button type="button" className="btn soft" onClick={onClose}>
            取消
          </button>
          <button type="submit" className="btn primary">
            保存日程
          </button>
        </div>
      </form>
    </Modal>
  );
}