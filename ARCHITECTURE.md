# 六路通架构详解

## 整体架构

```
用户指令（"发到小红书"）
    │
    ▼
Claude Code（AI 大脑）
    │  加载 skills/ 下的发布知识
    │  执行 OBSERVE → COMPARE → DECIDE → ACT → VERIFY 循环
    │
    ▼
browser-use（浏览器操控层）
    │  CDP 直控 Chrome
    │
    ▼
Chrome（登录态 + 平台页面）
    │  6 个 Tab 分别对应 6 个平台
    │
    ▼
各平台编辑器（UEditor / TipTap / Draft.js ...）
```

## 三层架构

### 第一层：AI 决策层（Claude Code + Skills）

这是最核心的一层。Claude Code 加载 skill 后，不是"按步骤执行"，而是**每步先观察当前页面状态，再决定怎么操作**。

每个 skill 包含：
- **编辑器架构**：这个平台用什么编辑器，内部 API 是什么
- **操作方案**：写标题/写正文/配图/发布的多种方案（按优先级排列）
- **验证标准**：怎么确认操作成功了（编辑器内部状态，不是 DOM 表象）
- **异常处理**：每个环节的故障恢复方案

### 第二层：浏览器操控层（browser-use + CDP）

通过 Chrome DevTools Protocol（CDP）直控浏览器，端口 9222。

- 不依赖 Puppeteer/Selenium，无 webdriver 特征
- 支持 DOM 查询、脚本注入、鼠标事件、文件上传
- 提供 `cdp-client.js` 作为核心交互工具

### 第三层：平台层（6 个独立 Tab）

每个平台一个 Tab，登录态在 Chrome Profile 中持久化。

## 6 平台编辑器差异

| 平台 | 编辑器 | 写标题 | 写正文 | 发图/封面 | 发布 |
|------|--------|--------|--------|----------|------|
| **百家号** | UEditor (FeEditorApp) | 专用 API `__bjh_news_setTitle()` | `setContent(html)` API | 必须 browser-use 真实鼠标点击，CDP 不行 | 普通按钮点击 |
| **小红书** | TipTap / ProseMirror | focus + value + input 事件 | ClipboardEvent paste(text/html) | 内嵌排版工具 | 发布按钮在 Shadow DOM 中，调 `_onPublish()` |
| **抖音** | TipTap + Semi Design | 原生 setter | innerText 直写 | 走 React fiber onDrop 拖拽 | 普通按钮点击 |
| **头条号** | contenteditable + React | textarea native setter | innerText 直写 | 标准 file input | 普通按钮点击 |
| **知乎** | Draft.js | 普通 textarea | CDP `Input.insertText` 模拟键盘合成 | 标准 file input | 按钮点击（React gesture） |
| **公众号** | ProseMirror | ProseMirror 原生 | ProseMirror API | 标准 file input | 普通按钮点击 |

## 发布流程（通用）

```
1. 打开 Chrome（通过 .lnk 快捷方式）
2. 验证 CDP 连接（curl http://127.0.0.1:9222/json/version）
3. 切到目标平台 Tab
4. 验证创作页（URL + 编辑器实例 + 关键 DOM）
5. 写标题（验证编辑器内部状态）
6. 写正文（验证内容长度 > 0）
7. 配图/封面（平台差异最大的一步）
8. 设置选项（标签、分类、原创声明等）
9. 截图给用户确认
10. 点击发布
11. 验证发布成功（URL 跳转 / 成功提示）
12. 截图成功页面 + 保存 URL
```

## 故障恢复机制

```
每一步都走这个流程：

操作失败
    │
    ▼
L1: 等 2-3s 重试一次
    │ 成功 → 继续
    │ 失败
    ▼
L2: 刷新页面，重新定位
    │ 成功 → 继续
    │ 失败
    ▼
L3: taskkill /F /IM chrome.exe /T → 等 3s → 重新打开 Chrome
    │ 成功 → 继续
    │ 失败
    ▼
L4: 截图 + 问用户"当前页面是什么状态？"
```

## 关于 Wechatsync

项目还提供了 Wechatsync CLI 作为备选分发方案，通过 Chrome 扩展 WebSocket 将内容同步到多个平台草稿箱：
- 支持的平台：知乎、百家号、小红书、微信公众号
- 优点：一次操作同步多个平台
- 缺点：只到草稿箱，需要手动点发布；不支持头条号和抖音