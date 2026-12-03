import { useState } from 'react';
import { useApp } from '../store/AppStore';
import { useTimer } from '../hooks/TimerProvider';
import { useUI } from '../components/UIProvider';
import { EventDialog } from '../components/EventDialog';
import { TaskDialog } from '../components/TaskDialog';
import { Empty, PageTitle, Progress } from '../components/ui';
import {
  addDays,
  addMonths,
  dateKey,
  formatDayTitle,
  formatMonthTitle,
  formatWeekTitle,
  fromKey,
  monthCells,
  todayKey,
  weekDays,
  WEEKDAY_SHORT,
} from '../lib/date';
import { attributedTaskId, elapsedFocusMinutes } from '../lib/timer';
import type { CalendarEvent, EventDraft, Priority, Task, TaskDraft } from '../types';
import { PRIORITY_LABEL } from '../types';

type View = 'month' | 'week' | 'day';
type DialogState = { event: CalendarEvent | null; date: string };

const ORDER: Record<Priority, number> = { high: 0, medium: 1, low: 2 };

function sortTasks(tasks: Task[]): Task[] {
  return [...tasks].sort(
    (a, b) =>
      Number(a.done) - Number(b.done) ||
      ORDER[a.priority] - ORDER[b.priority] ||
      (a.due || '9999').localeCompare(b.due || '9999') ||
      a.createdAt - b.createdAt,
  );
}

