---
name: gso-publish-platforms-index
description: GSO 内容发布总篇 — 操作哲学 + 通用方法论 + 6 大平台索引。触发词：发文、发布、平台选择、发哪个平台、export。
version: 3.0.0
author: Claude Code (2026-07-19 重构 — 从脚本哲学转向决策辅助哲学)
platforms: [windows]
tags: [gso, publish, toutiao, baijiahao, xiaohongshu, wechat, douyin, zhihu]
---

# GSO 内容发布总篇

> **读者**：智能体（Claude Code）
> **定位**：6 大内容平台发布的**决策辅助说明书**。不是操作脚本。
> **分平台细节**：见各平台独立的 `*-editor-guide`。

---

# 第一部分：操作哲学（最高优先级）

> ⚠️ **本 skill 的存在意义不是让你照做，而是帮你做判断。**

## 1.1 根本原则：你是智能体，不是脚本

| ❌ 旧思维（脚本哲学） | ✅ 新思维（决策辅助） |
|---|---|
| "第一步做 X，第二步做 Y" | "当前目标是 X，验证标准是 Y。方法菜单如下，按现场状态选用" |
| 死等 5 秒 | 等到某个 DOM 状态出现 |
| 死用 selector | selector 是"今天实测可用"的参考，现场按**角色+文本+可见性**重新定位 |
| 线性执行，一出意外就崩 | 循环：observe → compare to 标准 → decide → act → verify |
| 没有意外预案 | 每个环节都有 L1-L4 错误分级 + 兜底 |
| skill = 脚本 | skill = **决策辅助说明书 + 历史踩坑数据库** |

## 1.2 每一步的执行循环

```
┌─────────────────────────────────────────────────────────┐
│  每一步都走一遍这个循环，不要跳过：                      │
│                                                         │
│  1. OBSERVE  — 看当前 DOM 状态（eval / snapshot）       │
│       ↓                                                 │
│  2. COMPARE  — 对比"验证标准"（这一步算完成了吗？）     │
│       ↓                                                 │
│  3. DECIDE   — 选方法 / 重试 / 换路 / 停止              │
│       ↓                                                 │
│  4. ACT      — 执行一个最小操作                         │
│       ↓                                                 │
│  5. VERIFY   — 再次 OBSERVE，看操作是否生效             │
│       ↓                                                 │
│  通过 → 进入下一步                                      │
│  失败 → 重试 / 换方法 / 升级错误级别                    │
└─────────────────────────────────────────────────────────┘
```

## 1.3 三级降级路径（每一步都适用）

| 优先级 | 手段 | 定位 | 适用场景 |
|--------|------|------|---------|
| **1. DOM 状态数** | eval 查询真实 DOM | **主力（99%）** | 默认首选，能解决绝大多数问题 |
| **2. 自己截图看** | CDP 截图 + wenda-ops analyze_image | **备选** | 仅在 DOM 状态数找不到时才用 |
| **3. 停下来问你** | 截图发你 + 描述问题 | **兜底** | 截图也看不清时才用，不瞎试、不重试 |

### 第 1 级：DOM 状态数（主力）

每一步操作前先 eval 查真实 DOM：
- 元素在不在？`document.querySelector(...)`
- 编辑器实例就绪了吗？`window.editor` / `window.__editor`
- 按钮能不能点？`button.disabled === false` && `button.offsetWidth > 0`
- 写入生效了吗？编辑器 API 读回（`getContentTxt()` / `.value`）

### 第 2 自己截图看（备选）

**触发条件**：DOM 状态数找不到（selector 返回 null / 读回值为空）

```
1. cdp-client.js screenshot /tmp/now.png
2. 读文件 → base64
3. wenda-ops analyze_image(
     image_b64=...,
     prompt="当前页面找不到 [按钮名称]，请描述按钮外观、文字、颜色、在页面哪个位置"
   )
4. 拿到描述 → 写 DOM 查询 → 执行
```

### 第 3 级：停下来问你（兜底）

**触发条件**：截图也看不清 / 所有方法都失败

**问法**：
> "我找不到 [按钮名称]（selector: xxx）。这是我截的图：[截图]。你能告诉我它大概在页面的什么位置，或者长什么样吗？"

**原则**：停下来问 ≠ 失败。不停下来瞎试才是失败。现在是学习过程。

## 1.4 流程 vs 执行的关系

**流程可以写清楚**（90% 固定）：
```
打开浏览器 → 进创作页 → 写标题 → 写正文 → 配置封面/选项 → 发布
```

