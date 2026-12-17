// Adapt the imported guide to the contracts in router/api-router.go and router/relay-router.go.
export function siteApiPages(pages, locale, origin) {
  const l = (zh, en) => (locale.startsWith('zh') ? zh : en)
  const endpoint = (id, title, method, path, auth, description, args = '') => ({
    id,
    title,
    endpoint: { method, path, auth },
    paragraphs: [description],
    examples: {
      curl: `curl -X ${method} "${origin}${path.replace(':id', '42')}" -H "Authorization: Bearer $${auth === 'session' ? 'ACCESS_TOKEN' : 'API_KEY'}"${args}`,
    },
  })
  const usage = '/api/usage/token/'
  const usageSections = [
    endpoint(
      'key-info-key',
      l('查看令牌额度与有效期', 'Check quota and expiry'),
      'GET',
      usage,
      'apiKey',
      l(
        '使用 sk- 开头的本站令牌。data 包含 name、total_used、total_available、unlimited_quota、expires_at 和模型限制。额度字段使用系统额度单位，expires_at 为 0 表示永不过期。开启账户额度查询时还会返回 user_quota。',
        'Use your site API key including its sk- prefix. The data object contains name, total_used, total_available, unlimited_quota, expires_at and model restrictions. Quotas use system quota units. An expiry of 0 means no expiration. The optional user_quota field requires account quota queries to be enabled.'
      )
    ),
    endpoint(
      'key-info-usage',
      l('查询此令牌的使用日志', 'Read usage logs for this key'),
      'GET',
      '/api/log/token',
      'apiKey',
      l(
        '返回当前令牌可查看的调用记录，记录列表位于 data。',
        'The data array contains the usage records available to this key.'
      )
    ),
    endpoint(
      'key-info-models',
      l('查询可用模型', 'List available models'),
      'GET',
      '/v1/models',
      'apiKey',
      l(
        '使用 data 中的模型 ID 发起请求。',
        'Use a model ID from the data array in requests.'
      )
    ),
  ]
  const accountSections = [
    endpoint(
      'console-list',
      l('查看令牌列表', 'List API keys'),
      'GET',
      '/api/token/',
      'session',
      l(
        '使用本站控制台登录凭证。p 和 size 控制分页，data.items 返回当前用户的令牌列表。',
        'Use a dashboard access token. The p and size query parameters control pagination. The current user’s keys are returned in data.items.'
      )
    ),
    endpoint(
      'console-create',
      l('创建令牌', 'Create an API key'),
      'POST',
      '/api/token/',
      'session',
      l(
        '可以在本页直接创建。创建成功后返回 data.id 和 data.key，调用模型时在返回的 key 前加 sk-。',
        'Create a key directly on this page. The response contains data.id and data.key. Prefix the returned key with sk- for model requests.'
      ),
      ' -H "Content-Type: application/json" -d \'{"name":"docs","remain_quota":1000,"expired_time":-1,"key_reveal_policy":"once"}\''
    ),
    endpoint(
      'console-groups',
      l('查询可选分组', 'List available groups'),
      'GET',
      '/api/user/self/groups',
      'session',
      l(
        '使用返回的分组名设置令牌的 group。',
        'Use a returned group name for the key’s group field.'
      )
    ),
    endpoint(
      'console-detail',
      l('查看单个令牌', 'Get an API key'),
      'GET',
      '/api/token/:id',
      'session',
      l(
        '将示例中的 42 替换为自己的令牌 ID。列表和详情只展示脱敏信息。',
        'Replace 42 with your own key ID. List and detail responses mask the key.'
      )
    ),
  ]
  const unavailable = new Set([
    'image-async',
    'image-batches',
    'gemini-cached-contents',
  ])
  const action = {
    kind: 'createKey',
    label: l('创建令牌', 'Create API key'),
    unauthenticatedLabel: l('登录后创建令牌', 'Sign in to create an API key'),
    variant: 'primary',
  }
  for (const page of pages) {
    if (page.id === 'key-self-service' || page.id === 'manage-keys') {
      const personal = page.id === 'key-self-service'
      page.description = personal
        ? l(
            '使用本站 API 令牌查询额度、使用记录和可用模型。',
            'Check quota, usage logs and available models with your API key.'
          )
        : l(
            '使用本站控制台登录凭证管理自己的令牌。',
            'Manage your API keys with your dashboard credentials.'
          )
      page.sections = personal ? usageSections : accountSections
      page.quickActions = [action]
      page.summaryCards = page.sections.map((s) => ({
        sectionId: s.id,
        title: s.title,
        ...s.endpoint,
      }))
      continue
    }
    const isAsr = page.id === 'deepseek-asr'
    if (isAsr || page.id === 'deepseek-tts') {
      const path = isAsr ? '/v1/audio/transcriptions' : '/v1/audio/speech'
      page.description = `POST ${path}`
      page.sections = [
        endpoint(
          'request',
          page.title,
          'POST',
          path,
          'apiKey',
          l(
            '从本站模型列表选择支持此任务的模型，替换 MODEL_ID。',
            'Replace MODEL_ID with a model from this site that supports this task.'
          ),
          isAsr
            ? ' -F "model=MODEL_ID" -F "file=@audio.wav"'
            : ' -H "Content-Type: application/json" -d \'{"model":"MODEL_ID","input":"Hello","voice":"alloy"}\' --output speech.mp3'
        ),
      ]
    }
    if (page.id === 'deepseek-ocr') {
      page.description = l(
        '使用支持图片输入的视觉模型识别文字。',
        'Extract text using a model that supports image input.'
      )
      page.sections = [
        endpoint(
          'request',
          page.title,
          'POST',
          '/v1/chat/completions',
          'apiKey',
          page.description,
          ' -H "Content-Type: application/json" -d \'{"model":"MODEL_ID","messages":[{"role":"user","content":[{"type":"text","text":"Transcribe the image."},{"type":"image_url","image_url":{"url":"https://example.com/image.png"}}]}]}\''
        ),
      ]
    }
    page.sections = page.sections.filter((s) => !unavailable.has(s.id))
    if (page.summaryCards) {
      page.summaryCards = page.summaryCards.filter(
        (c) => !unavailable.has(c.sectionId)
      )
    }
    for (const s of page.sections) {
      if (['nano-edit', 'responses-result', 'messages-result'].includes(s.id)) {
        s.paragraphs = s.paragraphs.filter(
          (p) =>
            !/\/v1\/(images\/batches|messages\/count_tokens|responses\/input_tokens)/.test(
              p
            )
        )
      }
      if (s.id === 'bearer') {
        s.paragraphs = [
          l(
            '在 Authorization 请求头中发送 Bearer sk-…，使用本站令牌调用模型。',
            'Send your site API key in the Authorization header as Bearer sk-….'
          ),
        ]
      }
      if (s.id === 'independent-tools') {
        s.paragraphs = [
          l(
            '语音识别与合成使用音频接口。图片文字识别使用支持图片输入的聊天模型。',
            'Use the audio endpoints for transcription and speech synthesis. For text extraction, use a chat model that accepts images.'
          ),
        ]
      }
    }
  }
  return pages
}
