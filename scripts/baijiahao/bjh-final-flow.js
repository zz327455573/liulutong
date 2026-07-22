const WebSocket = require('ws');
const http = require('http');

const TARGET_ID = 'D21E2251F335A9896E0947EDF9F2E96C';

http.get('http://127.0.0.1:9222/json', res => {
  let d = ''; res.on('data', c => d += c);
  res.on('end', () => {
    const tabs = JSON.parse(d);
    const page = tabs.find(t => t.id === TARGET_ID);
    if (!page) { console.log('target not found, trying first baijiahao tab');
      const bjh = tabs.find(t => t.type === 'page' && t.url.includes('baijiahao'));
      if (!bjh) { console.log('no baijiahao tab at all'); process.exit(1); }
      console.log('Using existing bjh tab:', bjh.id);
    }
    const targetPage = page || tabs.find(t => t.type === 'page' && t.url.includes('baijiahao'));

    const ws = new WebSocket(targetPage.webSocketDebuggerUrl, {max_size:10*1024*1024});
    ws.on('open', async () => {
      let mid = 1;
      const cmd = (m, p={}) => new Promise(r => {
        const id = mid++;
        const h = raw => { const msg = JSON.parse(raw); if (msg.id === id) { ws.off('message', h); r(msg.result); } };
        ws.on('message', h);
        ws.send(JSON.stringify({id, method:m, params:p}));
      });

      const {sessionId} = await cmd('Target.attachToTarget', {targetId: targetPage.id, flatten: true});

      // 确认 URL
      const loc = await cmd('Runtime.evaluate', {expression: 'location.href', returnByValue: true}, sessionId);
      console.log('URL:', loc.result.value);

      // 1. 写标题
      await cmd('Runtime.evaluate', {
        expression: `(function(){
          var t = document.querySelector('[data-lexical-editor]');
          if (!t) return 'no title el';
          t.focus();
          var s = window.getSelection();
          s.selectAllChildren(t);
          s.collapseToStart();
          return 'ready';
        })()`,
        returnByValue: true
      }, sessionId);
      await cmd('Input.insertText', {text: '推拉门卡顿别硬推！老师傅教你3步保养，多用5年'}, sessionId);

      // 2. 写正文
      const fullBody = `前几天竹山城南一品花园的李姐跟我抱怨：家中卫生间推拉门推拉越来越卡，她老公用力一推，门轮直接变形了。

我上门一看，轨道里积满了灰尘毛絮，滑轮黄油干涩。重新清理轨道上好滑轮，推拉恢复顺畅，收了80块上门费。其实这种小问题自己在家就能搞，别等坏了再找人。

【保养第一步：清理轨道（每月一次）】
用一根筷子裹上纸巾，伸到推拉门轨道槽里来回擦。轨道积灰是推不动的主因，别用湿抹布，残留水汽会生锈。

【保养第二步：给滑轮上润滑（每季度一次）】
买瓶几块钱的缝纫机油或者黄油，抹在滑轮轴承上。注意：不要用食用油！会黏灰尘加速磨损。

【保养第三步：检查密封条（每年一次）】
密封条老化会导致水汽进入门框，门框发胀更推不动。发现发硬开裂，网上买对应尺寸自己换就行，十来块钱搞不定找我。

最后说句大实话：很多人推拉门坏了直接换，大多数情况是轨道问题，根本不用换门。动手保养下，多用好几年没问题。

#门窗保养 #推拉门 #竹山装修`;

      const escaped = JSON.stringify(fullBody);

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
          var t = document.querySelector('[data-lexical-editor]').innerText;
          var iframe = document.querySelector('iframe[src*="javascript:void"]');
          var doc = iframe.contentDocument || iframe.contentWindow.document;
          var b = doc.querySelector('.view.news-editor-pc') || doc.body;
          return JSON.stringify({title: t, body_len: b.innerText.length});
        })()`,
        returnByValue: true
      }, sessionId);

      console.log('DOM verify:', ver.result.value);

      // 3. 点击发布
      await cmd('Runtime.evaluate', {
        expression: `(function(){
          var btns = document.querySelectorAll('button');
          var target = Array.from(btns).find(b => b.textContent.trim() === '发布' && b.offsetWidth > 0 && b.offsetHeight > 0);
          if (!target) return 'no 发布 btn';
          target.click();
          return 'clicked';
        })()`,
        returnByValue: true
      }, sessionId);

      // 4. 等 5 秒
      await new Promise(r => setTimeout(r, 5000));

      // 5. 检查发布结果
      const finalResult = await cmd('Runtime.evaluate', {
        expression: `(function(){
          return JSON.stringify({
            url: location.href,
            dialogs: Array.from(document.querySelectorAll('[class*=modal],[class*=dialog],[class*=toast]')).filter(m => m.offsetWidth > 0 && m.textContent.trim().length > 3).slice(0,3).map(m => m.textContent.trim().slice(0,60))
          });
        })()`,
        returnByValue: true
      }, sessionId);

      console.log('Final:', finalResult.result.value);
      ws.close();
    });
  });
});
