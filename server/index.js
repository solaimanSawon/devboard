'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'devboard-demo-secret-change-in-production';
const DATA_FILE = process.env.DATA_FILE || (process.env.VERCEL ? '/tmp/data.json' : path.join(__dirname, 'data.json'));
const id = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const daysFromNow = (d) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);

/* Seed IDs must be deterministic: on Vercel each serverless instance seeds
   its own /tmp copy, so random UUIDs would differ between the instance that
   issued the login token / board list and the one serving the next request. */
const slugId = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const SEED_USER_ID = 'user-demo';
const SEED_BOARD_ID = 'board-product-launch';
const SEED_LIST_NAMES = ['Backlog', 'In Progress', 'Review', 'Done'];
const SEED_CARD_TITLES = [
  'Design landing page hero', 'Write launch announcement post', 'Pricing page A/B test',
  'Build authentication flow', 'Payment integration (bKash)', 'Fix overdue badge on cards',
  'Review onboarding emails', 'QA checkout on slow network', 'Set up CI pipeline',
  'Database backup schedule', 'Buy domain and SSL',
];

function seed() {
  const demoId = SEED_USER_ID;
  const boardId = SEED_BOARD_ID;
  const lists = SEED_LIST_NAMES.map((name, i) => ({
    id: 'list-' + slugId(name), boardId, name, position: i,
  }));
  let cardSeq = 0;
  const card = (listIdx, position, title, description, label, due, assignee, checklist) => {
    const cardId = 'card-seed-' + (++cardSeq);
    return {
      id: cardId, boardId, listId: lists[listIdx].id, position, title, description,
      label, dueDate: due, assignee,
      checklist: (checklist || []).map(([text, done], i) => ({ id: cardId + '-check-' + (i + 1), text, done })),
      createdAt: now(),
    };
  };
  return {
    users: [{
      id: demoId, name: 'Demo User', email: 'demo@devboard.app',
      passwordHash: bcrypt.hashSync('Demo@123', 10), createdAt: now(),
    }],
    boards: [{ id: boardId, ownerId: demoId, name: 'Product Launch', createdAt: now() }],
    lists,
    cards: [
      card(0, 0, 'Design landing page hero', 'Calm deep theme, thin grid, one muted accent. Mobile first.', 'sage', daysFromNow(6), 'Sawon',
        [['Wireframe', true], ['Copy draft', true], ['Final design', false]]),
      card(0, 1, 'Write launch announcement post', 'Blog + social copy in Bangla and English.', 'sand', daysFromNow(9), 'Rafi', []),
      card(0, 2, 'Pricing page A/B test', 'Compare monthly vs yearly default toggle.', 'slate', daysFromNow(12), 'Mim', []),
      card(1, 0, 'Build authentication flow', 'Register, login, JWT session, protected routes.', 'sage', daysFromNow(2), 'Sawon',
        [['API endpoints', true], ['Login form', true], ['Token storage', false], ['Error states', false]]),
      card(1, 1, 'Payment integration (bKash)', 'Checkout, webhook verification, receipt email.', 'clay', daysFromNow(4), 'Tanvir',
        [['Sandbox account', true], ['Checkout API', false], ['Webhook', false]]),
      card(1, 2, 'Fix overdue badge on cards', 'Badge should turn muted red only after due date passes.', 'clay', daysFromNow(-1), 'Mim', []),
      card(2, 0, 'Review onboarding emails', 'Three-email welcome sequence, check tone and links.', 'sand', daysFromNow(1), 'Rafi',
        [['Email 1', true], ['Email 2', true], ['Email 3', false]]),
      card(2, 1, 'QA checkout on slow network', 'Test on throttled 3G, verify retry behaviour.', 'slate', daysFromNow(3), 'Tanvir', []),
      card(3, 0, 'Set up CI pipeline', 'Build and smoke tests on every push.', 'sage', daysFromNow(-4), 'Sawon',
        [['Workflow file', true], ['Status badge', true]]),
      card(3, 1, 'Database backup schedule', 'Nightly snapshot with 14-day retention.', 'slate', daysFromNow(-2), 'Tanvir', []),
      card(3, 2, 'Buy domain and SSL', 'Domain connected, certificate auto-renewing.', 'sand', daysFromNow(-6), 'Rafi', []),
    ],
  };
}

