#!/usr/bin/env node
// zhihu-write.js — write to Draft.js editor correctly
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
  const page = tabs.find(t => t.url.includes('zhuanlan.zhihu.com'));
  if (!page) { console.error('No zhihu tab'); process.exit(1); }
  const cdp = new CDP(page.webSocketDebuggerUrl);
  await cdp.connect();
  await cdp.send('Runtime.enable');

  // Method 1: Find Draft.js editor instance via fiber
  let r = await cdp.send('Runtime.evaluate', {
    expression: `(function(){
      var editor = document.querySelector('DIV[contenteditable=true].public-DraftEditor-content');
      if (!editor) return JSON.stringify({err:'no editor'});
      // Walk fiber tree to find the EditorState
      var fiberKey = Object.keys(editor).find(function(k){return k.startsWith('__reactFiber')});
      var fiber = editor[fiberKey];
      // Walk up to find component with editorState
      var cur = fiber;
      for (var i=0;i<20&&cur;i++){
        var inst = cur.stateNode;
        if (inst && inst.editorState) {
          return JSON.stringify({found:'editorState', depth:i});
        }
        if (inst && inst.state && inst.state.editorState) {
          return JSON.stringify({found:'state.editorState', depth:i});
        }
        cur = cur.return;
      }
      // Try finding editor state via global vars
      var gs = {};
      for (var k of ['editorState','__DRAFT','DraftEditor','editor']) {
        if (window[k] !== undefined) gs[k] = typeof window[k];
      }
      return JSON.stringify({err:'no editorState found', globals: gs});
    })()`,
    returnByValue: true
  });
  console.log('Draft.js search:', r.result.value);

  cdp.close();
}
main().catch(e=>{console.error(e.message);process.exit(1);});
