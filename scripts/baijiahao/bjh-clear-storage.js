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

      // 1. 清除 localStorage + sessionStorage
      await cmd('Runtime.evaluate', {
        expression: `(function(){
          try { localStorage.clear(); } catch(e) {}
          try { sessionStorage.clear(); } catch(e) {}
          return 'storage cleared';
        })()`,
        returnByValue: true
      }, sessionId);

      // 2. 导航到 about:blank → 等待 → 再导航回 bjh
      await cmd('Page.navigate', {url: 'about:blank'}, sessionId);
      await new Promise(r => setTimeout(r, 3000));
      await cmd('Page.navigate', {url: 'https://baijiahao.baidu.com/builder/rc/edit?type=news'}, sessionId);

      // 3. 等待页面加载
      await new Promise(r => setTimeout(r, 10000));

      // 4. 验证标题状态
      const ver = await cmd('Runtime.evaluate', {
        expression: `(function(){
          var t = document.querySelector('[data-lexical-editor]');
          return t ? t.innerText : 'no title';
        })()`,
        returnByValue: true
      }, sessionId);
      console.log('Title after reload:', ver.result.value);

      // 5. 写标题
      await cmd('Runtime.evaluate', {
        expression: `(function(){
          var t = document.querySelector('[data-lexical-editor]');
          t.focus();
          var sel = window.getSelection();
          sel.selectAllChildren(t);
          sel.collapseToStart();
          return 'ready';
        })()`,
        returnByValue: true
      }, sessionId);
      await cmd('Input.insertText', {text: '推拉门卡顿别硬推！老师傅教你3步保养，多用5年'}, sessionId);

      // 6. 写完再验证
      const ver2 = await cmd('Runtime.evaluate', {
        expression: `document.querySelector('[data-lexical-editor]').innerText`,
        returnByValue: true
      }, sessionId);
      console.log('Final title:', ver2.result.value);

      ws.close();
    });
  });
});
