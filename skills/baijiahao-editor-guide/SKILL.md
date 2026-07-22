---
name: baijiahao-editor-guide
description: 百家号创作页操作手册 — 决策辅助版 v4.0。UEditor 命令式架构，browser-use + CDP 混合驱动，不是脚本，是现场研判的依据。封面必填，browser-use 物理点击是整个流程的关键瓶颈。
version: 4.0.0
author: Claude Code (2026-07-19 完整复测两轮通过，browser-use 混合 CDP)
platforms: [windows]
tags: [baijiahao, editor, publish, cdp, ueditor, feeditor, browser-use]
---

# 百家号创作页操作手册（决策辅助版 v4.0）

> **读者**：智能体（Claude Code）
> **定位**：决策辅助说明书，不是理想流程 — 每一步都有验证、已知错误、恢复手段。封面必须通过 browser-use 物理点击才能打开模态框（CDP 做不到），这是本 skill 最关键的新知。
> **工具要求**：本 skill 同时需要 **browser-use**（物理坐标点击）和 **CDP**（DOM 操作/注入），两者缺一不可。如果 browser-use 未安装，先 `pip install browser-use` 或通过 hermes venv 安装。
> **入口前提**：Chrome 已打开百家号图文编辑页（baijiahao.baidu.com/builder/rc/edit?type=news），登录态已保存。本 skill 只负责打开后的操作、验证、发布。
> **实测日期**：2026-07-19（两轮全链路发布跑通）。

---

## 0. 入口与验证

### 0.1 目标
确认"我确实在百家号创作页，UEditor 编辑器已就绪，browser-use 已连接"。

### 0.2 验证标准（按顺序，全通过才算 OK）

| 顺序 | 检查项 | 代码 | 不通过时 |
|------|--------|------|---------|
| 1 | URL 含 `baijiahao.baidu.com/builder/rc/edit` | `location.href` | 等 5s 重试 → 刷新 → 全杀重启 |
| 2 | `window.editor` 存在 | `!!window.editor` | 等 5s 重试 1 次 → 刷新页面 |
| 3 | 标题框 DOM 存在 | `document.querySelector('[data-lexical-editor]') !== null` | 等 3s 重试 |
| 4 | 发布按钮 DOM 存在 | 能找到 `.cheetah-btn-primary` 按钮 | 等 3s 重试 |
| 5 | browser-use 在位 | `browser-use <<'PY'\nprint(page_info())\nPY` 返回非报错 | 先装/启 browser-use 再回来 |

### 0.3 失败处理
- 跳到登录页（URL 含 passport/login）→ 提示用户处理，不要自己登录
- SPA 没初始化完（`window.editor` 为 null）→ 等 5s 重试 1 次 → 刷新页面 → 全杀重启
- 页面白屏 → 等 3s + reload
- 全杀重启：`taskkill /F /IM chrome.exe /T` → 等 3s → 重开 .lnk → 重走

---

## 1. 当前阶段：写标题

### 1.1 验证标准（这一阶段完成时检查）
- DOM：`[data-lexical-editor].innerText === '标题文字'`
- 框架内部状态同步：`window.editor.__bjh_news_getTitle() === '标题文字'`

### 1.2 方法菜单（按现场状态选用，不是按顺序全做）

| 方法 | 适用场景 | 代码 |
|------|---------|------|
| **A. UEditor API**（推荐） | 默认首选，百家号是 UEditor 命令式架构 | 见下方 |
| **B. 直接 DOM 赋值** | 如果方法 A 失败（不推荐，可能不触发内部状态） | `document.querySelector('[data-lexical-editor]').innerText = '标题'` |

**方法 A 代码**：
```javascript
window.editor.__bjh_news_setTitle('标题文字')
// 验证
var t = window.editor.__bjh_news_getTitle();
console.log('读回:', t, t === '标题文字' ? 'OK' : 'FAIL');
```

### 1.3 我怎么判断该用哪种？
1. 先 eval 看 `window.editor` 是否存在
2. 如果存在 → 用方法 A（UEditor API）
3. 如果方法 A 验证失败（`__bjh_news_getTitle()` 返回值 ≠ 写入值）→ 等 3s 重试
4. 如果 `__bjh_news_setTitle` 不是函数 → 页面没初始化，等 3s 重试
5. 如果所有方法都失败 → 截图 + 报告用户

