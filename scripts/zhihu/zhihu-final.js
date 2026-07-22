#!/usr/bin/env node
// zhihu-final.js — Final attempt via CDP Input keyboard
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

  // Step 1: Verify current Draft.js state
  let r = await cdp.send('Runtime.evaluate', {
    expression: `(function(){
      var editor = document.querySelector('DIV[contenteditable=true].public-DraftEditor-content');
      if (!editor) return JSON.stringify({err:'no editor'});
      var fk = Object.keys(editor).find(function(k){return k.startsWith('__reactFiber')});
      var fiber = editor[fk];
      var cur = fiber;
      for (var i=0;i<20&&cur;i++){
        var inst = cur.stateNode;
        if (inst && inst.state && inst.state.editorState){
          window.__zhihuEditor = inst;
          return JSON.stringify({
            refound: true,
            depth: i,
            currentLength: inst.state.editorState.getCurrentContent().getPlainText().length,
            result: 'found editor'
          });
        }
        cur = cur.return;
      }
      return JSON.stringify({err:'not found', depth:i});
    })()`,
    returnByValue: true
  });
  console.log('Editor:', r.result.value);

  // Step 2: Focus + select all + delete via keyboard (real user gesture)
  r = await cdp.send('Runtime.evaluate', {
    expression: `(function(){
      window.__zhihuEditor.focus();
      return 'focused';
    })()`,
    returnByValue: true
  });
  console.log('Focus:', r.result.value);

  await sleep(200);

  // Ctrl+A then Delete
  await cdp.send('Input.dispatchKeyEvent', {type:'keyDown', key:'a', code:'KeyA', modifiers:2});
  await cdp.send('Input.dispatchKeyEvent', {type:'keyUp', key:'a', code:'KeyA', modifiers:2});
  await sleep(200);
  await cdp.send('Input.dispatchKeyEvent', {type:'keyDown', key:'Backspace', code:'Backspace'});
  await cdp.send('Input.dispatchKeyEvent', {type:'keyUp', key:'Backspace', code:'Backspace'});
  await sleep(500);

  // Step 3: Insert text via CDP Input.insertText (synthesized keyboard event)
  const newText = '断桥铝门窗怎么选？这是很多装修业主最头疼的问题。市场上门窗品牌众多，价格差异大，稍不注意就容易踩坑。今天分享5个实用技巧，帮你选到性价比高的断桥铝门窗。第一，看型材厚度。国标要求外窗型材厚度不小于1.4mm。第二，看五金件。五金件直接影响门窗使用寿命。第三，看密封条。推荐EPDM三元乙丙橡胶。第四，看玻璃配置。双层中空玻璃是基础。第五，看安装工艺。再好的门窗安装不好也白搭。';

  r = await cdp.send('Input.insertText', {text:newText});
  console.log('Insert:', JSON.stringify(r));

  await sleep(3000);

  // Step 4: Check word count & button state
  r = await cdp.send('Runtime.evaluate', {
    expression: `(function(){
      var inst = window.__zhihuEditor;
      var es = inst.state.editorState;
      var wordCount = es.getCurrentContent().getPlainText().length;

      // Find publish button
      var btns = [...document.querySelectorAll('button')].filter(function(b){return b.textContent.trim()==='发布'&&b.offsetWidth>0;});
      var pub = btns[0];

      return JSON.stringify({
        wordCount: wordCount,
        pubFound: !!pub,
        pubDisabled: pub ? pub.disabled : 'noBtn',
        editorReady: !!es.getSelection()
      });
    })()`,
    returnByValue: true
  });
  console.log('Final check:', r.result.value);

  cdp.close();
}
main().catch(e=>{console.error(e.message);process.exit(1);});