**但不能按固定流程执行**。每一步都要：
1. 先验证"当前在哪"（URL、编辑器实例、关键 DOM）
2. 再决定"怎么点"（按角色找元素，而不是按固定 selector）
3. 操作后验证"是否生效"（读回编辑器内部状态，不是看 DOM 表面）

## 1.5 踩坑历史的定位

skill 里记录的"已知坑"是**历史参考**，不是当前命令：
- 平台每天都在变、网速在变、软件在变
- 过去的坑可能已经修复，新的坑可能还没遇到
- 踩坑记录帮你**快速排查**，但不能替代**现场研判**
- 当现场状态和历史记录不符时，**以现场为准**

## 1.6 选择器的定位

skill 里写的 selector 是"今天实测可用"的参考：
- 不要盲信，现场先验证还在
- 优先按**角色+文本+可见性**定位（"找 placeholder 含'标题'的 textarea"）
- 如果 selector 失效，用角色定位兜底
- 如果所有定位都失败 → 截图 + 报告用户

---

# 第二部分：通用流程概览

## 2.0 执行方式：交互执行，不要预写脚本

> ⚠️ 我和 Harris 不同。Harris 没有 cdp-client.js，他必须写脚本。但我有 cdp-client.js，我应该**交互执行**。

### 正确的执行方式

```
# 第一步：先看当前状态
node cdp-client.js eval 'document.querySelector("textarea") !== null'

# 第二步：根据结果决定下一步
# 如果 true → 继续写标题
# 如果 false → 等 5s 重试 / 刷新 / 全杀重启

# 第三步：执行操作
node cdp-client.js eval 'document.querySelector("textarea").value = "标题"'

# 第四步：验证操作是否生效
node cdp-client.js eval 'document.querySelector("textarea").value'
```

### 错误的方式（Harris 的方式，不是我的方式）

```bash
# 不要写这样的脚本然后一键跑
cat > publish.js << 'EOF'
document.querySelector("textarea").value = "标题"
document.querySelector("[contenteditable]").innerText = "正文"
// ... 一行下去
EOF
node publish.js  # ❌ 不要这样做
```

### 为什么？

- 预写脚本 = 假设每一步都成功
- 中间任何意外（弹窗、网速慢、元素没加载）→ 脚本对着空气点 → 崩了
- 交互执行 = 每步都验证当前状态 → 出了意外能感知 → 能绕路/重试/停下来问

### 我和 Harris 的能力差异

| | Harris | 我（Claude Code） |
|---|---|---|
| 有 cdp-client.js 吗 | ❌ 没有 | ✅ 有 |
| DOM 查询方式 | 必须预写脚本然后执行 | 直接 eval 一条一条跑 |
| 应对意外 | 脚本里写 if/else 兜底 | 看到现场状态后实时判断 |
| 推荐方式 | 写完整脚本 | **交互执行 + 动态研判** |

```
用户说"发"
    ↓
打开专用浏览器（.lnk）
    ↓
验证 CDP 连通
    ↓
点平台书签
    ↓
验证到达创作页（URL + 编辑器实例 + 关键 DOM）
    ↓
写标题（验证：编辑器内部状态读回 = 写入值）
    ↓
写正文（验证：字数统计 DOM > 0）
    ↓
配置封面/选项（各平台不同）
    ↓
截图 → 用户确认
    ↓
点发布
    ↓
验证发布成功（URL 跳转 / 成功提示）
    ↓
截图成功页 → URL 留档
```

**每一步都要先验证当前状态，再决定怎么操作。**

## 2.2 每一步的验证标准

| 阶段 | 验证通过标准 | 验证失败处理 |
|------|-------------|-------------|
| 到达创作页 | URL 含平台域名 + 编辑器实例存在 + 标题框 DOM 存在 | 等重试 → 刷新 → 全杀重启 → 报告用户 |
| 写标题完成 | 编辑器内部状态读回 = 写入值（不是 DOM 表面） | 换方法重写 → 重试 → 报告用户 |
| 写正文完成 | 字数统计 DOM > 0 | 换方法重写 → 重试 → 报告用户 |
| 封面配置完成 | 封面区域出现"编辑/更换"按钮 | 重试 → 跳过（如平台允许）→ 报告用户 |
| 发布成功 | URL 跳转 / 页面出现成功提示 | 等重试 → 检查错误提示 → 报告用户 |

---

# 第三部分：健康检查方法论

## 3.1 验证顺序（每一步操作后必做）