export function CalendarPage({ goHome }: { goHome: () => void }) {
  const { data, upsertEvent, deleteEvent, toggleEventDone, upsertTask, deleteTask, toggleTaskDone, setTimer } =
    useApp();
  const { left, running } = useTimer();
  const { toast, confirm } = useUI();
  const [view, setView] = useState<View>('month');
  const [anchor, setAnchor] = useState(() => new Date());
  const [selected, setSelected] = useState(() => todayKey());
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [taskEditing, setTaskEditing] = useState<Task | null | undefined>(undefined);

  const today = todayKey();
  const selectedDate = fromKey(selected);
  const liveMinutes = elapsedFocusMinutes(data.timer, left);
  const focusTaskId = attributedTaskId(data.timer);
  const liveTaskId = liveMinutes > 0 ? focusTaskId : '';
  const focusInProgress =
    data.timer.phase === 'focus' && (running || left < Math.max(1, data.timer.minutes * 60));

  const eventsFor = (key: string) =>
    data.events.filter((event) => event.date === key).sort((a, b) => a.start.localeCompare(b.start));

  const tasksFor = (key: string) => sortTasks(data.tasks.filter((task) => task.due === key));
  const taskCounts = data.tasks.reduce<Record<string, number>>((counts, task) => {
    if (task.due) counts[task.due] = (counts[task.due] ?? 0) + 1;
    return counts;
  }, {});

  const dayTasks = tasksFor(selected);
  const dayDone = dayTasks.filter((task) => task.done).length;
  const dayEvents = eventsFor(selected);
  const unscheduled = data.tasks.filter((task) => !task.done && !task.due);

  const title =
    view === 'month'
      ? formatMonthTitle(anchor)
      : view === 'week'
        ? formatWeekTitle(anchor)
        : formatDayTitle(selectedDate);

  const shift = (direction: number) => {
    if (view === 'month') setAnchor((current) => addMonths(current, direction));
    else if (view === 'week') setAnchor((current) => addDays(current, direction * 7));
    else {
      const next = addDays(selectedDate, direction);
      setSelected(dateKey(next));
      setAnchor(next);
    }
  };

  const selectDate = (date: Date) => {
    setSelected(dateKey(date));
    if (view === 'day') setAnchor(date);
  };

  const goToday = () => {
    const now = new Date();
    setAnchor(now);
    setSelected(dateKey(now));
  };

  const openNew = (date: string) => setDialog({ event: null, date });
  const openTask = (task: Task | null) => setTaskEditing(task);

  const saveEvent = (draft: EventDraft) => {
    upsertEvent(dialog?.event?.id ?? null, draft);
    setDialog(null);
    toast(dialog?.event ? '日程已更新。' : '日程已创建。');
  };

  const removeEvent = async () => {
    if (!dialog?.event) return;
    const target = dialog.event;
    const ok = await confirm({
      title: '删除日程',
      message: `确定删除「${target.title}」吗？此操作无法撤销。`,
      confirmText: '删除日程',
      danger: true,
    });
    if (!ok) return;
    deleteEvent(target.id);
    setDialog(null);
    toast('日程已删除。');
  };

  const saveTask = (draft: TaskDraft) => {
    upsertTask(taskEditing?.id ?? null, draft);
    setTaskEditing(undefined);
    toast(taskEditing ? '任务已更新。' : '任务已添加。');
  };

  const removeTask = async (task: Task) => {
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
      toast('这个任务已经完成了。');
      return;
    }
    if (focusInProgress && task.id !== focusTaskId) {
      const current = data.tasks.find((item) => item.id === focusTaskId);
      toast(`专注进行中，本次时长已计入「${current?.title ?? '未关联任务'}」，结束后再切换。`);
      return;
    }
    setTimer({ activeTaskId: task.id });
    toast(`当前番茄已关联「${task.title}」`);
    goHome();
  };

  const scheduleTask = (task: Task) => {
    upsertTask(task.id, {
      title: task.title,
      notes: task.notes,
      priority: task.priority,
      estimate: task.estimate,
      due: selected,
    });
    toast(`已把「${task.title}」安排到这一天。`);
  };

  const taskMinutes = (task: Task) => task.minutes + (task.id === liveTaskId ? liveMinutes : 0);

  const dueText = (task: Task) => {
    if (!task.due) return '未安排日期';
    if (task.due < today) return `已逾期 · ${task.due}`;
    if (task.due === today) return '今天截止';
    return `截止 ${task.due}`;
  };

  const taskRow = (task: Task) => (
    <div className={`task-row compact${task.done ? ' done' : ''}`} key={task.id}>
      <button
        className={`check ${task.done ? 'checked' : ''}`}
        aria-label={task.done ? `标记 ${task.title} 未完成` : `完成 ${task.title}`}
        onClick={() => toggleTaskDone(task.id)}
      >
        {task.done ? '✓' : ''}
      </button>
      <div className="task-info">
        <b>{task.title}</b>
        <small>
          {PRIORITY_LABEL[task.priority]}优先 · {dueText(task)}
          {task.notes ? ` · ${task.notes}` : ''}
        </small>
      </div>
      <div className="task-pom" title={`番茄 ${task.completed}/${task.estimate}`}>
        <span>◉ {task.completed}/{task.estimate}</span>
        <Progress value={(task.completed / Math.max(1, task.estimate)) * 100} />
        <em>{taskMinutes(task) > 0 ? `${taskMinutes(task)} 分钟` : '暂无专注'}</em>
      </div>
      <div className="task-row-actions">
        <button
          className="icon-btn start-task"
          aria-label="设为当前专注任务"
          title={task.done ? '任务已完成' : '设为当前专注任务'}
          disabled={task.done}
          onClick={() => focusTask(task)}
        >
          ▶
        </button>
        <button className="icon-btn" aria-label="编辑任务" title="编辑任务" onClick={() => setTaskEditing(task)}>
          ✎
        </button>
        <button className="icon-btn" aria-label="删除任务" title="删除任务" onClick={() => void removeTask(task)}>
          ×
        </button>
      </div>
    </div>
  );

  const dayCell = (date: Date) => {
    const key = dateKey(date);
    const events = eventsFor(key);
    const count = taskCounts[key] ?? 0;
    return (
      <div
        key={key}
        data-date={key}
        className={`cal-day${key === today ? ' is-today' : ''}${key === selected ? ' is-selected' : ''}`}
        title="点击查看当天任务"
        onClick={() => selectDate(date)}
        role="button"
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.key === 'Enter') selectDate(date);
        }}
      >
        <span>{date.getDate()}</span>
        {count > 0 && <small className="cal-task-count">☷ {count} 任务</small>}
        {events.slice(0, 2).map((item) => (
          <button
            key={item.id}
            className={`event-chip${item.done ? ' done' : ''}`}
            onClick={(event) => {
              event.stopPropagation();
              setDialog({ event: item, date: item.date });
            }}
          >
            {item.start} {item.title}
          </button>
        ))}
        {events.length > 2 && (
          <button
            className="more-chip"
            onClick={(event) => {
              event.stopPropagation();
              setSelected(key);
              setAnchor(date);
              setView('day');
            }}
          >
            ＋{events.length - 2} 更多
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="content">
      <PageTitle
        eyebrow="PLAN YOUR TIME"
        title="日历"
        desc="选一天，看看安排；任务和日程放在一起。"
        action={
          <div className="page-actions">
            <button className="btn soft" onClick={() => openNew(selected)}>
              ＋　新建日程
            </button>
            <button className="btn primary" onClick={() => openTask(null)}>
              ＋　添加任务
            </button>
          </div>
        }
      />

      <div className="cal-toolbar">
        <div className="month-nav">
          <button className="icon-btn" aria-label="上一段" onClick={() => shift(-1)}>
            ‹
          </button>
          <b>{title}</b>
          <button className="icon-btn" aria-label="下一段" onClick={() => shift(1)}>
            ›
          </button>
          <button className="btn soft" onClick={goToday}>
            今天
          </button>
        </div>
        <div className="cal-actions">
          {(['month', 'week', 'day'] as View[]).map((item) => (
            <button
              className={`view-tab${view === item ? ' chosen' : ''}`}
              key={item}
              onClick={() => {
                setView(item);
                if (item === 'day') setAnchor(selectedDate);
              }}
            >
              {item === 'month' ? '月' : item === 'week' ? '周' : '日'}视图
            </button>
          ))}
        </div>
      </div>

      <div className="calendar-layout">
        <section className="card calendar">
          {view === 'month' && (
            <>
              <div className="weekdays">
                {WEEKDAY_SHORT.map((day, index) => (
                  <span className={index > 4 ? 'weekend' : ''} key={day}>
                    {day}
                  </span>
                ))}
              </div>
              <div className="month-grid">
                {monthCells(anchor).map((date, index) =>
                  date ? (
                    dayCell(date)
                  ) : (
                    <div key={`blank-${index}`} className="cal-day blank" aria-hidden="true" />
                  ),
                )}
              </div>
            </>
          )}

          {view === 'week' && (
            <div className="week-board">
              {weekDays(anchor).map((date) => {
                const key = dateKey(date);
                const events = eventsFor(key);
                const count = taskCounts[key] ?? 0;
                return (
                  <div className="week-col" key={key}>
                    <button
                      className={`week-head${key === today ? ' is-today' : ''}${
                        key === selected ? ' is-selected' : ''
                      }`}
                      data-date={key}
                      onClick={() => selectDate(date)}
                    >
                      <small>周{WEEKDAY_SHORT[(date.getDay() + 6) % 7]}</small>
                      <b>{date.getDate()}</b>
                      {count > 0 && <em>☷ {count}</em>}
                    </button>
                    <div className="week-events">
                      {events.map((item) => (
                        <button
                          key={item.id}
                          className={`week-event${item.done ? ' done' : ''}`}
                          onClick={() => setDialog({ event: item, date: item.date })}
                        >
                          <small>{item.start}</small>
                          <b>{item.title}</b>
                        </button>
                      ))}
                      {events.length === 0 && <small className="week-empty">—</small>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {view === 'day' && (
            <div className="day-view">
              {dayEvents.length === 0 ? (
                <Empty icon="▦" title="这一天还没有安排" text="点击右上角「新建日程」，为这一天留一个清晰的坐标。" />
              ) : (
                dayEvents.map((item) => {
                  const task = data.tasks.find((entry) => entry.id === item.taskId);
                  return (
                    <div className={`day-event${item.done ? ' done' : ''}`} key={item.id}>
                      <span className="day-time">
                        {item.start}
                        <small>{item.end}</small>
                      </span>
                      <button className="day-main" onClick={() => setDialog({ event: item, date: item.date })}>
                        <b>{item.title}</b>
                        <small>{task ? `关联任务：${task.title}` : item.notes || '未关联任务'}</small>
                      </button>
                      <button
                        className={`check ${item.done ? 'checked' : ''}`}
                        aria-label={item.done ? '标记为未完成' : '标记为已完成'}
                        onClick={() => toggleEventDone(item.id)}
                      >
                        {item.done ? '✓' : ''}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </section>

        <aside className="card day-panel">
          <header className="day-panel-head">
            <div>
              <small className="eyebrow">SELECTED DAY</small>
              <h3>{formatDayTitle(selectedDate)}</h3>
              <small>
                {selected === today ? '今天' : '点击日历中的日期切换'} · {dayTasks.length} 个任务 ·{' '}
                {dayEvents.length} 项日程
              </small>
            </div>
          </header>

          <section className="day-panel-section">
            <h4>
              当天的任务
              <small>
                {dayDone}/{dayTasks.length} 已完成
              </small>
            </h4>
            {dayTasks.map(taskRow)}
            {dayTasks.length === 0 && <p className="muted">这一天还没有任务。</p>}
          </section>

          <section className="day-panel-section">
            <h4>
              这一天的日程
              <small>{dayEvents.length} 项</small>
            </h4>
            {dayEvents.map((item) => (
              <div className="upcoming compact" key={item.id}>
                <span>
                  {item.start} – {item.end}
                </span>
                <b>{item.title}</b>
                <button
                  className={`check ${item.done ? 'checked' : ''}`}
                  aria-label={item.done ? '标记为未完成' : '标记为已完成'}
                  onClick={() => toggleEventDone(item.id)}
                >
                  {item.done ? '✓' : ''}
                </button>
                <button
                  className="icon-btn"
                  aria-label="编辑日程"
                  onClick={() => setDialog({ event: item, date: item.date })}
                >
                  ✎
                </button>
              </div>
            ))}
            {dayEvents.length === 0 && <p className="muted">这一天还没有日程。</p>}
          </section>

          {unscheduled.length > 0 && (
            <section className="day-panel-section">
              <h4>
                未安排日期
                <small>{unscheduled.length}</small>
              </h4>
              {unscheduled.map((task) => (
                <div className="inbox-row" key={task.id}>
                  <div>
                    <b>{task.title}</b>
                    <small>{task.completed}/{task.estimate} 个番茄</small>
                  </div>
                  <button className="text-btn" onClick={() => scheduleTask(task)}>
                    安排到这一天
                  </button>
                </div>
              ))}
            </section>
          )}
        </aside>
      </div>

      {dialog && (
        <EventDialog
          event={dialog.event}
          defaultDate={dialog.date}
          tasks={data.tasks}
          onClose={() => setDialog(null)}
          onSave={saveEvent}
          onDelete={dialog.event ? () => void removeEvent() : undefined}
        />
      )}

      {taskEditing !== undefined && (
        <TaskDialog
          task={taskEditing}
          defaultDue={selected}
          onClose={() => setTaskEditing(undefined)}
          onSave={saveTask}
        />
      )}
    </div>
  );
}