# DevBoard — Team Task Manager

**▶ Live Demo: [https://devboard-indol-rho.vercel.app](https://devboard-indol-rho.vercel.app)**

A Trello-style board for small teams, in a calm deep professional theme:
near-black background, thin grid lines, flat cards and a single muted sage
accent.

## Features

- Register / login with JWT sessions (bcrypt-hashed passwords)
- Multiple boards per user — create, rename, delete
- Lists — add, rename, delete
- Cards with title, description, muted label color, due date (overdue
  highlight), assignee and a toggleable checklist
- HTML5 drag & drop cards between lists and to reorder within a list
- Search cards by title, description or assignee; filter by label
- Board stats header: total cards, % done (last list) and overdue count
- REST API with auth middleware and per-user ownership checks
- JSON-file data store (`server/data.json`, seeded on first run)

**Stack:** React 19 · Vite · Express 5 · JWT

## Demo account

| Email | Password |
| --- | --- |
| `demo@devboard.app` | `Demo@123` |

The demo account is seeded with a **Product Launch** board
(Backlog / In Progress / Review / Done) and sample cards.

## Run locally

```bash
npm install --include=dev
npm run build
npm start
```

Open http://localhost:3000 — or on Windows just double-click `start.bat`.

## Test

```bash
npm test
```

Runs a smoke test against a spawned server with a temporary data file:
health, auth, seeded board, card create/update/move/delete, list creation
and ownership isolation.
