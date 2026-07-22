---
name: xiaohongshu-editor-guide
description: 小红书长文编辑器操作手册 — 决策辅助版 v3.0。TipTap 编辑器 + 一键排版 + 封闭 Shadow DOM 发布按钮。实测端到端跑通。
version: 3.0.0
author: Claude Code (2026-07-19 完整实测端到端跑通：进入→写标题→写正文→排版→发布)
platforms: [windows]
tags: [xiaohongshu, editor, cdp, tiptap, shadow-dom, web-component]
---

# 小红书长文编辑器（文章模式）操作手册（决策辅助版 v3.0）

> **入口**：`https://creator.xiaohongshu.com/publish/publish`
> **注意**：仅覆盖"长文"模式，图文/视频主流模式未探索。
> **实测日期**：2026-07-19（端到端两轮完整发布跑通）。

---

## 0. 入口与验证

### 0.1 目标
确认"我确实在小红书长文编辑器页，编辑器已就绪"。

### 0.2 进入流程（⚠️ 两步，不是一步）

小红书创作页默认显示"视频"模式入口，必须手动切换。

| 步骤 | 操作 | 导航到 |
|------|------|--------|
| 1 | 导航到 `https://creator.xiaohongshu.com/publish/publish` | 默认视频上传页 |
| 2 | 点"写长文" tab（文字匹配，有 4 个元素命中，取第一个可见的 div 点） | 长文导入页 |
| 3 | 点"新的创作" button（`button.d-button`） | 长文编辑器 |

**⚠️ URL 不会变成 `?target=article`** — SPA 路由，最终 URL 可能是 `?from=tab_switch` 或 `?source=&published=true&from=tab_switch`。**不要以 URL 判断成功，要以 DOM 判断。**

### 0.3 验证标准（全通过才算 OK）

| 顺序 | 检查项 | 代码 | 不通过时 |
|------|--------|------|---------|
| 1 | URL 含 `creator.xiaohongshu.com/publish/publish` | `location.href` | 等 5s 重试 → 刷新 → 全杀重启 |
| 2 | 标题框 DOM 存在 | `document.querySelector('textarea.d-text') !== null` | 检查"写长文"页是否点"新的创作" |
| 3 | 正文编辑器 DOM 存在 | `document.querySelector('DIV.ProseMirror') !== null` | 等 3s 重试 → 刷新 |
| 4 | 标题框可写（显示 placeholder "输入标题"，maxLength=64） | `ta.maxLength === 64` | 截图 + 报告用户 |

### 0.4 失败处理
- 跳到登录页 → 提示用户处理，不要自己登录
- SPA 没初始化完 → 等 5s 重试 → 刷新
- 全杀重启：`taskkill /F /IM chrome.exe /T` → 等 3s → 重开 .lnk → 重走

---

## 1. 当前阶段：写标题

### 1.1 验证标准
- DOM：`textarea.d-text.value.length > 0`
- 上限 64 字 `<input>` 会自动截断

### 1.2 方法菜单

| 方法 | 适用场景 | 代码 |
|------|---------|------|
| **A. focus + value + input 事件**（推荐） | 默认首选，`textarea.d-text` 是普通 textarea 不是 React/Vue 受控 | 见下方 |
| **B. CDP Input.insertText** | 如果方法 A 失败 | 通过 CDP 发送命令 |

**方法 A 代码**：
```javascript
const ta = document.querySelector('textarea.d-text');
ta.focus();
ta.value = '标题';
ta.dispatchEvent(new Event('input', {bubbles: true}));
// 验证：ta.value === '标题'
```

### 1.3 异常处理
- 标题 .value 设后验证为空 → 必须 focus first
- 标题超长（> 64 字）→ 被 maxLength 自动截断，提示用户
- 所有方法失败 → 截图 + 报告用户

---

## 2. 当前阶段：写正文（⚠️ 不能用 innerText）

### 2.1 验证标准
- DOM：`DIV.ProseMirror` 的 `innerText.length > 0`
- `is-empty` class 消失表示激活成功
- 字数统计：`div.char-count` 显示"字数：N / 10000"，**N > 0**

