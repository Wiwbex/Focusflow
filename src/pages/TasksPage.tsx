import { useMemo, useState } from 'react';
import { useApp } from '../store/AppStore';
import { useTimer } from '../hooks/TimerProvider';
import { useUI } from '../components/UIProvider';
import { TaskDialog } from '../components/TaskDialog';
import { Empty, Metric, PageTitle, PriorityBadge, Progress } from '../components/ui';
import { minutesText, todayKey } from '../lib/date';
import { attributedTaskId, elapsedFocusMinutes } from '../lib/timer';
import type { Priority, Task, TaskDraft } from '../types';

type Filter = 'all' | 'active' | 'done';
type Sort = 'default' | 'priority' | 'due';

const ORDER: Record<Priority, number> = { high: 0, medium: 1, low: 2 };
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'active', label: '进行中' },
  { id: 'done', label: '已完成' },
];

function dueText(task: Task): { text: string; overdue: boolean } {
  if (!task.due) return { text: '无截止日期', overdue: false };
  if (task.done) return { text: `截止 ${task.due}`, overdue: false };
  const today = todayKey();
  if (task.due === today) return { text: '今天截止', overdue: false };
  if (task.due < today) return { text: `已逾期 · ${task.due}`, overdue: true };
  return { text: `截止 ${task.due}`, overdue: false };
}

export function TasksPage({ goHome }: { goHome: () => void }) {
  const { data, upsertTask, toggleTaskDone, deleteTask, setTimer } = useApp();
  const { left, running } = useTimer();
  const { toast, confirm } = useUI();
  const [editing, setEditing] = useState<Task | null | undefined>(undefined);
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<Sort>('default');

  const visible = useMemo(() => {
    const list = data.tasks.filter((task) =>
      filter === 'all' ? true : filter === 'active' ? !task.done : task.done,
    );
    if (sort === 'priority') {
      return [...list].sort((a, b) => ORDER[a.priority] - ORDER[b.priority]);
    }
    if (sort === 'due') {
      return [...list].sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
    }
    return list;
  }, [data.tasks, filter, sort]);

  // 进行中的专注实时累加到「开始时就锁定」的任务上，番茄完成后由 task.minutes 接管，不会重复计数。
  const liveMinutes = elapsedFocusMinutes(data.timer, left);
  const focusTaskId = attributedTaskId(data.timer);
  const liveTaskId = liveMinutes > 0 ? focusTaskId : '';
  const taskMinutes = (task: Task) => task.minutes + (task.id === liveTaskId ? liveMinutes : 0);
  // 专注已经开始（含暂停中）时不允许换任务，否则会让人以为这些分钟跟着换了归属。
  const focusInProgress =
    data.timer.phase === 'focus' &&
    (running || left < Math.max(1, data.timer.minutes * 60));

  const totalMinutes = data.tasks.reduce((total, task) => total + taskMinutes(task), 0);
  const doneCount = data.tasks.filter((task) => task.done).length;

  const save = (draft: TaskDraft) => {
    upsertTask(editing?.id ?? null, draft);
    setEditing(undefined);
    toast(editing ? '任务已更新。' : '任务已添加。');
  };

  const remove = async (task: Task) => {
    const ok = await confirm({
      title: '删除任务',
      message: `确定删除「${task.title}」吗？历史专注记录会保留，但不再显示任务名称。`,
      confirmText: '删除任务',
      danger: true,
    });
    if (!ok) return;
    deleteTask(task.id);
    toast('任务已删除。');
  };

  const focusTask = (task: Task) => {
    if (task.done) {
      toast('任务已完成，取消勾选后才能继续专注。');
      return;
    }
    if (focusInProgress && task.id !== focusTaskId) {
      const locked = data.tasks.find((item) => item.id === focusTaskId);
      toast(`专注进行中，本次时长已计入「${locked?.title ?? '未关联任务'}」，结束后再切换。`);
      return;
    }
    setTimer({ activeTaskId: task.id });
    toast(`已将「${task.title}」设为当前专注任务。`);
    goHome();
  };

  return (
    <div className="content">
      <PageTitle
        eyebrow="YOUR LEARNING PLAN"
        title="任务"
        desc="把大目标拆成清晰的小步骤。"
        action={
          <button className="btn primary" onClick={() => setEditing(null)}>
            ＋　添加任务
          </button>
        }
      />

      <div className="task-summary">
        <Metric icon="◷" tint="peach" value={`${data.tasks.filter((task) => !task.done).length}`} label="进行中" />
        <Metric icon="✓" tint="mint" value={`${doneCount}`} label="已完成" />
        <Metric icon="✳" tint="lav" value={minutesText(totalMinutes)} label="累计专注" />
      </div>

      <div className="task-toolbar">
        <div className="filter-tabs" role="tablist" aria-label="任务筛选">
          {FILTERS.map((item) => (
            <button
              key={item.id}
              role="tab"
              aria-selected={filter === item.id}
              className={`filter-tab${filter === item.id ? ' chosen' : ''}`}
              onClick={() => setFilter(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <label className="sort-control">
          排序
          <select value={sort} onChange={(event) => setSort(event.target.value as Sort)}>
            <option value="default">最近添加</option>
            <option value="priority">优先级</option>
            <option value="due">截止日期</option>
          </select>
        </label>
      </div>

      <section className="card task-list">
        {visible.length === 0 ? (
          <Empty
            icon="☷"
            title={filter === 'done' ? '还没有完成的任务' : filter === 'active' ? '没有进行中的任务' : '还没有学习任务'}
            text="添加一个任务，为今天的专注设定方向。"
          />
        ) : (
          visible.map((task) => {
            const due = dueText(task);
            return (
              <div className={`task-row ${task.done ? 'done' : ''}`} key={task.id}>
                <button
                  className={`check ${task.done ? 'checked' : ''}`}
                  aria-label={task.done ? `标记 ${task.title} 未完成` : `完成 ${task.title}`}
                  onClick={() => toggleTaskDone(task.id)}
                >
                  {task.done ? '✓' : ''}
                </button>
                <div className="task-info">
                  <b>{task.title}</b>
                  <small className={due.overdue ? 'overdue' : ''}>
                    {due.text} · {taskMinutes(task)} 分钟专注
                  </small>
                  {task.notes && <small className="task-notes">{task.notes}</small>}
                </div>
                <PriorityBadge value={task.priority} />
                <div className="task-pom">
                  <span>
                    ◉ {task.completed}/{task.estimate}
                  </span>
                  <Progress value={(task.completed / Math.max(1, task.estimate)) * 100} />
                </div>
                <button
                  className="icon-btn start-task"
                  title={task.done ? '任务已完成，取消勾选后可继续专注' : '设为当前专注任务'}
                  aria-label="设为当前专注任务"
                  disabled={task.done}
                  onClick={() => focusTask(task)}
                >
                  ▶
                </button>
                <button
                  className="icon-btn"
                  title="编辑任务"
                  aria-label="编辑任务"
                  onClick={() => setEditing(task)}
                >
                  ✎
                </button>
                <button
                  className="icon-btn danger"
                  title="删除任务"
                  aria-label="删除任务"
                  onClick={() => void remove(task)}
                >
                  ×
                </button>
              </div>
            );
          })
        )}
      </section>

      {editing !== undefined && (
        <TaskDialog task={editing} onClose={() => setEditing(undefined)} onSave={save} />
      )}
    </div>
  );
}