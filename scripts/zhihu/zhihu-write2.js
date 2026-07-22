#!/usr/bin/env node
// zhihu-write2.js — use Draft.js EditorState API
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

  // Write via Draft.js API
  const r = await cdp.send('Runtime.evaluate', {
    expression: `(function(){
      var editor = document.querySelector('DIV[contenteditable=true].public-DraftEditor-content');
      var fiberKey = Object.keys(editor).find(function(k){return k.startsWith('__reactFiber')});
      var fiber = editor[fiberKey];

      // Walk to find stateNode with editorState
      var cur = fiber;
      for (var i=0;i<20&&cur;i++){
        var inst = cur.stateNode;
        if (inst && inst.state && inst.state.editorState){
          var editorState = inst.state.editorState;
          try {
            // Create new content state from text
            var contentState = require('draft-js').convertFromRaw || null;
            // Try using the editor's own method to update
            if (inst.onChange && editorState){
              // Try: insertText on editorState
              var selection = editorState.getSelection();
              var newContent = editorState.getCurrentContent();

              // Use EditorState.push to insert text
              var draftJs = null;
              // Try to find draft-js on window
              for (var k of Object.keys(window)){
                try{
                  if (window[k] && window[k].EditorState){ draftJs = window[k]; break; }
                }catch(e){}
              }

              // Alternative: focus editor + execCommand via Input synthesis
              return JSON.stringify({hasEditorState:true, depth:i, hasOnChange:!!inst.onChange, draftOnWindow: !!draftJs});
            }
          } catch(e){
            return JSON.stringify({err:e.message});
          }
        }
        cur = cur.return;
      }
      return 'no state found';
    })()`,
    returnByValue: true
  });
  console.log('Draft.js state:', r.result.value);

  // Try: find require/draft-js module via webpack
  const r2 = await cdp.send('Runtime.evaluate', {
    expression: `(function(){
      // Try to find __webpack_modules__ or similar
      var keys = Object.keys(window).filter(function(k){
        return /webpack|require|chunk/i.test(k) && typeof window[k] === 'function';
      });
      return JSON.stringify(keys);
    })()`,
    returnByValue: true
  });
  console.log('Webpack globals:', r2.result.value);

  cdp.close();
}
main().catch(e=>{console.error(e.message);process.exit(1);});
