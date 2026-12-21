'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PORT = 3217;
const BASE = `http://127.0.0.1:${PORT}`;
const dataFile = path.join(os.tmpdir(), `devboard-test-${Date.now()}.json`);
let passed = 0;
let failed = 0;

function check(name, condition) {
  if (condition) { passed += 1; console.log(`PASS  ${name}`); }
  else { failed += 1; console.log(`FAIL  ${name}`); }
}

async function call(method, url, body, token) {
  const res = await fetch(`${BASE}${url}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

async function waitForServer() {
  for (let i = 0; i < 40; i += 1) {
    try {
      const res = await fetch(`${BASE}/health`);
      if (res.ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Server did not start');
}

async function main() {
  const server = spawn('node', ['server/index.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, PORT: String(PORT), DATA_FILE: dataFile },
    stdio: 'ignore',
  });
  try {
    await waitForServer();

    const health = await call('GET', '/health');
    check('health endpoint', health.status === 200 && health.data.ok === true);

    const badLogin = await call('POST', '/api/auth/login',
      { email: 'demo@devboard.app', password: 'wrong' });
    check('wrong password rejected', badLogin.status === 401);

    const login = await call('POST', '/api/auth/login',
      { email: 'demo@devboard.app', password: 'Demo@123' });
    check('demo login works', login.status === 200 && Boolean(login.data.token));
    const token = login.data.token;

    const noAuth = await call('GET', '/api/boards');
    check('boards require auth', noAuth.status === 401);

    const boards = await call('GET', '/api/boards', null, token);
    check('seeded board exists', boards.data.boards.length === 1
      && boards.data.boards[0].name === 'Product Launch');
    const boardId = boards.data.boards[0].id;

    const board = await call('GET', `/api/boards/${boardId}`, null, token);
    check('board has 4 lists', board.data.board.lists.length === 4);
    const totalCards = board.data.board.lists.reduce((n, l) => n + l.cards.length, 0);
    check('board has seeded cards', totalCards >= 10);

    const backlog = board.data.board.lists[0];
    const done = board.data.board.lists[3];
    const created = await call('POST', `/api/lists/${backlog.id}/cards`,
      { title: 'Smoke test card', label: 'sage', assignee: 'Tester',
        checklist: [{ text: 'Step one', done: false }] }, token);
    check('create card', created.status === 201 && created.data.card.title === 'Smoke test card');
    const cardId = created.data.card.id;

    const updated = await call('PUT', `/api/cards/${cardId}`,
      { checklist: [{ text: 'Step one', done: true }] }, token);
    check('toggle checklist item', updated.data.card.checklist[0].done === true);

    const moved = await call('POST', `/api/cards/${cardId}/move`,
      { listId: done.id, position: 0 }, token);
    const doneList = moved.data.board.lists.find((l) => l.id === done.id);
    check('move card to Done at top', doneList.cards[0].id === cardId);

    const newList = await call('POST', `/api/boards/${boardId}/lists`,
      { name: 'QA' }, token);
    check('add list', newList.status === 201 && newList.data.list.name === 'QA');

    const register = await call('POST', '/api/auth/register',
      { name: 'Second User', email: 'second@example.com', password: 'secret123' });
    check('register new user', register.status === 201 && Boolean(register.data.token));

    const foreign = await call('GET', `/api/boards/${boardId}`, null, register.data.token);
    check('other user cannot see board', foreign.status === 404);

    const removed = await call('DELETE', `/api/cards/${cardId}`, null, token);
    check('delete card', removed.status === 200);
  } finally {
    server.kill();
    fs.rmSync(dataFile, { force: true });
  }
  console.log(failed ? `\n${failed}টি পরীক্ষা ব্যর্থ।` : '\nসব পরীক্ষা পাস।');
  process.exit(failed ? 1 : 0);
}

main().catch((err) => { console.error(err); process.exit(1); });
