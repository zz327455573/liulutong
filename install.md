# 六路通安装指南

## 环境要求

| 项目 | 要求 |
|------|------|
| 操作系统 | Windows 10/11（天翼云电脑、阿里云电脑、本地 PC 均可） |
| Claude Code | 桌面版（v0.2.0+） |
| Chrome | 最新版 |
| 网络 | 各平台可正常访问 |

## 第一步：安装 Claude Code

如果你还没有 Claude Code：

1. 下载安装 [Claude Code 桌面版](https://claude.ai/code)
2. 登录你的 Claude 账号
3. 确认终端中 `claude` 命令可用

## 第二步：克隆项目

```bash
git clone https://github.com/zz327455573/liulutong.git
cd liulutong
```

## 第三步：安装技能

将项目的 skills 复制到 Claude Code 的 skills 目录：

```bash
# 假设 Claude Code 的 skills 目录在 ~/.claude/skills/
cp -r skills/* ~/.claude/skills/
```

## 第四步：配置 Chrome 远程调试

### 方法 A：使用快捷方式（推荐）

项目配套的 `浏览器创作工具.lnk` 已配置好所有参数，直接双击运行即可。

### 方法 B：手动启动 Chrome

```bash
"C:\Program Files\Google\Chrome\Application\chrome.exe" --remote-debugging-port=9222 --user-data-dir="C:\Harris_Chrome_Profile"
```

### 验证 CDP 是否正常

```bash
curl http://127.0.0.1:9222/json/version
```

返回 JSON 数据即表示连接成功。

## 第五步：配置 CLAUDE.md

```bash
cp config/CLAUDE.md ~/.claude/CLAUDE.md
```

## 第六步：登录各平台

在 Chrome 中登录以下平台（只需登录一次，登录态会保存在 Chrome Profile 中）：

- https://creator.xiaohongshu.com/publish/publish（小红书）
- https://creator.douyin.com/（抖音）
- https://baijiahao.baidu.com/（百家号）
- https://mp.toutiao.com/（头条号）
- https://zhuanlan.zhihu.com/write（知乎）
- https://mp.weixin.qq.com/（公众号）

## 验证安装

对 Claude Code 说：

```
帮我看一下六路通技能是否已加载，列出所有可用的发布平台
```

如果 Claude Code 回应了平台列表，说明安装成功。

## 快速测试

找一个简单的文章，对 Claude Code 说：

```
帮我把这段文字发到百家号：测试文章，标题是"测试"，正文是"这是一篇测试文章"。
```

观察 Claude Code 是否自动打开浏览器、操作编辑器、完成发布流程。

## 常见问题

### Q: CDP 连接失败怎么办？
执行 `taskkill /F /IM chrome.exe /T` 杀掉所有 Chrome 进程，重新打开 Chrome。

### Q: 平台提示未登录？
重新登录对应平台，登录态保存在 Chrome Profile 中，登录一次即可。

### Q: 编辑器操作失败？
AI 会自动升级处理等级（L1 重试 → L2 刷新 → L3 杀 Chrome 重开），如果都不行会截图问您当前状态。

### Q: 需要多个账号？
新建 Chrome Profile，登录不同账号，在 skill 中配置 profile 路径即可。