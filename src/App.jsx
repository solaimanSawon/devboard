import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

const LABELS = {
  none: { name: 'No label', color: 'transparent' },
  sage: { name: 'Sage', color: '#7fb8ad' },
  slate: { name: 'Slate', color: '#8b9bb4' },
  sand: { name: 'Sand', color: '#c2b280' },
  clay: { name: 'Clay', color: '#b98a7a' },
  plum: { name: 'Plum', color: '#a58bb0' },
};

async function api(path, options = {}) {
  const token = localStorage.getItem('devboard-token');
  const res = await fetch(path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong');
  return data;
}

const todayStr = () => new Date().toISOString().slice(0, 10);
const fmtDate = (d) => {
  if (!d) return '';
  const date = new Date(`${d}T00:00:00`);
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};
const initials = (name) => (name || '?').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

export default function App() {
  const [user, setUser] = useState(() => {
    try { return JSON.parse(localStorage.getItem('devboard-user')); } catch { return null; }
  });
  const [boards, setBoards] = useState([]);
  const [board, setBoard] = useState(null);
  const [search, setSearch] = useState('');
  const [labelFilter, setLabelFilter] = useState('all');
  const [editingCard, setEditingCard] = useState(null);
  const [notice, setNotice] = useState('');
  const dragRef = useRef(null);
  const [dropHint, setDropHint] = useState(null);

  const notify = (msg) => { setNotice(msg); setTimeout(() => setNotice(''), 3200); };

  const loadBoards = useCallback(async () => {
    const data = await api('/api/boards');
    setBoards(data.boards);
    return data.boards;
  }, []);

  const openBoard = useCallback(async (boardId) => {
    const data = await api(`/api/boards/${boardId}`);
    setBoard(data.board);
  }, []);

  useEffect(() => {
    if (!user) return;
    loadBoards()
      .then((list) => { if (list.length && !board) openBoard(list[0].id); })
      .catch(() => logout());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const logout = () => {
    localStorage.removeItem('devboard-token');
    localStorage.removeItem('devboard-user');
    setUser(null); setBoard(null); setBoards([]);
  };

  const refresh = async () => {
    if (board) await openBoard(board.id);
    await loadBoards();
  };

  const createBoard = async () => {
    const name = window.prompt('New board name');
    if (!name?.trim()) return;
    const data = await api('/api/boards', { method: 'POST', body: JSON.stringify({ name }) });
    await loadBoards();
    setBoard(data.board);
    notify('Board created');
  };

  const renameBoard = async () => {
    const name = window.prompt('Rename board', board.name);
    if (!name?.trim() || name === board.name) return;
    const data = await api(`/api/boards/${board.id}`, { method: 'PUT', body: JSON.stringify({ name }) });
    setBoard(data.board);
    await loadBoards();
  };

  const deleteBoard = async () => {
    if (!window.confirm(`Delete board "${board.name}" and all its cards?`)) return;
    await api(`/api/boards/${board.id}`, { method: 'DELETE' });
    setBoard(null);
    const list = await loadBoards();
    if (list.length) openBoard(list[0].id);
    notify('Board deleted');
  };

  const addList = async () => {
    const name = window.prompt('New list name');
    if (!name?.trim()) return;
    await api(`/api/boards/${board.id}/lists`, { method: 'POST', body: JSON.stringify({ name }) });
    refresh();
  };

  const renameList = async (list) => {
    const name = window.prompt('Rename list', list.name);
    if (!name?.trim() || name === list.name) return;
    await api(`/api/lists/${list.id}`, { method: 'PUT', body: JSON.stringify({ name }) });
    refresh();
  };

  const deleteList = async (list) => {
    if (!window.confirm(`Delete list "${list.name}" and its ${list.cards.length} card(s)?`)) return;
    await api(`/api/lists/${list.id}`, { method: 'DELETE' });
    refresh();
  };

  const addCard = async (listId, title) => {
    await api(`/api/lists/${listId}/cards`, { method: 'POST', body: JSON.stringify({ title }) });
    refresh();
  };

  const saveCard = async (card) => {
    await api(`/api/cards/${card.id}`, { method: 'PUT', body: JSON.stringify(card) });
    setEditingCard(null);
    refresh();
    notify('Card saved');
  };

  const deleteCard = async (card) => {
    if (!window.confirm(`Delete card "${card.title}"?`)) return;
    await api(`/api/cards/${card.id}`, { method: 'DELETE' });
    setEditingCard(null);
    refresh();
  };

  const toggleChecklist = async (card, itemId) => {
    const checklist = card.checklist.map((i) => (i.id === itemId ? { ...i, done: !i.done } : i));
    setBoard((prev) => ({
      ...prev,
      lists: prev.lists.map((l) => ({
        ...l,
        cards: l.cards.map((c) => (c.id === card.id ? { ...c, checklist } : c)),
      })),
    }));
    await api(`/api/cards/${card.id}`, { method: 'PUT', body: JSON.stringify({ checklist }) });
  };

  const onDrop = async (listId, position) => {
    const cardId = dragRef.current;
    dragRef.current = null;
    setDropHint(null);
    if (!cardId) return;
    const data = await api(`/api/cards/${cardId}/move`, {
      method: 'POST', body: JSON.stringify({ listId, position }),
    });
    setBoard(data.board);
    loadBoards();
  };

  const stats = useMemo(() => {
    if (!board) return { total: 0, done: 0, donePct: 0, overdue: 0 };
    const all = board.lists.flatMap((l) => l.cards.map((c) => ({ ...c, listName: l.name })));
    const doneList = board.lists[board.lists.length - 1];
    const done = doneList ? doneList.cards.length : 0;
    const overdue = all.filter((c) => c.dueDate && c.dueDate < todayStr()
      && (!doneList || c.listId !== doneList.id)).length;
    return {
      total: all.length, done, overdue,
      donePct: all.length ? Math.round((done / all.length) * 100) : 0,
    };
  }, [board]);

  const matches = (card) => {
    const q = search.trim().toLowerCase();
    const textOk = !q || card.title.toLowerCase().includes(q)
      || (card.description || '').toLowerCase().includes(q)
      || (card.assignee || '').toLowerCase().includes(q);
    const labelOk = labelFilter === 'all' || card.label === labelFilter;
    return textOk && labelOk;
  };

  if (!user) return <Auth onAuth={(u) => setUser(u)} />;

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="logo">dev<span>board</span><i>_</i></div>
        <p className="side-label">YOUR BOARDS</p>
        <nav className="board-nav">
          {boards.map((b) => (
            <button key={b.id} className={board?.id === b.id ? 'board-link active' : 'board-link'}
              onClick={() => openBoard(b.id)}>
              <span>{b.name}</span>
              <small>{b.cardCount} cards</small>
            </button>
          ))}
        </nav>
        <button className="btn ghost full" onClick={createBoard}>+ New board</button>
        <div className="side-user">
          <span className="avatar">{initials(user.name)}</span>
          <span className="side-user-meta"><b>{user.name}</b><small>{user.email}</small></span>
          <button className="icon-btn" title="Log out" onClick={logout}>⏻</button>
        </div>
      </aside>

      <main className="main">
        {board ? (
          <>
            <header className="board-head">
              <div>
                <h1>{board.name}</h1>
                <p className="stats-line">
                  <span>{stats.total} cards</span>
                  <span>{stats.donePct}% done</span>
                  <span className={stats.overdue ? 'overdue-text' : ''}>{stats.overdue} overdue</span>
                </p>
                <div className="progress"><i style={{ width: `${stats.donePct}%` }} /></div>
              </div>
              <div className="head-actions">
                <input className="search" placeholder="Search cards, people…"
                  value={search} onChange={(e) => setSearch(e.target.value)} />
                <select value={labelFilter} onChange={(e) => setLabelFilter(e.target.value)}>
                  <option value="all">All labels</option>
                  {Object.entries(LABELS).map(([key, l]) => (
                    <option key={key} value={key}>{l.name}</option>
                  ))}
                </select>
                <button className="btn ghost" onClick={renameBoard}>Rename</button>
                <button className="btn ghost danger" onClick={deleteBoard}>Delete</button>
              </div>
            </header>

            <section className="lists">
              {board.lists.map((list) => {
                const visible = list.cards.filter(matches);
                return (
                  <div key={list.id} className="list"
                    onDragOver={(e) => { e.preventDefault(); setDropHint({ listId: list.id, position: visible.length }); }}
                    onDrop={(e) => { e.preventDefault(); onDrop(list.id, dropHint?.listId === list.id ? dropHint.position : list.cards.length); }}>
                    <div className="list-head">
                      <h2>{list.name}</h2>
                      <span className="count">{list.cards.length}</span>
                      <button className="icon-btn" title="Rename list" onClick={() => renameList(list)}>✎</button>
                      <button className="icon-btn" title="Delete list" onClick={() => deleteList(list)}>✕</button>
                    </div>
                    <div className="cards">
                      {visible.map((card) => {
                        const realIndex = list.cards.findIndex((c) => c.id === card.id);
                        const doneItems = card.checklist.filter((i) => i.done).length;
                        const isOverdue = card.dueDate && card.dueDate < todayStr();
                        return (
                          <article key={card.id} className="card" draggable
                            onDragStart={() => { dragRef.current = card.id; }}
                            onDragEnd={() => setDropHint(null)}
                            onDragOver={(e) => {
                              e.preventDefault(); e.stopPropagation();
                              const rect = e.currentTarget.getBoundingClientRect();
                              const after = e.clientY > rect.top + rect.height / 2;
                              setDropHint({ listId: list.id, position: realIndex + (after ? 1 : 0) });
                            }}
                            onDrop={(e) => {
                              e.preventDefault(); e.stopPropagation();
                              onDrop(list.id, dropHint?.listId === list.id ? dropHint.position : realIndex);
                            }}
                            onClick={() => setEditingCard(card)}>
                            {card.label !== 'none' && (
                              <span className="label-bar" style={{ background: LABELS[card.label].color }} />
                            )}
                            <h3>{card.title}</h3>
                            {card.description && <p>{card.description}</p>}
                            {card.checklist.length > 0 && (
                              <div className="checklist-preview" onClick={(e) => e.stopPropagation()}>
                                {card.checklist.slice(0, 4).map((item) => (
                                  <label key={item.id} className={item.done ? 'check done' : 'check'}>
                                    <input type="checkbox" checked={item.done}
                                      onChange={() => toggleChecklist(card, item.id)} />
                                    {item.text}
                                  </label>
                                ))}
                                <small>{doneItems}/{card.checklist.length} done</small>
                              </div>
                            )}
                            <footer>
                              {card.dueDate && (
                                <span className={isOverdue ? 'due overdue' : 'due'}>
                                  {isOverdue ? '⚠ ' : ''}{fmtDate(card.dueDate)}
                                </span>
                              )}
                              {card.assignee && (
                                <span className="assignee" title={card.assignee}>{initials(card.assignee)}</span>
                              )}
                            </footer>
                          </article>
                        );
                      })}
                      {dropHint?.listId === list.id && <div className="drop-line" />}
                      {visible.length === 0 && <p className="empty">No cards here</p>}
                    </div>
                    <AddCard onAdd={(title) => addCard(list.id, title)} />
                  </div>
                );
              })}
              <button className="add-list" onClick={addList}>+ Add list</button>
            </section>
          </>
        ) : (
          <div className="no-board">
            <h1>No board selected</h1>
            <p>Create your first board to start planning.</p>
            <button className="btn" onClick={createBoard}>+ New board</button>
          </div>
        )}
      </main>

      {editingCard && (
        <CardModal card={editingCard} onClose={() => setEditingCard(null)}
          onSave={saveCard} onDelete={deleteCard} />
      )}
      {notice && <div className="toast">{notice}</div>}
    </div>
  );
}

function AddCard({ onAdd }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const submit = async () => {
    if (!title.trim()) return;
    await onAdd(title.trim());
    setTitle('');
  };
  if (!open) return <button className="add-card" onClick={() => setOpen(true)}>+ Add card</button>;
  return (
    <div className="add-card-form">
      <textarea autoFocus rows={2} placeholder="Card title…" value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } }} />
      <div>
        <button className="btn small" onClick={submit}>Add</button>
        <button className="btn ghost small" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </div>
  );
}

