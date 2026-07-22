---
name: wechatsync-cli
description: "Wechatsync CLI — 多平台文章同步工具，通过 Chrome 扩展WebSocket桥接操作各平台存草稿。当需要多平台分发、备份、批量同步时调用。触发词：分发、同步、多平台、wechatsync、备份到、发到各平台。"
version: 1.0.0
author: Claude Code (基于 Harris site-content-maintenance 技能)
platforms: [windows]
tags: [wechatsync, chrome, distribution, multi-platform]
---

# Wechatsync CLI 使用指南

> 参考：Harris 的 `site-content-maintenance` Skill<br>
> 功能：把一篇 Markdown 文章**同步**到多个平台**存为草稿**（不是发布，官方限制）

## CLI 安装

```bash
# 用 npx 临时调用，不装全局包
WECHATSYNC_TOKEN=<token> npx -y @wechatsync/cli sync \
  -p zhihu,baijiahao \
  -t "文章标题" \
  "C:/Users/Administrator/Desktop/创作内容/日期/文件.md"
```

## Token

```
6769b820-e1bf-4aa5-9a0b-333bc9d09070
```

## 已验证平台

| 平台 | 状态 | 备注 |
|------|------|------|
| 知乎 | ✅ 秒过存草稿 | 最快最稳 |
| 百家号 | ✅ 秒过存草稿 | 稳定 |
| 抖音图文 | ✅ 秒过存草稿 | 稳定 |
| 微信公众号 | ✅ 秒过存草稿 | 需扫码确认 |
| 头条号 | ❌ | "无头条广告权限" |
| 小红书 | ❌ | 卡住（平台交互问题） |

## ⚠️ 重要认知

1. **存草稿 ≠ 发布**：几乎所有平台只支持存草稿，发布必须用户手动点
2. **MCP 有时失败**：改用 CLI 更稳定（npx 临时调用）
3. **CLI 环境变量**：`WECHATSYNC_TOKEN=...`
4. **Proxy 绕过**：no_proxy=127.0.0.1,localhost

## 工作流程

```
1. 用户确认内容 → 说"发"
2. CLI 调用 wechatsync sync → 存到目标平台（草稿箱）
3. 用户登录各平台 → 手动点发布
```

## 平台优先级

1. 装修搜索大、本地精准 → 小红书
2. 长尾流量 → 知乎
3. 搜索收录 → 百家号
4. 本地推荐 → 头条号
5. 熟人间转发 → 微信公号
