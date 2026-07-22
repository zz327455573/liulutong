#!/usr/bin/env node
// zhihu-real-type.js — Use proper CDP Input for Draft.js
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

async function key(cdp, k, code, mod) {
  await cdp.send('Input.dispatchKeyEvent', {type:'rawKeyDown', key:k, code:code||'', modifiers:mod||0});
  await cdp.send('Input.dispatchKeyEvent', {type:'char', text:k, key:k, code:code||''});
  await cdp.send('Input.dispatchKeyEvent', {type:'keyUp', key:k, code:code||'', modifiers:mod||0});
}

async function main() {
  const tabs = await getTabs();
  const page = tabs.find(t => t.url.includes('zhuanlan.zhihu.com'));
  if (!page) { console.error('No zhihu tab'); process.exit(1); }
  const cdp = new CDP(page.webSocketDebuggerUrl);
  await cdp.connect();
  await cdp.send('Runtime.enable');

  // First check current Draft.js state
  let r = await cdp.send('Runtime.evaluate', {
    expression: `(function(){
      var inst = window.__zhihuEditor;
      if (!inst) return 'no cached editor';
      var es = inst.state.editorState;
      return JSON.stringify({
        hasEditorState: !!es,
        currentContent: es ? es.getCurrentContent().getPlainText().length : 0,
        selectionAnchor: es ? es.getSelection().getAnchorOffset() : -1
      });
    })()`,
    returnByValue: true
  });
  console.log('Current Draft.js state:', r.result.value);

  // Focus + clear all content via Draft.js API
  r = await cdp.send('Runtime.evaluate', {
    expression: `(function(){
      var inst = window.__zhihuEditor;
      inst.focus();
      // Use Draft.js EditorState to clear
      var editorState = inst.state.editorState;
      var contentState = editorState.getCurrentContent();
      // Select all content
      var selection = editorState.getSelection();
      var newSel = selection.merge({
        anchorOffset: 0,
        focusOffset: contentState.getPlainText().length
      });
      // Use EditorState.push with undo to delete all - this is complex
      // Simpler: use native DOM to clear + force Draft.js to re-read
      var editor = document.querySelector('.public-DraftEditor-content');
      editor.innerHTML = '<div class="DraftEditor-root"><div class="DraftEditor-editorContainer"><div class="public-DraftEditor-content" contenteditable="true"><span data-text="true"><br></span></div></div></div>';
      return 'force cleared';
    })()`,
    returnByValue: true
  });
  console.log('Clear:', r.result.value);

  await sleep(500);

  // Re-cache the editor (DOM replaced)
  r = await cdp.send('Runtime.evaluate', {
    expression: `(function(){
      var editor = document.querySelector('DIV[contenteditable=true].public-DraftEditor-content');
      var fiberKey = Object.keys(editor).find(function(k){return k.startsWith('__reactFiber')});
      var fiber = editor[fiberKey];
      var cur = fiber;
      for (var i=0;i<20&&cur;i++){
        var inst = cur.stateNode;
        if (inst && inst.state && inst.state.editorState){
          window.__zhihuEditor = inst;
          return JSON.stringify({refound:true, depth:i});
        }
        cur = cur.return;
      }
      return 'not refound';
    })()`,
    returnByValue: true
  });
  console.log('Refind editor:', r.result.value);

  await sleep(300);

  // Focus with CDPEvent
  r = await cdp.send('Runtime.evaluate', {
    expression: `(function(){
      window.__zhihuEditor.focus();
      return 'focused';
    })()`,
    returnByValue: true
  });

  await sleep(200);

  // Set title via React setter
  r = await cdp.send('Runtime.evaluate', {
    expression: `(function(){
      var ta = document.querySelector('textarea');
      var setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
      setter.call(ta, '断桥铝门窗怎么选？5个实用技巧帮你避坑省钱');
      ta.dispatchEvent(new Event('input', {bubbles:true}));
      ta.dispatchEvent(new Event('change', {bubbles:true}));
      return ta.value;
    })()`,
    returnByValue: true
  });
  console.log('Title:', r.result.value);

  await sleep(200);

  // Insert body using CDP Input.insertText (real input synthesis)
  const bodyText = '断桥铝门窗怎么选？这是很多装修业主最头疼的问题。市场上门窗品牌众多，价格差异大，稍不注意就容易踩坑。今天分享5个实用技巧，帮你选到性价比高的断桥铝门窗。';

  r = await cdp.send('Input.insertText', {text: bodyText});
  console.log('insertText:', JSON.stringify(r));

  await sleep(1000);

  // Check word count
  r = await cdp.send('Runtime.evaluate', {
    expression: `(function(){
      var inst = window.__zhihuEditor;
      var editorState = inst ? inst.state.editorState : null;
      var wordCount = editorState ? editorState.getCurrentContent().getPlainText().length : 'no editor';
      var btn = [...document.querySelectorAll('button')].find(function(e){return e.textContent.trim()==='发布';});
      var allNums = document.body.innerText.match(/\d+/g) || [];
      return JSON.stringify({wordCount: wordCount, pubDisabled: btn ? btn.disabled : 'no btn', nums: allNums.slice(0,8)});
    })()`,
    returnByValue: true
  });
  console.log('State check:', r.result.value);

  cdp.close();
}
main().catch(e=>{console.error(e.message);process.exit(1);});
