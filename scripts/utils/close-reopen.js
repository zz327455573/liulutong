const WebSocket = require('ws');
const http = require('http');

http.get('http://127.0.0.1:9222/json', res => {
  let d = ''; res.on('data', c => d += c);
  res.on('end', () => {
    const tabs = JSON.parse(d);
    const bjh = tabs.find(t => t.type === 'page' && t.url.includes('baijiahao'));
    if (bjh) {
      // 关闭旧 tab
      const ws = new WebSocket(bjh.webSocketDebuggerUrl);
      ws.on('open', async () => {
        ws.send(JSON.stringify({id:1, method:'Target.closeTarget', params:{targetId: bjh.id}}));
        ws.close();
      });
    }

    // 在 browser 层级开新 tab
    http.get('http://127.0.0.1:9222/json/version', res2 => {
      let d2 = ''; res2.on('data', c => d2 += c);
      res2.on('end', () => {
        const ver = JSON.parse(d2);
        const ws = new WebSocket(ver.webSocketDebuggerUrl);
        ws.on('open', async () => {
          ws.send(JSON.stringify({id:1, method:'Target.createTarget', params:{url:'https://baijiahao.baidu.com/builder/rc/edit?type=news'}}));
          ws.on('message', raw => {
            const msg = JSON.parse(raw);
            if (msg.id === 1) {
              console.log('New tab:', JSON.stringify(msg.result));
              ws.close();
            }
          });
        });
      });
    });
  });
});
