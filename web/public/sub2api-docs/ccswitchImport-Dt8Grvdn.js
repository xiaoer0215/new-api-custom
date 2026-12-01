const s = 'gpt-5.6-sol',
  f = 'grok-4.6',
  a = 'claude-sonnet-4-6',
  d = 'gemini-2.5-pro',
  u = [
    'claude',
    'claude-desktop',
    'codex',
    'gemini',
    'grokbuild',
    'opencode',
    'openclaw',
    'hermes',
    'pi',
    'mcode',
    'kimi',
    'dsh',
    'agy',
    'omp',
  ],
  _ = {
    claude: 'claude',
    'claude-desktop': 'claudeDesktop',
    codex: 'codex',
    gemini: 'gemini',
    grokbuild: 'grok',
    opencode: 'opencode',
    openclaw: 'openclaw',
    hermes: 'hermes',
    pi: 'pi',
    mcode: 'mcode',
    kimi: 'kimi',
    dsh: 'dsh',
    agy: 'agy',
    omp: 'omp',
  },
  h = u
function m(e, i = '') {
  const t = new URL(e),
    n = t.pathname.replace(/\/+$/, '')
  return (
    (t.pathname = `${n.endsWith('/v1') ? n : `${n}/v1`}${i}`),
    (t.hash = ''),
    t.toString()
  )
}
function k(e) {
  return u.includes(e)
}
function w(e) {
  return h.includes(e)
}
function p(e, i = 'claude') {
  switch (e || 'anthropic') {
    case 'antigravity':
      return i === 'gemini' ? 'gemini' : 'claude'
    case 'openai':
      return 'codex'
    case 'gemini':
      return 'gemini'
    case 'grok':
      return 'grokbuild'
    default:
      return 'claude'
  }
}
function l(e) {
  switch (e) {
    case 'claude':
    case 'claude-desktop':
      return a
    case 'codex':
      return s
    case 'gemini':
      return d
    case 'grokbuild':
      return f
    case 'agy':
      return d
    case 'mcode':
    case 'kimi':
    case 'dsh':
    case 'omp':
      return s
    default:
      return a
  }
}
function C(e) {
  if (!e || typeof e != 'object') return []
  const i = e.data
  if (!Array.isArray(i)) return []
  const t = new Set(),
    n = []
  for (const c of i) {
    let o = ''
    if (typeof c == 'string') o = c.trim()
    else if (c && typeof c == 'object') {
      const r = c
      typeof r.id == 'string'
        ? (o = r.id.trim())
        : typeof r.name == 'string' && (o = r.name.trim())
    }
    !o || t.has(o) || (t.add(o), n.push(o))
  }
  return n
}
const S = {
  claude: /^claude/i,
  'claude-desktop': /^claude/i,
  codex: /^(gpt|o[134]|codex)/i,
  gemini: /^gemini/i,
  agy: /^gemini/i,
  grokbuild: /^grok/i,
  dsh: /^deepseek/i,
  kimi: /^(kimi|moonshot)/i,
  mcode: /^(minimax|abab)/i,
}
function E(e, i, t) {
  if (e && i.includes(e)) return e
  if (t && i.length > 0) {
    const n = S[t]
    if (n) {
      const c = i.find((o) => n.test(o))
      if (c) return c
    }
  }
  return i.length > 0 ? i[0] : e
}
async function y(e, i, t) {
  const n = await fetch(m(e, '/models'), {
    headers: { Authorization: `Bearer ${i}` },
    signal: t,
  })
  if (!n.ok) throw new Error(`models ${n.status}`)
  return C(await n.json())
}
function g(e, i, t) {
  return (e || 'anthropic') === 'antigravity'
    ? `${t}/antigravity`
    : i === 'grokbuild'
      ? m(t)
      : t
}
function I(e, i, t, n) {
  const c = p(e, i),
    o = { app: c, endpoint: g(e, c, t) },
    r = l(c)
  return (r && (o.model = r), o)
}
function A(e) {
  const i = e.clientType ?? 'claude',
    t = e.app ?? p(e.platform, i),
    n = e.model !== void 0 ? e.model.trim() : l(t),
    c = g(e.platform, t, e.baseUrl),
    o = [
      ['resource', 'provider'],
      ['app', t],
      ['name', e.providerName],
      ['homepage', e.baseUrl],
      ['endpoint', c],
      ['apiKey', e.apiKey],
      ['configFormat', 'json'],
      ['usageEnabled', 'true'],
      ['usageScript', btoa(e.usageScript)],
      ['usageAutoInterval', '30'],
    ]
  return (
    n && o.splice(2, 0, ['model', n]),
    `ccswitch://v1/import?${new URLSearchParams(o).toString()}`
  )
}
export {
  u as C,
  _ as a,
  A as b,
  w as c,
  l as d,
  y as f,
  k as i,
  E as p,
  I as r,
}
