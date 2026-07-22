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

      // 聚焦标题框
      await cmd('Runtime.evaluate', {
        expression: `(function(){
          document.querySelector('[data-lexical-editor]').focus();
          return 'focused';
        })()`,
        returnByValue: true
      }, sessionId);

      // 检查+模拟 Ctrl+A → Backspace（重复多次直到清空）
      for (let round = 0; round < 10; round++) {
        const check = await cmd('Runtime.evaluate', {
          expression: `document.querySelector('[data-lexical-editor]').innerText.length`,
          returnByValue: true
        }, sessionId);

        const len = check.result.value;
        console.log(`Round ${round}: len=${len}`);
        if (len === 0) break;

        // Ctrl+A（全选）
        await cmd('Input.dispatchKeyEvent', {
          type: 'keyDown',
          key: 'a',
          code: 'KeyA',
          modifiers: 2  // Ctrl
        }, sessionId);
        await cmd('Input.dispatchKeyEvent', {
          type: 'keyUp',
          key: 'a',
          code: 'KeyA',
          modifiers: 2
        }, sessionId);

        await new Promise(r => setTimeout(r, 200));

        // Backspace（删除）
        await cmd('Input.dispatchKeyEvent', {
          type: 'keyDown',
          key: 'Backspace',
          code: 'Backspace'
        }, sessionId);
        await cmd('Input.dispatchKeyEvent', {
          type: 'keyUp',
          key: 'Backspace',
          code: 'Backspace'
        }, sessionId);

        await new Promise(r => setTimeout(r, 300));
      }

      // 写入新标题
      await cmd('Input.insertText', {text: '推拉门卡顿别硬推！老师傅教你3步保养，多用5年'}, sessionId);

      const ver = await cmd('Runtime.evaluate', {
        expression: `document.querySelector('[data-lexical-editor]').innerText`,
        returnByValue: true
      }, sessionId);

      console.log('Final:', ver.result.value);
      ws.close();
    });
  });
});
