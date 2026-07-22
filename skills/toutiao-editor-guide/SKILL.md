---
name: toutiao-editor-guide
description: 头条号编辑器操作手册 — 决策辅助版。不是脚本，是现场研判的依据。
version: 3.0.0
author: Claude Code (2026-07-19 重构 — 从脚本转向决策辅助)
platforms: [windows]
tags: [toutiao, editor, publish, cdp]
---

# 头条号编辑器操作手册（决策辅助版）

> **入口**：`https://mp.toutiao.com/profile_v4/graphic/publish`
> **后台主页**：`https://mp.toutiao.com/profile_v4/index`
> **账号**：竹山文达门窗（已登录）
> **实测日期**：2026-07-19（完整流程从写到发已跑通）

---

## 0. 入口与验证

### 0.1 目标
确认"我确实在头条号创作页，编辑器已就绪"。

### 0.2 验证标准（按顺序，全通过才算 OK）

| 顺序 | 检查项 | 代码 | 不通过时 |
|------|--------|------|---------|
| 1 | URL 含 `mp.toutiao.com/profile_v4/graphic/publish` | `location.href` | 等 5s 重试 → 刷新 → 全杀重启 |
| 2 | 标题框 DOM 存在 | `document.querySelector('textarea[placeholder*="文章标题"]') !== null` | 等 5s 重试 → 刷新 |
| 3 | 正文编辑器 DOM 存在 | `document.querySelector('[contenteditable="true"]') !== null` | 等 5s 重试 → 刷新 |
| 4 | 发布按钮 DOM 存在 | 能找到文字为"预览并发布"的 button | 等 3s 重试 |

### 0.3 失败处理
- 跳到登录页（URL 含 passport/login）→ 提示用户处理，不要自己登录
- SPA 没初始化完 → 等 5s 重试 1 次 → 刷新页面 → 全杀重启
- 全杀重启：`taskkill /F /IM chrome.exe /T` → 等 3s → 重开 .lnk → 重走

---

## 1. 当前阶段：写标题

### 1.1 验证标准（这一阶段完成时检查）
- DOM：`textarea.value.length > 0`
- 框架内部状态同步：读回值 = 写入值（头条是 React 受控组件，DOM 表面 value 不一定反映内部状态）

### 1.2 方法菜单（按现场状态选用，不是按顺序全做）

| 方法 | 适用场景 | 代码 |
|------|---------|------|
| **A. React 原生 setter**（推荐） | 默认首选，绕过 React 拦截 | 见下方 |
| **B. 直接 focus + .value =** | 如果方法 A 失败，尝试这个 | `ta.focus(); ta.value = '标题'; ta.dispatchEvent(new Event('input', {bubbles:true}))` |
| **C. CDP Input.insertText** | 如果 A 和 B 都失败 | 通过 CDP 发送 `Input.insertText` 命令 |

**方法 A 代码**：
```javascript
const ta = document.querySelector('textarea[placeholder*="文章标题"]');
ta.focus();
const nativeSetter = Object.getOwnPropertyDescriptor(
  window.HTMLTextAreaElement.prototype, 'value'
).set;
nativeSetter.call(ta, '标题内容');
ta.dispatchEvent(new Event('input', {bubbles: true}));
ta.dispatchEvent(new Event('change', {bubbles: true}));
// 立即验证
console.log('验证:', ta.value);
```

### 1.3 我怎么判断该用哪种？
1. 先 eval 看 DOM 类型：是 textarea 还是 input 还是 contenteditable？
2. 先 eval 看页面是否 React（看 `__reactFiber` 或 `__reactInternalInstance`）
3. 如果是 React + textarea → 用方法 A
4. 如果方法 A 验证失败（读回值 ≠ 写入值）→ 切方法 B
5. 如果方法 B 也失败 → 切方法 C
6. 如果所有方法都失败 → 截图 + 报告用户

### 1.4 异常处理
- 标题叠加（新+旧拼在一起）→ 说明之前用了错误方法，用方法 A 重写
- 标题超长（> 30 字）→ 截断 + 提示用户
- 所有方法失败 → 截图 + 报告用户
- 页面改版导致 selector 失效 → 用角色定位（"找 placeholder 含'文章标题'的 textarea"）

---

## 2. 当前阶段：写正文

