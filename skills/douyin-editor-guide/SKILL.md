---
name: douyin-editor-guide
description: 抖音创作者平台图文/文章发布 — 决策辅助版 v3.1。✅ 2026-07-19 实测端到端跑通（图文模式：DragEvent→onDrop→发布成功）。
version: 3.1.0
author: Claude Code (2026-07-19 重构 — 基于实测)
platforms: [windows]
tags: [douyin, editor, publish, cdp, tiptap, semi-design, image-upload]
---

# 抖音创作者平台（图文 & 文章模式）操作手册（决策辅助版 v3.1）

> **入口（图文）**：`https://creator.douyin.com/creator-micro/content/post/image`
> **入口（文章）**：`https://creator.douyin.com/creator-micro/content/post/article`
> **账号**：竹山文达门窗（已登录）
> **实测日期**：2026-07-19（图文模式端到端跑通发布成功，两轮验证）

---

## 0. 入口与验证

### 0.1 目标
确认"我确实在抖音创作页，编辑器已就绪"。

### 0.2 验证标准（按顺序，全通过才算 OK）

| 顺序 | 检查项 | 代码 | 不通过时 |
|------|--------|------|---------|
| 1 | URL 含 `creator.douyin.com` | `location.href` | 等 5s 重试 → 刷新 → 全杀重启 |
| 2 | 标题框 DOM 存在 | `document.querySelector('input[placeholder*="作品标题"]') !== null` | 等 5s 重试 → 刷新 |
| 3 | 正文编辑器 DOM 存在 | `document.querySelector('[contenteditable"]') !== null` | 等 5s 重试 → 刷新 |
| 4 | 发布按钮 DOM 存在 | 能找到 `button.primary-cECiOJ` | 等 3s 重试 |

### 0.3 失败处理
- 跳到登录页 → 提示用户处理，不要自己登录
- SPA 没初始化完 → 等 5-8s 重试 1 次 → 刷新页面 → 全杀重启
- 全杀重启：`taskkill /F /IM chrome.exe /T` → 等 3s → 重开 .lnk → 重走

---

## 1. 当前阶段：写标题

### 1.1 验证标准
- DOM：`input[placeholder*="作品标题"].value.length > 0`
- 框架内部状态同步：读回值 = 写入值（Semi Design 是受控组件）
- 上限字符数见平台提示（通常 20-30 字）

### 1.2 方法菜单

| 方法 | 适用场景 | 代码 |
|------|---------|------|
| **A. 原生 value setter**（推荐） | 默认首选，绕过 React 拦截 | 见下方 |
| **B. 直接 focus + .value =** | 如果方法 A 失败 | `title.focus(); title.value = '标题'; title.dispatchEvent(new Event('input', {bubbles:true}))` |

**方法 A 代码**：
```javascript
const inp = document.querySelector('input[placeholder*="作品标题"]');
inp.focus();
const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
setter.call(inp, '标题内容');
inp.dispatchEvent(new Event('input', {bubbles: true}));
inp.dispatchEvent(new Event('change', {bubbles: true}));
// 立即验证
console.log('读回:', inp.value);
```

### 1.3 异常处理
- Semi Design 受控组件 .value 写不进 → 用 `Object.getOwnPropertyDescriptor` 原生 setter
- 标题超长 → 截断 + 提示用户

---

## 2. 当前阶段：写正文

### 2.1 验证标准
- DOM：`[contenteditable]` 元素的 `innerText.length > 0`

### 2.2 方法菜单

| 方法 | 适用场景 | 代码 |
|------|---------|------|
| **A. click + innerText**（推荐） | 抖音 TipTap 没有覆盖问题，直写即可 | 见下方 |
| **B. ClipboardEvent paste** | 如果 A 失败（备用方案） | 见小红书 skill |

**方法 A 代码**：
```javascript
const ed = document.querySelector('[contenteditable]');
ed.focus();
ed.click();
ed.innerText = '正文内容';
ed.dispatchEvent(new Event('input', {bubbles: true}));
// 验证: ed.innerText.length > 0
```

**⚠️ 小红书 vs 抖音差异**：小红书 TipTap 会覆盖 innerText（必须用 paste），抖音 TipTap 不会，直写即可。

### 2.3 异常处理
- 内容叠加（旧+新）→ 先清空再写：`ed.innerText = ''` → 再写入

---

## 3. 当前阶段：上传图片（⚠️ 复杂 — 唯一可靠方案：调 React onDrop）

### 3.1 背景（关键认知）

抖音图文模式**没有标准 `<input type="file"]>`**：
- 整个 DOM 树（包括 shadow DOM、iframe）里都找不到 file input
- 上传通过字节云存储 SDK（`ZTSDK` 全局对象）走 iframe 内部 input
- 真实的 drop target 是 **`.container-IRuUu2`**（手机预览区内的容器），它直接在 React props 上挂载了 `onClick, onDragOver, onDragLeave, onDrop`（深度 0，不嵌套）

