import { createHmac, createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { QueueError, view } from '../public/queue.js';
import { qrSvg } from './qr.js';
import { cloudStore } from './cloud-store.js';

const digest = value => createHash('sha256').update(value).digest();
const same = (a,b) => timingSafeEqual(digest(a),digest(b));
const isKey = key => typeof key === 'string' && key.length >= 16;
const sign = (owner, expiry, key) => createHmac('sha256', key)
  .update('turnbell:staff:' + owner + ':' + expiry).digest('hex');
const cookie = (name,value,seconds) =>
  '__Host-' + name + '=' + value + '; Max-Age=' + seconds + '; Path=/; HttpOnly; Secure; SameSite=Lax';

function isStaff(cookies,owner,key) {
  if (!isKey(key)) return false;
  const match = cookies.match(/(?:^|;\s*)__Host-tbstaff=(\d{13})\.([a-f0-9]{64})(?:;|$)/);
  return !!match && Number(match[1]) > Date.now() && same(match[2],sign(owner,match[1],key));
}

async function command(req) {
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json')
    throw new QueueError('Expected JSON.',415);
  if (Number(req.headers['content-length']) > 4096) throw new QueueError('Command too large.',413);
  let raw = '';
  req.setEncoding('utf8');
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 4096) throw new QueueError('Command too large.',413);
  }
  try { return JSON.parse(raw); }
  catch { throw new QueueError('Invalid JSON.',400); }
}

// Vercel never trusts the address of a local proxy for operator privileges.
export function hostedHandler({
  store = cloudStore(process.env.VERCEL_ENV === 'production' ? 'production/queue.json' : 'preview/queue.json'),
  key = process.env.TURNBELL_DESK_KEY
} = {}) {
  const rates = new Map();
  return async function handler(req,res) {
    const send = (status, value, type = 'application/json') => {
      res.setHeader('Content-Type', type + '; charset=utf-8');
      res.statusCode = status;
      res.end(type === 'application/json' ? JSON.stringify(value) : value);
    };
    res.setHeader('Cache-Control','private, no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    try {
      const host = req.headers.host;
      if (!host || !/^[a-z0-9.-]+(?::\d+)?$/i.test(host)) return send(400,{error:'Invalid host.'});
      const origin = 'https://' + host;
      const joinUrl = origin + '/join';
      const route = req.url.split('?')[0];
      const get = req.method === 'GET' || req.method === 'HEAD';
      if (get && route === '/qr.svg') return send(200,qrSvg(joinUrl),'image/svg+xml');
      const post = req.method === 'POST' && route === '/api/action';
      if (!post && !(get && route === '/api/state')) return send(404,{error:'Unknown route.'});
      const cookies = req.headers.cookie || '';
      let owner = cookies.match(/(?:^|;\s*)__Host-tbvisitor=([a-f0-9]{48})(?:;|$)/)?.[1];
      if (!owner) {
        if (post) throw new QueueError('Please enable cookies and reload Turnbell.',403);
        owner = randomBytes(24).toString('hex');
        res.setHeader('Set-Cookie',cookie('tbvisitor',owner,604800));
      }
      const actor = {staff:isStaff(cookies,owner,key), owner:digest(owner).toString('hex')};
      let state;
      if (post) {
        if (req.headers.origin !== origin || req.headers['x-turnbell'] !== '1')
          throw new QueueError('Open Turnbell directly to make changes.',403);
        const action = await command(req);
        const login = action?.type === 'login';
        if (!actor.staff || login) {
          // Best-effort burst limit per warm function. Never rely on this for authentication.
          const addr = req.headers['x-real-ip'] || req.socket?.remoteAddress || 'unknown';
          const id = (login ? 'login:' : 'guest:') + addr;
          const now = Date.now();
          if (rates.size > 4096) for (const [k,v] of rates) if (v.until < now) rates.delete(k);
          let record = rates.get(id);
          if (!record || record.until < now) {
            record = {hits:0, until:now+60000};
            if (rates.size >= 8192) rates.delete(rates.keys().next().value);
            rates.set(id,record);
          }
          if (++record.hits > (login ? 10 : 40)) throw new QueueError('Please try again in one minute.',429);
        }
        if (login) {
          if (!isKey(key)) throw new QueueError('Staff access is disabled for this deployment.',403);
          if (typeof action.key !== 'string' || !same(key,action.key))
            throw new QueueError('Incorrect desk key.',403);
          const expires = Date.now() + 12 * 3600000;
          res.setHeader('Set-Cookie',cookie('tbstaff',expires+'.'+sign(owner,expires,key),43200));
          actor.staff = true;
        } else if (action?.type === 'logout') {
          res.setHeader('Set-Cookie',cookie('tbstaff','',0));
          actor.staff = false;
        } else {
          if (!actor.staff && !['join','leave','yield'].includes(action?.type))
            throw new QueueError('Please sign in at the staff desk.',403);
          state = await store.execute(action,actor);
        }
      }
      state ??= await store.current();
      send(200,{...view(state,actor),hosted:true,lan:false,demo:false,joinUrl});
    } catch (error) {
      if (error instanceof QueueError) return send(error.status,{error:error.message});
      console.error('Turnbell service error', error.name, error.statusCode || '');
      send(503,{error:'Queue temporarily unavailable. Please try again.'});
    }
  };
}
