---
name: zhihu-editor-guide
description: 知乎文章编辑器操作手册 — 决策辅助版 v3.0。Draft.js 编辑器 + 发布设置面板。详细步骤+判断素材，Agent 按现场 DOM 机动执行。
version: 3.0.0
author: Claude Code (2026-07-20 实测 — 完整流程三轮端到端跑通：标题→正文→创作声明→草稿自动保存→发布成功)
platforms: [windows]
tags: [zhihu, editor, publish, cdp, draftjs]
---

# 知乎文章编辑器操作手册（决策辅助版 v3.0）

> **入口**：`https://zhuanlan.zhihu.com/write`
> **账号**：竹山文达门窗（已登录，机构号）
> **实测日期**：2026-07-20（三轮完整流程跑通，观测到字数统计异步延迟 1-2s）

---

## 0. 入口与验证

### 0.1 目标
确认"我确实在知乎文章编辑器页，编辑器已就绪"。

### 0.2 验证标准（按顺序，全通过才算 OK）

| 顺序 | 检查项 | 代码 | 不通过时 |
|------|--------|------|---------|
| 1 | URL 含 `zhuanlan.zhihu.com` | `location.href` | 等 5s 重试 → 刷新 → 全杀重启 |
| 2 | 标题框 DOM 存在 | `document.querySelector('textarea') !== null` | 等 5s 重试 → 刷新 |
| 3 | 正文编辑器 DOM 存在 | `document.querySelector('DIV[contenteditable=true].public-DraftEditor-content') !== null` | 等 5s 重试 → 刷新 |
| 4 | 发布按钮 DOM 存在 | 能找到文字为"发布"的 button | 等 3s 重试 |

### 0.3 失败处理
- 跳到登录页 → 提示用户处理，不要自己登录
- SPA 没初始化完 → 等 5-8s 重试 1 次 → 刷新页面 → 全杀重启
- 全杀重启：`taskkill /F /IM chrome.exe /T` → 等 3s → 重开 .lnk → 重走

### 0.4 找到入口的路径
管理中心页面（`/org/.../posts`）的"写文章"按钮 selector：
```javascript
document.querySelector('.Profile-writePostsText.css-m75dnw')
// 父级 <a href="https://zhuanlan.zhihu.com/write" target="_blank">
// ⚠️ target=_blank，会开新 tab，不是本 tab 跳转！要点后切换到新 tab
```

---

## 1. 当前阶段：写标题

### 1.1 验证标准（这一阶段完成时检查）
- DOM：`textarea.value.length > 0`
- 框架内部状态同步：读回值 = 写入值
- **语义上限 100 字**（placeholder 写"最多 100 个字"，但 DOM maxLength=-1，即 DOM 不强制截断 — 仍要在 100 字处截断并提示用户）

### 1.2 标题框真实 selector（现场实测）
```javascript
var ta = document.querySelector('textarea');
// ta.className 样例: "Input i7cW1UcwT6ThdhTakqFm"（hash 类，可能变）
// ta.placeholder === "请输入标题（最多 100 个字）"
// ta.maxLength === -1（负数表示 DOM 不截断，但标题仍限 100 字）
```

### 1.3 方法菜单（按现场状态选用，不是按顺序全做）

| 方法 | 适用场景 | 代码 |
|------|---------|------|
| **A. native setter + input 事件**（推荐） | 默认首选，textarea 是普通 DOM 不是 React 受控 | 见下方 |
| **B. Input.insertText** | 如果方法 A 失败 | 通过 CDP 发送命令 |

**方法 A 代码**：
```javascript
var ta = document.querySelector('textarea');
ta.focus();
var setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
setter.call(ta, '标题内容');
ta.dispatchEvent(new Event('input', {bubbles: true}));
ta.dispatchEvent(new Event('change', {bubbles: true}));
// 立即读回验证
console.log('标题写入读回:', ta.value);
```

### 1.4 我怎么判断该用哪种？
1. 先 eval 看 `document.querySelector('textarea')` 是否存在 → 不存在就是 SPA 没加载完，等 5s
2. 存在 → 用方法 A
3. 方法 A 验证失败（读回值 ≠ 写入值或为空）→ 切方法 B
4. 所有方法失败 → 截图 + 报告用户

