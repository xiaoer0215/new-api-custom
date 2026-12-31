# v1.0.41-beta.6

## 调度会话粘性

- 将会话与多 Key 渠道的上游 Key 绑定同步到 Redis。
- Redis 未配置或暂时不可用时回退进程内缓存，不保存上游密钥。
- 成功请求后写入绑定，后续请求继续复用同一上游 Key。

## 验证

- `go test ./model -run '^TestDispatchKeyContinuity$'`
- `go test ./service -run 'Test(ChannelAffinity|DispatchSessionBoundary)'`
