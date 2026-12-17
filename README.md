# @qzsy/dsh-usage-board

DSH 会话面板中的 **Magpie 用量分节**：分节摘要 + 一个详情弹窗，读取本机 Magpie 网关的 usage 账本。

> 0.6.0 起改为注册到 `conversation.session.panel.section` 的分节（id `usage-board`，order 25），不再在左栏底部注入卡片；0.5.0 起只保留 Magpie 一种接入方式，New API / WandAPI 适配器已移除。

| 来源 | 计费口径 | 数据 | 能力 |
|---|---|---|---|
| `magpie`（本机 Magpie，默认 `http://127.0.0.1:3425`） | **USD** 原值，不换算 | 网关密钥：`/v1/magpie/usage?period=today\|30d`、`/v1/magpie/usage/requests` | 周期对比（今日 / 7 天 / 30 天）、模型分布、最近请求、吞吐/首字 |

能力由适配器声明、界面按能力渲染：Magpie 没有滚动 24 小时、没有历史小时热力，也不汇总上游余额，所以这些区块不出现。

## 界面

**分节**（会话面板内，标题「Magpie 用量（全机）」）：

```
今日用量
$8.22
成功率 99%

首 Token 平均  500ms    输出速度  160 tokens/s
今日 Token     431.7M   今日请求  1,736
近 7 天        $89.03   近 30 天  $89.03
详情
```

- 金额按 Magpie 的 **USD** 原值展示，不做汇率换算；
- 摘要显示今日消费与成功率；指标区显示首 Token 平均、输出速度、今日 Token、今日请求、近 7 天与近 30 天，其中首 Token 平均取 `window.ttftMs`，输出速度取 `window.tps`；
- 没有滚动 24 小时和统一账户余额，因此不显示小时柱和余额条；
- 「详情」按钮打开完整弹窗，网关切换、周期对比、模型分布与最近请求都在弹窗里；
- 失败时分节显示「用量不可用」与原因摘要，完整错误与重试放在弹窗里。

**弹窗**（760×560）：头部是「标题 + 网关分段切换 + 更新时间/实时徽标 + 刷新/关闭」。

- 今日消费 + 7 天迷你柱 → 健康条（出错率 / p50 / 首字 / 吞吐 / 请求数）→ 周期对比 + 最近请求 ｜ 模型分布；
- 没有 24h 柱和热力图，因为 Magpie 不提供这些历史粒度。

## 切换网关

`providers` 可以配置多个 Magpie 网关（例如本机和另一台机器），弹窗头部的分段控件就是切换入口：

1. 客户端 `POST /usage-board/api/source { provider }`；
2. 宿主把选择写进 `<dataDir>/source.json`（只存 id，0600），清缓存、按新网关立刻刷新；
3. 宿主把同一份快照回给请求、并通过 SSE 推给所有标签页；
4. 网关密钥仍由 DSH 凭据服务按 `keyRef` 解析（默认 `MAGPIE_GATEWAY_KEY`），**换 key 不需要改插件**。

切换是全局的（`source.json` 只有一份），多个标签页会同步到同一个网关。默认配置里只有一个 `magpie`，控件只显示当前网关；配置多个时才会出现可点的分段按钮。

## 失效界面

失败**不留旧数据**：宿主推一份失败载荷，分节与弹窗直接进失效视图，避免「数字是旧的但看起来是新的」。

分节：显示「用量不可用」与供应商/错误摘要一行，点击「详情」进弹窗。

弹窗：

```
用量不可用
密钥无效
<宿主返回的原始错误>
修好下面这一项即可恢复。

供应商
[Magpie]                         ← 只有一个网关时显示当前网关
Magpie   密钥: 缺失   http://127.0.0.1:3425

[重试] [复制错误]
```

错误码与处置：