function CardModal({ card, onClose, onSave, onDelete }) {
  const [form, setForm] = useState({ ...card, checklist: card.checklist.map((i) => ({ ...i })) });
  const [newItem, setNewItem] = useState('');
  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));

  const addItem = () => {
    if (!newItem.trim()) return;
    set('checklist', [...form.checklist, { id: `tmp-${Date.now()}`, text: newItem.trim(), done: false }]);
    setNewItem('');
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <button className="modal-close" onClick={onClose}>✕</button>
        <label>Title</label>
        <input value={form.title} onChange={(e) => set('title', e.target.value)} />
        <label>Description</label>
        <textarea rows={3} value={form.description} onChange={(e) => set('description', e.target.value)}
          placeholder="What needs to happen?" />
        <div className="form-row">
          <div>
            <label>Label</label>
            <div className="label-picker">
              {Object.entries(LABELS).map(([key, l]) => (
                <button key={key} title={l.name}
                  className={form.label === key ? 'label-dot active' : 'label-dot'}
                  style={{ background: key === 'none' ? '#26262c' : l.color }}
                  onClick={() => set('label', key)} />
              ))}
            </div>
          </div>
          <div>
            <label>Due date</label>
            <input type="date" value={form.dueDate || ''} onChange={(e) => set('dueDate', e.target.value)} />
          </div>
          <div>
            <label>Assignee</label>
            <input value={form.assignee} onChange={(e) => set('assignee', e.target.value)}
              placeholder="Name" />
          </div>
        </div>
        <label>Checklist</label>
        <div className="checklist-edit">
          {form.checklist.map((item) => (
            <div key={item.id} className="check-row">
              <input type="checkbox" checked={item.done}
                onChange={() => set('checklist', form.checklist.map((i) =>
                  (i.id === item.id ? { ...i, done: !i.done } : i)))} />
              <span className={item.done ? 'done-text' : ''}>{item.text}</span>
              <button className="icon-btn" onClick={() =>
                set('checklist', form.checklist.filter((i) => i.id !== item.id))}>✕</button>
            </div>
          ))}
          <div className="check-add">
            <input placeholder="Add checklist item…" value={newItem}
              onChange={(e) => setNewItem(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') addItem(); }} />
            <button className="btn ghost small" onClick={addItem}>Add</button>
          </div>
        </div>
        <div className="modal-actions">
          <button className="btn ghost danger" onClick={() => onDelete(card)}>Delete card</button>
          <span>
            <button className="btn ghost" onClick={onClose}>Cancel</button>
            <button className="btn" onClick={() => onSave(form)}>Save card</button>
          </span>
        </div>
      </div>
    </div>
  );
}

function Auth({ onAuth }) {
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (demo = false) => {
    setBusy(true); setError('');
    try {
      const payload = demo
        ? { email: 'demo@devboard.app', password: 'Demo@123' }
        : form;
      const data = await api(`/api/auth/${demo ? 'login' : mode}`, {
        method: 'POST', body: JSON.stringify(payload),
      });
      localStorage.setItem('devboard-token', data.token);
      localStorage.setItem('devboard-user', JSON.stringify(data.user));
      onAuth(data.user);
    } catch (err) {
      setError(err.message);
    } finally { setBusy(false); }
  };

  return (
    <div className="auth-page">
      <div className="auth-copy">
        <div className="logo big">dev<span>board</span><i>_</i></div>
        <h1>Plan the work.<br />Ship the product.</h1>
        <p>Boards, lists and cards for small teams — calm, fast and focused.
          Drag cards across your sprint, track checklists and never miss a due date.</p>
        <div className="auth-points">
          <span>▦ Drag &amp; drop boards</span>
          <span>✓ Checklists</span>
          <span>◷ Due dates</span>
        </div>
      </div>
      <div className="auth-card">
        <h2>{mode === 'login' ? 'Welcome back' : 'Create account'}</h2>
        {error && <div className="error">{error}</div>}
        {mode === 'register' && (
          <>
            <label>Name</label>
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Your name" />
          </>
        )}
        <label>Email</label>
        <input type="email" value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="you@company.com" />
        <label>Password</label>
        <input type="password" value={form.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="••••••••"
          onKeyDown={(e) => { if (e.key === 'Enter') submit(); }} />
        <button className="btn full" disabled={busy} onClick={() => submit()}>
          {busy ? 'Please wait…' : mode === 'login' ? 'Log in' : 'Create account'}
        </button>
        <button className="btn ghost full" disabled={busy} onClick={() => submit(true)}>
          Try the demo board
        </button>
        <p className="auth-switch">
          {mode === 'login' ? 'New here?' : 'Already have an account?'}{' '}
          <button onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>
            {mode === 'login' ? 'Create account' : 'Log in'}
          </button>
        </p>
        <small>Demo: demo@devboard.app / Demo@123</small>
      </div>
    </div>
  );
}
