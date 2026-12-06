---
description: "Quebra-Galho OpenAI 兼容提供商和模型目录。"
kind: "package-reference"
---

# @deepseek-ai/dsh-llm-qg

[English](README.md) | 中文

## 概述

通过 OpenAI 兼容 API 为 Desktop profile 提供 `qg` 路由。每次请求从 Host 凭据记录读取密钥，缓存 `/models` 最多 30 秒，保留未知目录值，并使用结构化 LLM 错误代码报告失败。

## 目录

- [使用此包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与后续工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

<a id="use-this-package"></a>
## 使用此包

QG 提供商通过 `llm-pi-ai` 接入官方 Quebra-Galho API，并负责远程 `/v1/models` 目录。它只为 Desktop profile 注册 `qg` 路由；Web 和 CLI profile 不会加载它。

### 配置

```yaml
- id: llm-qg
  name: '@deepseek-ai/dsh-llm-qg'
  config:
    baseURL: https://api.quebragalho.dev/v1
```

Desktop 通过 `agent-default-model` 配置初始选择（`qg` / `muse-spark-1.3-contributor`）；可覆盖该行以选择其他模型。`baseURL` 必须使用 HTTPS，且不能含凭据、查询串或片段。仅 `127.0.0.1`、`[::1]` 和 `localhost` 可使用 HTTP。目录缓存最长为 30 秒。

### 凭据和错误

每次请求都在 Host 中从 `ctx.credentials` 解析 `credentialKey('qg-account', 'default')`。唯一的凭据头为 `Authorization: Bearer`。不会读取环境密钥或 pi-ai 登录记录。缺少凭据时返回 `MISSING_CREDENTIAL`。QG 的 401、403、429 和 503 响应会转换为结构化 `LlmError`；429 的 `Retry-After` 会转换为正数毫秒延迟。

原始目录会把缺失和 `null` 容量及能力保留为未知。`reasoning_efforts` 或 `supported_reasoning_levels` 中的 QG 推理等级优先使用。当这些列表缺失或为空时，provider 遵循 CLI 的模型表和名称规则；如果 CLI 没有规则但 `capabilities.reasoning` 为 `true`，则提供 `low`、`medium`、`high`、`xhigh` 和 `max`。每个选择器还提供 `Automático`，它会省略 `reasoning_effort`；其他标签来自 Client 字典，并与 CLI 的 pt-BR 文案一致：`Baixo`、`Médio`、`Alto`、`Muito alto` 和 `Máximo`。`capabilities.reasoning: false` 的模型没有推理强度选择器。QG 始终默认 `Automático`；`default_reasoning_level` 只保留为目录信息，不会成为已保存的偏好。QG 的 `ultra` 会显示为 `ultra`；pi-ai 使用内部的 `max` 槽位并设置 QG 的线路拼写为 `ultra`，因此请求体保留 QG 的字面等级。流中返回的推理内容会被保留。美元和巴西雷亚尔价格保留为十进制字符串；`input_cached` 会作为 `cached_input` 的旧拼写接受；未知字段会被忽略。只有 pi-ai 请求模型需要正数时才使用显式配置的容量回退值；模型目录元数据不会把未知值改成零。

### 范围

本包不负责 device flow 或凭据保险库。Host 登录和保险库服务写入 `qg-account/default` 记录。本包按请求读取记录，不会把密钥暴露给 renderer 或 session 事件。

<a id="understand-the-implementation"></a>
## 理解实现

每次准备调用时绑定所选目录条目，发送请求时再次读取保险库。目录失败会传播为结构化错误，不会伪装成空目录成功。内存缓存会合并并发读取，并在配置的最长时间后过期。

<a id="further-exploration"></a>
## 进一步探索

共享的 OpenAI 兼容传输请参阅 [llm-pi-ai](../llm-pi-ai/README.zh.md)，profile 组合请参阅[架构文档](../../../docs/architecture.zh.md)。

<a id="model-experience"></a>
## 模型体验

### 已鉴权的推理请求

#### What the model sees

`qg` 路由发送请求消息和工具声明。价格和凭据不会进入提示词。

#### Token effect

读取目录不增加输入 token。已披露的模型容量限制请求大小。

#### KV Cache effect

认证请求头不会改变序列化的提示词前缀。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与后续工作

- 只支持 OpenAI 兼容协议。推理前必须成功读取目录。
- QG 模型目录缺少 BRL 价格时，不显示响应费用，也不进行估算。

<a id="dev-note"></a>
### 开发备注

使用本包测试套件和本地 HTTP 服务器或模拟的 `fetch`。真实 API 检查必须显式提供凭据，且不得打印凭据。