### 1.4 异常处理
- 标题叠加（新+旧拼在一起）→ 说明之前用了错误方法（如 `collapseToStart()` 或 `Input.insertText`），用方法 A 重写
- 标题超长（> 64 字）→ 截断 + 提示用户
- 所有方法失败 → 截图 + 报告用户
- 页面改版导致 selector 失效 → 用角色定位（"找 UEditor 标题框"）
- 标题框为空但编辑器已初始化 → 直接写入即可

---

## 2. 当前阶段：写正文

### 2.1 验证标准
- DOM：`window.editor.getContentTxt().length > 0`
- 字数统计：`.word-count-holder` 字数 > 0（注意：**字数统计是异步的**，setContent 后立即读是 0，等 2-3 秒才同步）

### 2.2 方法菜单

| 方法 | 适用场景 | 代码 |
|------|---------|------|
| **A. UEditor setContent**（推荐） | 默认首选 | 见下方 |
| **B. 直接 DOM innerText** | 如果方法 A 失败（不推荐，UEditor 不认可） | `document.querySelector('.UEditor').innerText = '正文'` |

**方法 A 代码**：
```javascript
// 重要：setContent 是追加语义！写入前必须先清空
window.editor.setContent('');
window.editor.setContent('<p>第一段</p><p>第二段</p>');
// 验证
var len = window.editor.getContentTxt().length;
console.log('正文长度:', len, len > 0 ? 'OK' : 'FAIL');
```

### 2.3 我怎么判断该用哪种？
1. 先 eval 看 `window.editor` 是否存在
2. 如果存在 → 用方法 A（UEditor API）
3. 如果方法 A 验证失败（`getContentTxt()` 为空）→ 等 3s 重试
4. 如果 `setContent` 不是函数 → 页面没初始化，等 3s 重试
5. 如果所有方法都失败 → 截图 + 报告用户

### 2.4 异常处理
- 字数 = 0（立即读）→ **这是正常的异步延迟**，等 2-3 秒再读一次，不要直接报错
- 字数 = 0（5秒后仍为 0）→ 说明用了 `Input.insertText`（直改 DOM 不触发 UEditor 内部状态），换用 `setContent`
- 内容叠加（旧+新）→ `setContent` 语义是**追加**而非替换，先 `setContent('')` 清空，再写入
- 正文 HTML 结构丢失（只剩纯文本）→ `setContent` 接受 HTML，传 `<p>` 分段的 HTML
- 所有方法失败 → 截图 + 报告用户

---

## 3. 当前阶段：添加封面（⚠️ 必填项 — 本 skill 最关键部分）

> **⚠️ 关键约束**：没有封面，发布按钮点了也会报 "请添加封面"，**必须先加封面再发布**。
>
> **⚠️ 最重要的发现（browser-use 瓶颈）**：百家号的"选择封面"按钮**只能由 browser-use 物理坐标点击触发**。CDP 的 `el.click()` 是非受信事件（untrusted），被浏览器安全策略拦截，文件弹窗永远不出来。`Input.dispatchMouseEvent`（CDP 受信）也不行——百家号 cheetah-upload 组件只响应真实 UIA 事件。**browser-use 是本阶段唯一入口**。

### 3.1 验证标准（这一阶段完成时检查）
- 封面预览区域出现了真实图片：`document.querySelectorAll('[class*=_73a3a52aab7e3a36] img')` 中存在 `naturalWidth > 0` 的元素
- 同时：封面区域出现「编辑」「更换」按钮 = 封面已设置

### 3.2 完整步骤（browser-use + CDP 混合）

#### 3.2.1 步骤 1：定位"选择封面"并滚动到可见

**"选择封面"在页面中的位置不是固定的**——它随页面滚动变化。直接点可能超出视口（y > innerHeight），必须先滚到可见。

```javascript
// CDP: 滚动到元素可见 + 获取实时屏幕坐标
(function(){
  var el = document.querySelector('.FeEditorApp-_73a3a52aab7e3a36-text');
  if (!el) return 'NOT FOUND';
  el.scrollIntoView({block: 'center'});  // 关键！先滚进来
  var r = el.getBoundingClientRect();
  return JSON.stringify({
    x: Math.round(r.x + r.width/2),
    y: Math.round(r.y + r.height/2)
  });
})// 示例输出: {"x":299,"y":216}
```

**⚠️ 这个坐标每次页面滚动后都变**，必须每次操作前重新取，不能硬编码。

