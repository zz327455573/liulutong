const WebSocket = require('ws');
const http = require('http');

http.get('http://127.0.0.1:9222/json', res => {
  let d = ''; res.on('data', c => d += c);
  res.on('end', () => {
    const tabs = JSON.parse(d);
    const page = tabs.find(t => t.url.includes('baijiahao'));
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

      await new Promise(r => setTimeout(r, 8000));

      // 1. Написать заголовок
      await cmd('Runtime.evaluate', {
        expression: `(function(){
          var t = document.querySelector('[data-lexical-editor]');
          if (!t) return 'no title';
          t.focus();
          var sel = window.getSelection();
          sel.selectAllChildren(t);
          sel.collapseToStart();
          return 'ready';
        })()`,
        returnByValue: true
      }, sessionId);
      await cmd('Input.insertText', {text: 'Проверка: тест заголовка'}, sessionId);
      console.log('Title written');

      // 2. Написать текст в iframe
      const fullBody = `Тестовый текст для проверки. Замена текста.`;

      await cmd('Runtime.evaluate', {
        expression: `(function(){
          var iframe = document.querySelector('iframe[src*="javascript:void"]');
          if (!iframe) return 'no iframe';
          var doc = iframe.contentDocument || iframe.contentWindow.document;
          var body = doc.querySelector('.view.news-editor-pc') || doc.body;
          body.innerText = ${JSON.stringify(fullBody)};
          body.dispatchEvent(new Event('input', {bubbles: true}));
          return 'body written: ' + body.innerText.length;
        })()`,
        returnByValue: true
      }, sessionId);
      console.log('Body written');

      // 3. Скриншот для визуальной проверки
      const screenshot = await cmd('Page.captureScreenshot', {format: 'png'}, sessionId);
      require('fs').writeFileSync('C:/Users/Administrator/Desktop/bjh-test.png', Buffer.from(screenshot.result.data, 'base64'));
      console.log('Screenshot saved');

      ws.close();
    });
  });
});