### 2.2 方法菜单

| 方法 | 适用场景 | 代码 |
|------|---------|------|
| **A. ClipboardEvent paste (text/html)**（**推荐，唯一可靠方式**） | TipTap 需要内部 transaction，paste 是 TipTap 原生支持的事件 | 见下方 |
| **B. innerText 直写** | ❌ **错误方法！** 写入后立即读 OK，但 1-3 秒后 TipTap 内部状态覆盖回 `\n`，字数变 0 | 不要用 |
| **C. CDP Input.insertText** | 如果 A 失败 | 通过 CDP 命令 |

**方法 A 代码**：
```javascript
const pm = document.querySelector('.ProseMirror');
pm.focus();
pm.click();
const html = '<p>第一段</p><p>第二段</p>';  // HTML 分段
const dt = new DataTransfer();
dt.setData('text/html', html);
const pe = new ClipboardEvent('paste', {
  bubbles: true, cancelable: true, clipboardData: dt
});
pm.dispatchEvent(pe);
// 验证：pm.innerText.length > 0 且 pm.querySelector('.is-empty') === null
// 字数统计 div.char-count 有 ~1 秒延迟，等 2 秒再读字数
```

### 2.3 关键踩坑（历史教训，不是当前命令）

**⚠️ 坑：innerText 直写后字数 = 0**

```javascript
// ❌ 错误写法 — 立即读回 OK，但 1-3 秒后被 TipTap 内部状态覆盖
pm.innerText = '正文';
pm.dispatchEvent(new Event('input', {bubbles:true}));
// 立即验证: pm.innerText.length = 240 ← 看起来成功
// 2秒后:     pm.innerText.length = 0  ← 内部状态覆盖，字数 = 0
```

**修复**：必须用 ClipboardEvent paste(text/html) 触发的 TipTap transaction。写入后等 1-2 秒再读字数统计 DOM。

### 2.4 异常处理
- 字数显示 0（立即读）→ **正常的异步延迟**，等 2-3 秒再读
- 字数持续为 0（5秒后）→ 用了 innerText，换 ClipboardEvent paste 重写
- 所有方法失败 → 截图 + 报告用户
- TipTap 保留 HTML 结构 → 传 `<p>` 分段 HTML，不会丢格式

---

## 3. 当前阶段：一键排版（⚠️ 复杂，2 步走）

### 3.1 Step 1：点"一键排版"

**验证标准**：页面出现"1/2 + 模板网格 + 下一步"模板选择面板

```javascript
// "一键排版"按钮：BUTTON 文字匹配
Array.from(document.querySelectorAll('button'))
  .find(el => el.textContent.trim() === '一键排版' && el.offsetWidth > 0)
  .click();
// 等模板选择面板出现（wait for condition）
```

**模板名称（20 个，供辨识）**：
`优雅几何 | 杂志先锋 | 线条复古 | 文艺清新 | 涂鸦马克 | 轻感明快 | 理性现代 | 手帐书写 | 拼接色块 | 黄昏手稿 | 灵感备忘 | 清晰明朗 | 黑白极简 | 素雅底纹 | 逻辑结构 | 平实叙事 | 简约基础 | 大图纯享 | 札记集尘 | 交叉拓扑`

### 3.2 Step 2：点"下一步" → 进入发布配置

**验证标准**：页面出现"图片编辑 + 智能标题 + 话题 + 内容设置 + 笔记预览 + 封面预览 + 1/2 + 2/2"

```javascript
// "下一步"按钮
Array.from(document.querySelectorAll('button'))
  .find(el => el.textContent.trim() === '下一步' && el.offsetWidth > 0)
  .click();
// 等发布配置页出现
```

**⚠️ SPA 路由**：URL 不变，这是正常的。用 DOM 验证。

### 3.3 异常处理
- "一键排版"找不到 → 检查编辑器内是否已写正文（没正文不显示）
- "下一步"找不到 → 同上逻辑，找 BUTTON 文字匹配

---

## 4. 当前阶段：发布（⚠️ 核心难点：封闭 Shadow DOM）