### 1.5 异常处理
- 标题叠加（新+旧拼在一起）→ 说明之前用了错误方法（如 Input.insertText 多次），用方法 A 重写覆盖
- 标题超长（> 100 字）→ 截断到 100 字 + 提示用户
- 所有方法失败 → 截图 + 报告用户

---

## 2. 当前阶段：写正文

### 2.1 验证标准（这一阶段完成时检查）
- **不能信 innerText** — 见 §2.3 关键认知
- 正确验证：**字数统计 DOM 显示 > 0**
  ```javascript
  document.body.innerText.match(/字数[：:]\s*\d+/)[0]
  // 例："字数：101"
  ```
- ⚠️ **字数统计有约 1-2 秒异步延迟** — 写入后立即读是 0，等 1-2 秒才同步；**不要用立即读=0 判断失败**

### 2.2 正文编辑器真实 selector（现场实测）
```javascript
var ed = document.querySelector('DIV[contenteditable=true].public-DraftEditor-content');
// ed.className === "notranslate public-DraftEditor-content"
// 知乎编辑器 = Draft.js（Facebook 开源）
```

### 2.3 关键认知：为什么 "execCommand" 不够

| 写法 | 字数统计 DOM | 结论 |
|------|-------------|------|
| `ed.innerText = 'xxx'` | 不改 | ❌ Draft.js 不识别（总纲禁令） |
| `document.execCommand('insertText', false, 'xxx')` | **0（不同步）** ❌ | 改了 DOM 但没同步内部状态 |
| CDP `Input.insertText({text:'xxx'})` | **同步到实际字符数** ✅ | 真实键盘合成，触发 Draft.js onChange |

### 2.4 方法菜单

| 方法 | 适用场景 | 代码 |
|------|---------|------|
| **A. CDP Input.insertText**（**唯一正确方式**） | Draft.js 需要真实键盘合成事件 | 见下方 |
| **B. execCommand insertText** | ⚠️ 实测字数不同步，**不要用** | `document.execCommand('insertText', false, '正文')` |

**方法 A 代码（通过 CDP WebSocket）**：
```javascript
// Step 1: 聚焦编辑器
var ed = document.querySelector('DIV[contenteditable=true].public-DraftEditor-content');
ed.focus();
ed.click();

// Step 2: 通过 CDP Domain Input.insertText 写入
// cdp-client 不支持直接 type，需用 ws 直连：
// ws.send(JSON.stringify({id:1, method:'Input.insertText', params:{text:'正文内容'}}));
// Input.insertText 是真实键盘合成，触发 Draft.js onChange 同步字数统计

// Step 3: 等 1-2 秒后再读字数
// var wm = document.body.innerText.match(/字数[：:]\s*\d+/)[0];
```

### 2.5 我怎么判断该用哪种？
1. 先 eval 看编辑器 className 含不含 `Draft` / `public-DraftEditor-content` → 是 Draft.js 必须用方法 A
2. 方法 A 写入后等 1.5s 再读字数 → 字数 > 0 通过
3. 字数 = 0（等 1.5s 后）→ 重试一次，**不要直接判失败**
4. 还 = 0 → 截图 + 报告用户

### 2.6 ⚠️ 写入会"追加"不会覆盖

```javascript
// 多次 insertText 会累积叠加！写之前想想要不要先清空：
// 法1：Ctrl+Z 多次撤销（Input.dispatchKeyEvent {key:'z', modifiers:2}）
// 法2：进编辑页时 URL 是 /write（全新草稿），不是重复写
```

### 2.7 异常处理
- 字数 = 0（立即读）→ **正常的异步延迟**，等 1.5-2s 再读一次
- 字数 = 0（2s 后）→ insertText 没成功（可能是没 focus），重新 focus 再写
- 正文叠加（写了两次相同内容）→ 撤销重写，或者确认是否应当换草稿
- 所有方法失败 → 截图 + 报告用户

---

## 3. 当前阶段：发布设置（右侧面板）

### 3.1 背景

**知乎发布设置在编辑页右侧面板**，点击文字"发布设置"的 button 展开（实测 cls=`css-9dyic7`，可能变）：
```javascript
var btn = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === '发布设置');
btn.click();
// 等面板出现（wait for "添加封面" 文字出现）
```

### 3.2 选项清单（实测 2026-07-20）

