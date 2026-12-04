---
kind: upgrade-guide
description: QG Code Desktop 不再在 HTML 预览中运行脚本，不再向系统浏览器传递非 Web 链接，并在打包版本中禁用 DevTools。
---

# QG Code Desktop 安全限制

[English](guide.md) | 中文

## 变更

即使启用了代码工作工具，QG Code Desktop 也只提供静态 HTML 预览。它仅在系统浏览器中打开不含凭据的 HTTP 和 HTTPS URL，只允许从回环地址通过 HTTP 下载文件，并在打包版本中禁用 DevTools。

## 迁移

1. 要测试本地 HTML 文档中的脚本，请通过本机开发服务器提供该文档，再在浏览器中打开其 URL。使用桌面端预览检查静态内容。
2. 对非回环地址，通过 HTTPS 提供可下载的文件，并从链接中移除凭据。使用 HTTPS URL 再次尝试保存文件。
3. 要调试桌面端渲染进程，请启动开发版本，并从应用菜单打开“开发者工具”。
