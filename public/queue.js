// Shared by the local server and the one-file, in-memory demo.
// Every time is in epoch milliseconds. Only the host clock decides the day.
export const MINUTE = 60_000;
export const MAX_WAITING = 150;
const active = t => t.status === 'waiting' || t.status === 'serving';
const ordered = state => state.tickets.filter(t => t.status === 'waiting').sort((a,b) => a.rank - b.rank);
const current = state => state.tickets.find(t => t.status === 'serving');
export const code = n => 'A' + String(n).padStart(3, '0');

export function initialState() {
  return {
    revision: 0, serial: 0, paused: false, name: 'Campus Print Lab',
    services: [
      {name: 'Document printing', minutes: 3},
      {name: 'Spiral binding', minutes: 5},
      {name: 'Photocopy', minutes: 2}
    ],
    tickets: []
  };
}

export class QueueError extends Error {
  constructor(message, status = 409) {
    super(message);
    this.status = status;
  }
}

function requireThat(test, message, status) {
  if (!test) throw new QueueError(message, status);
}

function clean(value, limit) {
  requireThat(typeof value === 'string' && value.trim().length > 0 && value.trim().length <= limit &&
    !/[\u0000-\u001f\u007f]/.test(value), 'Check the length of each name.', 400);
  return value.trim();
}

function addTicket(state, service, owner, time) {
  const id = ++state.serial;
  const ticket = {
    id, rank: id, service, owner, joined: time, started: null,
    ended: null, status: 'waiting', yielded: false
  };
  state.tickets.push(ticket);
  return ticket;
}

// Mutate a private copy. The store commits only after a successful command.
// Staff sends the revision it saw. Independent visitors can join concurrently.
export function change(previous, action, actor, now = Date.now()) {
  requireThat(action && typeof action.type === 'string', 'Invalid command.', 400);
  const state = structuredClone(previous);
  const waiting = ordered(state);
  const serving = current(state);
  const ticket = actor.owner && state.tickets.find(t => active(t) && t.owner === actor.owner);
  if (action.type === 'join') {
    requireThat(actor.owner, 'Open the visitor page and enable cookies.', 403);
    if (ticket) return previous;
  } else if (action.type === 'yield' || action.type === 'leave') {
    requireThat(ticket && ticket.status === 'waiting' && ticket.id === action.id, 'This ticket is no longer waiting.');
  } else {
    requireThat(actor.staff, 'Available only at the host desk.', 403);
    requireThat(action.revision === state.revision, 'The queue changed. Check the latest tickets and try again.');
  }

  function close(t, status) {
    t.status = status;
    t.ended = now;
  }
  function call() {
    if (!waiting.length) return;
    waiting[0].status = 'serving';
    waiting[0].started = now;
  }

  switch (action.type) {
    case 'join':
    case 'walkin':
      requireThat(!state.paused, 'New entries are paused.');
      requireThat(waiting.length < MAX_WAITING, 'Queue full. Please try again later.');
      requireThat(Number.isInteger(action.service) && state.services[action.service], 'Select a service.', 400);
      requireThat(action.label === state.services[action.service].name, 'Services have changed. Please choose again.');
      addTicket(state, action.service, action.type === 'join' ? actor.owner : null, now);
      break;
    case 'yield': {
      const next = waiting[waiting.indexOf(ticket) + 1];
      requireThat(!ticket.yielded && next && next.id === action.next, 'There is no eligible ticket immediately behind you.');
      [ticket.rank, next.rank] = [next.rank, ticket.rank];
      ticket.yielded = true;
      break;
    }
    case 'leave':
      close(ticket, 'left');
      break;
    case 'remove': {
      const selected = waiting.find(t => t.id === action.id);
      requireThat(selected, 'That ticket is no longer waiting.');
      close(selected, 'removed');
      break;
    }
    case 'call':
      requireThat(!serving && waiting.length, 'No ticket available to call.');
      call();
      break;
    case 'finish':
    case 'advance':
    case 'absent':
      requireThat(serving && serving.id === action.id, 'Check the current ticket.');
      close(serving, action.type === 'absent' ? 'absent' : 'done');
      if (action.type !== 'finish') call();
      break;
    case 'pause':
      requireThat(typeof action.paused === 'boolean', 'Invalid state.', 400);
      state.paused = action.paused;
      break;
    case 'settings': {
      state.name = clean(action.name, 40);
      requireThat(Array.isArray(action.services) && action.services.length === 3, 'Set three services.', 400);
      const services = action.services.map((item, i) => {
        const name = clean(item?.name, 30);
        requireThat(Number.isInteger(item.minutes) && item.minutes >= 1 && item.minutes <= 60, 'Use 1 to 60 minutes.', 400);
        requireThat(name === state.services[i].name || !state.tickets.some(t => active(t) && t.service === i),
          'Finish active tickets before renaming their service.');
        return {name, minutes: item.minutes};
      });
      requireThat(new Set(services.map(s => s.name.toLowerCase())).size === 3, 'Choose distinct service names.', 400);
      // Discard old timing samples for a re-purposed service slot.
      for (const t of state.tickets) {
        if (t.service !== null && services[t.service].name !== state.services[t.service].name) t.service = null;
      }
      state.services = services;
      break;
    }
    default: throw new QueueError('Unknown command.', 400);
  }

  state.revision++;
  state.tickets = state.tickets.filter(t => active(t) || now - t.ended < 7 * 1440 * MINUTE);
  return state;
}