#### 3.2.2 步骤 2：browser-use 物理点击"选择封面"

```bash
browser-use <<'PY'
click_at_xy(<实时x>, <实时y>)   # 用 3.2.1 取到的坐标
print("clicked 选择封面")
PY
```

**如何验证成功（wait for condition）**：
```bash
browser-use <<'PY'
import time
for i in range(8):   # 最多等 8 秒
    r = js("!!document.querySelector('.cheetah-upload-select')")
    if r: print("弹窗已弹出"); break
    time.sleep(1)
else: print("弹窗没弹出 — 坐标可能偏了，重取坐标再点")
PY
```

**弹窗没弹出的排查**：
1. 坐标超出视口 → 重新 scrollIntoView + getBoundingClientRect
2. 点到错误区域（如旁边的"活动投稿"）→ 重新取 selector
3. Chrome 窗口不在前台 → `browser-use <<'PY'\nfocus_app('Chrome', raise_window=True)\nPY`

#### 3.2.3 步骤 3：在弹窗里注入图片（CDP）

弹窗出现后，**不要点系统弹窗**——不需要。直接用 CDP `setFileInputFiles` 喂文件，前端会自动处理上传。

```javascript
// CDP: 找到隐藏的 file input 并注入
// 先 DOM.getDocument + DOM.querySelector 拿到 nodeId
var nodeId = <DOM.querySelector 返回的 nodeId>;
// 注入（需要 browser-use 的 session 或直接用 cdp-client.js）
DOM.setFileInputFiles({
  files: ['<图片绝对路径>'],
  nodeId: nodeId
});
```

**selector 细节**：
- 弹窗里有 `<input type="file" name="media" accept="image/*">`（隐藏，vis:false）
- 通过 `DOM.getDocument(depth:-1)` → `DOM.querySelector(nodeId: root, selector: 'input[type=file][name=media]')` 拿到 nodeId
- **一个页面可能有 2 个 name=media**（一个在正文编辑器、一个在封面弹窗），取哪个都行——只要弹窗开着，注入后就进封面通道

**验证注入成功**：看弹窗是否变成"确定 (1)"（N=1 表示 1 张图已注册）。

```javascript
// 最多等 5 秒看 N 是否变成 1
(function(){
  var b = [...document.querySelectorAll('button')].find(e => /^确定/.test(e.textContent.trim()) && e.offsetWidth > 0);
  return b ? b.textContent.trim() : 'none';
})  //期望: "确定 (1)"
```

**⚠️ 重要**：注入后弹窗显示"确定 (1)"表示图已注册，但**封面还没设好**——必须点确定。

#### 3.2.4 步骤 4：点确定（CDP）

```javascript
// CDP
(function(){
  var b = [...document.querySelectorAll('button')].find(e => /^确定/.test(e.textContent.trim()) && e.offsetWidth > 0);
  if (!b) return 'NOT FOUND';
  b.click();
  return 'clicked: ' + b.textContent.trim();
})()
```

**点确定后前端自动触发**：
- `h2tcbox.baidu.com/ztbox?...&appname=baijiahao` → 带 `cover_confirm` 的追踪事件
- `baijiahao.baidu.com/pcui/picture/processproxy` POST → `action[0]=save&base64=...` → 返回 `errno:0` + CDN 图片 URL
- `fclog.baidu.com/log/weirwood?type=perf` → 性能日志

#### 3.2.5 步骤 5：验证封面已设好

**❌ 错误验证**：读 `.FeEditorApp-_73a3a52aab7e3a36-content` 的文字——这永远返回 empty，不能反映封面状态。

**✅ 正确验证**：检查封面预览区域的 `<img>` 标签。

```javascript
// CDP / browser-use
(function(){
  var imgs = [...document.querySelectorAll('[class*=_73a3a52aab7e3a36] img')]
    .filter(e => e.naturalWidth > 0);
  return JSON.stringify({
    coverSet: imgs.length > 0,   // true = 封面设好了
    w: imgs.length > 0 ? imgs[0].naturalWidth : 0,
    h: imgs.length > 0 ? imgs[0].naturalHeight : 0
  });
})// 期望: {"coverSet":true,"w":429,"h":286} (尺寸因图而异)
```

同时封面区域会出现「编辑」「更换」按钮：
```javascript
var hasReplaceBtn = [...document.querySelectorAll('*')].some(e =>
  e.textContent.trim() === '更换' && e.offsetWidth > 0 && e.offsetWidth < 150
);
// true = 封面设好了
```

