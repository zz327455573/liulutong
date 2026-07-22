const WebSocket = require('ws');
const http = require('http');

http.get('http://127.0.0.1:9222/json', res => {
  let d = ''; res.on('data', c => d += c);
  res.on('end', () => {
    const tabs = JSON.parse(d);
    const page = tabs.find(t => t.type === 'page' && t.url.includes('baijiahao'));
    if (!page) { console.log('no baijiahao tab'); process.exit(1); }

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

      // 找存草稿按钮并点击
      const clickResult = await cmd('Runtime.evaluate', {
        expression: `(function(){
          var btns = document.querySelectorAll('button,span,div');
          var target = Array.from(btns).find(b => b.textContent.trim() === '存草稿' && b.offsetWidth > 0 && b.offsetHeight > 0);
          if (!target) return 'not found';
          target.click();
          return 'clicked';
        })()`,
        returnByValue: true
      }, sessionId);

      console.log('Click result:', clickResult.result.value);

      // 等3秒检查弹窗
      await new Promise(r => setTimeout(r, 3000));

      const dialog = await cmd('Runtime.evaluate', {
        expression: `(function(){
          var modals = document.querySelectorAll('[class*=modal],[class*=dialog],[class*=toast],[class*=popup],[class*=ant-message]');
          var visible = Array.from(modals).filter(m => m.offsetWidth > 0 && m.offsetHeight > 0 && m.textContent.trim().length > 3);
          return JSON.stringify(visible.slice(0,3).map(m => m.textContent.trim().slice(0,80)));
        })()`,
        returnByValue: true
      }, sessionId);

      console.log('Dialogs:', dialog.result.value);

      // URL 检查
      const loc = await cmd('Runtime.evaluate', {expression: 'location.href', returnByValue: true}, sessionId);
      console.log('URL:', loc.result.value);

      ws.close();
    });
  });
});