### 4.1 背景（关键认知）

小红书的发布按钮是 **Web Component `<xhs-publish-btn>`**，使用**封闭的 Shadow DOM (mode: 'closed')** 渲染。DOM 文本搜索找不到它；CSS selector 点击进不去；CDP 物理坐标点击也无效。

**绕过方法**：Web Component 实例上暴露了私有属性 `_sr`（shadow root 引用）、`_onPublish()`、`_onSave()` 回调。直接调 `_onPublish()` 触发发布。

### 4.2 验证标准（这一阶段完成时检查）
- URL 变成含 `published=true`
- 页面跳回创作首页（视频上传页）

### 4.3 方法菜单

| 方法 | 适用场景 | 代码 |
|------|---------|------|
| **A. 调 `_onPublish()` 私有回调**（**推荐**） | Web Component 内部暴露的发布入口 | 见下方 |
| **B. 物理按钮坐标 + CDP 鼠标事件** | 如果 A 失败（但**实测也无效**，shadow DOM 隔离真实鼠标事件） | 不推荐 |

**方法 A 代码**：
```javascript
// 核心：找到 xhs-publish-btn，调 _onPublish()
var btn = document.querySelector('xhs-publish-btn');
btn._onPublish();
// 等待 URL 变化（最多 8 秒）
// 成功：URL 含 published=true
```

### 4.4 如何验证 Web Component 在位

```javascript
// 检查 Web Component 属性
(function(){
  var btn = document.querySelector('xhs-publish-btn');
  if (!btn) return 'WEBCOMPONENT NOT FOUND';
  return JSON.stringify({
    isPublish: btn.getAttribute('is-publish'),
    submitDisabled: btn.getAttribute('submit-disabled'),
    submitText: btn.getAttribute('submit-text'),
    saveText: btn.getAttribute('save-text'),
    hasShadowRoot: !!btn._sr,
    shadowChildren: btn._sr ? btn._sr.children.length : 0
  });
})()
// 期望：{"isPublish":"true","submitDisabled":"false","submitText":"发布","saveText":"暂存离开","hasShadowRoot":true,"shadowChildren":2}
```

**Shadow DOM 内部按钮（供了解，不要直接调）**：
- `BUTTON.ce-btn.white` 文字 "暂存离开"（保存草稿）
- `BUTTON.ce-btn.bg-red` 文字 "发布"（红色发布）
- 两者都被封闭在 Shadow DOM 里，外面 DOM 查询和物理点击均无效

### 4.5 发布成功验证

```javascript
// 1. URL 验证
location.href.includes('published=true')   // true = 成功

// 2. 页面内容验证（跳回创作首页 = 发布成功）
document.body.innerText.includes('上传视频')  // true = 成功
```

### 4.6 异常处理
- `submit-disabled="true"` → 前置条件没满足（标题 / 正文 / 封面不全），补齐再调
- 调了 `_onPublish()` 但 URL 不变 → 等 5 秒，可能服务端延迟；再等 5 秒；截图 + 报告用户
- `xhs-publish-btn` DOM 不存在 → 没进发布配置页，检查 Step 3.2 是否走完

---

## 5. 已知踩坑表（历史参考，不是当前命令）

| 坑 | 根因 | 修复 | 状态 |
|----|------|------|------|
| URL 写成 `?target=article` 进不去 | 小红书没有这个 URL 参数 | 走"写长文" → "新的创作"两步 | ✅ |
| innerTitle 直写后字数变 0 | TipTap 内部状态覆盖外部 DOM | ClipboardEvent paste(text/html) | ✅ **核心** |
| 一键排版按钮找不到 | 没写正文 | 先写正文 | ✅ |
| 发布按钮 DOM 文本搜不到 | 按钮在封闭 Shadow DOM 里 | 调 `xhs-publish-btn._onPublish()` | ✅ **核心** |
| CDP 物理坐标点发布也无效 | Shadow DOM 隔离真实鼠标事件 | 同上，API 调用绕过 | ✅ |
| 字数统计立即读 = 0 | 字数统计 DOM 有 ~1 秒延迟 | 等 2-3 秒再读 | ✅ |
| 验证用 URL | SPA 路由 URL 不变 | 用 DOM 状态 + 字数 + 按钮属性验证 | ✅ |