**看起来像上传按钮的元素是空壳 UI**：
- `.content-upload-go676U .mycard-ixFFfp` 是"点击上传图片"提示文字，但它的 React props 只有 `className` + `children`，没有 event handlers
- 对它 click / 物理点击 / 注入 input 全部无效

**唯一可靠方案**：找 `.container-IRuUu2` 的 Fiber，直接调它的 `memoizedProps.onDrop(DragEvent)`。

### 3.2 验证标准（这一阶段完成时检查）
- Upload 完成后，手机预览区出现真实 `<img>` 标签：
  ```javascript
  [...document.querySelector('.phone-screen-emLY2d').querySelectorAll('img')]
    .filter(e => !e.src.includes('data:image/svg') && (e.naturalWidth > 50 || e.src.includes('http')))
  ```
- 上述查询返回 N > 0 表示上传成功

### 3.3 完整上传代码

**流程**：
1. 读磁盘图片 → base64
2. 用 `Runtime.evaluate` 在页面上下文中 decode base64 → Uint8Array → `new File([arr], filename, {type:'image/png'})`
3. 拼 `DataTransfer`，dt.items.add(file)
4. 找 `.container-IRuUu2` 的 fiber → `fiber.memoizedProps.onDrop(new DragEvent('drop', {bubbles:true, cancelable:true, dataTransfer: dt}))`
5. 等待 3-5 秒（CDN 上传）
6. 验证手机预览区出现真实 img

**完整 Node 脚本（CDP 调用）**：
```javascript
// 在 CDP 会话中：
async function uploadImage(cdp, imgAbsolutePath) {
  const fs = require('fs');
  const path = require('path');
  const imgBuf = fs.readFileSync(imgAbsolutePath);
  const imgB64 = imgBuf.toString('base64');

  const r = await cdp.send('Runtime.evaluate', {
    expression: `(async function(){
      var b64 = ${JSON.stringify(imgB64)};
      var bin = atob(b64);
      var arr = new Uint8Array(bin.length);
      for (var i=0;i<bin.length;i++) arr[i] = bin.charCodeAt(i);
      var file = new File([arr], ${JSON.stringify(path.basename(imgAbsolutePath))}, {type:'image/png'});

      var target = document.querySelector('.container-IRuUu2');
      if (!target) return JSON.stringify({err:'NO TARGET'});

      var fiberKey = Object.keys(target).find(k=>k.startsWith('__reactFiber'));
      var fiber = target[fiberKey];

      var cur = fiber;
      for (var i=0;i<15&&cur;i++){
        if (cur.memoizedProps && cur.memoizedProps.onDrop){
          var dt = new DataTransfer();
          dt.items.add(file);
          var ev = new DragEvent('drop', {bubbles:true, cancelable:true, dataTransfer:dt});
          cur.memoizedProps.onDrop(ev);
          return JSON.stringify({called:true, depth:i});
        }
        cur = cur.return;
      }
      return JSON.stringify({err:'no onDrop found'});
    })()`,
    awaitPromise: true,
    returnByValue: true
  });
  return r.result.value;
}
```

### 3.4 异常处理
- `.container-IRuUu2` 找不到 → 页面没初始化完，等 8s 重试
- onDrop 调了但没上传 → 检查 fiber 深度，可能在子节点而非 0 层
- 文件过大 → 先压缩或换小图测试
- 所有方法失败 → 截图 + 报告用户

---

## 4. 当前阶段：发布（⚠️ 调 React onClick）

### 4.1 背景（关键认知）

发布按钮 `button.primary-cECiOJ` 的 React props 上有 `onClick`，但它的 `className` 含 `fixed-`（固定定位底栏）。

webpack 打包后的 onClick 是：
```javascript
function(e){return h&&(0,k.V5)(A,e),h&&x?null:(0,k.V5)(b,e)}
```

**当必填项都满足时**（标题 + 正文 + 图片已上传），`h` 和 `x` 都是 falsy，直接走最后一行 `(0,k.V5)(b,e)` 触发发布。

**按钮 disabled 或不响应** = 必填项不全，补齐再调。

### 4.2 验证标准
- URL 跳到 `/creator-micro/content/manage?enter_from=publish`
- 或出现"发布成功"提示

### 4.3 方法菜单

| 方法 | 适用场景 | 代码 |
|------|---------|------|
| **A. 调 React fiber 的 onClick**（推荐） | webpack 打包后唯一可靠入口 | 见下方 |
| **B. physical click** | 按钮可见且必填项全满足时兜底 | CDP `Input.dispatchMouseEvent` |

