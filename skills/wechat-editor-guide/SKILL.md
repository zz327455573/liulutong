---
name: wechat-editor-guide
description: 微信公众号编辑器操作手册 — 决策辅助版。ProseMirror 编辑器 + token 验证，不是脚本，是现场研判的依据。
version: 2.0.0
author: Claude Code (2026-07-19 重构 — 从脚本转向决策辅助)
platforms: [windows]
tags: [wechat, weixin, editor, publish, cdp, prosemirror]
---

# 微信公众号编辑器操作手册（决策辅助版）

> **入口**：`https://mp.weixin.qq.com` → 自动带 token 跳转
> **账号**：竹山县城关镇文达门窗店（已登录）

---

## 0. 入口与验证

### 0.1 目标
确认"我确实在公众号编辑器页，编辑器已就绪"。

### 0.2 ⚠️ 关键坑：token 验证

微信编辑器 URL 必须带 token 参数。**直接导航编辑 URL 会跳登录页**。

**正确方式**：先访问首页 → URL 跳转后提取 token → 拼接编辑器 URL：
```
https://mp.weixin.qq.com/cgi-bin/appmsg?t=media/appmsg_edit&action=edit&type=10&isMul=1&isNew=1&token={token}&lang=zh_CN
```

### 0.3 验证标准（按顺序，全通过才算 OK）

| 顺序 | 检查项 | 代码 | 不通过时 |
|------|--------|------|---------|
| 1 | URL 含 `mp.weixin.qq.com` | `location.href` | 等 5s 重试 → 刷新 → 全杀重启 |
| 2 | 标题框 DOM 存在 | `document.querySelector('#js_title_main .ProseMirror') !== null` | 等 5s 重试 → 刷新 |
| 3 | 正文编辑器 DOM 存在 | `document.querySelector('.rich_media_content .ProseMirror') !== null` | 等 5s 重试 → 刷新 |
| 4 | 发表按钮 DOM 存在 | 能找到 `BUTTON.mass_send` | 等 3s 重试 |

### 0.4 失败处理
- 跳到登录页 → 提示用户处理，不要自己登录
- SPA 没初始化完 → 等 5s 重试 1 次 → 刷新页面 → 全杀重启
- 全杀重启：`taskkill /F /IM chrome.exe /T` → 等 3s → 重开 .lnk → 重走

---

## 1. 当前阶段：写标题

### 1.1 验证标准（这一阶段完成时检查）
- DOM：`#js_title_main .ProseMirror` 的 `innerText.length > 0`

### 1.2 方法菜单

| 方法 | 适用场景 | 代码 |
|------|---------|------|
| **A. focus + innerText + input 事件**（推荐） | 默认首选 | 见下方 |
| **B. CDP Input.insertText** | 如果方法 A 失败 | 通过 CDP 发送命令 |

**方法 A 代码**：
```javascript
const title = document.querySelector('#js_title_main .ProseMirror');
title.focus();
title.innerText = '标题';
title.dispatchEvent(new Event('input', {bubbles: true}));
```

### 1.3 我怎么判断该用哪种？
1. 先 eval 看标题框类型：是 ProseMirror div 还是其他？
2. 如果是 ProseMirror → 用方法 A
3. 如果方法 A 验证失败（innerText 为空）→ 切方法 B
4. 如果都失败 → 截图 + 报告用户

### 1.4 异常处理
- 标题 .innerText 设后验证为空 → 必须 focus first
- 所有方法失败 → 截图 + 报告用户

---

## 2. 当前阶段：写正文

### 2.1 验证标准
- DOM：`.rich_media_content .ProseMirror` 的 `innerText.length > 0`

### 2.2 方法菜单

| 方法 | 适用场景 | 代码 |
|------|---------|------|
| **A. focus + innerText + input 事件**（推荐） | 默认首选 | 见下方 |
| **B. CDP Input.insertText** | 如果方法 A 失败 | 通过 CDP 发送命令 |

**方法 A 代码**：
```javascript
const body = document.querySelector('.rich_media_content .ProseMirror');
body.focus();
body.innerText = '正文';
body.dispatchEvent(new Event('input', {bubbles: true}));
```

### 2.3 我怎么判断该用哪种？
1. 先 eval 看正文编辑器类型：是 ProseMirror div 还是其他？
2. 如果是 ProseMirror → 用方法 A
3. 如果方法 A 验证失败（innerText 为空）→ 切方法 B
4. 如果都失败 → 截图 + 报告用户

### 2.4 异常处理
- 正文 .innerText 设后验证为空 → 必须 focus first
- 所有方法失败 → 截图 + 报告用户

---

## 3. 当前阶段：发表/保存/预览

### 3.1 发表

**验证标准**：页面发布成功（URL 变化 / 成功提示）

```javascript
// 发表
document.querySelector('BUTTON.mass_send')?.click();
// 等待发布结果（wait for condition）
```

### 3.2 保存为草稿

```javascript
Array.from(document.querySelectorAll('button,span'))
  .find(el => el.textContent.trim() === '保存为草稿' && el.offsetWidth > 0)?.click();
```

### 3.3 预览

```javascript
Array.from(document.querySelectorAll('button,span'))
  .find(el => el.textContent.trim() === '预览' && el.offsetWidth > 0)?.click();
```

### 3.4 异常处理
- 发表按钮可能不是 button 标签 → 用 TreeWalker 文本匹配兜底
- 多图文模式选择器不同 → 当前只探索了单图文
- 所有方法失败 → 截图 + 报告用户

---

## 4. 验证写入

```javascript
JSON.stringify({
  title: document.querySelector('#js_title_main .ProseMirror').innerText.slice(0,30),
  body: document.querySelector('.rich_media_content .ProseMirror').innerText.slice(0,60)
})
```

---

## 5. 已知踩坑表（历史参考，不是当前命令）

| 坑 | 根因 | 修复 | 状态 |
|----|------|------|------|
| 微信 session 是 URL token 不是 cookie | 首页访问后从 location.href 提取 token | 先访问首页 → 提取 token → 拼接编辑器 URL | ✅ 已修复 |
| 发表按钮可能不是 button 标签 | 用 TreeWalker 文本匹配兜底 | 用文本搜索 | ✅ 已修复 |
| 多图文模式选择器不同 | 当前只探索了单图文 | — | ⚠️ 待探索 |

---

## 6. 调试速查（出 Bug 时的排查顺序）

1. **URL 对不对**？→ 含 `mp.weixin.qq.com`？
2. **标题框 DOM 存在吗**？→ `#js_title_main .ProseMirror`？
3. **正文编辑器 DOM 存在吗**？→ `.rich_media_content .ProseMirror`？
4. **标题读回值 = 写入值吗**？→ 验证写入成功
5. **正文读回值 = 写入值吗**？→ 验证写入成功
6. **发表按钮存在吗**？→ `BUTTON.mass_send`？

---

## 7. 与其他平台的关键差异

| 对比项 | 公众号 | 头条号 | 百家号 |
|--------|--------|--------|--------|
| 编辑器架构 | ProseMirror | contenteditable div | UEditor |
| 标题写入 | focus + innerText + input event | native setter | `__bjh_news_setTitle` API |
| 正文写入 | focus + innerText + input event | `innerText =` 直写 | `setContent(html)` API |
| 发表按钮 | `BUTTON.mass_send` | 预览+确认 两步 | `.cheetah-btn-primary` |
| 登录方式 | URL token | Cookie | Cookie |
