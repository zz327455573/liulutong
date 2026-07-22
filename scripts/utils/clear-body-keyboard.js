const WebSocket = require('ws');
const http = require('http');
const { execSync } = require('child_process');

http.get('http://127.0.0.1:9222/json', res => {
  let d = ''; res.on('data', c => d += c);
  res.on('end', () => {
    const tabs = JSON.parse(d);
    const page = tabs.find(t => t.type === 'page' && t.url.includes('baijiahao'));
    const ws = new WebSocket(page.webSocketDebuggerUrl, {max_size:10*1024*1024});
    ws.on('open', async () => {
      let mid = 1;
      const cmd = (m, p={}) => new Promise(r => {
        const id = mid++;
        const h = raw => { const msg = JSON.parse(raw); if (msg.id === id) { ws.off('message', h); r(msg.result); } };
        ws.on('message', h);
        ws.send(JSON.stringify({id, method:m, params:p}));
      });

      const {sessionId} = await cmd('Target.attachToTarget', {targetId: page.id, flatten: true});

      // 聚焦正文 iframe
      await cmd('Runtime.evaluate', {
        expression: `(function(){
          var iframe = document.querySelector('iframe[src*="javascript:void"]');
          if (!iframe) return 'no iframe';
          var doc = iframe.contentDocument || iframe.contentWindow.document;
          var body = doc.querySelector('.view.news-editor-pc') || doc.body;
          body.focus();
          return 'focused body';
        })()`,
        returnByValue: true
      }, sessionId);

      await new Promise(r => setTimeout(r, 500));

      // 反复 Ctrl+A �?Backspace
      for (let round = 0; round < 8; round++) {
        await cmd('Input.dispatchKeyEvent', {
          type: 'keyDown', key: 'a', code: 'KeyA', modifiers: 2
        }, sessionId);
        await cmd('Input.dispatchKeyEvent', {
          type: 'keyUp', key: 'a', code: 'KeyA', modifiers: 2
        }, sessionId);
        await new Promise(r => setTimeout(r, 200));
        await cmd('Input.dispatchKeyEvent', {
          type: 'keyDown', key: 'Backspace', code: 'Backspace'
        }, sessionId);
        await cmd('Input.dispatchKeyEvent', {
          type: 'keyUp', key: 'Backspace', code: 'Backspace'
        }, sessionId);
        await new Promise(r => setTimeout(r, 300));
      }

      // 验证
      const ver = await cmd('Runtime.evaluate', {
        expression: `(function(){
          var iframe = document.querySelector('iframe[src*="javascript:void"]');
          var doc = iframe.contentDocument || iframe.contentWindow.document;
          var body = doc.querySelector('.view.news-editor-pc') || doc.body;
          return body.innerText.length;
        })()`,
        returnByValue: true
      }, sessionId);

      console.log('Body len after clear:', ver.result.value);
      ws.close();
    });
  });
});

