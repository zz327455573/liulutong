const WebSocket = require('ws');
const http = require('http');
const KEY = process.argv[2]; // 'a', 'Backspace'
const TYPE = process.argv[3] || 'keyDown'; // keyDown, keyUp

http.get('http://127.0.0.1:9222/json', res => {
  let d = ''; res.on('data', c => d += c);
  res.on('end', () => {
    const tabs = JSON.parse(d);
    const page = tabs.find(t => t.type === 'page' && t.url.includes('baijiahao'));
    const ws = new WebSocket(page.webSocketDebuggerUrl, {max_size:10*1024*1024});
    ws.on('open', async () => {
      let mid = 1;
      const cmd = (m,p={}) => new Promise(r => {
        const id = mid++;
        ws.send(JSON.stringify({id, method:m, params:p}));
        const h = raw => { const msg = JSON.parse(raw); if (msg.id === id) { ws.off('message', h); r(msg); } };
        ws.on('message', h);
      });
      const {sessionId} = await cmd('Target.attachToTarget', {targetId: page.id, flatten: true});

      if (TYPE === 'keyDown') {
        await cmd('Input.dispatchKeyEvent', {
          type: 'keyDown', key: KEY, code: KEY === 'a' ? 'KeyA' : 'Backspace',
          modifiers: KEY === 'a' ? 2 : 0
        }, sessionId);
      } else {
        await cmd('Input.dispatchKeyEvent', {
          type: 'keyUp', key: KEY, code: KEY === 'a' ? 'KeyA' : 'Backspace',
          modifiers: KEY === 'a' ? 2 : 0
        }, sessionId);
      }

      ws.close();
    });
  });
});

