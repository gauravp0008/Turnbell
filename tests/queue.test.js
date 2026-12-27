import test from 'node:test';
import assert from 'node:assert/strict';
import { change, initialState, sample, view, typical, MINUTE, MAX_WAITING, code } from '../public/queue.js';

const now = new Date(2026, 0, 2, 12).getTime();
const staff = {staff:true};
const join = (s, owner, service=0) => change(s, {type:'join',service,label:s.services[service].name}, {owner}, now);
const desk = (s, type, props={}, time=now) => change(s, {type, revision:s.revision, ...props},staff,time);
const guest = (s,owner) => view(s,{owner},now);
const commands = (n=3) => Array.from({length:n}, (_,i) => String(i+1)).reduce((s,u) => join(s,u), initialState());

test('join is idempotent per browser, ticket codes grow past 999', () => {
  const s = commands(1);
  assert.equal(join(s,'1',2),s);
  assert.equal(code(1),'A001');
  assert.equal(code(1000),'A1000');
  assert.equal(s.serial,1);
  assert.equal(guest(s,'1').mine.ahead,0);
});

test('guests see ticket numbers and only their own service selection', () => {
  const s = desk(commands(),'call');
  const v = guest(s,'2');
  assert.deepEqual(v.serving,{id:1});
  assert.equal(v.waiting,undefined);
  assert.equal(v.mine.id,2);
  assert.equal(v.mine.ahead,1);
  assert.equal(v.mine.next,3);
  assert.equal(JSON.stringify(v).includes('owner'),false);
  assert.equal(guest(s,'other').mine,null);
  assert.throws(()=>change(s,{type:'leave',id:2},{owner:'3'}));
  assert.throws(()=>change(s,{type:'call',revision:s.revision},{owner:'2'}),{status:403});
});

test('yield swaps only adjacent tickets once and preserves all other ranks', () => {
  const s = commands(4);
  assert.throws(()=>change(s,{type:'yield',id:1,next:3},{owner:'1'}));
  const swapped = change(s,{type:'yield',id:1,next:2},{owner:'1'},now);
  assert.deepEqual(guest(s,'1').upcoming,[1,2,3,4]);
  assert.deepEqual(guest(swapped,'1').upcoming,[2,1,3,4]);
  assert.equal(guest(swapped,'1').mine.next,null);
  assert.throws(()=>change(swapped,{type:'yield',id:1,next:3},{owner:'1'}));
  assert.throws(()=>change(swapped,{type:'yield',id:4,next:1},{owner:'4'}));
  assert.equal(guest(desk(swapped,'call'),'2').mine.status,'serving');
});

test('pausing entries still lets staff serve, finish only and skip a no-show', () => {
  let s = desk(commands(),'pause',{paused:true});
  assert.throws(()=>join(s,'4'));
  s = desk(s,'call');
  s = desk(s,'absent',{id:1});
  assert.equal(guest(s,'1').mine.status,'absent');
  assert.equal(guest(s,'2').mine.status,'serving');
  s = desk(s,'finish',{id:2});
  assert.equal(guest(s,'2').mine.status,'done');
  assert.equal(view(s,staff,now).done,1);
  assert.equal(guest(s,'3').serving,null);
  s = desk(s,'pause',{paused:false});
  assert.equal(join(s,'1').serial,4);
});

test('stale or incorrect staff commands never advance a second ticket', () => {
  const s = desk(commands(),'call');
  const next = desk(s,'advance',{id:1});
  assert.throws(()=>desk(s,'advance',{id:2}));
  assert.throws(()=>change(next,{type:'advance',revision:s.revision,id:1},staff));
  assert.equal(guest(next,'2').mine.status,'serving');
});

test('leaving, rejoining and removal target the right ticket', () => {
  let s = change(commands(),{type:'leave',id:2},{owner:'2'},now);
  assert.equal(guest(s,'2').mine.status,'left');
  s = join(s,'2');
  assert.equal(guest(s,'2').mine.id,4);
  assert.throws(()=>change(s,{type:'leave',id:2},{owner:'2'}));
  s = desk(s,'remove',{id:4});
  assert.equal(guest(s,'2').mine.status,'removed');
  assert.equal(guest(s,'1').count,2);
});

test('estimates include the remaining active job and the services ahead', () => {
  let s = join(join(join(initialState(),'a',1),'b',2),'c');
  s = desk(s,'call');
  assert.equal(guest(s,'c').mine.eta,7);
  assert.equal(view(s,{owner:'c'},now+MINUTE*2).mine.eta,5);
  assert.equal(view(s,{owner:'b'},now+MINUTE*10).mine.eta,1);
  assert.equal(view(s,{owner:'c'},now+MINUTE*10).mine.eta,3);
});

test('per-service timing uses a median of the newest 15 finished jobs', () => {
  const jobs = [41,41,41,41,41,41,41,41,41,41,41,41,41,41,41,41,1,2,3,4,5,6,7,8,9,10,11,12,13,14,900].map((m,i) =>
    ({service:0, status:'done', ended:now+i,started:now+i-m*MINUTE}));
  assert.equal(typical(jobs.slice(0,2),0,3),3);
  assert.equal(typical(jobs,0,3),8);
  assert.equal(typical(jobs,1,5),5);
  assert.equal(typical(jobs.slice(-4),0,3),13.5);
});

test('customization rejects malformed services and active renames', () => {
  const s = commands();
  const services = structuredClone(s.services);
  services[0].name = 'New label';
  assert.throws(()=>desk(s,'settings',{name:'Test',services}));
  assert.throws(()=>desk(s,'settings',{name:'',services:s.services}));
  assert.throws(()=>desk(s,'settings',{name:'Ok',services:[null,null,null]}),{status:400});
  assert.throws(()=>change(s,{type:'join',service:0,label:'Old name'},{owner:'test'}));
  const valid = desk(initialState(),'settings',{name:'  My desk  ',services});
  assert.equal(valid.name,'My desk');
  assert.equal(join(valid,'a').serial,1);
});

test('day boundary resets counts, preserves active tickets and prunes old closed tickets', () => {
  const s = sample(now);
  assert.equal(view(s,staff,now).done,23);
  assert.equal(view(s,staff,now+24*60*MINUTE).done,0);
  const next = desk(s,'pause',{paused:true},now+8*24*60*MINUTE);
  assert.equal(next.tickets.length,7);
  assert.equal(next.serial,30);
});

test('queue limit does not block retries from an existing ticket', () => {
  const s = commands(MAX_WAITING);
  assert.throws(()=>join(s,'overflow'));
  assert.equal(join(s,'1'),s);
});
