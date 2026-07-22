const WebSocket = require('ws');
const http = require('http');

http.get('http://127.0.0.1:9222/json/version', res => {
  let d = ''; res.on('data', c => d += c);
  res.on('end', () => {
    const ver = JSON.parse(d);
    const browserWsUrl = ver.webSocketDebuggerUrl;
    console.log('Browser WS:', browserWsUrl);

    const ws = new WebSocket(browserWsUrl);
    ws.on('open', async () => {
      let mid = 1;
      const cmd = (m, p={}) => new Promise(r => {
        const id = mid++;
        const h = raw => { const msg = JSON.parse(raw); if (msg.id === id) { ws.off('message', h); r(msg.result); } };
        ws.on('message', h);
        ws.send(JSON.stringify({id, method:m, params:p}));
      });

      // 用 browser-level Target.createTarget 在同一 Chrome 开新 tab
      const result = await cmd('Target.createTarget', {
        url: 'https://baijiahao.baidu.com/builder/rc/edit?type=news'
      });
      console.log('New target:', JSON.stringify(result));

      const targetId = result.targetId;
      console.log('targetId:', targetId);
      ws.close();
    });
  });
});