| 选项 | 必填? | 默认值 | 说明 |
|------|-------|--------|------|
| 添加封面 | ❌ 可选 | 无图 | 支持 JPEG/JPG/PNG，通过文件上传 |
| 投稿至问题 | ❌ 可选 | "未选择" | 搜索关联问题，让文章被问题关注者看到 |
| 创作声明 | ❌ 可选 | **"无声明"** | 默认就是"无声明"，不用勾选 ⚠️ |
| 文章话题 | ❌ 可选 | "添加话题" | 如"装修"、"家居" |
| 内容来源 | ❌ 可选 | "添加来源" | 仅新闻类内容需要 |

### 3.3 ⚠️ 常见误解（实测纠正）

**"AI 辅助创作必填"？ — ❌ 假的**
- 页面渲染后的 `input[type=checkbox]` 数组长度为 **0**
- 创作声明默认值 = "无声明"
- **wordCount > 0 就能发布，不需要勾选任何声明**

### 3.4 异常处理
- "发布设置"面板点不开 → 检查 cls 是否改版，改用文字匹配按钮
- 所有方法失败 → 截图 + 报告用户

---

## 4. 当前阶段：草稿自动保存（隐含节点）

### 4.1 背景

知乎编辑器在写入内容后**自动保存为草稿**，不需要点任何按钮。这是隐含节点，但它是"发布前"的关键判断信号。

### 4.2 验证标准（判断"草稿已存"）

```javascript
// URL 从 /write 变成 /p/{草稿ID}/edit 即表示草稿已保存
location.href.match(/zhuanlan\.zhihu\.com\/p\/\d+\/edit/)
// 例: https://zhuanlan.zhihu.com/p/2062371560552412798/edit
```

### 4.3 判断流程
1. 写完标题 + 正文后 → 等 1-2s
2. 读 URL → 含 `/p/` + `/edit` → 草稿已保存，拿到草稿 ID
3. URL 仍是 `/write` → 还没存，再等 2s 重测
4. 出现"1 分钟前 · 草稿"或"草稿保存中"文字 → 自动保存进行中

---

## 5. 当前阶段：发布

### 5.1 验证标准
- 发布按钮 `button.textContent.trim()==='发布'` 且 `button.disabled === false`
- **发布成功信号**：URL 跳 `?just_published=1`
  ```javascript
  location.href.includes('?just_published=1')
  或从 /edit 跳回 /edit（服务端已刷新状态）
  ```

### 5.2 关键认知：发布按钮能触发

```javascript
// 方法：直接 DOM click() 即可
var pub = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === '发布');
if (pub && !pub.disabled) {
  pub.click();
  // 等 2-3s，验证 URL 含 just_published=1
} else if (pub && pub.disabled) {
  // 按钮还禁着 = wordCount = 0，回 §2 重写正文
}
```

### 5.3 解除 disabled 的充分条件（实测）

| 条件 | 结果 |
|------|------|
| wordCount > 0（实测 21 字就够） | ✅ 按钮解除 |
| wordCount = 0 | ❌ 按钮仍 disabled |
| wordCount > 0 + 创作声明"无声明" | ✅ 发布成功 |
| wordCount > 0 + 创作声明"AI 辅助创作" | ✅ 也能发布（非必须） |

### 5.4 ⚠️ 旧 skill 错误（已纠正）

旧版写"创作声明 AI 辅助创作必填"+"click 不触发" — **两个都错**。
实测：**wordCount > 0 就能直接 click 发布成功，**创作声明不是必填项。

### 5.5 异常处理
- 发布按钮 still disabled → wordCount = 0，回 §2 重写正文
- 点了但 URL 不变 → 等 3s，可能服务端延迟
- 点了但 URL 不变 + 出现 toast 错误 → 截图 + 报告用户
- 所有方法失败 → 截图 + 报告用户

### 5.6 发布成功验证三联

| 顺序 | 检查项 | 期望 |
|------|--------|------|
| 1 | URL 含 `just_published=1` | ✅ |
| 2 | URL 含 `/p/{id}/edit` | ❌ 这是草稿页，说明没发布 |
| 3 | 页面出现"编辑于" + 时间戳 | ✅ 发布后跳到文章页能看到 |

---

## 6. 已知踩坑表（历史参考，不是当前命令）

