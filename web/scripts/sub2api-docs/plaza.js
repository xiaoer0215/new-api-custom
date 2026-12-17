export async function getModelPlaza({ signal }) {
  const data = await new Promise((done) => {
    window.frameElement.dispatchEvent(
      new CustomEvent('docs-pricing', { detail: { signal, done } })
    )
  })
  const models = (data ?? []).map((row) => {
    const types = row.supported_endpoint_types ?? []
    let platform = 'openai'
    if (types.includes('anthropic')) platform = 'anthropic'
    else if (types.includes('gemini')) platform = 'gemini'
    return { name: row.model_name, platform }
  })
  return { groups: [{ models }] }
}
