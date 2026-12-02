# FocusFlow

FocusFlow is a local-first Pomodoro timer and study planner built with React, TypeScript, and Vite. It needs no account, API key, or server for its application data.

## Run locally

Install Node.js (20 or later) and pnpm, then run:

```sh
pnpm install
pnpm dev
```

Open the local URL printed by Vite. For an optimized build, run `pnpm build`; serve the resulting `dist/` directory over HTTP or HTTPS. The service worker caches the app shell and same-origin assets for later offline visits. Browser storage and notifications require a secure context; localhost is treated as secure by modern browsers.

## Data and calendar exchange

Tasks, events, sessions, timer state, and settings are stored in IndexedDB, with a localStorage recovery fallback. Use Settings to download or restore a JSON backup. Statistics can be exported as CSV. Calendar events can be exchanged with ICS files.

ICS import and export are manual file exchange. FocusFlow does not synchronize in real time with the Windows taskbar calendar: a browser page has no reliable, permission-free API for that integration.

## Features

- Absolute-deadline Pomodoro timer that restores across refreshes, with pause, resume, reset, skip, stage alerts, and focus view.
- Tasks with priority, estimated Pomodoros, due dates, completion state, and linked focus totals.
- Month, week, and day calendar views with editable task-linked events.
- Local focus totals, streak, completion rate, and trend charts.
- Light and dark themes, JSON backup and restore, CSV and ICS export/import.

All user data remains in the browser profile. Clearing browser site data will remove the local copy; export a backup to preserve it.
