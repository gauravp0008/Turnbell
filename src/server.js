import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { spawn } from 'node:child_process';
import { readFileSync, mkdirSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openStore } from './store.js';
import { view, QueueError } from '../public/queue.js';
import { hostedHandler } from './cloud.js';
import { qrSvg } from './qr.js';

const root = fileURLToPath(new URL('../public/', import.meta.url));
const mime = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff': 'font/woff'};
const files = ['index.html','app.js','queue.js','icons.js','language.js','style.css','mark.svg',
  'fonts/DMSans_400Regular.woff','fonts/DMSans_700Bold.woff','fonts/SpaceGrotesk_700Bold.woff'];

function interfaces(getInterfaces) {
  let networks;
  try { networks = getInterfaces(); }
  catch { throw new Error('Cannot read network interfaces. Try local mode with npm start.'); }
  return Object.values(networks).flat()
    .filter(i => i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.'))
    .map(i => i.address);
}

async function body(req) {
  if (req.headers['content-type'] !== 'application/json') throw new QueueError('Expected JSON.', 415);
  let raw = '';
  req.setEncoding('utf8');
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 4096) throw new QueueError('Command too large.', 413);
  }
  try { return JSON.parse(raw); }
  catch { throw new QueueError('Invalid JSON.', 400); }
}

