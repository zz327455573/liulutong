const WebSocket = require('ws');
const http = require('http');

http.get('http://127.0.0.1:9222/json', res => {
  let d = ''; res.on('data', c => d += c);
  res.on('end', () => {
    const tabs = JSON.parse(d);
    const page = tabs.find(t => t.type === 'page' && t.url.includes('baijiahao'));
    if (!page) { console.log('no tab'); process.exit(1); }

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

      // 清除标题：反�?selectAll + delete�?次）
      for (let i = 0; i < 5; i++) {
        await cmd('Runtime.evaluate', {
          expression: `(function(){
            var t = document.querySelector('[data-lexical-editor]');
            if (!t) return 'no title';
            t.focus();
            var sel = window.getSelection();
            sel.selectAllChildren(t);
            document.execCommand('delete');
            return 'cleared ' + t.innerText.length;
          })()`,
          returnByValue: true
        }, sessionId);
      }

      // 写新标题
      await cmd('Input.insertText', {text: '推拉门卡顿别硬推！老师傅教�?步保养，多用5�?}, sessionId);

      // 验证
      for (let i = 0; i < 3; i++) {
        const ver = await cmd('Runtime.evaluate', {
          expression: `document.querySelector('[data-lexical-editor]').innerText`,
          returnByValue: true
        }, sessionId);
        console.log(`Check ${i}:`, ver.result.value);
      }

      ws.close();
    });
  });
});

