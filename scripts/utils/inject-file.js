const WebSocket = require('ws');
const http = require('http');

const IMG_PATH = 'C:/Users/Administrator/Desktop/照片资料/门店门头.png';

http.get('http://127.0.0.1:9222/json', res => {
  let d = ''; res.on('data', c => d += c);
  res.on('end', () => {
    const tabs = JSON.parse(d);
    const page = tabs.find(t => t.type === 'page');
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
      console.log('sessionId:', sessionId);

      await cmd('DOM.enable', {}, sessionId);
      const doc = await cmd('DOM.getDocument', {depth: 5}, sessionId);
      const rootId = doc.root.nodeId;
      const queryResult = await cmd('DOM.querySelector', {nodeId: rootId, selector: 'input[type=file]'}, sessionId);

      if (queryResult && queryResult.nodeId) {
        const nodeId = queryResult.nodeId;
        console.log('Found file input nodeId:', nodeId);
        const setResult = await cmd('DOM.setFileInputFiles', {
          files: [IMG_PATH],
          nodeId: nodeId
        }, sessionId);
        console.log('Result:', JSON.stringify(setResult));
      } else {
        console.log('No file input found');
      }

      ws.close();
    });
  });
});