---

## 6. 调试速查（出 Bug 时的排查顺序）

1. **URL 对不对**？→ 含 `creator.xiaohongshu.com/publish/publish`？
2. **标题框 DOM 存在吗**？→ `textarea.d-text`？
3. **正文编辑器 DOM 存在吗**？→ `DIV.ProseMirror`？
4. **标题读回 = 写入值吗**？→ 验证写入成功
5. **字数 > 0 吗**？→ 等 2-3 秒再读 `div.char-count`
6. **is-empty class 消失了吗**？→ TipTap 是否真的激活
7. **一键排版弹模板了吗**？→ 点 BUTTON 文字"一键排版"
8. **下一步能点吗**？→ 不要找 div，找 button
9. **xhs-publish-btn 存在吗**？→ `!!document.querySelector('xhs-publish-btn')`
10. **submit-disabled = false 吗**？→ 才能调 `_onPublish()`
11. **调了后 URL 含 published=true 吗**？→ 成功标志

---

## 7. 完整跑通的最简流程（Agent 参考）

```
开始
  │
  ├─ 0. 导航到小红书创作页
  │   └─ URL: creator.xiaohongshu.com/publish/publish
  │
  ├─ 0a. 点"写长文" tab (4 个元素命中，取第一个可见 div)
  │
  ├─ 0b. 点"新的创作" button (button.d-button)
  │
  ├─ 0c. 验证：textarea.d-text + DIV.ProseMirror 都存在
  │
  ├─ 1. 写标题
  │   └─ ta.focus(); ta.value='标题'; dispatchEvent('input')
  │   └─ 验证: ta.value === '标题'
  │
  ├─ 2. 写正文（ClipboardEvent paste）
  │   └─ pm.focus(); pm.click(); 构造 ClipboardEvent text/html
  │   └─ 验证: pm.innerText.length > 0, is-empty 消失
  │   └─ 等 2 秒 → 字数 > 0
  │
  ├─ 3a. 点一键排版（BUTTON）
  │   └─ 等模板选择面板出现
  │
  ├─ 3b. 点下一步（BUTTON）
  │   └─ 等发布配置页出现
  │
  ├─ 4. 发布
  │   └─ btn._onPublish()
  │   └─ 等 URL 含 published=true
  │
  └─ 结束（URL 含 published=true = 成功）
```

---

## 8. 与其他平台的关键差异

| 对比项 | 小红书 | 头条号 | 百家号 |
|--------|--------|--------|--------|
| 编辑器架构 | TipTap (ProseMirror)，Vue.js | contenteditable + React | UEditor |
| 标题写入 | textarea focus+value+input | React native setter | `__bjh_news_setTitle` API |
| 正文写入 | ClipboardEvent paste(text/html) | innerText 直写 ✅ | setContent(html) API |
| 验证手段 | DOM innerText + char-count DOM | innerText | getContentTxt() |
| **发布按钮** | **封闭 Shadow DOM Web Component** | BUTTON 文字"确认发布" | `.cheetah-btn-primary` |
| **发布方式** | **`btn._onPublish()` 私有回调** | click 按钮 | click 按钮 |
| 发布流程 | 一键排版 → 下一步 → _onPublish | 预览+确认 两步 | 直接点发布 + 弹窗 |
| 封面 | 自动从正文模板生成 | 可选 | 必填 |

---

## 9. ⚠️ 与总纲矛盾时的优先顺序

| 总纲说 | 小红书实测 |
|--------|----------|
| "按角色+文本找元素" | 发布按钮**没有可见文本暴露**在 DOM 里，必须用标签名 `xhs-publish-btn` 找到 Web Component |
| "DOM click 优先" | 发布按钮**DOM click 无效**，必须调 `_onPublish()` 私有 API |
| "截图兜底" | 截图能看到按钮外观，但**无法触发**（Shadow DOM 隔离所有外部事件） |
