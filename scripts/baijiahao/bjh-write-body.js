const WebSocket = require('ws');
const http = require('http');

http.get('http://127.0.0.1:9222/json', res => {
  let d = ''; res.on('data', c => d += c);
  res.on('end', () => {
    const tabs = JSON.parse(d);
    const page = tabs.find(t => t.type === 'page' && t.url.includes('baijiahao'));
    if (!page) { console.log('no baijiahao tab'); process.exit(1); }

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

      if (page.id !== tabs.find(t=>t.type==='page').id) {
        // 需要重新 attach 到正确的 tab
      }

      // 在 iframe 内 focus
      await cmd('Runtime.evaluate', {
        expression: `(function(){
          var iframe = document.querySelector('iframe[src*="javascript:void"]');
          if (!iframe) return 'no iframe';
          try {
            var doc = iframe.contentDocument || iframe.contentWindow.document;
            var body = doc.querySelector('.view.news-editor-pc') || doc.body;
            body.focus();
            body.click();
            return 'focused';
          } catch(e) { return 'err:'+e.message; }
        })()`,
        returnByValue: true
      }, sessionId);

      // 用 CDP Input.insertText 写入正文
      const body = `前几天竹山城南一品花园的李姐跟我抱怨：家中卫生间推拉门推拉越来越卡。

其实推拉门保养很简单：每月清理轨道灰尘每季度给滑轮上润滑油每年检查密封条。

动手保养下多用好几年没问题。

#门窗保养 #推拉门 #竹山装修`;

      await cmd('Input.insertText', {text: body}, sessionId);
      console.log('Body inserted');

      // Verify
      const ver = await cmd('Runtime.evaluate', {
        expression: `(function(){
          var iframe = document.querySelector('iframe[src*="javascript:void"]');
          var doc = iframe.contentDocument || iframe.contentWindow.document;
          var body = doc.querySelector('.view.news-editor-pc') || doc.body;
          return body.innerText.substring(0,60);
        })()`,
        returnByValue: true
      }, sessionId);
      console.log('Verify body:', JSON.stringify(ver.result.value));

      ws.close();
    });
  });
});
