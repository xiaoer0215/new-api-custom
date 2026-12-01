# sub2api Cyber 会话屏蔽适配

来源：https://github.com/Wei-Shaw/sub2api

固定版本：`3a6fd1c9db07203ca308aaba69e502bc1f35b307`。
参考 `openai_cyber_policy.go`、`openai_cyber_session_block.go`、
`openai_cyber_transcript.go`、`cyber_policy_allowlist.go` 和网关入口。
上游许可证为 LGPL-3.0，全文见 `sub2api-cyber-LICENSE.txt`。
原始参考文件保存在 `artifacts/sub2api-cyber-source`，适配代码保留来源说明。

## 使用

独立程序 `new-api.cyber-20261009.exe` 已包含重建后的前端。
多语言修正版为 `new-api.cyber-i18n-20261009.exe`。
使用现有启动方式，将程序路径改为这个文件名，沿用现有数据库和端口配置，
启动后在后台开启开关。本次只生成交付文件，当前服务进程未切换。

后台 → 系统设置 → 请求策略 → 请求检查 → Cyber 会话屏蔽。

- `cyber_session_block_enabled`：默认 `false`，开启后阻止已命中会话继续访问上游。
- `cyber_session_block_ttl_seconds`：默认 `3600`，允许 `1` 至 `2592000` 秒。
- `cyber_policy_user_allowlist`：平台用户 ID，以逗号或空白分隔；白名单仅记录，不执行本地屏蔽。

配置通过现有 `PATCH /api/option/request_policy` 保存，保存后立即生效。
请求格式为 `{"options":{"cyber_session_block_enabled":"true","cyber_session_block_ttl_seconds":"3600","cyber_policy_user_allowlist":""}}`。
关闭开关或加入白名单立即跳过已有屏蔽；缓存记录本身按原 TTL 过期。
修改时长只影响后续新命中记录。

## 行为

只识别 JSON 错误的 `error.code` 或 `response.error.code` 精确等于
`cyber_policy`（大小写和两端空白不敏感），不通过错误消息猜测。
HTTP 错误、HTTP 200 JSON 错误、SSE 失败事件与 Responses WebSocket 均可识别。
普通请求支持 OpenAI Chat、Responses、Responses Compact 和兼容转换路径。

命中请求退款并产生一条零配额、零 token 的错误日志，不重试，不禁用渠道，
不收违规费。已命中会话后续请求在预扣费前收到 403，错误码
`session_blocked_by_cyber_policy`。流式请求沿用对应客户端协议的失败事件，
已经写出响应时不会再追加 JSON 错误。

会话键结合用户 ID、API Token ID 和明确的会话标识，另以累计历史哈希识别
追加历史或改写最新用户消息的继续请求。首次共享模板不产生历史上下文屏蔽键；
有模型历史时才记录最后一次用户输入前的上下文键。这是客户端历史启发式，
不是服务器验证过的历史来源证明。原始提示词和会话标识不进入日志或屏蔽缓存。
超过 256 个历史候选且当前来源已有命中记录时拒绝继续请求，避免堆叠消息规避匹配。

Redis 启用时以有界 MGET 批量查询并跨实例共享屏蔽；否则使用最多 100000 条
LRU/TTL 本机记录。Redis 故障按上游的 fail-open 行为放行并记录服务日志。
本机缓存会在进程重启时清空，容量达到上限会淘汰旧记录。
Responses WebSocket 命中后，同一连接下一轮也会拒绝，不要求客户端再次发送历史。
长连接屏蔽同样按命中时的 TTL 到期；关闭开关或加入白名单可立即跳过。

这次适配不移植 sub2api 的自动封号、邮件通知或第三方内容审核引擎，
不覆盖旧 `/v1/realtime` 音频协议及异步任务插件。

## 验证与回滚

`go test ./setting ./service ./relay ./relay/channel/openai ./relay/helper -run 'Cyber|RequestPolicy|DecideRelayRetry' -count=1`

`cd web` 后执行 `bun run typecheck`、受影响文件 lint、
`bun run test src/features/system-settings/request-policies/__tests__/settings.test.tsx`
以及 `bun run build`。

源码原件备份于 `backups/pre-sub2api-cyber-20261009`，
生成的独立可执行文件使用 `new-api.cyber-20261009.exe`，不覆盖当前程序。

### 2026-10-09 验证结果

- 上述五个 Go 包的定向测试通过，包括 HTTP 200 错误体、HTTP 403、
  WebSocket 握手、长连接到期/白名单/开关、流式协议、退款与会话隔离。
- 请求策略页面 20 个测试通过；受影响前端文件 lint 退出码为 0。
- `bun run build` 通过，`go build -trimpath -o new-api.cyber-20261009.exe .` 通过。
- `artifacts/cyber-runtime-check.ps1` 每次使用新建目录、独立内存 SQLite 和临时端口，
  验证 `/api/status` 成功及内嵌前端 HTTP 200，随后结束验证进程。
- `bun run typecheck` 仍有 7 处已有错误：`use-access-token.ts` 缺少验证 context；
  用户管理 API 定义尚未接受调用方传入的 proofToken。本次 Cyber 文件无类型报错。
- 原有全量 Go 测试另受用户删除接口返回值与充值辅助函数缺失影响；
  原有 `TestResponsesWSChannelRoutingRequiresExplicitOptIn` 路由断言也未通过。
  这些已有问题未在本次 Cyber 适配中改动，不能将定向通过视为全量通过。

测试日志见 `artifacts/cyber-go-tests.log`，启动结果见
`artifacts/cyber-runtime-result.txt`；改动差异与 SHA-256 清单见
`artifacts/sub2api-cyber-changes.patch`、`artifacts/sub2api-cyber-manifest.json`。

备份包含 26 份修改前直接复制的原件；`service/error.go` 和
`relay/channel/api_request.go` 的备份由撤销本次已知新增分支重建。
补丁使用相对路径记录所有新增和修改文件，原始程序与业务数据库未替换。

### 多语言修正

Cyber 的 10 条界面文案已移入系统实际读取的 `translation` 节点，
补齐英文、简体中文、繁体中文、法语、俄语、日语和越南语。
七种语言通过生产语言加载器的切换测试；保存按钮加入静态翻译键清单。
修正前原件备份在 `backups/pre-cyber-i18n-20261009`，回归日志在
`artifacts/cyber-i18n-tests.log`。运行地址继续使用 `http://localhost:3001`。