### 3.3 替代方案（如果 browser-use 不可用）

当 browser-use 无法安装/连接时，可以直接用 **CDP + 页面内 fetch 调 processproxy API** 来保存图片到账号素材，然后手动/自动发布。

```javascript
// 读图片 → base64 → 调 processproxy API
// 在 browser-use 会话的 js() 内执行（带 session cookie）
(async function(){
  // 先把图片 base64 存到 window 变量
  // (Agent 需先把图片 base64 注入为 window.__b64)
  var form = new FormData();
  form.append('action[0]', 'save');
  form.append('base64', window.__b64);
  var r = await fetch('/pcui/picture/processproxy', {
    method: 'POST', body: form, credentials: 'include'
  });
  var t = await r.text();
  return t;  // 成功: {"errno":0,"errmsg":"success","ret":{"url":"https://baijiahao.baidu.com/bjh/picproxy?param=..."}}
})()
```

返回的 `ret.url` 就是 CDN 图片 URL。但注意：这只保存到素材库，**不等于设为文章封面**——设为封面仍需走 browser-use 流程或单独调用封面设置接口（如存在）。

### 3.4 异常处理
- 弹窗没出来 → 重新 scrollIntoView + getBoundingClientRect + browser-use 点
- 弹窗出现但 file input 找不到 → DOM 渲染慢，等 2s 重新 querySelector
- 注入后 N 仍为 0 → nodeId 可能失效（弹窗重渲染过），重新取 nodeId
- 点确定后封面预览区仍无 img → processproxy 可能返回 errno≠0，检查响应
- 没图片素材 → 停下来问用户，不强行继续
- browser-use 不可用 → 走 3.3 替代方案（processproxy API）

---

## 4. 当前阶段：发布

### 4.1 前置检查
- [ ] 封面已加（见 §3.2.5 验证通过，封面预览区有 img）
- [ ] 正文已写入（`.word-count-holder` 字数 > 0，且 `getContentTxt().length > 0`）
- [ ] 发布按钮是 `.cheetah-btn-primary`（不是 `.cheetah-btn-default`）

### 4.2 验证标准
- URL 跳转到 `/rc/clue`
- 或页面出现 "提交成功，正在审核中"

### 4.3 方法

```javascript
// CDP
var btns = [...document.querySelectorAll('button')].filter(b => b.offsetWidth > 0);
var publish = btns.find(b => b.className.includes('cheetah-btn-primary') && b.textContent.trim() === '发布');
if (!publish) { /* 没找到 — 前置检查可能没通过 */ }
else if (publish.disabled) { /* 按钮 disabled → 封面没加成功 */ }
else {
  publish.click();
}
// 等待 URL 变化（最多 5-8 秒）
// 成功：URL 含 /rc/clue，页面出现 "提交成功，正在审核中"
```

### 4.4 已知弹窗 + 对应操作

| 弹窗文字 | 含义 | 操作 |
|---------|------|------|
| "您的正文少于200字，...是否确认发布？" | 字数预警 | 点「确定」继续发布 |
| "请添加封面"（toast） | 封面没加成功 | 回到 §3 重加封面 |
| 其他弹窗 | 未知 | 截图 + 报告用户 |

### 4.5 异常处理
- 按钮 disabled → 封面没加，回到 §3
- 点完页面不动 + 无提示 → 字数 = 0 或页面异常，检查字数；reload
- 发布 500 错误 → 服务端异常，重试 1 次 → 还不行 → 点「存草稿」保存
- 跳到未知页面 → 截图 + 报告用户

### 4.6 兜底
- 主路径：发布
- 一级兜底：点「定时发布」检查时间选项
- 二级兜底：点「存草稿」保留进度，退出
- 最终：报告用户当前状态（URL + 截图）

---

## 5. 健康检查方法论

> 每一步操作后都要验证。发现"不对劲就立刻停"，不要继续往下跑。

### 5.1 DOM 状态 vs 截图
- ❌ 不要信封面区域 `.innerText` 文字判断封面是否设好 → 永远返回 empty，不准
- ✅ 封面设好的唯一可靠指标：`[class*=_73a3a52aab7e3a36] img` 的 `naturalWidth > 0`
- ✅ 字数统计：`.word-count-holder` 是 UEditor 内部统计，可信（但异步，setContent 后等 2-3 秒）
- ✅ 正文真实内容：`window.editor.getContentTxt()` 从 UEditor 实例读回，可信
- ✅ 标题真实内容：`window.editor.__bjh_news_getTitle()` 从实例读回
- ✅ 截图最终兜底：CDP 截图 + MCP 识图（但注意：browser-use 和 CDP 截图都可能因权限渲染失败，验证以 DOM 为准）