/* Older data files carry random seed IDs; remap them to the deterministic
   ones (and every reference) so a warm instance cannot serve stale IDs. */
function migrateSeedIds(data) {
  const remap = new Map();
  const demo = (data.users || []).find((u) => u.email === 'demo@devboard.app');
  const demoOldId = demo ? demo.id : null;
  if (demo && demo.id !== SEED_USER_ID) { remap.set(demo.id, SEED_USER_ID); demo.id = SEED_USER_ID; }
  const board = (data.boards || []).find((b) => b.name === 'Product Launch'
    && (b.ownerId === SEED_USER_ID || b.ownerId === demoOldId));
  const boardOldId = board ? board.id : null;
  if (board && board.id !== SEED_BOARD_ID) { remap.set(board.id, SEED_BOARD_ID); board.id = SEED_BOARD_ID; }
  if (board) {
    for (const l of data.lists || []) {
      if ((l.boardId === SEED_BOARD_ID || l.boardId === boardOldId) && SEED_LIST_NAMES.includes(l.name)) {
        const fixed = 'list-' + slugId(l.name);
        if (l.id !== fixed) { remap.set(l.id, fixed); l.id = fixed; }
      }
    }
    for (const c of data.cards || []) {
      const idx = SEED_CARD_TITLES.indexOf(c.title);
      if ((c.boardId === SEED_BOARD_ID || c.boardId === boardOldId) && idx >= 0) {
        const fixed = 'card-seed-' + (idx + 1);
        if (c.id !== fixed) { remap.set(c.id, fixed); c.id = fixed; }
        (c.checklist || []).forEach((item, i) => { item.id = fixed + '-check-' + (i + 1); });
      }
    }
  }
  if (!remap.size) return false;
  const fix = (v) => remap.get(v) || v;
  for (const b of data.boards || []) b.ownerId = fix(b.ownerId);
  for (const l of data.lists || []) l.boardId = fix(l.boardId);
  for (const c of data.cards || []) { c.boardId = fix(c.boardId); c.listId = fix(c.listId); }
  return true;
}

let db;
if (fs.existsSync(DATA_FILE)) {
  db = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  if (migrateSeedIds(db)) save();
} else {
  db = seed();
  save();
}
function save() {
  fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2));
}

app.use(express.json());
const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });
const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email });
const sign = (u) => jwt.sign({ id: u.id, email: u.email }, JWT_SECRET, { expiresIn: '7d' });

function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    /* Email fallback keeps tokens issued before the seed-ID migration valid. */
    const user = db.users.find((u) => u.id === payload.id)
      || db.users.find((u) => u.email === payload.email);
    if (!user) return bad(res, 'User not found', 401);
    req.user = user;
    next();
  } catch {
    return bad(res, 'Login required', 401);
  }
}

const ownBoard = (req, boardId) =>
  db.boards.find((b) => b.id === boardId && b.ownerId === req.user.id);
const boardPayload = (board) => ({
  ...board,
  lists: db.lists.filter((l) => l.boardId === board.id)
    .sort((a, b) => a.position - b.position)
    .map((l) => ({
      ...l,
      cards: db.cards.filter((c) => c.listId === l.id)
        .sort((a, b) => a.position - b.position),
    })),
});
function reindex(listId) {
  db.cards.filter((c) => c.listId === listId)
    .sort((a, b) => a.position - b.position)
    .forEach((c, i) => { c.position = i; });
}

app.get('/health', (req, res) => res.json({ ok: true, service: 'devboard' }));

