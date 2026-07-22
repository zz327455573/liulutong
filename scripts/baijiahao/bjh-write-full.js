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

      // 用 innerText 直接写全文（不会被截断）
      const bodyText = `前几天竹山城南一品花园的李姐跟我抱怨：家中卫生间推拉门推拉越来越卡。其实推拉门保养很简单：每月清理轨道灰尘每季度给滑轮上润滑油每年检查密封条。动手保养下多用好几年没问题。#门窗保养 #推拉门 #竹山装修`;

      const escaped = JSON.stringify(bodyText);

      await cmd('Runtime.evaluate', {
        expression: `(function(){
          var iframe = document.querySelector('iframe[src*="javascript:void"]');
          if (!iframe) return 'no iframe';
          var doc = iframe.contentDocument || iframe.contentWindow.document;
          var body = doc.querySelector('.view.news-editor-pc') || doc.body;
          body.focus();
          body.innerText = ${escaped};
          body.dispatchEvent(new Event('input', {bubbles: true}));
          return 'set ' + body.innerText.length + ' chars';
        })()`,
        returnByValue: true
      }, sessionId);

      // 验证
      const ver = await cmd('Runtime.evaluate', {
        expression: `(function(){
          var iframe = document.querySelector('iframe[src*="javascript:void"]');
          var doc = iframe.contentDocument || iframe.contentWindow.document;
          var body = doc.querySelector('.view.news-editor-pc') || doc.body;
          return body.innerText;
        })()`,
        returnByValue: true
      }, sessionId);

      console.log('Body result:', ver.result.value);
      ws.close();
    });
  });
});