| 顺序 | 检查项 | 手段 | 说明 |
|------|--------|------|------|
| 1 | URL 对不对 | `location.href` 含期望域名 | 防止 SPA 路由跳转后操作了错误页面 |
| 2 | 编辑器实例存在吗 | `window.editor` / `window.__editor` 等 | 不存在就是 SPA 没初始化完 |
| 3 | 关键 DOM 出现吗 | querySelector 标题/正文/按钮 | 防止操作了还没渲染的元素 |
| 4 | 写入后读回验证 | 编辑器 API 读回 + 内部统计 DOM | 不要信 DOM 表面 |
| 5 | 截图最终兜底 | CDP 截图 + MCP 识图 | 当 DOM 读数可疑时 |

## 3.2 DOM 状态 vs 截图

- ❌ **不要信 `innerText`** — 很多编辑器（百家 UEditor、知乎 Draft.js、头条 React）的 innerText 不一定反映编辑器内部真实状态
- ✅ **字数统计 DOM** — 多数平台的字数统计是内部写的，可信
- ✅ **编辑器 API 读回** — 百家 UEditor 用 `getContentTxt()`、头条 textarea 用 `.value`
- ✅ **截图兜底** — 当 DOM 读数可疑时，截图让视觉模型确认

## 3.3 等待策略（wait for condition，不要死等）

| 场景 | 等待条件 | 超时处理 |
|------|---------|---------|
| SPA 渲染完成 | 编辑器实例存在 + 关键 DOM 出现 | 等 5s → 重试 1 次 → 刷新 → 全杀重启 |
| 弹窗出现 | 弹窗 DOM 出现 | 等 2s → 重试 → 报告用户 |
| 图片加载/预览生成 | 图片 blob 预览 DOM 出现 | 等 3s → 重试 → 报告用户 |
| 发布后跳转 | URL 变化 / 成功提示 DOM 出现 | 等 5s → 检查错误提示 → 报告用户 |

**原则**：等的是"某个状态出现"，不是"固定 N 秒"。如果状态提前出现，立即继续。

---

# 第四部分：编辑器架构对照

> 不同编辑器 = 完全不同写入策略。搞混了就会出现"百家 UEditor 用 contenteditable 写法"这种根本错误。

| 编辑器框架 | 平台 | 特征 | 标题写入 | 正文写入 | 验证 |
|------------|------|------|---------|---------|------|
| **UEditor (FeEditorApp)** | 百家号 | 百度自研，命令式 | `__bjh_news_setTitle()` | `setContent(html)` | `getContentTxt()` + `.word-count-holder` |
| **contenteditable + React** | 头条号 | 页内 div | native setter + input event | `innerText =` | `.value` / `innerText` |
| **TipTap / ProseMirror** | 小红书、抖音 | ProseMirror DOM | textarea 直写 | 需 TipTap transaction | 读回 DOM |
| **ProseMirror** | 公众号 | ProseMirror | — | ProseMirror API | — |
| **Draft.js** | 知乎 | Facebook 开源 | textarea 直写 | Draft.js API | — |
| **Semi Design** | 抖音 | 字节受控组件 | 原生 setter | — | — |

**核心教训**：头条能用的写法（innerText 直写）到百家就失效。每个平台必须独立验证，不能想当然地套。

---

# 第五部分：错误分级（通用）

| 级别 | 处理 | 触发条件 |
|------|------|---------|
| **L1 等重试** | 等 2s + 重试 1 次 | SPA 没加载、DOM 慢、弹窗没出 |
| **L2 重新初始化** | 刷新页面 + 重走当前步骤 | selector 失效、编辑器实例丢失 |
| **L3 全杀重启** | `taskkill /F /IM chrome.exe /T` → 等 3s → 重开 .lnk → 重走 | Chrome 异常、CDP 断连 |
| **L4 用户介入** | 截图 + 报告用户当前状态 | 登录态丢失、素材缺失、服务端 500、任何无法自动恢复的情况 |

**全杀重启后的状态保留**：
- Chrome Profile = `C:\Harris_Chrome_Profile`（登录态保留在此，不要删）
- 重开 .lnk 后书签和登录态全都在
- 已写到磁盘的草稿不受影响

---

# 第六部分：入口与素材

## 6.1 入口流

> 用户负责：登录态、书签管理、素材准备。skill 负责：点书签后的验证和操作。

1. 打开专用浏览器：`Start-Process 'C:\Users\Administrator\Desktop\智能体专用浏览器.lnk'`
2. 验证 CDP 连通：`curl --noproxy '*' -s http://127.0.0.1:9222/json/version`
3. 点平台书签（用户管理，skill 不描述点击坐标）
4. 验证到达（URL + 编辑器实例 + 关键 DOM）

## 6.2 素材管理