app.post('/api/auth/register', (req, res) => {
  const { name, email, password } = req.body || {};
  if (!name || !email || !password) return bad(res, 'Name, email and password are required');
  if (password.length < 6) return bad(res, 'Password must be at least 6 characters');
  const cleanEmail = String(email).trim().toLowerCase();
  if (db.users.some((u) => u.email === cleanEmail)) return bad(res, 'Email already registered', 409);
  const user = {
    id: id(), name: String(name).trim(), email: cleanEmail,
    passwordHash: bcrypt.hashSync(password, 10), createdAt: now(),
  };
  db.users.push(user);
  const board = { id: id(), ownerId: user.id, name: 'My First Board', createdAt: now() };
  db.boards.push(board);
  ['To Do', 'In Progress', 'Done'].forEach((listName, i) =>
    db.lists.push({ id: id(), boardId: board.id, name: listName, position: i }));
  save();
  res.status(201).json({ token: sign(user), user: publicUser(user) });
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  const user = db.users.find((u) => u.email === String(email || '').trim().toLowerCase());
  if (!user || !bcrypt.compareSync(password || '', user.passwordHash)) {
    return bad(res, 'Invalid email or password', 401);
  }
  res.json({ token: sign(user), user: publicUser(user) });
});

app.get('/api/auth/me', auth, (req, res) => res.json({ user: publicUser(req.user) }));

app.get('/api/boards', auth, (req, res) => {
  const boards = db.boards.filter((b) => b.ownerId === req.user.id)
    .map((b) => ({
      ...b,
      listCount: db.lists.filter((l) => l.boardId === b.id).length,
      cardCount: db.cards.filter((c) => c.boardId === b.id).length,
    }));
  res.json({ boards });
});

app.post('/api/boards', auth, (req, res) => {
  const name = String((req.body || {}).name || '').trim();
  if (!name) return bad(res, 'Board name is required');
  const board = { id: id(), ownerId: req.user.id, name, createdAt: now() };
  db.boards.push(board);
  ['To Do', 'In Progress', 'Done'].forEach((listName, i) =>
    db.lists.push({ id: id(), boardId: board.id, name: listName, position: i }));
  save();
  res.status(201).json({ board: boardPayload(board) });
});

app.get('/api/boards/:id', auth, (req, res) => {
  const board = ownBoard(req, req.params.id);
  if (!board) return bad(res, 'Board not found', 404);
  res.json({ board: boardPayload(board) });
});

app.put('/api/boards/:id', auth, (req, res) => {
  const board = ownBoard(req, req.params.id);
  if (!board) return bad(res, 'Board not found', 404);
  const name = String((req.body || {}).name || '').trim();
  if (!name) return bad(res, 'Board name is required');
  board.name = name;
  save();
  res.json({ board: boardPayload(board) });
});

app.delete('/api/boards/:id', auth, (req, res) => {
  const board = ownBoard(req, req.params.id);
  if (!board) return bad(res, 'Board not found', 404);
  db.boards = db.boards.filter((b) => b.id !== board.id);
  db.lists = db.lists.filter((l) => l.boardId !== board.id);
  db.cards = db.cards.filter((c) => c.boardId !== board.id);
  save();
  res.json({ ok: true });
});

app.post('/api/boards/:id/lists', auth, (req, res) => {
  const board = ownBoard(req, req.params.id);
  if (!board) return bad(res, 'Board not found', 404);
  const name = String((req.body || {}).name || '').trim();
  if (!name) return bad(res, 'List name is required');
  const list = {
    id: id(), boardId: board.id, name,
    position: db.lists.filter((l) => l.boardId === board.id).length,
  };
  db.lists.push(list);
  save();
  res.status(201).json({ list: { ...list, cards: [] } });
});

function ownList(req, listId) {
  const list = db.lists.find((l) => l.id === listId);
  if (!list || !ownBoard(req, list.boardId)) return null;
  return list;
}
function ownCard(req, cardId) {
  const card = db.cards.find((c) => c.id === cardId);
  if (!card || !ownBoard(req, card.boardId)) return null;
  return card;
}

