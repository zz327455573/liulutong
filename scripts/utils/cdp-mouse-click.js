const WebSocket = require('ws');
const http = require('http');
http.get('http://127.0.0.1:9222/json', res => {
  let d = ''; res.on('data', c => d += c);
  res.on('end', () => {
    const tabs = JSON.parse(d);
    const page = tabs.find(t => t.type === 'page');
    const ws = new WebSocket(page.webSocketDebuggerUrl, {max_size:10*1024*1024});
    ws.on('open', async () => {
      let mid = 1;
      const cmd = (m, p={}, sid) => new Promise(r => {
        const id = mid++;
        const h = raw => { const msg = JSON.parse(raw); if (msg.id === id) { ws.off('message', h); r(msg.result); } };
        ws.on('message', h);
        const payload = {id, method:m, params:p};
        if (sid) payload.sessionId = sid;
        ws.send(JSON.stringify(payload));
      });
      const {sessionId} = await cmd('Target.attachToTarget', {targetId: page.id, flatten: true});
      console.log('sessionId:', sessionId);
      const coordJs = `(function(){var b=document.querySelector('button.byte-btn.byte-btn-primary.publish-btn');var r=b.getBoundingClientRect();return JSON.stringify({x:r.x+r.width/2,y:r.y+r.height/2});})()`;
      const coordRes = await cmd('Runtime.evaluate', {expression: coordJs, returnByValue: true}, sessionId);
      const {x, y} = JSON.parse(coordRes.result.value);
      console.log('dispatching click at', x, y);
      await cmd('Input.dispatchMouseEvent', {type:'mousePressed', x, y, button:'left', clickCount:1}, sessionId);
      await cmd('Input.dispatchMouseEvent', {type:'mouseReleased', x, y, button:'left', clickCount:1}, sessionId);
      console.log('DONE');
      ws.close();
    });
  });
});

