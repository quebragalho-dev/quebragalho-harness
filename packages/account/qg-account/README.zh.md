---
description: "在 Desktop Host 中读取 QG 账号数据并退出本地登录。"
kind: "package-reference"
---

# dsh-qg-account

[English](README.md) | 中文

## 概述

Desktop 配置加载 `ctx.qgAccount`；Web 和 CLI 配置不加载。仅所有者可访问 `ctx.remote.qgAccount`，供设置中的 QG 账号页面和侧栏底部的账号入口使用。设置页面显示连接状态和余额，支持设备登录和本地退出，并提示密钥在网站上仍然有效；页面不显示用量或密钥元数据。Host 从凭据服务读取 `qg-account/default`，客户端不会收到密钥或上游错误内容。

## 目录

- [远程操作](#remote-operations)
- [配置与请求限制](#configuration-and-request-limits)
- [模型体验](#model-experience)
- [已知限制与延后工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

<a id="remote-operations"></a>
## 远程操作

| 方法 | 结果 |
| --- | --- |
| `state()` | 本地凭据状态，适用时指明凭据保存在文件中。已有密钥不代表 QG 仍会接受它。 |
| `balance()` | 可用余额、充值余额和赠送余额，保留原始十进制字符串或 `null`。仅在展示时舍入。 |
| `usage(query)` | 最长 31 天的 RFC 3339 时间范围，支持 `user` 和 `key` 两种范围。总数为输入与输出之和，不重复累加缓存输入。任一计数未知时，总数为 `null`。 |
| `keyInfo()` | 仅返回密钥元数据。`allowed_models: null` 表示套餐中的所有模型；数值限制为 `0` 表示不限量。 |
| `signOut()` | 停止读取和设备登录，等待已获准的登录写入结束，再移除本地密钥。移除失败时继续阻止账号使用，直到成功退出。`notice: 'key-still-valid'` 提醒客户端说明需要在网站上另行删除密钥。 |

<a id="configuration-and-request-limits"></a>
## 配置与请求限制

`baseUrl` 是受信任的 HTTPS `/v1` 地址，`requestTimeoutMs` 是包含响应正文的 HTTP 超时，`maxCooldownMs` 是收到 429 后允许的最长本地等待时间。Desktop 配置明确提供三个字段。不跟随重定向。仅合并同一凭据版本中尚未结束的等效请求。服务按 `Retry-After` 等待，最长不超过 `maxCooldownMs`；缺少或无效的响应头不会触发等待。不轮询、不缓存已完成的余额查询、不自动重试，也不在本地计算每分钟 60 次的配额。模型提供者的目录独立缓存 30 秒，本服务不与它协调。

<a id="model-experience"></a>
## 模型体验

无。账号方法为 Desktop 客户端提供数据，不参与模型请求或 Session 事件。

#### KV Cache 影响

不改变模型请求前缀。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延后工作

- **账号界面**：本包不渲染设置页面或底部账号入口。退出提示有英文和巴西葡萄牙语文案。Host 不会撤销密钥，也不返回管理链接。

<a id="dev-note"></a>
### 开发备注

HTTPS 测试使用临时的本地签发服务和凭据库，不需要真实的 QG 账号。
