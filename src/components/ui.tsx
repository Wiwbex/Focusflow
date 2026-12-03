import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { Priority } from '../types';
import { PRIORITY_LABEL } from '../types';

export function PageTitle({
  eyebrow,
  title,
  desc,
  action,
}: {
  eyebrow: string;
  title: string;
  desc: string;
  action?: ReactNode;
}) {
  return (
    <div className="page-title">
      <div>
        <small className="eyebrow">{eyebrow}</small>
        <h1>{title}</h1>
        <p>{desc}</p>
      </div>
      {action}
    </div>
  );
}

export function Empty({ icon, title, text }: { icon: string; title: string; text: string }) {
  return (
    <div className="empty">
      <span>{icon}</span>
      <b>{title}</b>
      <p>{text}</p>
    </div>
  );
}

export function Metric({
  icon,
  label,
  value,
  tint,
}: {
  icon: string;
  label: string;
  value: string;
  tint: string;
}) {
  return (
    <div className="metric">
      <i className={tint}>{icon}</i>
      <b>{value}</b>
      <small>{label}</small>
    </div>
  );
}

export function Progress({ value }: { value: number }) {
  return (
    <div className="progress">
      <i style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
    </div>
  );
}

export function PriorityBadge({ value }: { value: Priority }) {
  return <span className={`priority p-${value}`}>{PRIORITY_LABEL[value]}优先</span>;
}

export function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="stat">
      <small>{label}</small>
      <b>{value}</b>
      <span>{sub}</span>
    </div>
  );
}

export function Chart({
  title,
  hint,
  values,
  action,
}: {
  title: string;
  hint?: string;
  values: { label: string; mins: number }[];
  action?: ReactNode;
}) {
  const max = Math.max(30, ...values.map((item) => item.mins));
  return (
    <section className="card chart">
      <div className="card-title">
        <h3>{title}</h3>
        <div className="chart-side">
          <small>{hint ?? '分钟 / 日'}</small>
          {action}
        </div>
      </div>
      <div className="bars">
        {values.map((item, index) => (
          <div className="bar-col" key={`${item.label}-${index}`} title={`${item.label}：${item.mins} 分钟`}>
            <small>{item.mins || ''}</small>
            <i style={{ height: `${Math.max(item.mins ? 5 : 1, (item.mins / max) * 100)}%` }} />
            <span>{item.label}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

export function SettingsCard({
  title,
  desc,
  children,
}: {
  title: string;
  desc: string;
  children: ReactNode;
}) {
  return (
    <section className="settings-card">
      <header>
        <h3>{title}</h3>
        <p>{desc}</p>
      </header>
      {children}
    </section>
  );
}

export function NumberSetting({
  label,
  detail,
  value,
  min,
  max,
  suffix,
  onChange,
}: {
  label: string;
  detail?: string;
  value: number;
  min: number;
  max: number;
  suffix?: string;
  onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  const clamp = (input: number) => Math.min(max, Math.max(min, Math.round(input)));

  const commit = () => {
    const parsed = Number(draft);
    if (draft.trim() === '' || !Number.isFinite(parsed)) {
      setDraft(String(value));
      return;
    }
    const next = clamp(parsed);
    setDraft(String(next));
    if (next !== value) onChange(next);
  };

  return (
    <div className="setting-row">
      <div>
        <b>{label}</b>
        {detail && <small>{detail}</small>}
      </div>
      <div className="number">
        <button type="button" aria-label={`减少${label}`} onClick={() => onChange(clamp(value - 1))}>
          −
        </button>
        <input
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          step={1}
          value={draft}
          aria-label={label}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.currentTarget.blur();
            } else if (event.key === 'Escape') {
              setDraft(String(value));
              event.currentTarget.blur();
            }
          }}
        />
        {suffix && <span aria-hidden="true">{suffix.trim()}</span>}
        <button type="button" aria-label={`增加${label}`} onClick={() => onChange(clamp(value + 1))}>
          ＋
        </button>
      </div>
    </div>
  );
}

export function Toggle({
  label,
  detail,
  checked,
  onChange,
}: {
  label: string;
  detail?: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="setting-row">
      <div>
        <b>{label}</b>
        {detail && <small>{detail}</small>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        className={`toggle${checked ? ' on' : ''}`}
        onClick={() => onChange(!checked)}
      >
        <i />
      </button>
    </div>
  );
}

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="setting-row">
      <b>{label}</b>
      <div className="segmented" role="group" aria-label={label}>
        {options.map((option) => (
          <button
            type="button"
            key={option.value}
            className={value === option.value ? 'chosen' : ''}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}