### 5.2 等待策略
- 页面 SPA：等 `window.editor` 出现（最多 5s）
- browser-use 点击后弹窗：等弹窗 DOM `.cheetah-upload-select` 出现（最多 8s）
- 图片注入后 N=1：等按钮文字变成"确定 (N)"（最多 5s）
- 字数统计同步：setContent 后等 2-3 秒再读
- 发布后跳转：等 URL 变化（最多 8s）
- 每一档最多等 1 次，超时就停

---

## 6. 错误分级

| 级别 | 处理 | 触发条件 |
|------|------|---------|
| L1 等重试 | 等 2s + 重试 1 次 | SPA 没加载、DOM 慢 |
| L2 重新初始化 | 刷新页面 + 重走 | selector 失效 |
| L3 全杀重启 | 杀 chrome → 重开 .lnk → 重走 | Chrome 异常 |
| L4 用户介入 | 存草稿 + 截图 + 报告用户 | 登录态丢失、素材缺失、服务端 500 |

---

## 7. 已知踩坑表（含 2026-07-19 重大发现）

| 坑 | 根因 | 修复 | 状态 |
|----|------|------|------|
| title 叠加写入 | skill v1 用了 `collapseToStart()` | 去掉，或改用 `__bjh_news_setTitle` | ✅ 已修复 |
| 正文字数 = 0（立即读） | UEditor 字数统计是异步的 | setContent 后等 2-3 秒再读 | ✅ 已修复 |
| 内容叠加（旧+新） | `setContent` 语义是追加 | 先 `setContent('')` 清空，再写入 | ✅ 已修复 |
| 封面无法加载（CDP click） | `el.click()` 是非受信事件，Chrome 拦截 file 弹窗 | **browser-use `click_at_xy` 物理点击** | ✅ 重大发现 |
| 封面无法加载（CDP dispatchMouseEvent） | 百家号 cheetah-upload 只响应真实 UIA，不受 CDP 鼠标事件 | 同上 | ✅ 重大发现 |
| 注入图片后封面不显示 | 之前认为需要系统弹窗 | 直接 `setFileInputFiles` 喂文件 + 点确定即可 | ✅ 重大发现 |
| 封面验证读 `.innerText` 永远 empty | DOM 选择器选错 | 改读 `[class*=_73a3a52aab7e3a36] img` 的 `naturalWidth` | ✅ 重大发现 |
| 选择封面坐标每次都变 | 页面滚动后 getBoundingClientRect 变 | 每次操作前重新 `scrollIntoView` + 取坐标 | ✅ 重大发现 |
| 注入时 nodeId 失效 | 弹窗重渲染后旧 nodeId 失效 | 重新 `DOM.getDocument` + `querySelector` 取新 nodeId | ✅ 已修复 |
| browser-use 编码乱码 | Windows 终端 UTF-8 编码问题 | 忽略乱码（命令实际执行成功），看结果验证 | ✅ 已知 |
| 发布按钮 selector 错 | skill v1 写 `.cheetah-btn-prima`（不存在） | 改 `.cheetah-btn-primary` | ✅ 已修复 |
| 写法把 UEditor 当 Lexical | skill v1 概念错误 | 整篇重写 | ✅ 已修复 |

---

## 8. 调试速查（出 Bug 时的排查顺序）

1. **URL 对不对**？→ 含 `baijiahao.baidu.com/builder/rc/edit`？
2. **`window.editor` 存在吗**？→ 不存在就是没初始化完，等 5s 或刷新
3. **标题读回 = 写入值吗**？→ 不等说明 `__bjh_news_setTitle` 失败或被覆盖
4. **`getContentTxt().length > 0` 吗**？→ 0 就是正文没写进去（等 3s 后再确认，异步）
5. **字数统计 DOM 同步了吗**？→ setContent 后立即读是 0 是正常的，等 2-3 秒
6. **封面上有 `<img>` 且 `naturalWidth > 0` 吗**？→ 没有就是封面没设好（别读 innerText）
7. **browser-use 连接了吗**？→ 封面阶段必须有 browser-use 才能开弹窗
8. **"选择封面"坐标在视口内吗**？→ y > innerHeight 要先 scrollIntoView
9. **发布按钮 disabled 吗**？→ disabled 说明封面没加成功