| 坑 | 根因 | 修复 | 状态 |
|----|------|------|------|
| Draft.js innerText 直写 字数不同步 | Draft.js 需要真实键盘合成同步内部 EditorState | CDP `Input.insertText` | ✅ 核心 |
| 字数统计立即读 = 0 | Draft.js 字数统计是异步计算 | 写入后等 1.5-2s 再读 | ✅ 核心 |
| execCommand 字数不同步 | 改了 DOM 不同步内部 EditorState | 改用 Input.insertText | ✅ 已验证 |
| 创作声明不是必填项 | 页面无 checkbox，默认"无声明" | 不用勾选 AI 辅助创作 | ✅ 已验证 |
| wordCount=0 按钮 disabled | 写正文后立即判失败（没等异步延迟） | 读字数后等 2s 再判断 | ✅ 核心 |
| 草稿自动保存模式 | 知乎是自动保存不是手动点 | URL 变 `/p/{id}/edit` 即代表草稿已保存 | ✅ 新增 |
| 发布 click 不触发（旧 skill 错误） | 旧 skill 错误记录 | wordCount>0 直接 click 成功 | ✅ 已纠正 |
| 标题 maxLength=-1（DOM 不强制截断） | placeholder 写 100 但 DOM 不强制 | 主动在 100 字处截断 + 提示用户 | ✅ 新增 |
| 编辑页入口是新 tab | "写文章" a 标签 target=_blank | 点击后切 tab | ✅ 新增 |

---

## 7. 调试速查（出 Bug 时的排查顺序）

1. **URL 对不对**？→ 含 `zhuanlan.zhihu.com`？（不在管理中心？不在旧草稿页？）
2. **标题框 DOM 存在吗**？→ `textarea`？
3. **正文编辑器 DOM 存在吗**？→ `DIV[contenteditable=true].public-DraftEditor-content`？
4. **标题读回值 = 写入值吗**？→ 验证写入成功
5. **字数 > 0 吗**？→ **等 1.5s 后再读一次**（异步延迟）
6. **URL 含 /p/{id}/edit 吗**？→ 草稿已保存
7. **发布按钮 disabled = false 吗**？→ 才能点发布
8. **点了后 URL 含 just_published=1 吗**？→ 发布成功

---

## 8. 完整跑通的最简流程（Agent 参考）

```
开始
  │
  ├─ 0. 导航到管理中心 → 点"写文章"（新 tab）→ 切 tab
  │   └─ 验证 URL 含 zhuanlan.zhihu.com/write
  │   └─ 验证 textarea + public-DraftEditor-content + "发布" button 都在
  │
  ├─ 1. 写标题
  │   └─ native setter + input event
  │   └─ 验证 textarea.value.length > 0
  │
  ├─ 2. 写正文（关键！Draft.js）
  │   └─ focus 编辑器
  │   └─ CDP Input.insertText 写正文
  │   └─ 等 1.5s → 读字数统计 DOM
  │   └─ 字数 > 0 通过（= 0 等 2s 再试一次）
  │
  ├─ 3. 配发布设置（可选）
  │   └─ 点"发布设置" button
  │   └─ 填"添加封面"（可选）
  │   └─ 创作声明默认"无声明"（非必填）
  │
  ├─ 4. 等草稿自动保存
  │   └─ 等 URL 跳 /p/{id}/edit
  │   └─ 能看到"草稿保存中"或"1 分钟前 · 草稿"
  │
  ├─ 5. 发布
  │   └─ 发布按钮 button.disabled === false
  │   └─ button.click()
  │   └─ 等 2-3s，验证 URL 含 ?just_published=1
  │
  └─ 结束（已发布）
```

---

## 9. 与其他平台的关键差异

| 对比项 | 知乎 | 头条号 | 百家号 |
|--------|------|--------|--------|
| 编辑器架构 | Draft.js | contenteditable div | UEditor |
| 标题写入 | native setter | native setter | `__bjh_news_setTitle` API |
| 正文写入 | **Input.insertText**（唯一正确，execCommand字数不同步） | `innerText =` 直写 | `setContent(html)` API |
| 创作声明 | 默认"无声明"非必填 | 头条首发/个人观点可选 | 必填 |
| 保存草稿 | 自动（URL 变 /p/{id}/edit） | 手动点"存草稿" | 手动点"存草稿" |
| 发布按钮 | disabled=false 后直接 click | 预览+确认 两步 | `.cheetah-btn-primary` click |
| 发布成功信号 | URL 含 `?just_published=1` | URL 跳 `/graphic/articles` | URL 跳 `/rc/clue` |
| 字数验证 | 字数统计 DOM（**异步 1-2s**） | 字数 DOM | `getContentTxt()` |
