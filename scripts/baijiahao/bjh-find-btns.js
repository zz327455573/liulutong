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

      // 在 iframe 内找按钮
      const result = await cmd('Runtime.evaluate', {
        expression: `(function(){
          var iframe = document.querySelector('iframe[src*="javascript:void"]');
          if (!iframe) return JSON.stringify({err: 'no iframe'});
          try {
            var doc = iframe.contentDocument || iframe.contentWindow.document;
            var btns = doc.querySelectorAll('button,span,div');
            var publish = Array.from(btns).filter(b => /存草稿|预览|定时发布|^发布$/.test(b.textContent.trim()) && b.offsetWidth > 0 && b.offsetHeight > 0).slice(0,10).map(b => ({tag: b.tagName, text: b.textContent.trim().slice(0,30)}));
            return JSON.stringify(publish);
          } catch(e) { return JSON.stringify({err: e.message}); }
        })()`,
        returnByValue: true
      }, sessionId);

      console.log('iframe buttons:', result.result.value);
      ws.close();
    });
  });
});