// Robust to a single long job. Use the operator's baseline until 3 jobs finish.
export function typical(tickets, index, fallback) {
  const values = tickets.filter(t => t.service === index && t.status === 'done')
    .sort((a,b) => b.ended - a.ended).slice(0, 15)
    .map(t => Math.max(0.5, (t.ended - t.started) / MINUTE)).sort((a,b) => a - b);
  if (values.length < 3) return fallback;
  const mid = Math.floor(values.length / 2);
  return (values[mid] + values[values.length - 1 - mid]) / 2;
}

export function view(state, actor, now = Date.now()) {
  const waiting = ordered(state);
  const serving = current(state);
  const times = state.services.map((s,i) => typical(state.tickets, i, s.minutes));
  let total = serving ? Math.max(0.5, times[serving.service] - (now - serving.started) / MINUTE) : 0;
  const rows = waiting.map(t => {
    const eta = Math.ceil(total);
    total += times[t.service];
    return {id: t.id, service: t.service, joined: t.joined, eta, yielded: t.yielded};
  });
  const result = {
    name: state.name, paused: state.paused, services: state.services, now, count: rows.length,
    eta: Math.ceil(total), serving: serving ? {id: serving.id} : null,
    upcoming: waiting.slice(0, 4).map(t => t.id), mine: null, staff: !!actor.staff
  };
  const own = actor.owner && state.tickets.findLast(t => t.owner === actor.owner);
  if (own) {
    const position = waiting.indexOf(own);
    result.mine = {
      id: own.id, status: own.status, service: own.service, yielded: own.yielded,
      ahead: position < 0 ? 0 : position + Number(!!serving),
      eta: rows[position]?.eta ?? 0, next: position < 0 || own.yielded ? null : (rows[position + 1]?.id ?? null)
    };
  }
  if (actor.staff) {
    const day = new Date(now).setHours(0,0,0,0);
    const done = state.tickets.filter(t => t.status === 'done' && t.ended >= day);
    result.revision = state.revision;
    result.waiting = rows;
    if (serving) Object.assign(result.serving, {started: serving.started, service: serving.service});
    result.done = done.length;
    result.average = done.length ? Math.round(done.reduce((sum, t) => sum + Math.max(0, t.started - t.joined), 0) / done.length / MINUTE) : null;
  }
  return result;
}

export function sample(now = Date.now()) {
  const state = initialState();
  let end = now - 2 * MINUTE;
  for (let i = 0; i < 23; i++) {
    const service = i % 3;
    const started = end - (state.services[service].minutes + (i % 5 === 0 ? 1 : 0)) * MINUTE;
    const t = addTicket(state, service, null, started - (4 + i % 9) * MINUTE);
    Object.assign(t, {status: 'done', started, ended: end});
    end = started;
  }
  Object.assign(addTicket(state, 0, null, now - 15 * MINUTE), {status: 'serving', started: now - 83_000});
  [1, 0, 2, 1, 0, 2].forEach((s,i) => addTicket(state, s, null, now - [11,9,7,6,4,1][i] * MINUTE));
  return state;
}
