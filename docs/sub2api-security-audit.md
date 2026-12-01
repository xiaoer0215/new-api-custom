# sub2api 安全审计迁移到 New API

来源：[Wei-Shaw/sub2api](https://github.com/Wei-Shaw/sub2api)。参考固定版本 `3a6fd1c9db07203ca308aaba69e502bc1f35b307`（2026-10-09）。参考源文件保存在 `artifacts/sub2api-security-audit-source`，上游 LGPL-3.0 许可证全文见 `sub2api-cyber-LICENSE.txt`。本实现按 New API 的 Gin/GORM/React 架构适配，保留 New API 原有项目标识及许可证声明。

## 入口和配置

管理员侧边栏新增 **安全审计**，进入后显示独立的 **内容风控**、**提示词审计** 两项及返回仪表盘按钮。

- `/admin/risk-control`：内容风控，支持关闭、仅观察、转发前拦截。
- `/admin/prompt-audit`：提示词审计，支持关闭、异步审计、同步阻断。
- API 根路径分别为 `/api/admin/risk-control`、`/api/admin/prompt-audit`，使用现有管理员登录认证，响应禁止缓存。普通用户和未登录请求不能读取配置或提示词。
- 两个模块默认关闭。配置审核节点并保存后再开启对应模式。原 Cyber 会话屏蔽仍在系统设置的请求策略中配置。

内容风控支持大小写不敏感的关键词包含匹配、OpenAI `/v1/moderations` 和 TypeSafe `/v1/systemone`。OpenAI 默认建议 `omni-moderation-latest`，TypeSafe 建议 `jev-latest`，按 13 类分数和自定义阈值判断。返回分数不完整或无效会视为审核失败。

提示词审计使用 OpenAI 兼容的 `/v1/chat/completions`，模型建议 `sileader/qwen3guard:0.6b`。按上游 Qwen3Guard 的 `Safety`、`Categories` 格式解析九类风险；格式无效会视为审核失败。`Unsafe` 命中启用分类、未知分类或缺失有效分类时阻断。`Controversial` 的个人隐私、越狱、自伤分类命中时也阻断，其他分类记为提醒。仅命中已禁用分类的 Unsafe 输出记为提醒。

节点按页面顺序访问，失败自动切换下一节点；支持独立超时、Unicode 字符分段、模型名、API 密钥和代理。单节点最长 30 秒、总审核最长 60 秒、最大 128 段、最大 512000 个文本字符。Qwen3Guard/TypeSafe 审核文本；OpenAI Moderation 可审核支持格式中提取的最多四张图片。纯图片请求不能通过文本引擎完成同步审核。

分组使用 **New API 分组名称**，不能直接导入 sub2api 的数字分组 ID。模型筛选使用客户端原始模型名精确匹配。白名单用户完全跳过对应模块。采样率只作用于异步观察，同步阻断始终检查符合范围的请求。

## 请求、计费和持久化

- HTTP 请求及 Responses WebSocket 每轮的同步检查安排在 `PrepareRequestBilling` 之前。危险内容返回 403（内容风控可配置其他 4xx）；审核不可用、无效响应返回 503，超时返回 504；跳过重试，不访问生成上游，不预扣额度。
- 仅观察、异步审计不因审核节点故障或队列满拒绝正常请求。队列满计入 `dropped` 指标。
- 队列存储在主数据库，包含入队时的配置快照，节点密钥经过加密。工作线程使用数据库租约领取任务，宕机后租约到期可恢复；同一任务的事件提交与任务删除处于同一事务中。
- 配置使用版本号避免管理员相互覆盖，冲突返回 409，需重新加载再保存；实例每三秒同步配置。已经入队的任务继续使用原配置。
- 提示词事件详情保存完整角色文本，最大 65536 字符，超过部分标记截断。事件列表不查询或返回完整提示词，仅显示脱敏长度信息；图片本身不保存到事件详情。队列处理前包含审核所需的原始提取文本和图片引用。
- 内容风控事件不保存完整提示词。通过记录默认不保存，命中和错误记录默认保留 30 天，通过记录默认保留 7 天，按小时清理。
- 相同配置版本下可复用已拦截的提示词哈希结果，修改配置后旧结果不再复用。删除相应事件也清除它提供的哈希缓存。
- 可配置违规统计窗口、封禁阈值和邮件通知。封禁修改认证版本、撤销登录会话并更新令牌缓存，不变更管理员账号。手动解封必须通过现有安全验证。邮件通过现有 SMTP 配置发送。
- 原有上游 `cyber_policy` 命中会在开启且符合范围的内容风控模块记录独立事件；可以排除在封禁次数之外。Cyber 的退款、禁止重试及会话 TTL 行为保留。

审核节点 API 密钥使用 AES-256-GCM 存储，配置查询及保存响应不返回明文。密钥留空保留原值，勾选“清除已保存的密钥”才删除。默认加密主密钥保存在运行目录的 `security-audit.key`，也可以使用 `SECURITY_AUDIT_KEY_FILE` 或 `SECURITY_AUDIT_KEY`（64 位十六进制）。**备份数据库时同时备份这个密钥文件**。多个实例需共享同一加密主密钥。解密失败不能使用旧凭据。

这次覆盖 Chat/Claude/Gemini/Responses 的标准 JSON 提取和 Responses WebSocket；旧 `/v1/realtime` 音频、multipart 文件内容及异步任务插件不在审核链路中。不会扫描图片 OCR、音频转写或下载文件。管理页面为 New API React 重写，未照搬上游 Vue 页面；支持配置/事件标签页、节点批量启停和排序、风险/时间/文本筛选、分页、当前页选择以及带签名预览和并发校验的按条件删除，批量删除上限 100 条。审核页面新增文案已覆盖简体中文、繁体中文、法语、俄语、日语和越南语，英文作为基础语言。

## 构建、验证和运行

```powershell
cd web
bun run typecheck
bun run test src/features/security-audit/__tests__ src/i18n/__tests__/cyber-locales.test.ts
bun run build
cd ..
go test ./service/securityaudit ./service/securityauditapitest -count=1
go test ./setting ./service ./relay/helper ./relay/channel/openai ./relay -run 'Cyber|RequestPolicy|DecideRelayRetry' -count=1
go build -trimpath -o new-api.security-audit-layout-20261009.exe .
python artifacts/security-audit-runtime-check.py
```

运行验证脚本每次建立全新 SQLite 数据库、随机端口、临时管理员和本地审核/生成节点。它检查真实 HTTP 拦截、节点不可用和无效输出、用户与令牌额度不变、生成节点调用次数为零、详情脱敏、正常请求放行和异步观察入库。脚本结束只停止它自己启动的验证进程。结果见 `artifacts/security-audit-runtime-result.json`。

最终 exe 内嵌重建后的前端：`new-api.security-audit-layout-20261009.exe`。本机正常实例沿用 `one-api.db` 和端口 3001，通过 `run-new-api-cyber.ps1` 启动。启动脚本先备份数据库和已存在的审核加密密钥；当前 PID、程序名及日志路径写入 `artifacts/cyber-live-runtime.json`。

变更前源码备份在 `backups/pre-security-audit-20261009`；`service/cyber_policy.go` 的备份由本次两行增量反向恢复，与原源码文本等价。变更补丁和文件 SHA-256 见 `artifacts/sub2api-security-audit-changes.patch`、`artifacts/sub2api-security-audit-manifest.json`。

前端类型检查、相关文件 lint/format、14 项前端测试及审核后端/API 测试通过；原 Cyber 定向回归通过。全量旧 Go 测试仍存在此前的用户删除返回值、充值辅助函数及 Responses WebSocket 路由断言问题，因此未宣称全库测试通过。SQLite 实际启动及迁移已验证；MySQL/PostgreSQL 采用通用 GORM 查询和方言文本类型，未在本次启动真实数据库服务验证。

浏览器页面检查通过 `artifacts/security-audit-browser-check.ps1` 使用独立 Edge 配置目录访问实际 exe 的前端资源，并在浏览器内部提供合成管理员/API 响应，不读取或修改现有管理员账号。结果和截图见 `artifacts/security-audit-browser-result.json`、`artifacts/security-audit-risk-control.png`、`artifacts/security-audit-prompt-audit.png`。

回滚时停止运行状态文件指向的新程序，使用保留的 `new-api.cyber-i18n-20261009.exe` 与原数据库启动；新增审核表可以保留。若需要恢复整个数据库，使用切换前的 SQLite 在线备份，同时保留 `security-audit.key`。

## 风控布局更新（2026-10-09）

风控页面采用四张概览卡、同步检查指标、Key 负载及十列日志表，支持结果、分组、端点、搜索和起止时间筛选。设置弹框有七个标签页，固定标题与操作栏、独立滚动内容，支持共享节点参数和 API Key 批量管理。提示词审计仍保留原配置/记录界面；两个页面尚未全部逐像素复制。风控新记录表尚无批量删除入口。

`audit_upstream_error` 详情保留 HTTP 状态及本地化说明，不回显上游错误正文。HTTP 500 表示审核上游失败，不能仅凭状态码断定原因。OpenAI 风控调用 `/v1/moderations`，需要兼容的审核模型；界面调整不解决上游渠道或模型配置错误。

本轮类型检查、10 项前端测试、审核后端/API 测试、生产构建、独立数据库真实 exe 回归通过。浏览器使用实际 exe 静态资源和合成管理员/API 响应，验证繁体中文、侧边栏、七标签弹框、滚轮及无横向溢出。七语言新增键齐全，未逐语言截图验收，也未用生产账号验证实际审核服务。截图：`artifacts/risk-layout-home.png`、`artifacts/security-audit-risk-control.png`。

## 提示词审计与管理员通知更新（2026-10-10）

内容风控新增“管理员命中审核时发送邮件通知”独立开关 `email_admin_on_hit`。普通用户由 `email_on_hit` 控制，管理员由新开关控制；管理员仍不会被自动封禁。该开关默认关闭，不会因升级自动发送邮件。邮件发送沿用系统 SMTP，并记录到事件的 `email_sent` 字段。

审核详情会解析结构化结果，显示本地化风险分类、百分比分数、命中关键词、审核引擎、审核模型、耗时、分段和跳过图片数；原始 JSON 收入可展开区域。`/admin/prompt-audit` 已按 sub2api 的双标签主卡片结构整理，包含事件工作区、运行概览、审核策略、节点池、固定保存区、同步阻断确认弹框、删除确认及详情弹框。浏览器截图见 `artifacts/prompt-layout-home.png`、`artifacts/prompt-layout-config.png`、`artifacts/admin-hit-email-toggle.png`。

风控事件详情现在与提示词审计详情使用相同的“完整提示词”区域。风控命中和审核错误事件会保存截断上限内的完整请求文本；列表接口仍使用 `Omit("prompt_full")`，只有管理员打开单条详情时才返回原文。通过事件不保存原文，原有脱敏预览和提示词哈希行为保持不变。

## 会话风险邮件去重（2026-10-11）

内容风控命中邮件按 **用户 + 会话 + 风险类别** 分别去重，不设置十分钟冷却。同一会话同一类别发送成功后不再通知；同会话出现未通知过的新类别会再次通知；新会话即使内容、风险相同也会通知。风险等级、模型、节点和 API Token 的变化不会让同一显式会话的已通知类别重新发送。每次命中仍记录审计事件并计入违规统计；`email_sent` 仅表示该事件实际发送成功。

显式会话来源支持 `X-Conversation-ID`、`Conversation_id`、`X-Session-ID`、`Session_id`、`X-Claude-Code-Session-Id` 请求头，以及 JSON 的 `conversation_id`、`session_id`、`metadata.conversation_id`、`metadata.session_id`。Responses WebSocket 支持外层及 `response` 内部字段。会话标识和通知去重键均经过 SHA-256，不保存原始会话 ID。

站内 Playground 的流式和非流式请求都以首条用户消息的唯一 ID 发送 `X-Session-ID`，相同内容的新聊天也能正确区分。外部客户端未提供会话 ID 时，以规范化的首轮用户消息推断会话，支持 Chat、Claude、Gemini、Responses 全量历史。未提供 ID 且首轮完全相同的新对话无法可靠区分；只发送增量历史的客户端也应提供稳定的会话 ID。IP、User-Agent 和共享的 `prompt_cache_key` 不作为会话 ID。

新增 `security_audit_notifications` 持久化表，成功通知不随审计日志删除、保留期清理或 EXE 重启而重置。数据库主键和原子领取避免正常并发重复发信；发送失败释放领取，后续命中可重试；异常退出的未完成领取五分钟后可恢复。SMTP 投递和数据库提交不能形成跨系统事务，因此 SMTP 接收后、持久化前进程崩溃仍存在重复投递窗口。

验证命令：

```powershell
go test ./service/securityaudit ./service/securityauditapitest -count=1
cd web
bun run typecheck
bun run test src/features/playground/__tests__/session-notification.test.tsx src/features/playground/hooks/use-stream-request.test.ts
bun run build
cd ..
go build -trimpath -o new-api.security-audit-session-mail-20261011.exe .
python artifacts/session-risk-email-runtime-check.py
```

EXE 运行验证使用新建的独立 SQLite 数据库、本地审核节点和本地 SMTP 捕获服务，不发送真实用户邮件。结果保存在 `artifacts/session-risk-email-runtime-result.json`。
