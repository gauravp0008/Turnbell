import { DatabaseSync } from 'node:sqlite';
import { change, initialState, sample, MINUTE } from '../public/queue.js';

// One writer per desk. Compare the on-disk revision inside a write transaction.
// One row per ticket makes an ordinary call update only the affected tickets.
export function openStore(path, demo = false) {
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA busy_timeout = 3000;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS desk (
      id INTEGER PRIMARY KEY CHECK(id = 1), revision INTEGER NOT NULL, config TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS tickets (
      id INTEGER PRIMARY KEY, ended INTEGER, details TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS by_end ON tickets(ended);
  `);
  const meta = db.prepare('SELECT * FROM desk WHERE id = 1');
  const all = db.prepare('SELECT details FROM tickets ORDER BY id');
  const saveMeta = db.prepare('INSERT OR REPLACE INTO desk VALUES (1, ?, ?)');
  const saveTicket = db.prepare('INSERT OR REPLACE INTO tickets VALUES (?, ?, ?)');
  const prune = db.prepare('DELETE FROM tickets WHERE ended IS NOT NULL AND ended <= ?');

  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  function read() {
    const row = meta.get();
    if (!row) return null;
    return {...JSON.parse(row.config), revision: row.revision, tickets: all.all().map(t => JSON.parse(t.details))};
  }
  function save(old, {revision, tickets, ...config}) {
    saveMeta.run(revision, JSON.stringify(config));
    const existing = new Map(old?.tickets.map(t => [t.id, JSON.stringify(t)]));
    for (const ticket of tickets) {
      const json = JSON.stringify(ticket);
      if (json !== existing.get(ticket.id)) saveTicket.run(ticket.id, ticket.ended, json);
    }
  }
  let state = transaction(() => {
    prune.run(Date.now() - 7 * 1440 * MINUTE);
    const saved = read();
    if (saved) return saved;
    const seed = demo ? sample() : initialState();
    save(null, seed);
    return seed;
  });

  return {
    get state() { return state; },
    execute(action, actor) {
      state = transaction(() => {
        if (meta.get().revision !== state.revision) state = read();
        const now = Date.now();
        const updated = change(state, action, actor, now);
        prune.run(now - 7 * 1440 * MINUTE);
        if (updated !== state) save(state, updated);
        return updated;
      });
      return state;
    },
    close() { db.close(); }
  };
}
