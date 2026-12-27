// Smoke-test the actual bundled JS with a minimal DOM adapter. This verifies
// rendered markup and event wiring. Layout and hardware are separate checks.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import '../scripts/build-demo.js';

test('one-file demo runs the desk, visitor swap and board without a network', async () => {
  const html = readFileSync('dist/Turnbell-Demo.html','utf8');
  const elements = new Map();
  const listeners = new Map();
  const document = {
    documentElement:{hasAttribute:()=>true},
    querySelector: id => {
      if (!elements.has(id)) elements.set(id, {open:false,showModal(){this.open=true;},close(){this.open=false;}});
      return elements.get(id);
    },
    querySelectorAll:()=>[],
    addEventListener:(name,fn)=>listeners.set(name,fn)
  };
  const context = {
    document, location:{protocol:'file:',pathname:'/Turnbell-Demo.html'},navigator:{},
    window:{addEventListener(){},scrollTo(){}},
    structuredClone, setInterval(){},setTimeout(){}, clearTimeout(){},
    FormData:class { get(){return '1';} }
  };
  const script = html.split('<script>')[1].split('</script>')[0];
  vm.runInNewContext(script, context);
  const main=()=>document.querySelector('#main').innerHTML;
  const click=(action,page)=>listeners.get('click')({target:{closest:()=>({dataset:{action,page}})}});
  assert.match(main(),/Campus Print Lab/);
  assert.match(main(),/A024/);
  assert.match(main(),/A030/);
  assert.doesNotMatch(main(),/src="qr.svg"/);
  await click('nav','join');
  assert.match(main(),/Get my ticket/);
  await click('join');
  assert.match(main(),/A031/);
  await click('nav','desk');
  await click('walkin');
  await listeners.get('submit')({preventDefault(){}});
  await click('nav','join');
  assert.match(main(),/Let one person go ahead/);
  await click('yield');
  assert.match(main(),/already moved back/);
  await click('nav','desk');
  assert.ok(main().indexOf('Manage A032') < main().indexOf('Manage A031'));
  await click('advance');
  await click('nav','display');
  assert.match(main(),/A025/);
  await click('nav','join');
  listeners.get('change')({target:{id:'language',value:'mr'}});
  assert.match(main(),/तुमचे टोकन/);
  listeners.get('change')({target:{id:'language',value:'hi'}});
  assert.match(main(),/आपका टोकन/);
});
