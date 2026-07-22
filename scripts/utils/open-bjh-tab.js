const WebSocket = require('ws');
const http = require('http');
const { execSync } = require('child_process');

http.get('http://127.0.0.1:9222/json/version', res => {
  let d = ''; res.on('data', c => d += c);
  res.on('end', () => {
    const ver = JSON.parse(d);
    const ws = new WebSocket(ver.webSocketDebuggerUrl);
    ws.on('open', () => {
      ws.send(JSON.stringify({id:1, method:'Target.createTarget', params:{url:'https://baijiahao.baidu.com/builder/rc/edit?type=news'}}));
      ws.on('message', raw => {
        const msg = JSON.parse(raw);
        if (msg.id === 1) {
          console.log('New baijiahao tab:', msg.result.targetId);
          ws.close();
        }
      });
    });
  });
});

setTimeout(() => process.exit(0), 5000);

