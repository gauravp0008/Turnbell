import test from 'node:test';
import {request} from 'node:http';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {start} from '../src/server.js';
import {qrSvg} from '../src/qr.js';

async function host(t, options={}) {
  const server = await start({port:0,...options});
  t.after(()=>server.close());
  return server.base;
}
async function client(base, send=fetch) {
  const response = await send(base+'/api/state');
  const cookie = response.headers.get('set-cookie').split(';')[0];
  return {
    first:await response.json(),
    state:async () => (await send(base+'/api/state',{headers:{cookie}})).json(),
    post:async (action, extra={}) => {
      const response = await send(base+'/api/action',{
        method:'POST',headers:{cookie,origin:base,'x-turnbell':'1','content-type':'application/json',...extra},
        body:JSON.stringify(action)
      });
      return {status:response.status, result:await response.json()};
    }
  };
}
const entry = {type:'join',service:1,label:'Spiral binding'};

test('two sessions see independent tickets, with one winner on competing advances',async t => {
  const base = await host(t);
  const a = await client(base), b = await client(base);
  const results = await Promise.all([a.post(entry),a.post(entry),b.post(entry)]);
  assert.deepEqual(results.map(r=>r.status),[200,200,200]);
  const state = await a.state();
  assert.equal(state.count,2);
  assert.notEqual(state.mine.id,(await b.state()).mine.id);
  const call = {type:'call', revision:state.revision};
  const attempts = await Promise.all([a.post(call),b.post(call)]);
  assert.deepEqual(attempts.map(r=>r.status).sort(),[200,409]);
  const done = await b.state();
  assert.equal(done.count,1);
  assert.equal(done.serving.id,1);
});

test('server-sent events carry invalidations, never visitor data', {timeout:5000}, async t=>{
  const base = await host(t);
  const a = await client(base);
  const controller = new AbortController();
  try {
    const stream = await fetch(base+'/api/events',{signal:controller.signal});
    const reader = stream.body.getReader();
    const read = async () => new TextDecoder().decode((await reader.read()).value);
    assert.match(await read(),/ready/);
    await a.post(entry);
    assert.equal(await read(),'data: changed\n\n');
  } finally { controller.abort(); }
});

test('database survives restart and demo uses separate memory', async t=>{
  const dir = mkdtempSync(join(tmpdir(),'turnbell-test-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const opts = {port:0,dbPath:join(dir,'test.sqlite')};
  const first = await start(opts);
  try {
    const c = await client(first.base);
    await c.post(entry);
    await c.post({type:'call',revision:1});
  } finally { await first.close(); }
  const demo = await start({...opts,demo:true});
  try { assert.equal((await client(demo.base)).first.count,6); }
  finally { await demo.close(); }
  const second = await start(opts);
  try {
    const c = await client(second.base);
    assert.equal(c.first.serving.id,1);
    assert.equal(c.first.count,0);
  } finally { await second.close(); }
});

test('same-origin guard, input validation and static asset allowlist',async t=>{
  const base = await host(t);
  const c = await client(base);
  assert.equal((await c.post(entry,{origin:'http://unrelated.invalid'})).status,403);
  assert.equal((await c.post(entry,{'x-turnbell':'0'})).status,403);
  assert.equal((await c.post({type:'join',service:-1})).status,400);
  assert.equal((await c.post({type:'join',label:'x'.repeat(4100)})).status,413);
  for (const path of ['/src/store.js','/data/turnbell.sqlite','/.git/config','/tests/server.test.js']) {
    assert.equal((await fetch(base+path)).status,404);
  }
  for (const path of ['/desk','/join','/display','/app.js','/queue.js','/language.js','/icons.js','/mark.svg','/style.css']) {
    assert.equal((await fetch(base+path)).status,200);
  }
  assert.equal(await (await fetch(base+'/qr.svg')).text(),qrSvg(base+'/join'));
  assert.equal((await c.state()).count,0);
});

test('LAN guests get a scoped view, cannot run the desk, and can trade places', async t => {
  // Simulate the Wi-Fi Host header over a loopback connection. No real network is required.
  const server = await start({port:0,lan:true,getInterfaces:()=>({
    wifi:[{address:'192.0.2.13',internal:false,family:'IPv4'}]
  })});
  t.after(()=>server.close());
  const origin = new URL(server.joinUrl).origin;
  const send = (url, options={}) => new Promise((resolve,reject) => {
    const target = new URL(url);
    const req = request(server.base + target.pathname, {
      method:options.method || 'GET',headers:{...options.headers,host:target.host}
    }, res => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data',chunk=>{body+=chunk;});
      res.on('end',()=>resolve(new Response(body,{status:res.statusCode,headers:res.headers})));
    });
    req.on('error',reject);
    req.end(options.body);
  });
  const one = await client(origin,send), two = await client(origin,send), operator = await client(server.base);
  assert.equal(one.first.staff,false);
  assert.equal(one.first.waiting,undefined);
  assert.equal(one.first.joinUrl,server.joinUrl);
  assert.equal((await one.post({type:'pause',paused:true,revision:0})).status,403);
  await one.post(entry);
  await two.post(entry);
  assert.equal((await one.state()).mine.next,2);
  assert.equal((await two.post({type:'leave',id:1})).status,409);
  await one.post({type:'yield',id:1,next:2});
  assert.deepEqual((await operator.state()).upcoming,[2,1]);
  await operator.post({type:'call',revision:3});
  assert.equal((await two.state()).mine.status,'serving');
  assert.deepEqual((await one.state()).serving,{id:2});
  assert.equal(await (await send(origin+'/qr.svg')).text(),qrSvg(server.joinUrl));
});