---

## 9. browser-use + CDP 混合模式说明

本 skill 要求两种工具协同，各司其职：

| 工具 | 职责 | 何时用 |
|------|------|--------|
| **browser-use** | 物理坐标点击（UIA 受信事件） | **仅 §3.2.2 打开封面弹窗**（CDP 做不了的事） |
| **CDP**（cdp-client.js / browser-use 的 js()） | DOM 读写、API 注入、验证 | 写标题、写正文、注入图片、点确定、点发布、一切验证 |

**browser-use 调用模板**：
```bash
browser-use <<'PY'
# 物理点击
click_at_xy(x, y)
# DOM 查询（返回 JSON 字符串）
r = js("document.title")
print(r)
# 带等待的条件循环
import time
for i in range(8):
    if js("!!document.querySelector('.cheetah-upload-select')"):
        print("OK"); break
    time.sleep(1)
PY
```

**坐标决策流程**（每次封面阶段必走）：
```
1. CDP: scrollIntoView + getBoundingClientRect → 拿到实时 (x, y)
2. 检查 y 是否在 [0, innerHeight] 内 → 否则重新 scroll
3. browser-use: click_at_xy(x, y)
4. 等待 .cheetah-upload-select 出现 → 没出现则重取坐标
```

---

## 10. 与其他平台的关键差异

| 对比项 | 头条号 | 百家号 |
|--------|--------|--------|
| 编辑器架构 | contenteditable div | UEditor (FeEditorApp) |
| 标题写入 | native setter + input event | `__bjh_news_setTitle` API |
| 正文写入 | `innerText =` 直写 | `setContent(html)` API |
| 验证手段 | 读回 innerText | `getContentTxt()` + 字数 DOM |
| 发布按钮 | 预览+确认 两步 | 直接点发布 + 弹窗 |
| 封面 | 可选/无封面也可发 | 必填（不加点不动） |
| 封面入口 | 点"选择封面"即可（CDP 能开） | **只能 browser-use 物理点开** |
| 封面上传 | 直接上传即可 | 注入 + 点确定走 processproxy |
| 封面验证 | innerText 含"更换" | img naturalWidth > 0（innerText 永远 empty） |

---

## 11. 完整跑通的最简流程（Agent 参考）

下面是 Agent 执行时的最小决策树，用于对照现场状态快速判断：

```
开始
  │
  ├─ 0. 验证入口 (URL + window.editor + browser-use 在位)
  │
  ├─ 1. 写标题
  │   └─ window.editor.__bjh_news_setTitle('...')
  │   └─ 验证: __bjh_news_getTitle() === '...'
  │
  ├─ 2. 写正文
  │   └─ setContent('') 清空 → setContent('<p>...</p>')
  │   └─ 验证: getContentTxt().length > 0（等 3s）
  │
  ├─ 3. 封面（关键！）
  │   ├─ CDP: scrollIntoView + getBoundingClientRect → (x, y)
  │   ├─ browser-use: click_at_xy(x, y)
  │   ├─ 等待 .cheetah-upload-select 出现
  │   ├─ CDP: DOM.setFileInputFiles(图片路径)
  │   ├─ 等待按钮变"确定 (1)"
  │   ├─ CDP: button.click() 点确定
  │   └─ 验证: img naturalWidth > 0（封面预览区）
  │
  ├─ 4. 发布
  │   └─ CDP: 找 .cheetah-btn-primary 文字"发布" → click
  │   └─ 验证: URL 含 /rc/clue，或出现"提交成功，正在审核中"
  │
  └─ 结束（URL 在 /rc/clue = 成功）
```

---

## 12. 实测通过的证据

- 2026-07-19 两轮完整发布：
  - 第 1 篇：《断桥铝门窗怎么选？5个实用技巧帮你避坑省钱》→ 封面门头照 → 提交成功
  - 第 2 篇：《门窗密封胶条多久换一次？出现这些信号就该换了》→ 封面门头照 → 提交成功
- 截图证据：`C:/Users/Administrator/.claude/bjh_published.png`、`bjh_published_2.png`
- Network 抓包确认：手动流程与自动化流程发出**完全一样的 3 个 POST**（cover_confirm + processproxy + perf）
