#!/usr/bin/env node
// zhihu-simple.js — simple approach, no fiber walking
const WebSocket = require('ws');
const http = require('http');
const CDP_URL = 'http://127.0.0.1:9222';

async function getTabs() {
  return new Promise((res, rej) => {
    http.get(`${CDP_URL}/json`, (r) => {
      let d = ''; r.on('data', c => d += c); r.on('end', () => res(JSON.parse(d)));
    }).on('error', rej);
  });
}

class CDP {
  constructor(u){this.wsUrl=u;this.ws=null;this.id=0;this.pending=new Map();}
  connect(){return new Promise((res,rej)=>{this.ws=new WebSocket(this.wsUrl,{max_size:10*1024*1024,perMessageDeflate:false});this.ws.on('open',()=>res());this.ws.on('error',rej);this.ws.on('message',d=>this._on(d.toString()));});}
  _on(raw){let msg;try{msg=JSON.parse(raw);}catch{return;}if(msg.id!==undefined&&this.pending.has(msg.id)){const{resolve,reject,timer}=this.pending.get(msg.id);this.pending.delete(msg.id);clearTimeout(timer);msg.error?reject(new Error(msg.error.message)):resolve(msg.result);}}
  send(method,params={}){const id=++this.id;return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{if(this.pending.has(id)){this.pending.delete(id);reject(new Error('timeout'));}},60000);this.pending.set(id,{resolve,reject,timer});this.ws.send(JSON.stringify({id,method,params}));});}
  close(){try{this.ws&&this.ws.close();}catch{}}
}
function sleep(ms){return new Promise(r=>setTimeout(r,ms));}

async function main() {
  const tabs = await getTabs();
  const page = tabs.find(t => t.url.includes('zhuanlan.zhihu.com/write'));
  if (!page) { console.error('No zhihu write tab'); process.exit(1); }
  const cdp = new CDP(page.webSocketDebuggerUrl);
  await cdp.connect();
  await cdp.send('Runtime.enable');

  // Step 1: Focus editor + insert body via CDP Input
  let r = await cdp.send('Runtime.evaluate', {
    expression: `(function(){
      var ed = document.querySelector('[contenteditable=true].public-DraftEditor-content');
      ed.focus();
      ed.click();
      return 'focused';
    })()`,
    returnByValue: true
  });
  console.log('Focus:', r.result.value);

  await sleep(300);

  // Step 2: Insert body via CDP Input.insertText
  const body = '断桥铝门窗怎么选？这是很多装修业主最头疼的问题。第一看型材厚度，国标要求1.4mm以上。第二看五金件，进口五金更耐用。第三看密封条，推荐EPDM三元乙丙橡胶。第四看玻璃配置，双层中空玻璃是基础。第五看安装工艺，再好的门窗安装不好也白搭。';
  await cdp.send('Input.insertText', {text: body});
  console.log('Body inserted');

  await sleep(2000);

  // Step 3: Verify word count
  r = await cdp.send('Runtime.evaluate', {
    expression: `(function(){
      var ed = document.querySelector('[contenteditable=true].public-DraftEditor-content');
      var body = ed.innerText;
      var counts = (document.body.innerText.match(/\d+/g) || []).slice(0,5);
      var btn = [...document.querySelectorAll('button')].find(e=>e.textContent.trim()==='发布');
      return JSON.stringify({
        bodyLen: body.length,
        first30: body.slice(0,30),
        counts: counts,
        pubDisabled: btn ? btn.disabled : 'no btn'
      });
    })()`,
    returnByValue: true
  });
  console.log('After body write:', r.result.value);

  // Step 4: Click 创作声明 dropdown to check options
  r = await cdp.send('Runtime.evaluate', {
    expression: `(function(){
      // Find 创作声明 row and click "无声明" to open dropdown
      var spans = [...document.querySelectorAll('span,div,button')].filter(function(e){
        return e.textContent.trim() === '无声明' && e.offsetWidth > 0 && e.offsetWidth < 300;
      });
      if (spans.length) {
        spans[0].click();
        return JSON.stringify({clicked: spans[0].tagName, cls: (spans[0].className||'').slice(0,30)});
      }
      return 'no 无声明 found';
    })()`,
    returnByValue: true
  });
  console.log('Click 创作声明:', r.result.value);

  await sleep(1000);

  // Step 5: Select "包含 AI 辅助创作" option
  r = await cdp.send('Runtime.evaluate', {
    expression: `(function(){
      var opts = [...document.querySelectorAll('.Select-option')].filter(function(e){
        return e.textContent.includes('AI 辅助创作') && e.offsetWidth > 0;
      });
      if (opts.length) {
        opts[0].click();
        return JSON.stringify({clicked:true});
      }
      return 'no option found';
    })()`,
    returnByValue: true
  });
  console.log('Select AI decl:', r.result.value);

  await sleep(1000);

  // Step 6: Check publish button state NOW
  r = await cdp.send('Runtime.evaluate', {
    expression: `(function(){
      var btn = [...document.querySelectorAll('button')].find(e=>e.textContent.trim()==='发布');
      return btn ? JSON.stringify({disabled: btn.disabled, text: btn.textContent.trim()}) : 'no btn';
    })()`,
    returnByValue: true
  });
  console.log('Publish button after fixes:', r.result.value);

  const state = JSON.parse(r.result.value);
  if (!state.disabled) {
    // Step 7: Just click. No fiber, no physical, just simple .click()
    console.log('Button enabled! Clicking normally...');
    r = await cdp.send('Runtime.evaluate', {
      expression: `(function(){
        var btn = [...document.querySelectorAll('button')].find(e=>e.textContent.trim()==='发布');
        btn.click();
        return 'simple click done at ' + new Date().toISOString();
      })()`,
      returnByValue: true
    });
    console.log('Click result:', r.result.value);

    await sleep(6000);

    // Step 8: Verify
    r = await cdp.send('Runtime.evaluate', {
      expression: JSON.stringify({url: location.href}),
      returnByValue: true
    });
    console.log('Final URL:', r.result.value);
  } else {
    console.log('Button STILL disabled — needs deeper diagnose');
  }

  cdp.close();
}
main().catch(e=>{console.error(e.message);process.exit(1);});
