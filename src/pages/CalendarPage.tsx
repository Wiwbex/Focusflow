import { useState } from 'react';
import { useApp } from '../store/AppStore';
import { useUI } from '../components/UIProvider';
import { EventDialog } from '../components/EventDialog';
import { Empty, PageTitle } from '../components/ui';
import {
  addDays,
  addMonths,
  dateKey,
  formatDayTitle,
  formatLong,
  formatMonthTitle,
  formatWeekTitle,
  monthGrid,
  todayKey,
  weekDays,
  WEEKDAY_SHORT,
} from '../lib/date';
import type { CalendarEvent, EventDraft } from '../types';

type View = 'month' | 'week' | 'day';
type DialogState = { event: CalendarEvent | null; date: string };

export function CalendarPage() {
  const { data, upsertEvent, deleteEvent, toggleEventDone } = useApp();
  const { toast, confirm } = useUI();
  const [view, setView] = useState<View>('month');
  const [anchor, setAnchor] = useState(() => new Date());
  const [dialog, setDialog] = useState<DialogState | null>(null);

  const today = todayKey();
  const eventsFor = (key: string) =>
    data.events
      .filter((event) => event.date === key)
      .sort((a, b) => a.start.localeCompare(b.start));

  const title =
    view === 'month'
      ? formatMonthTitle(anchor)
      : view === 'week'
        ? formatWeekTitle(anchor)
        : formatDayTitle(anchor);

  const shift = (direction: number) => {
    if (view === 'month') setAnchor((current) => addMonths(current, direction));
    else if (view === 'week') setAnchor((current) => addDays(current, direction * 7));
    else setAnchor((current) => addDays(current, direction));
  };

  const openNew = (date: string) => setDialog({ event: null, date });

  const save = (draft: EventDraft) => {
    upsertEvent(dialog?.event?.id ?? null, draft);
    setDialog(null);
    toast(dialog?.event ? '日程已更新。' : '日程已创建。');
  };

  const remove = async () => {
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

  const dayCell = (date: Date) => {
    const key = dateKey(date);
    const events = eventsFor(key);
    const outside = date.getMonth() !== anchor.getMonth();
    return (
      <div
        key={key}
        className={`cal-day${outside ? ' outside' : ''}${key === today ? ' is-today' : ''}`}
        title="点击新建日程"
        onClick={() => openNew(key)}
        role="button"
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.key === 'Enter') openNew(key);
        }}
      >
        <span>{date.getDate()}</span>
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
        desc="让计划有序，也给灵感留白。"
        action={
          <button className="btn primary" onClick={() => openNew(view === 'day' ? dateKey(anchor) : today)}>
            ＋　新建日程
          </button>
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
          <button className="btn soft" onClick={() => setAnchor(new Date())}>
            今天
          </button>
        </div>
        <div className="cal-actions">
          {(['month', 'week', 'day'] as View[]).map((item) => (
            <button
              className={`view-tab${view === item ? ' chosen' : ''}`}
              key={item}
              onClick={() => setView(item)}
            >
              {item === 'month' ? '月' : item === 'week' ? '周' : '日'}视图
            </button>
          ))}
        </div>
      </div>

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
            <div className="month-grid">{monthGrid(anchor).map(dayCell)}</div>
          </>
        )}

        {view === 'week' && (
          <div className="week-board">
            {weekDays(anchor).map((date) => {
              const key = dateKey(date);
              const events = eventsFor(key);
              return (
                <div className="week-col" key={key}>
                  <button className={`week-head${key === today ? ' is-today' : ''}`} onClick={() => openNew(key)}>
                    <small>周{WEEKDAY_SHORT[(date.getDay() + 6) % 7]}</small>
                    <b>{date.getDate()}</b>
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
            {eventsFor(dateKey(anchor)).length === 0 ? (
              <Empty icon="▦" title="这一天还没有安排" text="点击右上角「新建日程」，为这一天留一个清晰的坐标。" />
            ) : (
              eventsFor(dateKey(anchor)).map((item) => {
                const task = data.tasks.find((entry) => entry.id === item.taskId);
                return (
                  <div className={`day-event${item.done ? ' done' : ''}`} key={item.id}>
                    <span className="day-time">
                      {item.start}
                      <small>{item.end}</small>
                    </span>
                    <button className="day-main" onClick={() => setDialog({ event: item, date: item.date })}>
                      <b>{item.title}</b>
                      <small>
                        {task ? `关联任务：${task.title}` : item.notes || '未关联任务'}
                      </small>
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

      <section className="card today-events">
        <h3>
          今日安排 <small>{formatLong(today)}</small>
        </h3>
        {eventsFor(today).map((item) => (
          <div className="upcoming" key={item.id}>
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
            <button className="icon-btn" aria-label="编辑日程" onClick={() => setDialog({ event: item, date: item.date })}>
              ✎
            </button>
          </div>
        ))}
        {eventsFor(today).length === 0 && <p className="muted">今天还没有安排，留一点弹性给自己。</p>}
      </section>

      {dialog && (
        <EventDialog
          event={dialog.event}
          defaultDate={dialog.date}
          tasks={data.tasks}
          onClose={() => setDialog(null)}
          onSave={save}
          onDelete={dialog.event ? () => void remove() : undefined}
        />
      )}
    </div>
  );
}