export async function start({port = 3000, lan = false, demo = false, dbPath = ':memory:', address, getInterfaces = networkInterfaces} = {}) {
  const ips = lan ? interfaces(getInterfaces) : [];
  if (lan && !ips.length) throw new Error('Connect to Wi-Fi before starting in LAN mode.');
  if (address && !ips.includes(address)) throw new Error('Set TURNBELL_IP to an IPv4 address on this computer.');
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Invalid port.');
  const assets = new Map(files.map(name => ['/' + name, readFileSync(resolve(root, name))]));
  const store = openStore(demo ? ':memory:' : dbPath, demo);
  const streams = new Set();
  const attempts = new Map();
  const server = createServer(async (req, res) => {
    function send(status, data, type = 'application/json') {
      res.writeHead(status, {'Content-Type': type + (type.startsWith('font') ? '' : '; charset=utf-8')});
      res.end(type === 'application/json' ? JSON.stringify(data) : data);
    }
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    try {
      const host = req.headers.host;
      if (!allowed.has(host)) return send(403, {error:'Use the printed desk or visitor address.'});
      const local = req.socket.remoteAddress === '127.0.0.1' && localHosts.has(host);
      const route = req.url.split('?')[0];
      const owner = req.headers.cookie?.match(/(?:^|;\s*)turnbell=([a-f0-9]{48})(?:;|$)/)?.[1];
      const actor = {staff: local, owner};
      function snapshot() {
        return {...view(store.state, actor), demo, lan, joinUrl: local ? joinUrl : 'http://' + host + '/join'};
      }
      if (req.method === 'GET') {
        if (route === '/api/state') {
          if (!owner) {
            actor.owner = randomBytes(24).toString('hex');
            res.setHeader('Set-Cookie', 'turnbell=' + actor.owner + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800');
          }
          return send(200, snapshot());
        }
        if (route === '/api/events') {
          if (streams.size >= 300) return send(503, {error:'Stream limit reached.'});
          res.writeHead(200, {'Content-Type': 'text/event-stream', Connection: 'keep-alive'});
          res.write('data: ready\n\n');
          streams.add(res);
          res.on('close', () => streams.delete(res));
          return;
        }
        if (route === '/qr.svg') return send(200, qr, mime['.svg']);
        const file = ['/', '/desk', '/join', '/display'].includes(route) ? '/index.html' : route;
        if (assets.has(file)) return send(200, assets.get(file), mime[extname(file)]);
      }
      if (req.method === 'POST' && route === '/api/action') {
        if (req.headers.origin !== 'http://' + host || req.headers['x-turnbell'] !== '1') {
          return send(403, {error:'Open Turnbell directly to make changes.'});
        }
        if (!local) {
          const key = req.socket.remoteAddress;
          const entry = attempts.get(key) || {until: 0, hits: 0};
          if (Date.now() > entry.until) Object.assign(entry, {until: Date.now() + 60_000, hits: 0});
          attempts.set(key, entry);
          if (++entry.hits > 40) return send(429, {error:'Too many changes. Try again in one minute.'});
        }
        const action = await body(req);
        const before = store.state;
        store.execute(action, actor);
        send(200, snapshot());
        if (before !== store.state) for (const stream of streams) stream.write('data: changed\n\n');
        return;
      }
      send(404, {error:'Unknown route.'});
    } catch (error) {
      if (error instanceof QueueError) send(error.status, {error:error.message});
      else {
        console.error(error);
        send(500, {error:'Unable to save changes. Check the host.'});
      }
    }
  });
  try {
    await new Promise((ok, fail) => {
      server.once('error', fail);
      server.listen(port, lan ? '0.0.0.0' : '127.0.0.1', ok);
    });
  } catch (error) {
    store.close();
    throw error;
  }
  const bound = server.address().port;
  const authority = ip => ip + (bound === 80 ? '' : ':' + bound);
  const localHosts = new Set(['127.0.0.1','localhost'].map(authority));
  const allowed = new Set([...localHosts, ...ips.map(authority)]);
  const base = 'http://' + authority('127.0.0.1');
  const joinUrl = 'http://' + authority(address || ips[0] || '127.0.0.1') + '/join';
  const qr = qrSvg(joinUrl);
  const interval = setInterval(() => {
    for (const stream of streams) stream.write(': ping\n\n');
    for (const [key, value] of attempts) if (value.until < Date.now()) attempts.delete(key);
  }, 15_000);
  return {
    base, joinUrl, ips,
    close() {
      clearInterval(interval);
      for (const stream of streams) stream.end();
      return new Promise(resolve => server.close(() => {store.close(); resolve();}));
    }
  };
}

// Production traffic is handled per request. Only the local CLI starts a listener.
const hosted = hostedHandler();
export default async function turnbell(req, res) {
  const route = req.url.split('?')[0];
  if (req.method === 'GET' || req.method === 'HEAD') {
    const name = ['/', '/desk', '/join', '/display'].includes(route) ? 'index.html' : route.slice(1);
    if (files.includes(name)) {
      res.setHeader('Content-Type',mime[extname(name)]);
      res.setHeader('Cache-Control','no-cache');
      return res.end(readFileSync(resolve(root, name)));
    }
  }
  return hosted(req, res);
}

if (!process.env.VERCEL && process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const args = process.argv.slice(2);
  const lan = args.includes('--lan');
  const demo = args.includes('--demo');
  const data = fileURLToPath(new URL('../data/', import.meta.url));
  if (!demo) mkdirSync(data, {recursive:true});
  const app = await start({port: Number(process.env.PORT ?? 3000), lan, demo,
    dbPath: resolve(data,'turnbell.sqlite'), address: lan ? process.env.TURNBELL_IP : undefined});
  console.log('\nTurnbell' + (demo ? ' • disposable demo' : '') + '\nStaff desk    ' + app.base + '/desk');
  console.log('Visitor page  ' + app.joinUrl + '\nDisplay       ' + app.joinUrl.replace('/join','/display'));
  if (lan) console.log('LAN mode • Use only on trusted networks. Available IPs: ' + app.ips.join(', '));
  else console.log('Local only • Run npm run lan to let phones join over Wi-Fi.');
  console.log('Press Ctrl+C to stop.\n');
  if (args.includes('--open')) {
    const url = app.base + '/desk';
    const [command, ...params] = process.platform === 'win32' ? ['explorer.exe', url]
      : [process.platform === 'darwin' ? 'open' : 'xdg-open',url];
    spawn(command, params, {stdio:'ignore'}).on('error', () => console.log('Open the desk address above.'));
  }
  process.once('SIGINT', () => app.close());
  process.once('SIGTERM', () => app.close());
}
