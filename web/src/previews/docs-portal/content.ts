export const pages = [
  {
    id: 'home',
    area: '开发文档',
    group: '入门',
    title: '文档首页',
    heading: 'UoCode 开发文档',
    intro:
      '通过统一的 API 访问不同模型。选择与你的应用兼容的协议，使用控制台创建的密钥发送第一次请求。',
    sections: [
      [
        '选择接入协议',
        '已有应用可以沿用原来的请求格式。先在模型详情中确认支持的端点，再选择下面的示例。',
      ],
      [
        '下一步',
        '首次接入建议从快速开始读起。已有密钥的用户可以直接查阅接口。',
      ],
    ],
  },
  {
    id: 'start',
    area: '开发文档',
    group: '入门',
    title: '快速开始',
    heading: '发送第一次请求',
    intro: '准备一个 API 密钥和一个可用模型，在终端完成一次对话。',
    sections: [
      [
        '准备环境变量',
        '将站点的 API 根地址保存为 API_ORIGIN（不含 /v1 和末尾斜杠），密钥保存为 NEW_API_KEY，模型目录中的完整标识保存为 MODEL_ID。',
      ],
      ['运行示例', '下面的命令适用于 Bash。根据模型支持的协议选择示例。'],
      [
        '读取回复',
        'OpenAI 对话回复位于 choices[0].message.content，Anthropic 文本位于 content 数组，Gemini 文本位于 candidates[0].content.parts。',
      ],
    ],
  },
  {
    id: 'keys',
    area: '开发文档',
    group: '入门',
    title: '认证与 API 密钥',
    heading: '认证与 API 密钥',
    intro: 'API 密钥用于识别调用方，并决定可访问的分组和模型。',
    sections: [
      [
        '创建密钥',
        '进入控制台的 API 密钥页面，选择分组并创建密钥。将完整密钥保存在服务端环境变量 NEW_API_KEY 中。',
      ],
      [
        '添加认证头',
        'OpenAI 兼容接口使用 Authorization: Bearer。Anthropic 使用 x-api-key，Gemini 使用 x-goog-api-key。',
      ],
    ],
  },
  {
    id: 'models',
    area: '开发文档',
    group: '入门',
    title: '选择模型',
    heading: '选择模型',
    intro: '模型目录列出了可用模型、分组和对应的价格。',
    sections: [
      [
        '确认端点',
        '打开模型详情，查看支持的端点。将完整模型 ID 复制到应用配置，保留大小写及斜杠。',
      ],
      ['确认分组', '选择与你的密钥一致的分组，核对该分组的价格和近期可用率。'],
    ],
  },
  {
    id: 'usage',
    area: '开发文档',
    group: '计费与排障',
    title: '用量与费用',
    heading: '用量与费用',
    intro: '在控制台使用日志中核对每次调用。',
    sections: [
      [
        '核对单价',
        '按 token 计费的模型分别列出输入、输出及可用的缓存价格。按请求计费的模型显示每次调用的单价。',
      ],
      [
        '查找调用记录',
        '按调用时间和模型筛选使用日志，核对密钥分组、实际用量及扣费。',
      ],
    ],
  },
  {
    id: 'errors',
    area: '开发文档',
    group: '计费与排障',
    title: '常见错误',
    heading: '排查请求错误',
    intro: '先查看 HTTP 状态码，再阅读响应中的错误信息。',
    sections: [
      ['401 · 认证失败', '核对密钥是否有效，以及请求头是否与当前协议一致。'],
      ['403 · 权限不足', '检查密钥所属分组及模型访问限制。'],
      [
        '429 · 请求受限',
        '根据响应判断是频率限制还是额度限制。前者可降低并发并延迟重试，后者请核对可用额度。',
      ],
    ],
  },
  {
    id: 'endpoints',
    area: 'API 参考',
    group: '接口',
    title: '对话端点',
    heading: '对话端点',
    intro: '根据请求格式选择端点。示例中的 API_ORIGIN 是站点根地址。',
    sections: [
      [
        '请求格式',
        '以下均为 POST 请求。将 NEW_API_KEY 和 MODEL_ID 替换为当前分组可用的密钥和模型。',
      ],
      ['端点对照', '每种协议使用各自的消息结构和认证头。'],
    ],
  },
  {
    id: 'sdk',
    area: '工具集成',
    group: '客户端',
    title: 'Python SDK',
    heading: '接入 OpenAI Python SDK',
    intro: '使用支持 Chat Completions 的模型时，可以直接配置 SDK 的基础地址。',
    sections: [
      ['安装依赖', '在项目的 Python 环境中执行 python -m pip install openai。'],
      [
        '初始化客户端',
        '设置 API_ORIGIN、NEW_API_KEY 和 MODEL_ID 后运行下面的代码。',
      ],
    ],
  },
]

export const protocols = [
  {
    name: 'OpenAI 兼容',
    path: '/v1/chat/completions',
    auth: 'Authorization: Bearer',
    headers: ['Authorization: Bearer $NEW_API_KEY'],
    body: { model: '$MODEL_ID', messages: [{ role: 'user', content: '你好' }] },
  },
  {
    name: 'Anthropic 原生',
    path: '/v1/messages',
    auth: 'x-api-key',
    headers: ['x-api-key: $NEW_API_KEY', 'anthropic-version: 2023-06-01'],
    body: {
      model: '$MODEL_ID',
      max_tokens: 256,
      messages: [{ role: 'user', content: '你好' }],
    },
  },
  {
    name: 'Gemini 原生',
    path: '/v1beta/models/$MODEL_ID:generateContent',
    auth: 'x-goog-api-key',
    headers: ['x-goog-api-key: $NEW_API_KEY'],
    body: { contents: [{ parts: [{ text: '你好' }] }] },
  },
]

export const python = [
  'import os',
  'from openai import OpenAI',
  '',
  'client = OpenAI(base_url=os.environ["API_ORIGIN"] + "/v1",',
  '                api_key=os.environ["NEW_API_KEY"])',
  'reply = client.chat.completions.create(',
  '    model=os.environ["MODEL_ID"],',
  '    messages=[{"role": "user", "content": "你好"}],',
  ')',
  'print(reply.choices[0].message.content)',
].join('\n')
