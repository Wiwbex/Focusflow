import { useState } from 'react';
import type { FormEvent } from 'react';
import type { Priority, Task, TaskDraft } from '../types';
import { Modal } from './Modal';

function draftFrom(task: Task | null, defaultDue: string): TaskDraft {
  return {
    title: task?.title ?? '',
    notes: task?.notes ?? '',
    priority: task?.priority ?? 'medium',
    estimate: task?.estimate ?? 2,
    due: task?.due ?? defaultDue,
  };
}

export function TaskDialog({
  task,
  defaultDue = '',
  onClose,
  onSave,
}: {
  task: Task | null;
  defaultDue?: string;
  onClose: () => void;
  onSave: (draft: TaskDraft) => void;
}) {
  const [draft, setDraft] = useState<TaskDraft>(() => draftFrom(task, defaultDue));
  const [error, setError] = useState('');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const title = draft.title.trim();
    if (!title) {
      setError('请填写任务名称。');
      return;
    }
    onSave({
      ...draft,
      title,
      notes: draft.notes.trim(),
      estimate: Math.min(99, Math.max(1, Math.round(draft.estimate) || 1)),
    });
  };

  return (
    <Modal title={task ? '编辑任务' : '新增任务'} eyebrow="TASK DETAILS" onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <label>
          任务名称
          <input
            autoFocus
            value={draft.title}
            placeholder="例如：复习英语单词"
            maxLength={80}
            onChange={(event) => setDraft({ ...draft, title: event.target.value })}
          />
        </label>
        <div className="form-grid">
          <label>
            优先级
            <select
              value={draft.priority}
              onChange={(event) => setDraft({ ...draft, priority: event.target.value as Priority })}
            >
              <option value="high">高</option>
              <option value="medium">中</option>
              <option value="low">低</option>
            </select>
          </label>
          <label>
            预计番茄
            <input
              type="number"
              min={1}
              max={99}
              value={draft.estimate}
              onChange={(event) => setDraft({ ...draft, estimate: Number(event.target.value) })}
            />
          </label>
        </div>
        <label>
          截止日期
          <input
            type="date"
            value={draft.due}
            onChange={(event) => setDraft({ ...draft, due: event.target.value })}
          />
        </label>
        <label>
          备注
          <textarea
            rows={3}
            value={draft.notes}
            placeholder="补充资料、章节或下一步行动（可选）"
            onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
          />
        </label>
        {error && <p className="form-error">{error}</p>}
        <div className="dialog-actions">
          <button type="button" className="btn soft" onClick={onClose}>
            取消
          </button>
          <button type="submit" className="btn primary">
            保存任务
          </button>
        </div>
      </form>
    </Modal>
  );
}