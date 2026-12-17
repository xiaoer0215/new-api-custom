type ManualTab = { id: string; code: string }

export function shellArgument(value: string) {
  return "'" + value.replaceAll("'", "'\\''") + "'"
}

export function manualModelCode(agent: string, tab: ManualTab, model: string) {
  if (!model) return tab.code
  const quoted = JSON.stringify(model)
  switch (tab.id) {
    case 'config-toml':
      return tab.code.replace(
        /^(model|review_model) = .*$/gm,
        (_, key) => key + ' = ' + quoted
      )
    case 'provider':
      return tab.code + '\nModel:    ' + model
    case 'settings': {
      const config = JSON.parse(tab.code)
      config.env.ANTHROPIC_MODEL = model
      return JSON.stringify(config, null, 2)
    }
    case 'models-json': {
      const config = JSON.parse(tab.code)
      const provider = Object.keys(config.providers)[0]
      config.providers[provider].models = [{ id: model, name: model }]
      return JSON.stringify(config, null, 2)
    }
    case 'opencode-json': {
      const config = JSON.parse(tab.code)
      const provider = Object.keys(config.provider)[0]
      config.provider[provider].models = { [model]: { name: model } }
      config.model = provider + '/' + model
      return JSON.stringify(config, null, 2)
    }
    case 'settings-json': {
      const config = JSON.parse(tab.code)
      config.model.name = model
      return JSON.stringify(config, null, 2)
    }
    case 'dot-env':
      return tab.code.replace(
        /^GEMINI_MODEL=.*$/m,
        () => 'GEMINI_MODEL=' + quoted
      )
    case 'shell':
    case 'env':
    case 'powershell': {
      const variables: Record<string, string | undefined> = {
        'claude-code': 'ANTHROPIC_MODEL',
        'deepseek-harness': 'MODEL',
        'gemini-cli': 'GEMINI_MODEL',
      }
      const key = variables[agent]
      if (!key) return tab.code
      const assignment =
        tab.id === 'powershell'
          ? '$env:' + key + "='" + model.replace(/['‘’‚‛]/g, "''") + "'"
          : 'export ' + key + '=' + shellArgument(model)
      if (agent === 'claude-code') return tab.code + '\n' + assignment
      return tab.code.replace(
        /^(?:export |\$env:)(?:MODEL|GEMINI_MODEL)=.*$/m,
        () => assignment
      )
    }
    default:
      return tab.code
  }
}