**方法 A 代码**：
```javascript
// 在 CDP 会话中
const result = await cdp.send('Runtime.evaluate', {
  expression: `(function(){
    var b = document.querySelector('button.primary-cECiOJ');
    if (!b) return 'NOT FOUND';
    var fiberKey = Object.keys(b).find(k=>k.startsWith('__reactFiber'));
    var fiber = b[fiberKey];

    var cur = fiber;
    for (var i=0;i<15&&cur;i++){
      if (cur.memoizedProps && cur.memoizedProps.onClick){
        var ev = new MouseEvent('click', {bubbles:true, cancelable:true, view:window});
        try {
          cur.memoizedProps.onClick(ev);
          return JSON.stringify({called:true, depth:i});
        } catch(e) {
          return 'ERR: ' + e.message;
        }
      }
      cur = cur.return;
    }
    return 'no onClick found';
  })()`,
  returnByValue: true
});
```

### 4.4 异常处理
- onClick 调了但页面不动 → 必填项没满足（标题/正文/图片缺一），补齐
- 跳到未知页面 → 截图 + 报告用户

---

## 5. 已知踩坑表

| 坑 | 根因 | 修复 | 状态 |
|----|------|------|------|
| Input.dispatchMouseEvent 点发布不触发 | React fiber 不响应”物理点击" | 调 fiber.memoizedProps.onClick | ✅ 核心 |
| innerText 不能写正文（小红书 vs 抖音差异） | 抖音 TipTap 无覆盖问题，直写即可 | 用 innerText 直写 | ✅ 核心 |
| 找不到上传元素 input[type=file] | 字节云存储 SDK 走 iframe，主页面没有 | 调 `.container-IRuUu2` 的 onDrop | ✅ 核心 |
| .content-upload-go676U 是空壳 UI | 旧的 class，React props 只有 className+children | 改用 `.container-IRuUu2` 的 fiber 查 onDrop | ✅ 已修复 |
| 上传区 click/物理点击/注入 file input 全部无效 | 事件被 React 拦截且 SDK 不在主页面 | 唯一出路：fiber.memoizedProps.onDrop | ✅ 已修复 |
| 草稿恢复后标题/正文丢失 | SPA 重新挂载 | 恢复后重写 | ⚠️ 已知 |

---

## 6. 调试速查

1. **URL 对不对**？→ 含 `creator.douyin.com`？
2. **标题框存在吗**？→ `input[placeholder*="作品标题"]`？
3. **正文编辑器存在吗**？→ `[contenteditable]`？
4. **上传目标存在吗**？→ `.container-IRuUu2`？
5. **onDrop 挂在哪**？→ fiber 深度通常 0
6. **发布按钮响吗**？→ fiber.memoizedProps.onClick 可调
7. **必填项满足吗**？→ 标题 + 正文 + 图片

---

## 7. 完整跑通的最简流程

```
开始
  │
  ├─ 0. 导航到 creator.douyin.com/creator-micro/content/post/image
  │   └─ 验证 URL + 标题框 + 正文编辑器 + 发布按钮
  │
  ├─ 1. 写标题
  │   └─ 原生 value setter + input/change event
  │   └─ 验证 inp.value.length > 0
  │
  ├─ 2. 写正文
  │   └─ [contenteditable].innerText = '正文'
  │   └─ 验证 ed.innerText.length > 0
  │
  ├─ 3. 上传图片（关键）
  │   └─ 读磁盘图 → base64 → Runtime.evaluate
  │   └─ 找 .container-IRuUu2 的 fiber
  │   └─ 调 fiber.memoizedProps.onDrop(DragEvent)
  │   └─ 等 5s，验证手机预览区出现真实 img
  │
  ├─ 4. 发布（关键）
  │   └─ 找 button.primary-cECiOJ 的 fiber
  │   └─ 调 fiber.memoizedProps.onClick(MouseEvent)
  │   └─ 验证 URL 跳 /content/manage
  │
  └─ 结束（已发布）
```

---

## 8. 与其他平台的关键差异

| 对比项 | 抖音（图文） | 小红书 | 百家号 |
|--------|-------------|--------|--------|
| 编辑器 | TipTap（无覆盖） | TipTap（覆盖，需 paste） | UEditor |
| 标题写入 | 原生 setter | focus+value+input | `__bjh_news_setTitle` |
| 正文写入 | innerText 直写 | **paste** required | `setContent(html)` |
| 图片上传 | React fiber onDrop | N/A（文章模式无图） | browser-use 物理点 |
| 发布按钮 | React fiber onClick | Web Component `_onPublish()` | `.cheetah-btn-primary` |
| 文件 input | **不存在于页面** | N/A | `.cheetah-upload-select` |
