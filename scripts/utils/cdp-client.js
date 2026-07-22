#!/usr/bin/env node
/*
 * cdp-client.js v2 — 严格按 Harris (Hermes) 的 Chrome CDP 操作标准流程重写
 * 参考记忆：hermes-harris-chrome-sop.md
 *
 * Usage:
 *   node cdp-client.js start                         全杀 → 启动 .lnk → 等待 CDP
 *   node cdp-client.js tabs                          列出所有 page 标签
 *   node cdp-client.js tab [name]                    按名称/URL 激活（不设则取第一个）
 *   node cdp-client.js nav <平台名> [等待秒数=8]      智能导航到 6 大平台书签之一
 *   node cdp-client.js snapshot [compact]            Accessibility Tree 快照
 *   node cdp-client.js text [max=8000]               纯文本
 *   node cdp-client.js title                         页面标题+URL (JSON.stringify)
 *   node cdp-client.js eval <js>                     Runtime.evaluate (值自动 JSON.stringify)
 *   node cdp-client.js click <ref>                   按 @ref 点击
 *   node cdp-client.js fill <ref <value>              按 @ref 填字段
 *   node cdp-client.js scroll <up|down> [px=600]     页面滚动
 *   node cdp-client.js screenshot [out.png]          截图 (png)
 *
 * 6 大平台名：
 *   toutiao | baijiahao | zhihu | mp-wechat | xiaohongshu | douyin
 *
 * 关键配置：
 *   - max_size=10MB (百家号 HTML > 1MB)
 *   - no_proxy=127.0.0.1,localhost (绕过系统代理)
 *   - 导航后等 5-8 秒 (SPA 渲染)
 *   - eval 自动 JSON.stringify 返回值
 */

const { execSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path =require('path');
const WebSocket = require('ws');

// ===== 常量 =====
const CDP_URL = 'http://127.0.0.1:9222';
const CHROME_LNK = 'C:\\Users\\Administrator\\Desktop\\智能体专用浏览器.lnk';
const CHROME_USER_DATA = 'C:\\Harris_Chrome_Profile';
const CDP_MAX_SIZE = 10 * 1024 * 1024;  // 百家号 > 1MB
const SPA_WAIT_MS = 8000;               // SPA 渲染等待

const PLATFORMS = {
  toutiao:    'https://mp.toutiao.com/profile_v4/index',
  baijiahao:  'https://baijiahao.baidu.com/builder/rc/home',
  zhihu:      'https://zhihu.com/org/zhu-shan-wen-da-men-chuang/posts',
  'mp-wechat':'https://mp.weixin.qq.com',
  xiaohongshu:'https://creator.xiaohongshu.com/publish/publish',
  douyin:     'https://creator.douyin.com/creator-micro/home',
};

// ===== 日志 =====
function logErr(...a) { process.stderr.write('[cdp:error] ' + a.join(' ') + '\n'); }
function logInfo(...a) { process.stdout.write('[cdp:info] ' + a.join(' ') + '\n'); }

// ===== 网络请求（绕过系统代理）=====
async function getJSON(p) {
  const url = `${CDP_URL}${p}`;
  // Node 18+ fetch 默认不走系统代理，但保险起见，先清掉 process.env 里的代理变量
  const saved = {};
  for (const k of ['http_proxy','https_proxy','HTTP_PROXY','HTTPS_PROXY']) {
    if (process.env[k]) { saved[k] = process.env[k]; delete process.env[k]; }
  }
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${p}`);
    return await res.json();
  } finally {
    Object.assign(process.env, saved);
  }
}

// ===== CDP 客户端 =====
class CDP {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.id = 0;
    this.pending = new Map();
    this.handlers = new Map();
  }
  async connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.wsUrl, {
        max_size: CDP_MAX_SIZE,           // 关键：百家号 > 1MB 必加
        perMessageDeflate: false,
      });
      this.ws.on('open', resolve);
      this.ws.on('error', reject);
      this.ws.on('message', (d) => this._onMessage(d.toString()));
    });
  }
  _onMessage(raw) {
    let msg; try { msg = JSON.parse(raw); } catch { return; }
    if (msg.id !== undefined && this.pending.has(msg.id)) {
      const { resolve, reject, timer } = this.pending.get(msg.id);
      this.pending.delete(msg.id); clearTimeout(timer);
      if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
      else resolve(msg.result);
    } else if (msg.method) {
      const hs = this.handlers.get(msg.method) || [];
      for (const h of hs) h(msg.params);
    }
  }
  on(method, handler) {
    if (!this.handlers.has(method)) this.handlers.set(method, []);
    this.handlers.get(method).push(handler);
  }
  async send(method, params = {}, sessionId) {
    const id = ++this.id;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pending.has(id)) { this.pending.delete(id); reject(new Error(`timeout: ${method}`)); }
      }, 30000);
      this.pending.set(id, { resolve, reject, timer });
      this.ws.send(JSON.stringify(payload));
    });
  }
  close() { try { this.ws && this.ws.close(); } catch {} }
}

// ===== 工具函数 =====
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

// 全杀 Chrome + 启动 .lnk
async function doStart() {
  // 1. 全杀
  logInfo('Killing all chrome.exe...');
  try {
    execSync('taskkill /F /IM chrome.exe /T', { stdio: 'ignore' });
  } catch {}
  // 等 3 秒确认
  await sleep(3000);
  // 2. 查是否还有残留
  let left = '';
  try { left = execSync('tasklist | findstr /i "chrome.exe"', { encoding: 'utf8' }); } catch {}
  if (left.trim()) { logErr('Warning: chrome still running:', left.split('\n')[0]); }

  // 3. 启动 .lnk
  logInfo('Starting Chrome via', path.basename(CHROME_LNK));
  execSync(`cmd /c start "" "${CHROME_LNK}"`, { stdio: 'inherit' });

  // 4. 等 CDP
  for (let i = 0; i < 10; i++) {
    await sleep(1000);
    try {
      const v = await getJSON('/json/version');
      if (v.webSocketDebuggerUrl) {
        logInfo('CDP connected:', v.Browser);
        return v;
      }
    } catch {}
  }
  throw new Error('CDP not responding after 10s');
}

// 反检测注入（必须在第一次导航前）
async function injectAntiDetection(cdp, sid) {
  try {
    await cdp.send('Runtime.evaluate', {
      expression: `Object.defineProperty(navigator, 'webdriver', {get: () => undefined}); 'ok'`,
      returnByValue: true,
    }, sid);
  } catch (e) { logErr('Anti-detect inject failed:', e.message); }
}

// 导航 + 等 SPA 渲染
async function smartNavigate(cdp, sid, url, waitMs = SPA_WAIT_MS) {
  if (!/^https?:/i.test(url)) url = 'https://' + url;
  await cdp.send('Page.navigate', { url }, sid);
  logInfo(`Navigated: ${url}, waiting ${waitMs}ms for SPA...`);
  await sleep(waitMs);
}

// 取第一个 page 标签
async function pickPageTarget() {
  const tabs = await getJSON('/json');
  const pages = tabs.filter(t => t.type === 'page');
  if (!pages.length) throw new Error('No page tabs');
  return pages[0];
}

// Attach to target
async function attachTo(cdp, targetId) {
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  return sessionId;
}

// 启用必备 domains
async function enableDomains(cdp, sid) {
  await cdp.send('Page.enable', {}, sid).catch(() => {});
  await cdp.send('Runtime.enable', {}, sid).catch(() => {});
  await cdp.send('DOM.enable', {}, sid).catch(() => {});
  await cdp.send('Accessibility.enable', {}, sid).catch(() => {});
}

// ===== 命令实现 =====
async function cmdStart() {
  await doStart();
}

async function cmdTabs() {
  const tabs = await getJSON('/json');
  for (const t of tabs) {
    if (t.type !== 'page') continue;
    console.log(`${t.id}\t${t.title && t.title.slice(0, 60)}\t${t.url}`);
  }
}

async function cmdTab(name) {
  const tabs = await getJSON('/json');
  const pages = tabs.filter(t => t.type === 'page');
  if (!pages.length) throw new Error('No page tabs');
  let target = null;
  if (name) {
    target = pages.find(t => (t.url || '').toLowerCase().includes(name.toLowerCase()))
         || pages.find(t => (t.title || '').toLowerCase().includes(name.toLowerCase()));
    if (!target) {
      logErr(`No tab matching "${name}". Available tabs:`);
      pages.forEach(t => logErr(`  ${t.id}  ${t.title}  ${t.url}`));
      process.exit(1);
    }
  } else {
    target = pages[0];
  }
  const ver = await getJSON('/json/version');
  const cdp = new CDP(ver.webSocketDebuggerUrl);
  await cdp.connect();
  await cdp.send('Target.activateTarget', { targetId: target.id });
  logInfo(`Activated: ${target.title} (${target.url})`);
  cdp.close();
}

async function cmdNav(platform, waitMs = SPA_WAIT_MS) {
  const url = PLATFORMS[platform];
  if (!url) { logErr('Unknown platform:', platform, '\nValid:', Object.keys(PLATFORMS).join(' | ')); process.exit(1); }
  const ver = await getJSON('/json/version');
  const cdp = new CDP(ver.webSocketDebuggerUrl);
  await cdp.connect();
  const target = await pickPageTarget();
  const sid = await attachTo(cdp, target.id);
  await enableDomains(cdp, sid);
  await injectAntiDetection(cdp, sid);
  await smartNavigate(cdp, sid, url, parseInt(waitMs, 10));
  cdp.close();
  logInfo('Ready. Run: snapshot | text | title | click | fill ...');
}

async function cmdSnapshot(compact) {
  const ver = await getJSON('/json/version');
  const cdp = new CDP(ver.webSocketDebuggerUrl);
  await cdp.connect();
  const target = await pickPageTarget();
  const sid = await attachTo(cdp, target.id);
  await enableDomains(cdp, sid);

  // 拿 AX tree
  const { root } = await cdp.send('Accessibility.getFullAXTree', {}, sid);
  const byId = new Map();
  for (const n of root.nodes) byId.set(n.nodeId, n);
  const lines = []; let counter = 0;
  function walk(node, depth) {
    counter++;
    const role = (node.role && (node.role.value || node.role.toString())) || '?';
    let label = '';
    const name = node.name && node.name.value;
    if (name) label += `"${name}"`;
    for (const p of node.properties || []) {
      if (p.value && p.value.value !== undefined && p.name !== 'name') {
        const v = typeof p.value.value === 'string' ? p.value.value : JSON.stringify(p.value.value);
        if (v && v.length < 100) label += ` ${p.name}=${JSON.stringify(v)}`;
      }
    }
    const pad = compact ? '' : '  '.repeat(depth);
    lines.push(`${pad}[${counter}] ${role} ${label}`);
    for (const n2 of byId.values()) {
      if (n2.parentId === node.nodeId) walk(n2, depth + 1);
    }
  }
  walk(root, 0);
  cdp.close();
  console.log(lines.join('\n'));
}

async function cmdText(maxChars = 8000) {
  const ver = await getJSON('/json/version');
  const cdp = new CDP(ver.webSocketDebuggerUrl);
  await cdp.connect();
  const target = await pickPageTarget();
  const sid = await attachTo(cdp, target.id);
  await enableDomains(cdp, sid);
  // JSON.stringify 包裹，避免返回 objectId
  const { result } = await cdp.send('Runtime.evaluate', {
    expression: `JSON.stringify({text: document.body ? document.body.innerText.substring(0, ${maxChars}) : '(no body)'})`,
    returnByValue: true,
  }, sid);
  cdp.close();
  try {
    const obj = JSON.parse(result.value);
    console.log(obj.text);
  } catch { console.log(result.value); }
}

async function cmdTitle() {
  const ver = await getJSON('/json/version');
  const cdp = new CDP(ver.webSocketDebuggerUrl);
  await cdp.connect();
  const target = await pickPageTarget();
  const sid = await attachTo(cdp, target.id);
  await enableDomains(cdp, sid);
  const { result } = await cdp.send('Runtime.evaluate', {
    expression: `JSON.stringify({title: document.title, url: location.href})`,
    returnByValue: true,
  }, sid);
  cdp.close();
  console.log(result.value);
}

async function cmdEval(js) {
  const ver = await getJSON('/json/version');
  const cdp = new CDP(ver.webSocketDebuggerUrl);
  await cdp.connect();
  const target = await pickPageTarget();
  const sid = await attachTo(cdp, target.id);
  await enableDomains(cdp, sid);
  // 自动 JSON.stringify 包裹，避免返回 objectId
  const wrapped = js.match(/^\s*\{[\s\S]*\}\s*$/) ? `JSON.stringify(${js})` : js;
  const { result, exceptionDetails } = await cdp.send('Runtime.evaluate', {
    expression: wrapped, returnByValue: true,
  }, sid);
  cdp.close();
  if (exceptionDetails) logErr('JS error:', exceptionDetails.text);
  const out = result.value;
  if (typeof out === 'string') console.log(out);
  else console.log(JSON.stringify(out, null, 2));
}

async function cmdScroll(dir, px = 600) {
  const ver = await getJSON('/json/version');
  const cdp = new CDP(ver.webSocketDebuggerUrl);
  await cdp.connect();
  const target = await pickPageTarget();
  const sid = await attachTo(cdp, target.id);
  await enableDomains(cdp, sid);
  const delta = dir === 'up' ? -parseInt(px, 10) : parseInt(px, 10);
  await cdp.send('Runtime.evaluate', { expression: `window.scrollBy(0, ${delta})`, returnByValue: true }, sid);
  cdp.close();
  logInfo(`Scrolled ${dir} ${px}px`);
}

async function cmdScreenshot(outFile) {
  const ver = await getJSON('/json/version');
  const cdp = new CDP(ver.webSocketDebuggerUrl);
  await cdp.connect();
  const target = await pickPageTarget();
  const sid = await attachTo(cdp, target.id);
  await enableDomains(cdp, sid);
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' }, sid);
  cdp.close();
  const buf = Buffer.from(data, 'base64');
  if (outFile) { fs.writeFileSync(outFile, buf); logInfo(`Saved: ${outFile}`); }
  else process.stdout.write(buf);
}

async function cmdClickFill(cmd, ref, value) {
  const ver = await getJSON('/json/version');
  const cdp = new CDP(ver.webSocketDebuggerUrl);
  await cdp.connect();
  const target = await pickPageTarget();
  const sid = await attachTo(cdp, target.id);
  await enableDomains(cdp, sid);
  let js;
  if (cmd === 'click') {
    js = `(function(){
      const all=[...document.querySelectorAll('*')].filter(el=>{
        const r=el.getBoundingClientRect();
        return r.width>0 && r.height>0;
      });
      const el=all[${ref-1}];
      if(el){el.click();return JSON.stringify({clicked: el.tagName, text: el.textContent.slice(0,40)});}
      return JSON.stringify({error:'ref ${ref} out of range (max '+all.length+')'});
    })()`;
  } else {
    const safeValue = String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    js = `(function(){
      const all=[...document.querySelectorAll('input,textarea,select')];
      const el=all[${ref-1}];
      if(el){
        const proto=el.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype;
        const setter=Object.getOwnPropertyDescriptor(proto,'value').set;
        setter.call(el,'${safeValue}');
        el.dispatchEvent(new Event('input',{bubbles:true}));
        el.dispatchEvent(new Event('change',{bubbles:true}));
        return JSON.stringify({filled: el.tagName, placeholder: el.placeholder || ''});
      }
      return JSON.stringify({error:'ref ${ref} not found'});
    })()`;
  }
  const { result } = await cdp.send('Runtime.evaluate', { expression: js, returnByValue: true }, sid);
  cdp.close();
  console.log(result.value);
}

// ===== main =====
async function main() {
  const [,, cmd, ...rest] = process.argv;
  const noop = async () => {};
  const cmds = {
    start:      cmdStart,
    tabs:       cmdTabs,
    tab:        () => cmdTab(rest[0]),
    nav:        () => cmdNav(rest[0], rest[1] || SPA_WAIT_MS),
    snapshot:   () => cmdSnapshot(rest[0] === 'compact'),
    text:       () => cmdText(parseInt(rest[0], 10) || 8000),
    title:      cmdTitle,
    eval:       () => cmdEval(rest.join(' ')),
    click:      () => cmdClickFill('click', parseInt(rest[0], 10)),
    fill:       () => cmdClickFill('fill', parseInt(rest[0], 10), rest.slice(1).join(' ')),
    scroll:     () => cmdScroll(rest[0] || 'down', rest[1] || 600),
    screenshot: () => cmdScreenshot(rest[0]),
  };
  const fn = cmds[cmd];
  if (!fn) {
    console.error('Usage:');
    for (const k of Object.keys(cmds)) console.error('  node cdp-client.js', k);
    process.exit(1);
  }
  try { await fn(); }
  catch (e) { logErr('Error:', e.message); process.exit(1); }
}
main();
