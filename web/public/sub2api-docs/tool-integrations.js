import { translateHost } from './adapter.js'

export function integrationPages(locale, origin) {
  const zh = {
    'Keep API keys private. Use only a model enabled for this API key.':
      '请妥善保管 API 密钥，并仅使用此密钥已授权的模型。',
    'Create a dedicated API key in the console, then add the environment variables below to your shell profile. Do not add /v1 to the Anthropic endpoint.':
      '在控制台创建专用 API 密钥，将下方环境变量加入终端配置。Anthropic 接口地址末尾不要加 /v1。',
    'Restart the terminal, run claude, and use /status to confirm the displayed endpoint and selected model.':
      '重新打开终端并运行 claude，使用 /status 确认接口地址和所选模型。',
    'Create a dedicated API key and export it as GATEWAY_API_KEY. Add the provider block below to ~/.codex/config.toml; the Responses API requires a compatible model.':
      '创建专用 API 密钥并将其导出为 GATEWAY_API_KEY。把下方供应商配置加入 ~/.codex/config.toml；Responses API 需要使用兼容模型。',
    'Restart Codex after saving. The model name must match a model available to this key.':
      '保存后重新启动 Codex。模型名称必须与此密钥可用的模型一致。',
    'Set GATEWAY_API_KEY in the shell environment. Add the provider configuration to ~/.config/opencode/opencode.json (or the project config if preferred).':
      '在终端环境中设置 GATEWAY_API_KEY，并将供应商配置加入 ~/.config/opencode/opencode.json（也可使用项目配置文件）。',
    'Start OpenCode and run /models. Select the gateway model; the provider ID in the model field must match the configured provider key.':
      '启动 OpenCode 并运行 /models，选择网关模型。model 字段中的供应商 ID 必须与配置中的键名一致。',
    'Open the Kilo Code Providers page and add a custom provider. Set the API type to OpenAI Compatible, enter the Base URL and API key, then fetch the available models.':
      '打开 Kilo Code 的 Providers 页面并添加自定义供应商。API 类型选择 OpenAI Compatible，填写 Base URL 和密钥，然后获取可用模型。',
    'If automatic discovery is unavailable, add the model ID manually. Submit the provider and select it in the model picker.':
      '如果无法自动获取模型，请手动添加模型 ID。提交供应商配置后，在模型选择器中选中它。',
    'Run hermes model and choose Custom endpoint. Enter the Base URL, API key and model ID when prompted; choose chat_completions as the transport.':
      '运行 hermes model 并选择 Custom endpoint，按提示填写 Base URL、API 密钥和模型 ID；传输协议选择 chat_completions。',
    'Alternatively, store the key in the Hermes environment file and reference its variable from the config. Restart the agent after changing configuration.':
      '也可将密钥存入 Hermes 环境文件，并在配置中引用该变量。修改配置后重新启动 Agent。',
    'Create ~/.pi/agent/models.json and add a provider entry. Store the API key in GATEWAY_API_KEY rather than committing a credential to the config.':
      '创建 ~/.pi/agent/models.json 并添加供应商配置。将 API 密钥保存在 GATEWAY_API_KEY 环境变量中，不要提交到配置文件。',
    'Run /model in Pi and choose the model under the gateway provider. Add contextWindow and maxTokens when the model requires non-default limits.':
      '在 Pi 中运行 /model，选择网关供应商下的模型。如模型限制不同于默认值，请配置 contextWindow 和 maxTokens。',
    'Open Cursor Settings → Models, enter the API key, and enable Override OpenAI Base URL. Verify the connection before adding the custom model.':
      '打开 Cursor Settings → Models，填写 API 密钥并启用 Override OpenAI Base URL。验证连接后再添加自定义模型。',
    'This custom endpoint applies to chat models using the OpenAI key. Tab completion and other Cursor-hosted features may continue to use Cursor services.':
      '自定义接口仅用于通过 OpenAI 密钥调用对话模型。Tab 补全等由 Cursor 托管的功能仍可能使用 Cursor 服务。',
    'In the Cline extension settings, select OpenAI Compatible as the API provider. Enter the Base URL, API key and model ID, then save.':
      '在 Cline 扩展设置中将 API Provider 设为 OpenAI Compatible，填写 Base URL、密钥和模型 ID 后保存。',
    'Send a short test prompt. If using an Anthropic provider instead, use the root site URL without /v1 and select a model exposed through that protocol.':
      '发送一条简短消息进行测试。如改用 Anthropic 供应商，地址填写不带 /v1 的站点根地址，并选择支持该协议的模型。',
    'Add a custom provider under Claude Code or Codex in CC-Switch. Use the root site URL for Claude Code and the /v1 URL for Codex.':
      '在 CC-Switch 的 Claude Code 或 Codex 中添加自定义供应商。Claude Code 使用站点根地址，Codex 使用带 /v1 的地址。',
    'Save and enable the provider, then restart the client. Codex requires a model that supports Responses.':
      '保存并启用供应商后重启客户端。Codex 需要使用支持 Responses 的模型。',
    'Open Settings → Model Provider and add an OpenAI provider. Enter the root site URL without /v1; Cherry Studio appends the chat-completions path itself.':
      '打开 Settings → Model Provider 并添加 OpenAI 供应商。API 地址填写不带 /v1 的站点根地址，Cherry Studio 会自动补全对话接口路径。',
    'Enter the API key, load or add a model ID, test the connection, then enable the provider.':
      '填写 API 密钥，获取或添加模型 ID，测试连接后启用该供应商。',
    'Use a key from this site and a model ID available to that key.':
      '使用本站创建的 API 密钥，并填写该密钥可用的模型 ID。',
    'Tool integrations': '工具集成',
    'Coding agents': '编程 Agent',
    'Code editors': '代码编辑器',
    'Desktop clients': '桌面客户端',
    'Choose your tool to see its provider settings and API address.':
      '选择工具，查看对应的供应商设置和 API 地址。',
    'Connection settings': '连接配置',
    'Common issues': '常见问题',
    'If the request returns 404, check whether the client requires a URL ending in /v1. Anthropic-compatible endpoints use the site root without /v1.':
      '如果请求返回 404，请检查客户端要求的地址是否需要以 /v1 结尾。Anthropic 兼容接口使用不带 /v1 的站点根地址。',
  }
  const t = (text) => {
    const translated = translateHost(text, locale)
    if (translated !== text) return translated
    if (locale.startsWith('zh')) return zh[text] || text
    return text
  }
  const base = origin + '/v1'
  const model = 'YOUR_MODEL_ID'
  const catalog = [
    [
      'Claude Code',
      'Set the variables in your terminal, then run Claude Code. Use /status to check the endpoint.',
    ],
    [
      'Codex',
      'Set GATEWAY_API_KEY in your environment. Add the provider to ~/.codex/config.toml and select a model that supports Responses.',
    ],
    [
      'OpenCode',
      'Set GATEWAY_API_KEY, add the provider to ~/.config/opencode/opencode.json, then select it with /models.',
    ],
    [
      'Kilo Code',
      'Under Providers, add a Custom provider using OpenAI Compatible. Enter the URL and key, fetch models, select one and save.',
    ],
    [
      'Hermes Agent',
      'Run hermes model, choose Custom endpoint, enter the URL, key and model ID, then select chat_completions.',
    ],
    [
      'Pi',
      'Set GATEWAY_API_KEY and add the provider to ~/.pi/agent/models.json. Use /model to select it.',
    ],
    [
      'Cursor',
      'In Cursor Settings → Models, enter your OpenAI API Key and enable Override OpenAI Base URL. Verify the connection and add the model ID under Add Custom Model.',
    ],
    [
      'Cline',
      'In the Cline extension settings, select OpenAI Compatible. Enter the base URL, API key and model ID, save, then send a test message.',
    ],
    [
      'CC-Switch',
      'Choose Claude Code or Codex and add a custom provider. Enter the matching endpoint and key, save, enable the provider, then restart the client.',
    ],
    [
      'Cherry Studio',
      'In Settings → Model Provider, add an OpenAI provider and enter the site URL without /v1. Enter your key, load models and test one before enabling the provider.',
    ],
  ]
  const examples = {
    'Claude Code': {
      shell: `export ANTHROPIC_BASE_URL="${origin}"\nexport ANTHROPIC_AUTH_TOKEN="YOUR_API_KEY"\nclaude --model YOUR_MODEL_ID`,
    },
    Codex: {
      toml: `model = "YOUR_MODEL_ID"\nmodel_provider = "gateway"\n\n[model_providers.gateway]\nname = "Gateway"\nbase_url = "${base}"\nenv_key = "GATEWAY_API_KEY"\nwire_api = "responses"`,
    },
    OpenCode: {
      json: JSON.stringify(
        {
          model: 'gateway/' + model,
          provider: {
            gateway: {
              npm: '@ai-sdk/openai-compatible',
              name: 'Gateway',
              options: { baseURL: base, apiKey: '{env:GATEWAY_API_KEY}' },
              models: { [model]: { name: model } },
            },
          },
        },
        null,
        2
      ),
    },
    Pi: {
      json: JSON.stringify(
        {
          providers: {
            gateway: {
              baseUrl: base,
              api: 'openai-completions',
              apiKey: '$GATEWAY_API_KEY',
              models: [{ id: model, name: model }],
            },
          },
        },
        null,
        2
      ),
    },
    'Kilo Code': {
      json: JSON.stringify(
        {
          model: 'gateway/' + model,
          provider: {
            gateway: {
              name: 'Gateway',
              options: { baseURL: base, apiKey: '$GATEWAY_API_KEY' },
              models: { [model]: { name: model } },
            },
          },
        },
        null,
        2
      ),
    },
    'Hermes Agent': {
      yaml: `providers:\n  gateway:\n    api: "${base}"\n    key_env: GATEWAY_API_KEY\n    transport: chat_completions\nmodel:\n  default: YOUR_MODEL_ID\n  provider: "custom:gateway"`,
    },
    Cursor: {
      shell: `Base URL: ${base}\nAPI key: YOUR_API_KEY\nModel: YOUR_MODEL_ID`,
    },
    Cline: {
      json: JSON.stringify(
        {
          apiProvider: 'openai',
          openAiBaseUrl: base,
          openAiApiKey: 'YOUR_API_KEY',
          openAiModelId: model,
        },
        null,
        2
      ),
    },
    'CC-Switch': {
      json: JSON.stringify(
        {
          env: {
            ANTHROPIC_BASE_URL: origin,
            ANTHROPIC_AUTH_TOKEN: 'YOUR_API_KEY',
            ANTHROPIC_DEFAULT_SONNET_MODEL: model,
          },
        },
        null,
        2
      ),
    },
    'Cherry Studio': {
      shell: `API address: ${origin}\nAPI key: YOUR_API_KEY\nModel: YOUR_MODEL_ID`,
    },
  }
  const details = {
    'Claude Code': [
      'Create a dedicated API key in the console, then add the environment variables below to your shell profile. Do not add /v1 to the Anthropic endpoint.',
      'Restart the terminal, run claude, and use /status to confirm the displayed endpoint and selected model.',
    ],
    Codex: [
      'Create a dedicated API key and export it as GATEWAY_API_KEY. Add the provider block below to ~/.codex/config.toml; the Responses API requires a compatible model.',
      'Restart Codex after saving. The model name must match a model available to this key.',
    ],
    OpenCode: [
      'Set GATEWAY_API_KEY in the shell environment. Add the provider configuration to ~/.config/opencode/opencode.json (or the project config if preferred).',
      'Start OpenCode and run /models. Select the gateway model; the provider ID in the model field must match the configured provider key.',
    ],
    'Kilo Code': [
      'Open the Kilo Code Providers page and add a custom provider. Set the API type to OpenAI Compatible, enter the Base URL and API key, then fetch the available models.',
      'If automatic discovery is unavailable, add the model ID manually. Submit the provider and select it in the model picker.',
    ],
    'Hermes Agent': [
      'Run hermes model and choose Custom endpoint. Enter the Base URL, API key and model ID when prompted; choose chat_completions as the transport.',
      'Alternatively, store the key in the Hermes environment file and reference its variable from the config. Restart the agent after changing configuration.',
    ],
    Pi: [
      'Create ~/.pi/agent/models.json and add a provider entry. Store the API key in GATEWAY_API_KEY rather than committing a credential to the config.',
      'Run /model in Pi and choose the model under the gateway provider. Add contextWindow and maxTokens when the model requires non-default limits.',
    ],
    Cursor: [
      'Open Cursor Settings → Models, enter the API key, and enable Override OpenAI Base URL. Verify the connection before adding the custom model.',
      'This custom endpoint applies to chat models using the OpenAI key. Tab completion and other Cursor-hosted features may continue to use Cursor services.',
    ],
    Cline: [
      'In the Cline extension settings, select OpenAI Compatible as the API provider. Enter the Base URL, API key and model ID, then save.',
      'Send a short test prompt. If using an Anthropic provider instead, use the root site URL without /v1 and select a model exposed through that protocol.',
    ],
    'CC-Switch': [
      'Add a custom provider under Claude Code or Codex in CC-Switch. Use the root site URL for Claude Code and the /v1 URL for Codex.',
      'Save and enable the provider, then restart the client. Codex requires a model that supports Responses.',
    ],
    'Cherry Studio': [
      'Open Settings → Model Provider and add an OpenAI provider. Enter the root site URL without /v1; Cherry Studio appends the chat-completions path itself.',
      'Enter the API key, load or add a model ID, test the connection, then enable the provider.',
    ],
  }
  const shortHint =
    'Keep API keys private. Use only a model enabled for this API key.'
  const groups = [
    [
      'Coding agents',
      ['Claude Code', 'Codex', 'OpenCode', 'Kilo Code', 'Hermes Agent', 'Pi'],
    ],
    ['Code editors', ['Cursor', 'Cline']],
    ['Desktop clients', ['CC-Switch', 'Cherry Studio']],
  ]
  const pageId = (name) => 'tool-' + name.toLowerCase().replaceAll(' ', '-')
  return [
    {
      id: 'tool-integrations',
      category: 'tools',
      title: t('Tool integrations'),
      description: t(
        'Choose your tool to see its provider settings and API address.'
      ),
      sections: groups.map(([title, names]) => ({
        id: pageId(names[0]) + '-group',
        title: t(title),
        links: names.map((name) => ({ label: name, page: pageId(name) })),
      })),
    },
    ...catalog.map(([name, instruction]) => ({
      id: pageId(name),
      category: 'tools',
      title: name,
      description: t(
        'Use a key from this site and a model ID available to that key.'
      ),
      sections: [
        {
          id: 'setup',
          title: t('Connection settings'),
          paragraphs: details[name].map(t),
          note: t(shortHint),
          fields:
            name === 'CC-Switch'
              ? [
                  { name: 'Claude Code', type: 'URL', description: origin },
                  { name: 'Codex', type: 'URL', description: base },
                ]
              : [
                  {
                    name: 'Base URL',
                    type: 'URL',
                    description: ['Claude Code', 'Cherry Studio'].includes(name)
                      ? origin
                      : base,
                  },
                  {
                    name: 'API key',
                    type: 'secret',
                    description: 'YOUR_API_KEY',
                  },
                  {
                    name: 'Model',
                    type: 'model ID',
                    required: true,
                    description: model,
                  },
                ],
          examples: examples[name],
        },
        {
          id: 'common-issues',
          title: t('Common issues'),
          paragraphs: [
            t(
              'If the request returns 404, check whether the client requires a URL ending in /v1. Anthropic-compatible endpoints use the site root without /v1.'
            ),
          ],
        },
      ],
    })),
  ]
}
