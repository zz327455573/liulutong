# 六路通 · AI 多平台内容发布工具包

**让 AI 自己写文章、自己发到六个平台。**

六路通是一套基于 Claude Code 的 AI 发布工具包。它不是脚本，不是定时任务——它是一个**能自主决策的 AI 发布系统**。告诉它"写一篇关于XX的文章发到小红书和抖音"，它自己打开浏览器、操作编辑器、写标题正文、配图排版、点击发布，全程不需要你碰键盘。

---

## 覆盖平台

| 平台 | 编辑器类型 | 状态 |
|------|-----------|------|
| **小红书** | TipTap / ProseMirror | ✅ 稳定 |
| **抖音** | TipTap + Semi Design | ✅ 稳定 |
| **百家号** | UEditor（百度自研） | ✅ 稳定 |
| **头条号** | contenteditable + React | ✅ 稳定 |
| **知乎** | Draft.js | ✅ 稳定 |
| **微信公众号** | ProseMirror | ✅ 稳定 |

---

## 跟其他工具的核心区别

| 特性 | 六路通 | 其他发布工具 |
|------|--------|------------|
| **决策方式** | AI 实时观察 DOM 状态，按当前页面决定下一步 | 固定脚本 + 固定 selector + 固定 sleep |
| **编辑器操作** | 每个平台编辑器差异全部摸透，用对应 API 操作 | 统一 innerText，部分平台写不进去 |
| **故障恢复** | 三级自动恢复（重试 → 刷新 → 杀 Chrome 重开） | 失败就报错，没人管 |
| **平台改版** | 大概率能扛住，AI 会自适应 | 改版必死，等人修 |
| **操作方式** | 自然语言指挥 Claude Code | 需要写代码/配脚本 |
| **浏览器控制** | CDP 直控 Chrome，Puppeteer/Selenium 特征 | 容易被检测 |

---

## 核心理念：观察者决策，不是脚本执行

传统工具是"第一步点X，第二步等5秒，第三步写Y"——平台改版就死。

六路通是每步都先问"当前页面是什么状态？"再决定怎么操作：

```
OBSERVE → COMPARE(对照标准状态) → DECIDE(选方法/重试/升级) → ACT → VERIFY
```

**每步都验证**：写标题后查编辑器内部状态确认写进去了，不是看 DOM 推测。
**每步都兜底**：失败了自动升级处理等级，不是直接报错让你修。

**三级故障恢复：**

| 等级 | 操作 | 适用场景 |
|------|------|---------|
| **L1 重试** | 等 2-3s 再试一次 | SPA 还没渲染完、编辑器异步初始化 |
| **L2 刷新** | 刷新页面，重新定位 | 页面状态不对、selector 失效 |
| **L3 杀 Chrome 重开** | 全杀 Chrome 进程，重新打开 | Chrome 异常、CDP 断开 |
| **L4 求助用户** | 截图问用户"当前是什么状态？" | 登录态丢失、验证码、无法自动恢复 |

---

## 快速开始

### 环境要求

- Windows 电脑（天翼云电脑、阿里云电脑、本地 PC 均可）
- Claude Code 桌面版
- Chrome 浏览器
- 各平台已登录的账号

### 安装

```bash
# 1. 克隆项目
git clone https://github.com/zz327455573/liulutong.git

# 2. 安装 Claude Code 技能
# 将 skills/ 下的所有目录复制到 Claude Code 的 skills 目录
cp -r skills/* ~/.claude/skills/

# 3. 配置 Chrome 远程调试
# 启动 Chrome 时加上 --remote-debugging-port=9222
# 或者使用配套的 .lnk 快捷方式

# 4. 配置 CLAUDE.md
# 将 config/CLAUDE.md 复制到 ~/.claude/
cp config/CLAUDE.md ~/.claude/

# 5. 搞定
# 对 Claude Code 说：帮我把这篇文章发到小红书和抖音
```

---

## 项目结构

```
liulutong/
├── README.md                    # 你正在看这个
├── ARCHITECTURE.md              # 架构详解
├── install.md                   # 完整安装指南
├── skills/                      # Claude Code 技能（核心）
│   ├── gso-publish-platforms-index/  # 总架构 + 6 平台速查
│   ├── baijiahao-editor-guide/       # 百家号操作手册
│   ├── douyin-editor-guide/          # 抖音操作手册
│   ├── toutiao-editor-guide/         # 头条号操作手册
│   ├── wechat-editor-guide/          # 公众号操作手册
│   ├── xiaohongshu-editor-guide/     # 小红书操作手册
│   ├── zhihu-editor-guide/           # 知乎操作手册
│   ├── browser-use/                  # 浏览器操控基底
│   └── wechatsync-cli/               # Wechatsync 分发工具
├── scripts/                     # CDP 浏览器操控脚本
│   ├── cdp-client.js                 # CDP 客户端核心
│   ├── baijiahao/                    # 百家号专用脚本
│   ├── douyin/                       # 抖音专用脚本
│   ├── zhihu/                        # 知乎专用脚本
│   └── utils/                        # 通用工具脚本
└── config/                      # 配置文件
    └── CLAUDE.md
```

---

## 使用示例

```bash
# 对 Claude Code 说一句就行：

"帮我把这篇文章发到小红书和百家号"

"写一篇关于门窗选购的公众号文章，发出去"

"把我桌面上的 装修避坑指南.md 发到抖音和头条"

"检查一下小红书有没有发布成功"
```

AI 会自己：打开 Chrome → 验证 CDP 连接 → 切到对应平台 Tab → 验证创作页 → 写标题 → 写正文 → 配图排版 → 预览 → 发布 → 截图验证成功。

---

## 注意事项

- 各平台需要提前登录，登录态保存在 Chrome Profile 中
- 首次使用某个平台前，AI 会先验证编辑器状态
- 发布操作建议有人看着，AI 会截图给你确认后再点发布
- 各平台编辑器会更新，但观察者模式能自适应大部分变化

---

## 开源协议

MIT

## 作者

[zz327455573](https://github.com/zz327455573)

## 相关项目

- [agent-keep](https://github.com/zz327455573/agent-keep) — 持久化 Agent 网关，让 Claude Code / Codex / AGY 长期在线