### 2.1 验证标准
- DOM：`contenteditable` 元素的 `innerText.length > 0`
- 字数统计：`.word-count-holder` 或类似 DOM 显示字数 > 0（如果有的话）

### 2.2 方法菜单

| 方法 | 适用场景 | 代码 |
|------|---------|------|
| **A. innerText 直写**（推荐） | 头条正文是 contenteditable div，直接写即可 | 见下方 |
| **B. CDP Input.insertText** | 如果方法 A 失败 | 通过 CDP 发送命令 |

**方法 A 代码**：
```javascript
const ed = document.querySelector('[contenteditable="true"]');
ed.focus();
ed.innerText = '正文内容';
ed.dispatchEvent(new Event('input', {bubbles: true}));
```

### 2.3 我怎么判断该用哪种？
1. 先 eval 看正文编辑器类型：是 contenteditable 还是 iframe 里的？
2. 如果是 contenteditable → 用方法 A
3. 如果方法 A 验证失败（innerText 为空）→ 切方法 B
4. 如果都失败 → 截图 + 报告用户

### 2.4 异常处理
- 内容叠加（旧+新）→ 先清空再写：`ed.innerText = ''` → 再写入
- 正文 HTML 结构丢失 → 传 `<p>` 分段的 HTML（头条接受 HTML）
- 所有方法失败 → 截图 + 报告用户

---

## 3. 当前阶段：正文插图（内文配图，非封面）

### 3.1 验证标准
- 正文编辑器内出现 `<img>` 标签

### 3.2 方法菜单

| 方法 | 适用场景 |
|------|---------|
| **A. 工具栏图片按钮 + CDP 注入**（推荐） | 默认首选 |
| **B. 直接拖拽文件到编辑器** | 如果方法 A 失败 |

### 3.3 方法 A 步骤
1. 必须先聚焦正文编辑器（`ed.focus(); ed.click()`）
2. 点击工具栏图片按钮（selector：`.syl-toolbar-tool.image .syl-toolbar-button`，今天实测可用，现场需验证）
3. 等抽屉弹出（wait for 抽屉 DOM 出现，不死等）
4. 找到 file input，用 CDP `DOM.setFileInputFiles` 注入图片
5. 点"确定"按钮确认添加

### 3.4 异常处理
- 图片按钮 click 没反应 → 先 focus contenteditable，再点
- 注入图片后图片不显示 → 需要手动点确定
- 抽屉没出来 → 等 2s 后重试

---

## 4. 当前阶段：添加位置（GEO 本地化，推荐）

### 4.1 验证标准
- 位置选择器显示城市名（如"十堰"）

### 4.2 方法
1. 点击"添加位置"选择器（selector：`.position-select.byte-select`，今天实测可用）
2. 等搜索输入框出现
3. 用 React 原生 setter 输入搜索关键词（十堰 / 襄阳 / 武汉）
4. 等搜索结果出现后选择

### 4.3 异常处理
- 搜索无结果 → 换一个关键词
- 选择器位置在封面设置右侧或下方（不要找错位置）

---

## 5. 当前阶段：配置封面 + 发布选项

### 5.1 封面选择（⚠️ 必须点 .byte-radio-inner）

**验证标准**：`.byte-radio-inner` 的 classList 含 `checked`

**错误做法**（会导致 DOM/框架不同步）：
- `label.click()` — 框架不捕获，不生效
- `input.click()` / `input.checked = true` — input 属性变但视觉不变

**正确做法**：点 `.byte-radio-inner`（内部圆形按钮）

```javascript
function selectCover(text) {
  const label = Array.from(document.querySelectorAll('label.byte-radio'))
    .find(l => l.textContent.trim() === text);
  if (!label) return 'NOT FOUND: ' + text;
  const inner = label.querySelector('.byte-radio-inner');
  inner.click();
  return label.querySelector('.byte-radio-inner').classList.contains('checked')
    ? 'OK: ' + text : 'FAIL: ' + text;
}
selectCover('无封面');   // 或 '单图' 或 '三图'
```

### 5.2 首发/声明选项

```javascript
function clickCheckboxByLabel(text) {
  const label = Array.from(document.querySelectorAll('label.byte-checkbox'))
    .find(l => l.textContent.includes(text));
  if (!label) return 'NOT FOUND: ' + text;
  const input = label.querySelector('input[type=checkbox]');
  input.click();
  return input.checked ? 'OK: ' + text : 'FAIL: ' + text;
}
clickCheckboxByLabel('头条首发');
clickCheckboxByLabel('个人观点，仅供参考');
```

