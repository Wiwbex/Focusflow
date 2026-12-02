import type { CalendarEvent, Task } from '../types';
import { uid } from './id';

interface ParsedProp {
  name: string;
  params: Record<string, string>;
  value: string;
}

interface ImportResult {
  events: CalendarEvent[];
  parsed: number;
  skipped: number;
}

function escapeText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function unescapeText(value: string): string {
  return value
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\');
}

function fold(line: string): string {
  if (line.length <= 73) return line;
  const parts: string[] = [];
  let rest = line;
  while (rest.length > 73) {
    parts.push(rest.slice(0, 73));
    rest = rest.slice(73);
  }
  parts.push(rest);
  return parts.join('\r\n ');
}

function localStamp(date: string, time: string): string {
  return `${date.replace(/-/g, '')}T${time.replace(':', '')}00`;
}

function utcStamp(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

export function buildIcs(events: CalendarEvent[], tasks: Task[], calendarName = 'FocusFlow'): string {
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//FocusFlow//Local Study Calendar//ZH-CN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(calendarName)}`,
  ];
  const stamp = utcStamp(new Date());

  for (const event of events) {
    const task = tasks.find((item) => item.id === event.taskId);
    const description = [event.notes, task ? `关联任务：${task.title}` : '']
      .filter(Boolean)
      .join('\n');
    lines.push(
      'BEGIN:VEVENT',
      `UID:${event.uid || `${event.id}@focusflow.local`}`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${localStamp(event.date, event.start)}`,
      `DTEND:${localStamp(event.date, event.end)}`,
      `SUMMARY:${escapeText(event.title)}`,
    );
    if (description) lines.push(`DESCRIPTION:${escapeText(description)}`);
    lines.push('CATEGORIES:FocusFlow', 'TRANSP:OPAQUE', 'END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

function parseProperty(line: string): ParsedProp | null {
  const colon = line.indexOf(':');
  if (colon < 0) return null;
  const head = line.slice(0, colon);
  const value = line.slice(colon + 1);
  const segments = head.split(';');
  const name = segments.shift()?.toUpperCase() ?? '';
  if (!name) return null;
  const params: Record<string, string> = {};
  for (const segment of segments) {
    const eq = segment.indexOf('=');
    if (eq < 0) continue;
    params[segment.slice(0, eq).toUpperCase()] = segment.slice(eq + 1).replace(/^"|"$/g, '');
  }
  return { name, params, value };
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function parseDateTime(
  prop: ParsedProp | undefined,
  fallback: string,
): { date: string; time: string; allDay: boolean } | null {
  if (!prop) return null;
  const raw = prop.value.trim();
  const dateOnly = raw.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (dateOnly) {
    return { date: `${dateOnly[1]}-${dateOnly[2]}-${dateOnly[3]}`, time: fallback, allDay: true };
  }
  const dateTime = raw.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/);
  if (!dateTime) return null;
  const [, y, m, d, hh, mm, ss, zulu] = dateTime;
  if (zulu) {
    const utc = new Date(
      Date.UTC(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), Number(ss)),
    );
    return {
      date: `${utc.getFullYear()}-${pad(utc.getMonth() + 1)}-${pad(utc.getDate())}`,
      time: `${pad(utc.getHours())}:${pad(utc.getMinutes())}`,
      allDay: false,
    };
  }
  return { date: `${y}-${m}-${d}`, time: `${hh}:${mm}`, allDay: false };
}

/**
 * Manual ICS import. Supports single-day VEVENTs with DATE or DATE-TIME values.
 * UTC timestamps are converted to local time; TZID values are read as local wall time
 * because this app intentionally avoids a bundled timezone database.
 */
export function parseIcs(text: string, existingUids: Set<string>): ImportResult {
  const unfolded = text.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '');
  const lines = unfolded.split(/\r?\n/);
  const now = Date.now();
  const seen = new Set(existingUids);
  const events: CalendarEvent[] = [];
  let parsed = 0;
  let skipped = 0;
  let current: ParsedProp[] | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (/^BEGIN:VEVENT$/i.test(trimmed)) {
      current = [];
      continue;
    }
    if (/^END:VEVENT$/i.test(trimmed)) {
      if (!current) continue;
      parsed += 1;
      const map = new Map<string, ParsedProp>();
      for (const prop of current) if (!map.has(prop.name)) map.set(prop.name, prop);

      const start = parseDateTime(map.get('DTSTART'), '09:00');
      if (!start) {
        skipped += 1;
        current = null;
        continue;
      }
      let end = parseDateTime(map.get('DTEND'), '10:00');
      if (!end) {
        const [h, m] = start.time.split(':').map(Number);
        const plusHour = new Date(2000, 0, 1, h, m + 60);
        end = {
          date: start.date,
          time: `${pad(plusHour.getHours())}:${pad(plusHour.getMinutes())}`,
          allDay: start.allDay,
        };
      }
      const summaryRaw = map.get('SUMMARY')?.value ?? '';
      const title = unescapeText(summaryRaw).trim() || '未命名日程';
      const description = unescapeText(map.get('DESCRIPTION')?.value ?? '').trim();
      const incomingUid = map.get('UID')?.value.trim();
      const finalUid = incomingUid || `${uid()}@focusflow.local`;
      if (seen.has(finalUid)) {
        skipped += 1;
        current = null;
        continue;
      }
      seen.add(finalUid);
      const id = uid();
      events.push({
        id,
        uid: finalUid,
        title,
        notes: description,
        date: start.date,
        start: start.allDay ? '00:00' : start.time,
        end: end.date !== start.date ? '23:59' : end.allDay ? '23:59' : end.time,
        taskId: '',
        done: false,
        createdAt: now,
        updatedAt: now,
      });
      current = null;
      continue;
    }
    if (current) {
      const prop = parseProperty(trimmed);
      if (prop) current.push(prop);
    }
  }

  return { events, parsed, skipped };
}