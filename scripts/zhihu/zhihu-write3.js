#!/usr/bin/env node
// zhihu-write3.js — use CDP Input.insertText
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
  async insertText(cdp, text) {
    return cdp.send('Input.insertText', {text});
  }
  close(){try{this.ws&&this.ws.close();}catch{}}
}
function sleep(ms){return new Promise(r=>setTimeout(r,ms));}

async function main() {
  const tabs = await getTabs();
  const page = tabs.find(t => t.url.includes('zhuanlan.zhihu.com'));
  if (!page) { console.error('No zhihu tab'); process.exit(1); }
  const cdp = new CDP(page.webSocketDebuggerUrl);
  await cdp.connect();
  await cdp.send('Runtime.enable');

  // First clear the editor using Draft.js's state
  let r = await cdp.send('Runtime.evaluate', {
    expression: `(function(){
      var editor = document.querySelector('DIV[contenteditable=true].public-DraftEditor-content');
      var fiberKey = Object.keys(editor).find(function(k){return k.startsWith('__reactFiber')});
      var fiber = editor[fiberKey];
      var cur = fiber;
      for (var i=0;i<20&&cur;i++){
        var inst = cur.stateNode;
        if (inst && inst.state && inst.state.editorState){
          window.__zhihuEditor = inst;
          window.__zhihuEditorState = inst.state.editorState;
          return JSON.stringify({found:true, depth:i});
        }
        cur = cur.return;
      }
      return 'no state';
    })()`,
    returnByValue: true
  });
  console.log('Find editor:', r.result.value);

  // Focus + clear + use DOM execCommand to flush Draft.js state
  r = await cdp.send('Runtime.evaluate', {
    expression: `(function(){
      window.__zhihuEditor.focus();
      // Select all and delete
      var selection = window.getSelection();
      var range = document.createRange();
      range.selectNodeContents(window.__zhihuEditor);
      selection.removeAllRanges();
      selection.addRange(range);
      document.execCommand('delete', false, null);
      return 'cleared';
    })()`,
    returnByValue: true
  });
  console.log('Clear:', r.result.value);

  await sleep(500);

  // Now type via CDP Input.insertText
  const title = '断桥铝门窗怎么选';
  const bodyText = '断桥铝门窗怎么选？这是很多装修业主最头疼的问题。市场上门窗品牌众多，价格差异大，稍不注意就容易踩坑。今天分享5个实用技巧，帮你选到性价比高的断桥铝门窗。';

  // Use CDP Input domain for keyboard events
  await cdp.send('Input.dispatchKeyEvent', {type: 'keyDown', key: 'a', code: 'KeyA', modifiers: 2}); // Ctrl+A
  await cdp.send('Input.dispatchKeyEvent', {type: 'keyUp', key: 'a', code: 'KeyA', modifiers: 2});
  await sleep(200);

  // Use insertText
  await cdp.insertText(cdp, bodyText);
  console.log('insertText done');

  await sleep(2000);

  // Check word count
  r = await cdp.send('Runtime.evaluate', {
    expression: `(function(){
      var editor = document.querySelector('DIV[contenteditable=true].public-DraftEditor-content');
      var body = editor.innerText;
      var wordCount = (document.querySelector('.title-meta')||{}).textContent || 'not found';
      var allNums = document.body.innerText.match(/\\d+/g) || [];
      return JSON.stringify({bodyLen: body.length, first: body.slice(0,30), wordCountText: wordCount, allNums: allNums.slice(0,5)});
    })()`,
    returnByValue: true
  });
  console.log('Check:', r.result.value);

  cdp.close();
}
main().catch(e=>{console.error(e.message);process.exit(1);});
