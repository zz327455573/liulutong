const WebSocket = require('ws');
const http = require('http');

http.get('http://127.0.0.1:9222/json', res => {
  let d = ''; res.on('data', c => d += c);
  res.on('end', () => {
    const tabs = JSON.parse(d);
    const page = tabs.find(t => t.id === '66D8F9869595BB1FC8098E29B07F8F54');
    if (!page) { console.log('tab not found'); process.exit(1); }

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

      const loc = await cmd('Runtime.evaluate', {expression: 'location.href', returnByValue: true}, sessionId);
      console.log('URL:', loc.result.value);

      // 1. 标题：先清空再写
      await cmd('Runtime.evaluate', {
        expression: `(function(){
          var t = document.querySelector('[data-lexical-editor]');
          if (!t) return 'no title';
          t.focus();
          document.execCommand('selectAll');
          document.execCommand('delete');
          return 'ok';
        })()`,
        returnByValue: true
      }, sessionId);
      await cmd('Input.insertText', {text: '推拉门卡顿别硬推！老师傅教�?步保养，多用5�?}, sessionId);

      // 2. 正文：完整版
      const fullBody = `前几天竹山城南一品花园的李姐跟我抱怨：家中卫生间推拉门推拉越来越卡，她老公用力一推，门轮直接变形了�?
我上门一看，轨道里积满了灰尘毛絮，滑轮黄油干涩。重新清理轨道上好滑轮，推拉恢复顺畅，收�?0块上门费。其实这种小问题自己在家就能搞，别等坏了再找人�?
【保养第一步：清理轨道（每月一次）�?用一根筷子裹上纸巾，伸到推拉门轨道槽里来回擦。轨道积灰是推不动的主因，别用湿抹布，残留水汽会生锈�?
【保养第二步：给滑轮上润滑（每季度一次）�?买瓶几块钱的缝纫机油或者黄油，抹在滑轮轴承上。注意：不要用食用油！会黏灰尘加速磨损�?
【保养第三步：检查密封条（每年一次）�?密封条老化会导致水汽进入门框，门框发胀更推不动。发现发硬开裂，网上买对应尺寸自己换就行，十来块钱搞不定找我�?
最后说句大实话：很多人推拉门坏了直接换，大多数情况是轨道问题，根本不用换门。动手保养下，多用好几年没问题�?
#门窗保养 #推拉�?#竹山装修`;

      await cmd('Runtime.evaluate', {
        expression: `(function(){
          var iframe = document.querySelector('iframe[src*="javascript:void"]');
          if (!iframe) return 'no iframe';
          var doc = iframe.contentDocument || iframe.contentWindow.document;
          var body = doc.querySelector('.view.news-editor-pc') || doc.body;
          body.focus();
          document.execCommand('selectAll');
          document.execCommand('delete');
          body.innerText = ${JSON.stringify(fullBody)};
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

      console.log('Verify:', ver.result.value);

      // 3. 点击发布
      await cmd('Runtime.evaluate', {
        expression: `(function(){
          var btns = document.querySelectorAll('button');
          var target = Array.from(btns).find(b => b.textContent.trim() === '发布' && b.offsetWidth > 0 && b.offsetHeight > 0);
          if (!target) return 'no btn';
          target.click();
          return 'clicked';
        })()`,
        returnByValue: true
      }, sessionId);

      await new Promise(r => setTimeout(r, 5000));

      const fin = await cmd('Runtime.evaluate', {
        expression: `JSON.stringify({url: location.href, title: document.title})`,
        returnByValue: true
      }, sessionId);

      console.log('Final:', fin.result.value);
      ws.close();
    });
  });
});