| code | 含义 | 界面 |
|---|---|---|
| `missing_credentials` | 缺 `MAGPIE_GATEWAY_KEY` | 进失效视图，显示密钥缺失 |
| `invalid_credentials` | 401，密钥无效 | 失效视图 + 网关切换入口 |
| `forbidden` | 403，密钥被禁用/无权限 | 同上 |
| `payment_required` | 402，余额不足 | 同上，提示去充值 |
| `rate_limited` | 429 | 失效视图，提示稍后重试 |
| `network` / `invalid_response` / `not_found` | 网络、格式、路径 | 失效视图，提示重试 |
| `token_mismatch` | 页面令牌与宿主进程不一致（dsh-web 刚重启过） | 失效视图，**刷新页面**为主操作 |

## 架构

```
index.js                宿主：配置归一化、选择解析、刷新缓存、SSE 扇出、路由、失败载荷
lib/providers/index.js  注册表：kind → 适配器（目前只有 magpie）
lib/providers/magpie.js Magpie 适配器（/v1/magpie/usage，USD）
lib/http.js             只读 GET + Magpie 错误信封归一成同一组 code
lib/time.js             按 IANA 时区切日/时钟（偏移按小时缓存）
lib/source.js           source.json 持久化 + 选中解析 + 密钥状态
lib/stream.js           SSE 帧格式化与多客户端扇出（心跳、背压、断连清理）
client.js               浏览器模块：会话面板分节、弹窗、切换器、失效视图（手写 createElement）
```

`lib/providers/index.js` 保留适配器注册表；当前只有 `magpie` 一项。`normalizeConfig` 仍会拒绝未注册的 `kind`。

### 快照契约

```jsonc
{
  "ok": true,
  "provider": { "id": "magpie", "kind": "magpie", "name": "Magpie", "baseUrl": "http://127.0.0.1:3425" },
  "unit": "USD",                       // 客户端据此选 $
  "caps": ["daily", "models", "recent", "throughput", "periods"],
  "timeZone": "Asia/Shanghai",
  "generatedAt": 1795070002881,
  "account":  { "used": 89.03, "requestCount": 2000 },
  "today":    { "date": "2026-12-17", "cost": 8.22, "requests": 1736, "errors": 18,
                "errorRate": 0.0104, "tokens": 431665514, "tokensIn": 6690338, "tokensOut": 1426376 },

  "window":  { "from": 1797436800000, "to": 1797473579625, "cost": 8.22, "requests": 1736,
               "errors": 18, "errorRate": 0.0104, "tokens": 431665514,
               "tps": 182, "tpsP50": 180, "ttftMs": 1555 },   // throughput
  "days":    [{ "date": "2026-12-17", "label": "12-17", "cost": 8.22, "requests": 1736, "tokens": 431665514 }], // daily
  "models":  [{ "model": "deepseek-flash", "requests": 7871, "cost": 43.59, "tokens": 30000000 }], // models
  "recent":  [{ "timeLabel": "13:50:00", "model": "deepseek-flash", "ok": true, "tps": 142, "ttftMs": 500,
                "totalMs": 4000, "cost": 0.1, "tokens": 1800 }], // recent
  "periods": [{ "key": "today", "label": "今日", "from": "2026-12-17", "to": "2026-12-17",
                "cost": 8.22, "requests": 1736, "errorRate": 0.0104, "tokens": 431665514 }], // periods
  "notes": ["本机 Magpie 网关 · 金额为 USD", "Magpie 的余额由各上游分别管理，这里不汇总余额"]
}
```

`account.remaining` / `account.total` 可以缺省：客户端在这种快照上不画余额条，分节改用今日请求数，
弹窗侧栏显示 `account.used`（Magpie 口径为近 30 天）。

失败载荷（无旧数据）：

```jsonc
{ "ok": false, "provider": { "id": "magpie", "kind": "magpie", "name": "Magpie" },
  "code": "missing_credentials", "error": "供应商「Magpie」缺少密钥（凭据 MAGPIE_GATEWAY_KEY）",
  "needsSetup": true, "generatedAt": 1795070002881 }
```

