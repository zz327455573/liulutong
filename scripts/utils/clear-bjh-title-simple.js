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

      // 检查内容长度并持续清空，直到为�?      for (let i = 0; i < 10; i++) {
        // 验证当前标题内容长度
        const check = await cmd('Runtime.evaluate', {
          expression: `document.querySelector('[data-lexical-editor]').innerText.length`,
          returnByValue: true
        }, sessionId);

        const len = check.result.value;
        console.log(`Round ${i}: title length = ${len}`);

        if (len === 0) {
          console.log('Title cleared!');
          break;
        }

        // 清空：先多次 selectAll + delete
        for (let j = 0; j < 3; j++) {
          await cmd('Runtime.evaluate', {
            expression: `(function(){
              var t = document.querySelector('[data-lexical-editor]');
              t.focus();
              var s = window.getSelection();
              s.selectAllChildren(t);
              document.execCommand('delete');
              return t.innerText.length;
            })()`,
            returnByValue: true
          }, sessionId);
        }
      }

      // 写入新标�?      await cmd('Runtime.evaluate', {
        expression: `(function(){
          var t = document.querySelector('[data-lexical-editor]');
          t.focus();
          var s = window.getSelection();
          s.selectAllChildren(t);
          s.collapseToStart();
          return 'ready';
        })()`,
        returnByValue: true
      }, sessionId);

      await cmd('Input.insertText', {text: '推拉门卡顿别硬推！老师傅教�?步保养，多用5�?}, sessionId);

      // 验证最终标�?      const ver = await cmd('Runtime.evaluate', {
        expression: `document.querySelector('[data-lexical-editor]').innerText`,
        returnByValue: true
      }, sessionId);

      console.log('Final title:', ver.result.value);
      ws.close();
    });
  });
});