app.put('/api/lists/:id', auth, (req, res) => {
  const list = ownList(req, req.params.id);
  if (!list) return bad(res, 'List not found', 404);
  const name = String((req.body || {}).name || '').trim();
  if (!name) return bad(res, 'List name is required');
  list.name = name;
  save();
  res.json({ list });
});

app.delete('/api/lists/:id', auth, (req, res) => {
  const list = ownList(req, req.params.id);
  if (!list) return bad(res, 'List not found', 404);
  db.lists = db.lists.filter((l) => l.id !== list.id);
  db.cards = db.cards.filter((c) => c.listId !== list.id);
  save();
  res.json({ ok: true });
});

const LABELS = ['none', 'sage', 'slate', 'sand', 'clay', 'plum'];
function cleanCardInput(body, base = {}) {
  const out = { ...base };
  if (body.title !== undefined) out.title = String(body.title).trim();
  if (body.description !== undefined) out.description = String(body.description);
  if (body.label !== undefined) out.label = LABELS.includes(body.label) ? body.label : 'none';
  if (body.dueDate !== undefined) out.dueDate = body.dueDate || '';
  if (body.assignee !== undefined) out.assignee = String(body.assignee).trim();
  if (body.checklist !== undefined) {
    out.checklist = (Array.isArray(body.checklist) ? body.checklist : [])
      .map((item) => ({
        id: item.id || id(),
        text: String(item.text || '').trim(),
        done: Boolean(item.done),
      }))
      .filter((item) => item.text);
  }
  return out;
}

app.post('/api/lists/:id/cards', auth, (req, res) => {
  const list = ownList(req, req.params.id);
  if (!list) return bad(res, 'List not found', 404);
  const input = cleanCardInput(req.body || {}, {
    description: '', label: 'none', dueDate: '', assignee: '', checklist: [],
  });
  if (!input.title) return bad(res, 'Card title is required');
  const card = {
    ...input, id: id(), boardId: list.boardId, listId: list.id,
    position: db.cards.filter((c) => c.listId === list.id).length,
    createdAt: now(),
  };
  db.cards.push(card);
  save();
  res.status(201).json({ card });
});

app.put('/api/cards/:id', auth, (req, res) => {
  const card = ownCard(req, req.params.id);
  if (!card) return bad(res, 'Card not found', 404);
  const input = cleanCardInput(req.body || {}, card);
  if (!input.title) return bad(res, 'Card title is required');
  Object.assign(card, input);
  save();
  res.json({ card });
});

app.delete('/api/cards/:id', auth, (req, res) => {
  const card = ownCard(req, req.params.id);
  if (!card) return bad(res, 'Card not found', 404);
  db.cards = db.cards.filter((c) => c.id !== card.id);
  reindex(card.listId);
  save();
  res.json({ ok: true });
});

app.post('/api/cards/:id/move', auth, (req, res) => {
  const card = ownCard(req, req.params.id);
  if (!card) return bad(res, 'Card not found', 404);
  const { listId, position } = req.body || {};
  const target = ownList(req, listId);
  if (!target || target.boardId !== card.boardId) return bad(res, 'Target list not found', 404);
  const fromListId = card.listId;
  const siblings = db.cards
    .filter((c) => c.listId === target.id && c.id !== card.id)
    .sort((a, b) => a.position - b.position);
  const at = Math.max(0, Math.min(Number(position) || 0, siblings.length));
  siblings.splice(at, 0, card);
  card.listId = target.id;
  siblings.forEach((c, i) => { c.position = i; });
  if (fromListId !== target.id) reindex(fromListId);
  save();
  const board = ownBoard(req, card.boardId);
  res.json({ board: boardPayload(board) });
});

const dist = path.join(__dirname, '..', 'dist');
app.use(express.static(dist));
app.use((req, res) => {
  if (req.path.startsWith('/api/')) return bad(res, 'Not found', 404);
  res.sendFile(path.join(dist, 'index.html'));
});

if (require.main === module) {
  app.listen(PORT, () => console.log(`DevBoard চলছে: http://localhost:${PORT}`));
}
module.exports = app;
