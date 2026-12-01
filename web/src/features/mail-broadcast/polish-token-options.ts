export type PolishTokenOption = { id: number; name: string; group: string }

export function normalizePolishTokenOptions(raw: unknown): PolishTokenOption[] {
  const container = raw as { data?: unknown; items?: unknown; tokens?: unknown }
  const data = container?.data ?? raw
  let list: unknown[] = []
  if (Array.isArray(data)) {
    list = data
  } else if (Array.isArray((data as { items?: unknown })?.items)) {
    list = (data as { items: unknown[] }).items
  } else if (Array.isArray((data as { tokens?: unknown })?.tokens)) {
    list = (data as { tokens: unknown[] }).tokens
  }
  return list
    .map((item) => {
      if (!item || typeof item !== 'object') return null
      const row = item as Record<string, unknown>
      const id = Number(row.id)
      if (!Number.isSafeInteger(id) || id <= 0) return null
      return {
        id,
        name: String(row.name || row.id || '').trim(),
        group: String(row.group || '').trim(),
      }
    })
    .filter((item): item is PolishTokenOption => item !== null)
}

export async function loadPolishModelOptions(
  tokens: PolishTokenOption[],
  selectedTokenId: string,
  fetchModels: (tokenId: number) => Promise<string[]>
): Promise<{ token?: PolishTokenOption; models: string[] }> {
  const token =
    tokens.find((item) => String(item.id) === selectedTokenId) || tokens[0]
  if (!token) return { models: [] }
  const models = await fetchModels(token.id)
  return {
    token,
    models: [
      ...new Set(models.map((item) => String(item).trim()).filter(Boolean)),
    ],
  }
}