**⚠️ 如果系统提示"创作权益未加入"**：这是提示信息不是错误，继续往下走即可。

---

## 6. 当前阶段：发布（⚠️ 两步走）

### 6.1 第一步：预览

**验证标准**：页面出现 `.preview-article-wrap`（手机模拟器）

```javascript
const btns = Array.from(document.querySelectorAll("button"))
  .filter(b => b.textContent.trim() === "预览并发布" && b.offsetWidth > 0);
btns[0].click();
// 等待 .preview-article-wrap 出现（wait for condition）
```

### 6.2 第二步：确认发布

**验证标准**：URL 跳转到 `/graphic/articles`

```javascript
const btns = Array.from(document.querySelectorAll("button"))
  .filter(b => b.textContent.trim() === "确认发布" && b.offsetWidth > 0);
btns[0].click();
// 等待 URL 变化（wait for condition）
// 成功：https://mp.toutiao.com/profile_v4/graphic/articles
```

### 6.3 异常处理
- 按钮 disabled → 检查封面是否加了、字数是否 > 0
- 点完页面不动 + 无提示 → 检查字数；reload
- 发布 500 错误 → 重试 1 次 → 还不行 → 点「存草稿」保存
- 跳到未知页面 → 截图 + 报告用户

---

## 7. 已知踩坑表（历史参考，不是当前命令）

| 坑 | 根因 | 修复 | 状态 |
|----|------|------|------|
| 标题直接设 value 后被清空 | React 受控组件拦截 | 用 `Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call()` | ✅ 已修复 |
| textarea selector 不精确 | 页面有 3 个 textarea | 用 `placeholder*="文章标题"` 精确匹配 | ✅ 已修复 |
| 图片按钮 click 没反应 | toolbar 按钮需要正文聚焦先 | 先 focus contenteditable，再点 `.syl-toolbar-tool.image .syl-toolbar-button` | ✅ 已修复 |
| 注入图片后图片不显示 | 需要手动点确定 | 注入后点 BUTTON "确定" | ✅ 已修复 |
| 点击"预览并发布"无反应 | 没有实质作用，只是打开预览面板 | 正确，这是正常的，下一步点"确认发布" | ✅ 已修复 |
| 找不到"发布"按钮 | 发布流程是 2 步的（预览 + 确认） | 找 button 文字"确认发布" | ✅ 已修复 |
| "创作权益未加入"提示 | 不是权限问题，只是提示信息 | 直接忽略，继续发布 | ✅ 已修复 |
| 启动 Chrome 失败 | `cmd /c start .lnk` 不稳定 | 用 `powershell Start-Process chrome.exe -ArgumentList ...` | ✅ 已修复 |
| cdp 鼠标事件点桌面 | CDP mouse 是真实鼠标事件不是后台 | 必须用 DOM 的 `.click()` 或 CDP JS 注入 | ✅ 已修复 |

---

## 8. 调试速查（出 Bug 时的排查顺序）

1. **URL 对不对**？→ 含 `mp.toutiao.com/profile_v4/graphic/publish`？
2. **标题框 DOM 存在吗**？→ `textarea[placeholder*="文章标题"]`？
3. **正文编辑器 DOM 存在吗**？→ `[contenteditable="true"]`？
4. **标题读回值 = 写入值吗**？→ 验证 React 内部状态同步
5. **字数 > 0 吗**？→ 验证正文写入成功
6. **封面上有"更换"按钮吗**？→ 验证封面配置成功
7. **发布按钮是"预览并发布"吗**？→ 确保选的是发布不是存草稿

---

## 9. 与其他平台的关键差异

| 对比项 | 头条号 | 百家号 |
|--------|--------|--------|
| 编辑器架构 | contenteditable div | UEditor (FeEditorApp) |
| 标题写入 | native setter + input event | `__bjh_news_setTitle` API |
| 正文写入 | `innerText =` 直写 | `setContent(html)` API |
| 验证手段 | 读回 innerText | `getContentTxt()` + 字数 DOM |
| 发布按钮 | 预览+确认 两步 | 直接点发布 + 弹窗 |
| 封面 | 可选/无封面也可发 | 必填（不加点不动） |