## 配置

```yaml
- insert:
    - id: usage-board
      name: '@qzsy/dsh-usage-board'
      config:
        refreshMs: 300000
        defaultProvider: magpie
        providers:
          - id: magpie
            kind: magpie
            name: Magpie
            baseUrl: http://127.0.0.1:3425
            keyRef: MAGPIE_GATEWAY_KEY
```

- `kind` 目前只支持 `magpie`；配置里可以列多个 Magpie 网关，用 `id` 区分，`defaultProvider` 指定默认；
- `baseUrl` 写根地址即可，带 `/v1` 也会被规范化；
- `keyRef` 默认 `MAGPIE_GATEWAY_KEY`，密钥只从 DSH 凭据服务解析，不落盘到插件目录；
- `refreshMs` 最小 60s；没人看面板时不刷新（SSE 订阅驱动）；
- `timeZone` 默认 `Asia/Shanghai`，用于切日和时钟标签；
- 配置错误（缺 `providers`、`kind` 未知、`id` 重复、`defaultProvider` 不合法、缺 `baseUrl`）在插件加载时直接抛错，
  不会带着半份配置去请求网关。

## 路由与安全

| 路由 | 方法 | 用途 |
|---|---|---|
| `/usage-board/api/summary` | GET | 快照；`?force=1` 绕过缓存 |
| `/usage-board/api/stream` | GET | SSE，刷新完成推同一份快照 |
| `/usage-board/api/source` | GET | 网关清单 + 密钥状态 |
| `/usage-board/api/source` | POST | 切换网关 |
| `/usage-board/api/source/test` | POST | 只探测，不切换、不落盘 |

前缀用页面令牌鉴权（`webserver/index-inject` 注入 `window.__DSH_USAGE_BOARD__`，
请求头带 `x-usage-board`），未带令牌一律 403。

令牌持久化在 `<dataDir>/api-token`（0600）：dsh-web 重启后沿用同一枚，
已经打开的页面能自动重连、不必刷新；随机网站依旧读不到它，CSRF 防护不变。
若整页一直停在「页面令牌已失效」（例如手动删了该文件），刷新一次即可。SSE 走 `fetch` 流而不是 `EventSource`，
就是这个头能带上、令牌不进 URL。网关视图从不回传完整密钥，只回密钥是否已配置。

## 边界

1. Magpie 的 `/v1/magpie/usage` 只提供 `today` / `7d` / `30d` 周期、模型分布和请求明细；没有滚动 24 小时、没有历史小时热力，也不汇总上游余额。所以 `hourly` / `heatmap` 两个区块不出现，分节不显示余额。
2. 金额单位是 **USD**，按 Magpie 账本原值展示，不做汇率换算。
3. 读数来自本机 Magpie 的 usage 账本（所有经该网关的调用）；`period=30d` 的 `account.used` 是近 30 天口径。
4. 供应商限流/余额不足期间失败载荷会持续覆盖缓存，恢复后下一次刷新自动回到正常视图。
5. 失败载荷只缓存 60s（`FAILURE_TTL_MS`），成功快照仍按 `refreshMs`：代理换节点、TUN 重建
   这类几十秒的自愈不该让面板停在「失效」五分钟。
6. `getJson` 对连接层失败（`fetch failed` / `ECONNRESET` / 套接字被对面掐掉）自动重发两次
   （300ms、900ms）；超时和调用方取消不重试。`undici` 的 cause code 会拼进错误文案，便于复制排查。

## 测试

```bash
npm test
```

覆盖：时区切日/切小时、HTTP 错误归一、Magpie 适配器的金额与能力、配置校验、`source.json`
持久化与选择解析、路由鉴权/切换/失败载荷、apply 接线（真 http）、客户端注册/分节/弹窗/
切换器/失效视图与 SSE 解析。