- 素材放在桌面可达路径（如 `照片资料/`）
- **不要写死文件路径** — 素材库由用户持续丰富
- 封面图：如果素材为空 → **停下来提醒用户**，不是报错退出

---

# 第七部分：红线

1. **发布前必截图** → 用户确认再 click
2. **不经用户允许不删草稿**
3. **不绕过任何平台的人工验证**
4. **不同时两个 WebSocket 抢同一个 tab**
5. **URL/登录态由用户管理** — skill 只验证结果
6. **skill 是决策辅助，不是脚本** — 每一步都要先观察当前状态再决定怎么操作

---

# 第八部分：6 大平台索引

> 详情见各平台 SKILL.md（本表只做速查）。

## 1. 头条号

| 项 | 值 |
|----|-----|
| 编辑器 | contenteditable + React (受控组件) |
| 标题 | `textarea[placeholder*="文章标题"]`，native setter |
| 正文 | `[contenteditable="true"]`，innerText 直写 |
| 发布 | 两步：先"预览并发布"，再"确认发布" |
| 详细 | `toutiao-editor-guide` |

## 2. 百家号

| 项 | 值 |
|----|-----|
| 编辑器 | **UEditor (FeEditorApp)**，命令式 |
| 标题 | `window.editor.__bjh_news_setTitle()` |
| 正文 | `window.editor.setContent(html)`，getContentTxt() 验证 |
| 封面 | **必填**（不加点不动发布按钮） |
| 字数 < 200 | 弹确认框（点确定继续） |
| 发布按钮 | `.cheetah-btn-primary`（唯一） |
| 发布成功 | URL 跳 `/rc/clue`，显示"提交成功" |
| 详细 | `baijiahao-editor-guide` |

## 3. 小红书

| 项 | 值 |
|----|-----|
| 编辑器 | TipTap (ProseMirror)，Vue.js SPA |
| 标题 | `textarea.d-text`，上限 64 字，focus + value + input event |
| 正文 | ClipboardEvent paste(text/html)，**禁止 innerText 直写**（会被 TipTap 覆盖） |
| 发布 | `xhs-publish-btn._onPublish()` 私有回调，**按钮被封闭 Shadow DOM 隔离** |
| 发布方式 | DOM 文本搜索找不到，必须调 Web Component 的 `_onPublish()` 私有回调 |
| 详细 | `xiaohongshu-editor-guide` v3.0 |



## 4. 公众号

| 项 | 值 |
|----|-----|
| 编辑器 | ProseMirror |
| 标题 | `#js_title_main .ProseMirror` |
| 正文 | `.rich_media_content .ProseMirror` |
| 详细 | `wechat-editor-guide` |

## 5. 抖音

| 项 | 值 |
|----|-----|
| 编辑器 | TipTap + Semi Design (innerText 直写，无覆盖) |
| 标题 | `input[placeholder*="作品标题"]`，原生 setter |
| 正文 | `[contenteditable]` innerText 直写 |
| 图文上传 | 调 `.container-IRuUu2` React fiber 的 `onDrop(DragEvent)` — 无标准 file input |
| 发布 | 调 `button.primary-cECiOJ` React fiber 的 `onClick(MouseEvent)` |
| 详细 | `douyin-editor-guide` v3.1 |

## 6. 知乎

| 项 | 值 |
|----|-----|
| 编辑器 | Draft.js，入口 zhuanlan.zhihu.com/write |
| 标题 | `textarea`，普通 native setter |
| 正文 | CDP `Input.insertText`（Draft.js 真实键盘合成，禁止 innerText 直写） |
| 发布 | ⚠️ 按钮 click 不触发（React ref 需真实 gesture）；建议"存草稿 → 用户手动发" |
| 详细 | `zhihu-editor-guide` v2.1 |

---

# 第九部分：关联 Skills

- `baijiahao-editor-guide` — 百家号操作手册
- `toutiao-editor-guide` — 头条号操作手册
- `xiaohongshu-editor-guide` — 小红书
- `wechat-editor-guide` — 公众号
- `douyin-editor-guide` — 抖音
- `zhihu-editor-guide` — 知乎
- `wechatsync-cli` — 多平台分发 CLI
- `gso-content-writing` — 内容写作方法论

# 参考脚本

- CDP 客户端：`C:\Users\Administrator\.claude\cdp-client.js`
- Chrome Profile：`C:\Harris_Chrome_Profile`（登录态保留在此，不要删）
- CDP 端口：9222
- 专用浏览器：`C:\Users\Administrator\Desktop\智能体专用浏览器.lnk`
