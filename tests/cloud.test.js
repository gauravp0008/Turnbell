import assert from 'node:assert/strict';
import test from 'node:test';
import {createServer} from 'node:http';
import {randomBytes} from 'node:crypto';
import {hostedHandler} from '../src/cloud.js';
import {cloudStore} from '../src/cloud-store.js';

function backend(){
  let value;
  class BlobPreconditionFailedError extends Error {}
  const sdk = async () => ({
    BlobPreconditionFailedError,
    async get(path,opts) {
      assert.equal(path,'test.json');
      assert.equal(opts.access,'private');
      assert.equal(opts.useCache,false);
      if (!value) return null;
      return {stream:new Response(value).body,blob:{etag:String(JSON.parse(value).revision)}};
    },
    async put(path,body,opts) {
      assert.equal(opts.access,'private');
      await new Promise(r=>setTimeout(r,5));
      if (value && !opts.allowOverwrite) throw new Error('This blob already exists.');
      if (value && opts.ifMatch !== String(JSON.parse(value).revision)) throw new BlobPreconditionFailedError();
      value = body;
    }
  });
  return () => cloudStore('test.json',sdk);
}

const join = {type:'join',service:0,label:'Document printing'};
test('two hosted workers can race on first write and protected overwrites', async () => {
  const store = backend();
  await Promise.all(['a','b','c'].map(owner=>store().execute(join,{owner})));
  assert.equal((await store().current()).tickets.length,3);
  const results = await Promise.allSettled([1,2].map(()=>store().execute({type:'call',revision:3},{staff:true})));
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(results.find(r=>r.status==='rejected').reason.status,409);
  assert.equal((await store().current()).revision,4);
});

test('hosted handler keeps staff actions private and signs cookies for one browser',async t=>{
  const key = randomBytes(24).toString('hex');
  const handler = hostedHandler({store:backend()(),key});
  const server = createServer(handler);
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const base = 'http://127.0.0.1:'+server.address().port;
  const origin = base.replace('http:','https:');
  const initial = await fetch(base+'/api/state');
  const session = initial.headers.get('set-cookie');
  assert.match(session,/Secure/);
  assert.match(session,/HttpOnly/);
  const cookie=session.split(';')[0];
  const visitor = await initial.json();
  assert.equal(visitor.staff,false);
  assert.equal(visitor.joinUrl,origin+'/join');
  assert.equal(visitor.waiting,undefined);
  const post = (action,token=cookie,extra={})=>fetch(base+'/api/action',{method:'POST',
    headers:{cookie:token,origin,'content-type':'application/json','x-turnbell':'1',...extra},
    body:JSON.stringify(action)});
  assert.equal((await post({type:'login',key:'bad'})).status,403);
  assert.equal((await post({type:'login',key},cookie,{origin:'https://example.com'})).status,403);
  assert.equal((await post({type:'walkin',revision:0})).status,403);
  const first = await (await post(join)).json();
  assert.equal(first.mine.id,1);
  const response=await post({type:'login',key});
  assert.equal((await response.json()).staff,true);
  const access=response.headers.get('set-cookie').split(';')[0];
  const staff=cookie+'; '+access;
  const other=(await fetch(base+'/api/state')).headers.get('set-cookie').split(';')[0];
  const call={type:'call',revision:1};
  assert.equal((await post(call,other+'; '+access)).status,403);
  assert.equal((await post(call,staff)).status,200);
  assert.equal((await (await post({type:'logout'},staff)).json()).staff,false);
  assert.equal((await (await fetch(base+'/api/state',{headers:{cookie}})).json()).mine.status,'serving');
  assert.match(await (await fetch(base+'/qr.svg')).text(),/^<svg/);
});
