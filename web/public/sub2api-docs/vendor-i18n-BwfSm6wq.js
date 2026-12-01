import {
  e as Er,
  r as pr,
  s as hr,
  w as je,
  c as Ae,
  b as br,
  d as vt,
  g as Lr,
  f as Cn,
  h as Ke,
  j as Ir,
  k as Tr,
  o as Nr,
  F as On,
  l as Cr,
  T as Or,
} from './vendor-vue-D_sMkKro.js'
/*!
 * shared v11.4.23
 * (c) 2026 kazuya kawaguchi
 * Released under the MIT License.
 */ const Xe = typeof window < 'u',
  de = (e, t = !1) => (t ? Symbol.for(e) : Symbol(e)),
  Pr = (e, t, n) => yr({ l: e, k: t, s: n }),
  yr = (e) =>
    JSON.stringify(e)
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029')
      .replace(/\u0027/g, '\\u0027'),
  K = (e) => typeof e == 'number' && isFinite(e),
  Pn = (e) => Ft(e) === '[object Date]',
  he = (e) => Ft(e) === '[object RegExp]',
  Rt = (e) => w(e) && Object.keys(e).length === 0,
  Y = Object.assign,
  Sr = Object.create,
  D = (e = null) => Sr(e)
let Yt
const _e = () =>
    Yt ||
    (Yt =
      typeof globalThis < 'u'
        ? globalThis
        : typeof self < 'u'
          ? self
          : typeof window < 'u'
            ? window
            : typeof global < 'u'
              ? global
              : D()),
  kr = Object.prototype.hasOwnProperty
function te(e, t) {
  return kr.call(e, t)
}
function q(e, t) {
  const n = e[t]
  return te(e, t) ? n : void 0
}
function yn(e) {
  return te(Object.prototype, e)
}
const $ = Array.isArray,
  x = (e) => typeof e == 'function',
  O = (e) => typeof e == 'string',
  M = (e) => typeof e == 'boolean',
  v = (e) => e !== null && typeof e == 'object',
  Ar = (e) => v(e) && x(e.then) && x(e.catch),
  Sn = Object.prototype.toString,
  Ft = (e) => Sn.call(e),
  w = (e) => Ft(e) === '[object Object]',
  kn = (e) =>
    e == null
      ? ''
      : $(e) || (w(e) && e.toString === Sn)
        ? JSON.stringify(e, null, 2)
        : String(e)
function Dt(e, t = '') {
  return e.reduce((n, r, a) => (a === 0 ? n + r : n + t + r), '')
}
function vr(e, t) {
  typeof console < 'u' &&
    (console.warn('[intlify] ' + e), t && console.warn(t.stack))
}
function Lt(e) {
  return e
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    .replace(/\//g, '&#x2F;')
    .replace(/=/g, '&#x3D;')
}
function Rr(e) {
  return e
    .replace(/&(?![a-z0-9#]{2,6};)/gi, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}
const Fr = /^javascript:/i,
  Dr = /^(?:href|xlink:href|src|action|formaction)$/i,
  An = /&#(?:x([0-9a-f]+)|(\d+));?/gi,
  Mr = /&(?:Tab|NewLine);/g,
  wr = /&colon;?/gi,
  Ur = /[\u0000-\u0020\u007f-\u009f]/g,
  Wr = /^on\w/i,
  xr = /^srcdoc$/i,
  $r = /^(?:base|animate|set|script|plaintext)$/i,
  Vr = /^(?:iframe|noembed|noframes|noscript|style|textarea|title|xmp)$/i,
  _t = /<(\/?)([a-z][^\t\n\f\r />]*)/iy,
  dt =
    /([\t\n\f\r /]*)(?:(>)|([^\t\n\f\r />][^\t\n\f\r />=]*)(?:[\t\n\f\r ]*=[\t\n\f\r ]*(?:(["'])([\s\S]*?)(\4|$)|([^\t\n\f\r >]*)))?)/y,
  $e = /<!--(?:>|->|[\s\S]*?--!?>)/y
function vn(e, t, n) {
  const r = t || n
  if (!r) return e
  const a = Number.parseInt(r, t ? 16 : 10)
  return a <= 127 ? String.fromCharCode(a) : e
}
function Rn(e) {
  const t = e.replace(An, vn).replace(Mr, '').replace(wr, ':').replace(Ur, '')
  return Fr.test(t)
}
function Hr(e) {
  const t = /url\s*\(/gi
  let n = '',
    r = 0,
    a
  for (; (a = t.exec(e)) !== null; ) {
    const s = a.index,
      o = t.lastIndex - 1
    let c = o + 1,
      u = 1,
      m = null
    for (; c < e.length; c++) {
      const E = e[c]
      if (m) {
        E === m && (m = null)
        continue
      }
      if (E === '"' || E === "'") m = E
      else if (E === '(') u++
      else if (E === ')' && (u--, u === 0)) break
    }
    if (u !== 0) break
    const I = e.slice(o + 1, c).trim(),
      g =
        (I.startsWith('"') && I.endsWith('"')) ||
        (I.startsWith("'") && I.endsWith("'"))
          ? I.slice(1, -1).trim()
          : I
    ;((n += e.slice(r, s)),
      (n += Rn(g) ? 'url(about:blank)' : e.slice(s, c + 1)),
      (r = c + 1))
  }
  return n + e.slice(r)
}
function Yr(e, t) {
  if (Dr.test(e) && Rn(t)) return 'about:blank'
  const n = e.toLowerCase() === 'style' ? Hr(t) : t
  return Rr(n)
}
function pe(e) {
  return e.replace(/</g, '&lt;')
}
function jr(e, t, n, r) {
  let a = e
  if (
    (Wr.test(e)
      ? ((r.eventHandler = !0), (a = `&#111;n${e.slice(2)}`))
      : xr.test(e) && ((r.srcdoc = !0), (a = `&#115;${e.slice(1)}`)),
    t === void 0)
  )
    return a
  const s = n || ''
  return `${a}=${s}${Yr(e, t)}${s}`
}
const le = 0,
  jt = 1,
  Gr = 2,
  Kr =
    /^(?:area|base|basefont|bgsound|br|col|embed|frame|hr|image|img|input|keygen|link|meta|param|source|track|wbr|html|head|body|frameset)$/,
  Xr =
    /^(?:b|big|blockquote|body|br|center|code|dd|div|dl|dt|em|embed|h[1-6]|head|hr|i|img|li|listing|menu|meta|nobr|ol|p|pre|ruby|s|small|span|strong|strike|sub|sup|table|tt|u|ul|var)$/,
  Br =
    /^(?:address|article|aside|blockquote|center|details|dialog|dir|div|dl|fieldset|figcaption|figure|footer|header|hgroup|main|menu|nav|ol|p|search|section|summary|ul|h[1-6]|pre|listing|form|li|dd|dt|plaintext|table|hr|xmp)$/,
  qr = /^(?:applet|caption|html|table|td|th|marquee|object|template|button)$/,
  Jr = /^(?:foreignobject|desc|title)$/,
  Qr = /^(?:foreignobject|desc|mi|mo|mn|ms|mtext|annotation-xml)$/,
  Fn = /^(?:mi|mo|mn|ms|mtext)$/,
  Zr = /^(?:text\/html|application\/xhtml\+xml)$/i
function It(e) {
  return e.replace(/[A-Z]+/g, (t) => t.toLowerCase())
}
function zr(e, t) {
  return (
    !!e &&
    e.namespace !== le &&
    (!e.integration ||
      (Fn.test(e.name) && (t === 'mglyph' || t === 'malignmark'))) &&
    !(e.name === 'annotation-xml' && t === 'svg')
  )
}
function ea(e, t) {
  return (
    Xr.test(e) ||
    (e === 'font' && (t.has('color') || t.has('face') || t.has('size')))
  )
}
function Mt(e, t, n) {
  let r = ''
  for (let a = e.length - 1; a >= t; a--) {
    const s = e[a]
    s.namespace === le && s.name === 'form'
      ? (n[s.part] = pe(n[s.part]))
      : (r += `</${s.name}>`)
  }
  return ((e.length = t), r)
}
function Dn(e, t) {
  let n = e.length
  for (; n > 0 && e[n - 1].namespace !== le && !e[n - 1].integration; ) n--
  return Mt(e, n, t)
}
function ta(e, t, n, r, a) {
  const s = t.length + 1
  let o = ''
  const c = e[e.length - 1]
  if (zr(c, n)) {
    if (!ea(n, r))
      return (
        a ||
          e.push({
            name: n,
            namespace: c.namespace,
            integration:
              c.namespace === jt
                ? Jr.test(n)
                : Fn.test(n) ||
                  (n === 'annotation-xml' &&
                    Zr.test((r.get('encoding') || '').replace(An, vn))),
            part: s,
          }),
        o
      )
    o = Dn(e, t)
  }
  if (Br.test(n))
    for (let u = e.length - 1; u >= 0; u--) {
      const m = e[u]
      if (m.namespace === le ? qr.test(m.name) : m.integration) break
      if (m.namespace === le && m.name === 'p') {
        o += Mt(e, u, t)
        break
      }
    }
  if (!Qr.test(n))
    return (
      n === 'svg' || n === 'math'
        ? a ||
          e.push({
            name: n,
            namespace: n === 'svg' ? jt : Gr,
            integration: !1,
            part: s,
          })
        : Kr.test(n) ||
          e.push({ name: n, namespace: le, integration: !1, part: s }),
      o
    )
}
function na(e, t, n) {
  let r = ''
  ;(n === 'p' || n === 'br') && (r = Dn(e, t))
  let a = e.length - 1
  for (; a >= 0 && e[a].namespace !== le && e[a].name !== n; ) a--
  if (!(a >= 0 && e[a].namespace !== le))
    for (; a >= 0 && !(e[a].namespace === le && e[a].name === n); ) a--
  return a < 0
    ? n === 'br' || n === 'p'
      ? r
      : void 0
    : ((r += Mt(e, a + 1, t)), (e.length = a), r)
}
function Mn(e, t, n) {
  _t.lastIndex = t
  const r = _t.exec(e)
  if (!r) return
  const [, a, s] = r
  let o = r[0]
  const c = new Map()
  let u
  for (dt.lastIndex = _t.lastIndex; (u = dt.exec(e)); ) {
    const [m, I, g, E, T, P, y, k] = u
    if (g) {
      const f = dt.lastIndex
      return [a ? e.slice(t, f) : o + m, s, f, !a && I.endsWith('/'), c]
    }
    if (T && !y) break
    if (!a) {
      const f = T ? P : k,
        p = It(E)
      ;(c.has(p) || c.set(p, f || ''), (o += I + jr(E, f, T, n)))
    }
  }
  return [o, s, -1, !1, c]
}
function ra(e, t, n) {
  for (let r = e.indexOf('</', t); r !== -1; r = e.indexOf('</', r + 2)) {
    const a = Mn(e, r, {})
    if (a && a[1].toLowerCase() === n.toLowerCase()) return a[2] === -1 ? -1 : r
  }
  return -1
}
function aa(e) {
  const t = {},
    n = [],
    r = []
  let a = 0,
    s
  for (; (s = e.indexOf('<', a)) !== -1; ) {
    ;(n.push(e.slice(a, s)), (a = s + 1))
    const o = Mn(e, s, t)
    if (o) {
      const [c, u, m, I, g] = o
      if (m === -1) {
        ;((t.unclosed = !0), n.push(pe(e.slice(s))), (a = e.length))
        break
      }
      if (((a = m), c[1] === '/')) {
        const E = na(r, n, It(u))
        E === void 0 ? (t.closed = !0) : (E && (t.closed = !0), n.push(E + c))
      } else if ($r.test(u)) ((t.element = !0), n.push(pe(c)))
      else {
        let E = ''
        if (Vr.test(u)) {
          const P = ra(e, m, u)
          if (P === -1) {
            ;((t.unclosed = !0), n.push(pe(c)))
            continue
          }
          ;((E = pe(e.slice(m, P))), (a = P))
        }
        const T = ta(r, n, It(u), g, I)
        T === void 0 ? ((t.closed = !0), n.push(pe(c) + E)) : n.push(T, c + E)
      }
      continue
    }
    if ((($e.lastIndex = s), $e.test(e))) {
      ;(n.push(e.slice(s, $e.lastIndex)), (a = $e.lastIndex))
      continue
    }
    ;(e.startsWith('<!--', s) && (t.unclosed = !0), n.push('&lt;'))
  }
  n.push(e.slice(a))
  for (let o = r.length - 1; o >= 0; o--) {
    const c = r[o]
    ;((t.closed = !0),
      c.namespace === le && c.name === 'form'
        ? (n[c.part] = pe(n[c.part]))
        : n.push(`</${c.name}>`))
  }
  return n.join('')
}
const Gt = (e) => !v(e) || $(e)
function Ge(e, t) {
  if (Gt(e) || Gt(t) || t === Object.prototype) throw new Error('Invalid value')
  const n = [{ src: e, des: t }]
  for (; n.length; ) {
    const { src: r, des: a } = n.pop()
    Object.keys(r).forEach((s) => {
      if (s === '__proto__') return
      const o = r[s]
      if ($(o)) {
        const c = []
        ;((c.length = o.length), (a[s] = c), n.push({ src: o, des: c }))
      } else
        v(o)
          ? ((!v(a[s]) || $(a[s])) && (a[s] = D()),
            n.push({ src: o, des: a[s] }))
          : (a[s] = o)
    })
  }
}
/*!
 * message-compiler v11.4.23
 * (c) 2026 kazuya kawaguchi
 * Released under the MIT License.
 */ function sa(e, t, n) {
  return { line: e, column: t, offset: n }
}
function Tt(e, t, n) {
  return { start: e, end: t }
}
const F = {
    EXPECTED_TOKEN: 1,
    INVALID_TOKEN_IN_PLACEHOLDER: 2,
    UNTERMINATED_SINGLE_QUOTE_IN_PLACEHOLDER: 3,
    UNKNOWN_ESCAPE_SEQUENCE: 4,
    INVALID_UNICODE_ESCAPE_SEQUENCE: 5,
    UNBALANCED_CLOSING_BRACE: 6,
    UNTERMINATED_CLOSING_BRACE: 7,
    EMPTY_PLACEHOLDER: 8,
    NOT_ALLOW_NEST_PLACEHOLDER: 9,
    INVALID_LINKED_FORMAT: 10,
    MUST_HAVE_MESSAGES_IN_PLURAL: 11,
    UNEXPECTED_EMPTY_LINKED_MODIFIER: 12,
    UNEXPECTED_EMPTY_LINKED_KEY: 13,
    UNEXPECTED_LEXICAL_ANALYSIS: 14,
  },
  la = 17
function Qe(e, t, n = {}) {
  const { domain: r, messages: a, args: s } = n,
    o = e,
    c = new SyntaxError(String(o))
  return ((c.code = e), t && (c.location = t), (c.domain = r), c)
}
function oa(e) {
  throw e
}
const ae = ' ',
  ca = '\r',
  Q = `
`,
  ia = '\u2028',
  ua = '\u2029'
function fa(e) {
  const t = e
  let n = 0,
    r = 1,
    a = 1,
    s = 0
  const o = (L) => t[L] === ca && t[L + 1] === Q,
    c = (L) => t[L] === Q,
    u = (L) => t[L] === ua,
    m = (L) => t[L] === ia,
    I = (L) => o(L) || c(L) || u(L) || m(L),
    g = () => n,
    E = () => r,
    T = () => a,
    P = () => s,
    y = (L) => (o(L) || u(L) || m(L) ? Q : t[L]),
    k = () => y(n),
    f = () => y(n + s)
  function p() {
    return ((s = 0), I(n) && (r++, (a = 0)), o(n) && n++, n++, a++, t[n])
  }
  function C() {
    return (o(n + s) && s++, s++, t[n + s])
  }
  function h() {
    ;((n = 0), (r = 1), (a = 1), (s = 0))
  }
  function N(L = 0) {
    s = L
  }
  function S() {
    const L = n + s
    for (; L !== n; ) p()
    s = 0
  }
  return {
    index: g,
    line: E,
    column: T,
    peekOffset: P,
    charAt: y,
    currentChar: k,
    currentPeek: f,
    next: p,
    peek: C,
    reset: h,
    resetPeek: N,
    skipToPeek: S,
  }
}
const oe = void 0,
  Kt = '	',
  Xt = "'",
  ma = 'tokenizer'
function _a(e, t = {}) {
  const n = t.location !== !1,
    r = fa(e),
    a = () => r.index(),
    s = () => sa(r.line(), r.column(), r.index()),
    o = s(),
    c = a(),
    u = {
      currentType: 13,
      offset: c,
      startLoc: o,
      endLoc: o,
      lastType: 13,
      lastOffset: c,
      lastStartLoc: o,
      lastEndLoc: o,
      braceNest: 0,
      inLinked: !1,
      text: '',
    },
    m = () => u,
    { onError: I } = t
  function g(l, i, d, ...A) {
    const H = m()
    if (((i.column += d), (i.offset += d), I)) {
      const j = n ? Tt(H.startLoc, i) : null,
        ee = Qe(l, j, { domain: ma, args: A })
      I(ee)
    }
  }
  function E(l, i, d) {
    ;((l.endLoc = s()), (l.currentType = i))
    const A = { type: i }
    return (
      n && (A.loc = Tt(l.startLoc, l.endLoc)), d != null && (A.value = d), A
    )
  }
  const T = (l) => E(l, 13)
  function P(l, i) {
    return l.currentChar() === i
      ? (l.next(), i)
      : (g(F.EXPECTED_TOKEN, s(), 0, i), '')
  }
  function y(l) {
    let i = ''
    for (; l.currentPeek() === ae || l.currentPeek() === Q; )
      ((i += l.currentPeek()), l.peek())
    return i
  }
  function k(l) {
    const i = y(l)
    return (l.skipToPeek(), i)
  }
  function f(l) {
    if (l === oe) return !1
    const i = l.charCodeAt(0)
    return (i >= 97 && i <= 122) || (i >= 65 && i <= 90) || i === 95
  }
  function p(l) {
    if (l === oe) return !1
    const i = l.charCodeAt(0)
    return i >= 48 && i <= 57
  }
  function C(l, i) {
    const { currentType: d } = i
    if (d !== 2) return !1
    y(l)
    const A = f(l.currentPeek())
    return (l.resetPeek(), A)
  }
  function h(l, i) {
    const { currentType: d } = i
    if (d !== 2) return !1
    y(l)
    const A = l.currentPeek() === '-' ? l.peek() : l.currentPeek(),
      H = p(A)
    return (l.resetPeek(), H)
  }
  function N(l, i) {
    const { currentType: d } = i
    if (d !== 2) return !1
    y(l)
    const A = l.currentPeek() === Xt
    return (l.resetPeek(), A)
  }
  function S(l, i) {
    const { currentType: d } = i
    if (d !== 7) return !1
    y(l)
    const A = l.currentPeek() === '.'
    return (l.resetPeek(), A)
  }
  function L(l, i) {
    const { currentType: d } = i
    if (d !== 8) return !1
    y(l)
    const A = f(l.currentPeek())
    return (l.resetPeek(), A)
  }
  function U(l, i) {
    const { currentType: d } = i
    if (!(d === 7 || d === 11)) return !1
    y(l)
    const A = l.currentPeek() === ':'
    return (l.resetPeek(), A)
  }
  function R(l, i) {
    const { currentType: d } = i
    if (d !== 9) return !1
    const A = () => {
        const j = l.currentPeek()
        return j === '{'
          ? f(l.peek())
          : j === '@' || j === '|' || j === ':' || j === '.' || j === ae || !j
            ? !1
            : j === Q
              ? (l.peek(), A())
              : J(l, !1)
      },
      H = A()
    return (l.resetPeek(), H)
  }
  function V(l) {
    y(l)
    const i = l.currentPeek() === '|'
    return (l.resetPeek(), i)
  }
  function J(l, i = !0) {
    const d = (H = !1, j = '') => {
        const ee = l.currentPeek()
        return ee === '{' || ee === '@' || !ee
          ? H
          : ee === '|'
            ? !(j === ae || j === Q)
            : ee === ae
              ? (l.peek(), d(!0, ae))
              : ee === Q
                ? (l.peek(), d(!0, Q))
                : !0
      },
      A = d()
    return (i && l.resetPeek(), A)
  }
  function W(l, i) {
    const d = l.currentChar()
    return d === oe ? oe : i(d) ? (l.next(), d) : null
  }
  function ne(l) {
    const i = l.charCodeAt(0)
    return (
      (i >= 97 && i <= 122) ||
      (i >= 65 && i <= 90) ||
      (i >= 48 && i <= 57) ||
      i === 95 ||
      i === 36
    )
  }
  function Le(l) {
    return W(l, ne)
  }
  function ze(l) {
    const i = l.charCodeAt(0)
    return (
      (i >= 97 && i <= 122) ||
      (i >= 65 && i <= 90) ||
      (i >= 48 && i <= 57) ||
      i === 95 ||
      i === 36 ||
      i === 45
    )
  }
  function et(l) {
    return W(l, ze)
  }
  function tt(l) {
    const i = l.charCodeAt(0)
    return i >= 48 && i <= 57
  }
  function nt(l) {
    return W(l, tt)
  }
  function rt(l) {
    const i = l.charCodeAt(0)
    return (i >= 48 && i <= 57) || (i >= 65 && i <= 70) || (i >= 97 && i <= 102)
  }
  function at(l) {
    return W(l, rt)
  }
  function re(l) {
    let i = '',
      d = ''
    for (; (i = nt(l)); ) d += i
    return d
  }
  function we(l) {
    let i = ''
    for (;;) {
      const d = l.currentChar()
      if (d === '\\') {
        const A = l.peek()
        A === '{' || A === '}' || A === '@' || A === '|' || A === '\\'
          ? ((i += d + A), l.next(), l.next())
          : (l.resetPeek(), (i += d), l.next())
      } else {
        if (d === '{' || d === '}' || d === '@' || d === '|' || !d) break
        if (d === ae || d === Q)
          if (J(l)) ((i += d), l.next())
          else {
            if (V(l)) break
            ;((i += d), l.next())
          }
        else ((i += d), l.next())
      }
    }
    return i
  }
  function st(l) {
    k(l)
    let i = '',
      d = ''
    for (; (i = et(l)); ) d += i
    const A = l.currentChar()
    if (A && A !== '}' && A !== oe && A !== ae && A !== Q && A !== '　') {
      const H = We(l)
      return (g(F.INVALID_TOKEN_IN_PLACEHOLDER, s(), 0, d + H), d + H)
    }
    return (
      l.currentChar() === oe && g(F.UNTERMINATED_CLOSING_BRACE, s(), 0), d
    )
  }
  function lt(l) {
    k(l)
    let i = ''
    return (
      l.currentChar() === '-' ? (l.next(), (i += `-${re(l)}`)) : (i += re(l)),
      l.currentChar() === oe && g(F.UNTERMINATED_CLOSING_BRACE, s(), 0),
      i
    )
  }
  function ot(l) {
    return l !== Xt && l !== Q
  }
  function ct(l) {
    ;(k(l), P(l, "'"))
    let i = '',
      d = ''
    for (; (i = W(l, ot)); ) i === '\\' ? (d += Ht(l)) : (d += i)
    const A = l.currentChar()
    return A === Q || A === oe
      ? (g(F.UNTERMINATED_SINGLE_QUOTE_IN_PLACEHOLDER, s(), 0),
        A === Q && (l.next(), P(l, "'")),
        d)
      : (P(l, "'"), d)
  }
  function Ht(l) {
    const i = l.currentChar()
    switch (i) {
      case '\\':
      case "'":
        return (l.next(), `\\${i}`)
      case 'u':
        return Ue(l, i, 4)
      case 'U':
        return Ue(l, i, 6)
      default:
        return (g(F.UNKNOWN_ESCAPE_SEQUENCE, s(), 0, i), '')
    }
  }
  function Ue(l, i, d) {
    P(l, i)
    let A = ''
    for (let H = 0; H < d; H++) {
      const j = at(l)
      if (!j) {
        g(
          F.INVALID_UNICODE_ESCAPE_SEQUENCE,
          s(),
          0,
          `\\${i}${A}${l.currentChar()}`
        )
        break
      }
      A += j
    }
    return `\\${i}${A}`
  }
  function it(l) {
    return l !== '{' && l !== '}' && l !== ae && l !== Q
  }
  function We(l) {
    k(l)
    let i = '',
      d = ''
    for (; (i = W(l, it)); ) d += i
    return d
  }
  function ut(l) {
    let i = '',
      d = ''
    for (; (i = Le(l)); ) d += i
    return d
  }
  function ft(l) {
    return !(
      l === '{' ||
      l === '@' ||
      l === '|' ||
      l === '(' ||
      l === ')' ||
      l === ae ||
      l === Kt ||
      l === Q
    )
  }
  function xe(l) {
    for (; l.currentChar() === Kt; ) l.next()
    let i = '',
      d
    for (; (d = l.currentChar()) && ft(d); ) ((i += d), l.next())
    return i
  }
  function Se(l) {
    k(l)
    const i = P(l, '|')
    return (k(l), i)
  }
  function ke(l, i) {
    let d = null
    switch (l.currentChar()) {
      case '{':
        return (
          i.braceNest >= 1 && g(F.NOT_ALLOW_NEST_PLACEHOLDER, s(), 0),
          l.next(),
          (d = E(i, 2, '{')),
          k(l),
          i.braceNest++,
          d
        )
      case '}':
        return (
          i.braceNest > 0 &&
            i.currentType === 2 &&
            g(F.EMPTY_PLACEHOLDER, s(), 0),
          l.next(),
          (d = E(i, 3, '}')),
          i.braceNest--,
          i.braceNest > 0 && k(l),
          i.inLinked && i.braceNest === 0 && (i.inLinked = !1),
          d
        )
      case '@':
        return (
          i.braceNest > 0 && g(F.UNTERMINATED_CLOSING_BRACE, s(), 0),
          (d = Ie(l, i) || T(i)),
          (i.braceNest = 0),
          d
        )
      default: {
        let H = !0,
          j = !0,
          ee = !0
        if (V(l))
          return (
            i.braceNest > 0 && g(F.UNTERMINATED_CLOSING_BRACE, s(), 0),
            (d = E(i, 1, Se(l))),
            (i.braceNest = 0),
            (i.inLinked = !1),
            d
          )
        if (
          i.braceNest > 0 &&
          (i.currentType === 4 || i.currentType === 5 || i.currentType === 6)
        )
          return (
            g(F.UNTERMINATED_CLOSING_BRACE, s(), 0), (i.braceNest = 0), Te(l, i)
          )
        if ((H = C(l, i))) return ((d = E(i, 4, st(l))), k(l), d)
        if ((j = h(l, i))) return ((d = E(i, 5, lt(l))), k(l), d)
        if ((ee = N(l, i))) return ((d = E(i, 6, ct(l))), k(l), d)
        if (!H && !j && !ee)
          return (
            (d = E(i, 12, We(l))),
            g(F.INVALID_TOKEN_IN_PLACEHOLDER, s(), 0, d.value),
            k(l),
            d
          )
        break
      }
    }
    return d
  }
  function Ie(l, i) {
    const { currentType: d } = i
    let A = null
    const H = l.currentChar()
    switch (
      ((d === 7 || d === 8 || d === 11 || d === 9) &&
        (H === Q || H === ae) &&
        g(F.INVALID_LINKED_FORMAT, s(), 0),
      H)
    ) {
      case '@':
        return (l.next(), (A = E(i, 7, '@')), (i.inLinked = !0), A)
      case '.':
        return (k(l), l.next(), E(i, 8, '.'))
      case ':':
        return (k(l), l.next(), E(i, 9, ':'))
      default:
        return V(l)
          ? ((A = E(i, 1, Se(l))), (i.braceNest = 0), (i.inLinked = !1), A)
          : S(l, i) || U(l, i)
            ? (k(l), Ie(l, i))
            : L(l, i)
              ? (k(l), E(i, 11, ut(l)))
              : R(l, i)
                ? (k(l), H === '{' ? ke(l, i) || A : E(i, 10, xe(l)))
                : (d === 7 && g(F.INVALID_LINKED_FORMAT, s(), 0),
                  (i.braceNest = 0),
                  (i.inLinked = !1),
                  Te(l, i))
    }
  }
  function Te(l, i) {
    let d = { type: 13 }
    if (i.braceNest > 0) return ke(l, i) || T(i)
    if (i.inLinked) return Ie(l, i) || T(i)
    switch (l.currentChar()) {
      case '{':
        return ke(l, i) || T(i)
      case '}':
        return (g(F.UNBALANCED_CLOSING_BRACE, s(), 0), l.next(), E(i, 3, '}'))
      case '@':
        return Ie(l, i) || T(i)
      default: {
        if (V(l))
          return ((d = E(i, 1, Se(l))), (i.braceNest = 0), (i.inLinked = !1), d)
        if (J(l)) return E(i, 0, we(l))
        break
      }
    }
    return d
  }
  function mt() {
    const { currentType: l, offset: i, startLoc: d, endLoc: A } = u
    return (
      (u.lastType = l),
      (u.lastOffset = i),
      (u.lastStartLoc = d),
      (u.lastEndLoc = A),
      (u.offset = a()),
      (u.startLoc = s()),
      r.currentChar() === oe ? E(u, 13) : Te(r, u)
    )
  }
  return { nextToken: mt, currentOffset: a, currentPosition: s, context: m }
}
const da = 'parser',
  ga = /(?:\\\\|\\'|\\u([0-9a-fA-F]{4})|\\U([0-9a-fA-F]{6}))/g,
  Ea = /\\([\\@{}|])/g
function pa(e, t) {
  return t
}
function ha(e, t, n) {
  switch (e) {
    case '\\\\':
      return '\\'
    case "\\'":
      return "'"
    default: {
      const r = parseInt(t || n, 16)
      return r <= 55295 || r >= 57344 ? String.fromCodePoint(r) : '�'
    }
  }
}
function ba(e = {}) {
  const t = e.location !== !1,
    { onError: n } = e
  function r(f, p, C, h, ...N) {
    const S = f.currentPosition()
    if (((S.offset += h), (S.column += h), n)) {
      const L = t ? Tt(C, S) : null,
        U = Qe(p, L, { domain: da, args: N })
      n(U)
    }
  }
  function a(f, p, C) {
    const h = { type: f }
    return (
      t && ((h.start = p), (h.end = p), (h.loc = { start: C, end: C })), h
    )
  }
  function s(f, p, C, h) {
    t && ((f.end = p), f.loc && (f.loc.end = C))
  }
  function o(f, p) {
    const C = f.context(),
      h = a(3, C.offset, C.startLoc)
    return (
      (h.value = p.replace(Ea, pa)),
      s(h, f.currentOffset(), f.currentPosition()),
      h
    )
  }
  function c(f, p) {
    const C = f.context(),
      { lastOffset: h, lastStartLoc: N } = C,
      S = a(5, h, N)
    return (
      (S.index = parseInt(p, 10)),
      f.nextToken(),
      s(S, f.currentOffset(), f.currentPosition()),
      S
    )
  }
  function u(f, p) {
    const C = f.context(),
      { lastOffset: h, lastStartLoc: N } = C,
      S = a(4, h, N)
    return (
      (S.key = p),
      f.nextToken(),
      s(S, f.currentOffset(), f.currentPosition()),
      S
    )
  }
  function m(f, p) {
    const C = f.context(),
      { lastOffset: h, lastStartLoc: N } = C,
      S = a(9, h, N)
    return (
      (S.value = p.replace(ga, ha)),
      f.nextToken(),
      s(S, f.currentOffset(), f.currentPosition()),
      S
    )
  }
  function I(f) {
    const p = f.nextToken(),
      C = f.context(),
      { lastOffset: h, lastStartLoc: N } = C,
      S = a(8, h, N)
    return p.type !== 11
      ? (r(f, F.UNEXPECTED_EMPTY_LINKED_MODIFIER, C.lastStartLoc, 0),
        (S.value = ''),
        s(S, h, N),
        { nextConsumeToken: p, node: S })
      : (p.value == null &&
          r(f, F.UNEXPECTED_LEXICAL_ANALYSIS, C.lastStartLoc, 0, se(p)),
        (S.value = p.value || ''),
        s(S, f.currentOffset(), f.currentPosition()),
        { node: S })
  }
  function g(f, p) {
    const C = f.context(),
      h = a(7, C.offset, C.startLoc)
    return ((h.value = p), s(h, f.currentOffset(), f.currentPosition()), h)
  }
  function E(f) {
    const p = f.context(),
      C = a(6, p.offset, p.startLoc)
    let h = f.nextToken()
    if (h.type === 8) {
      const N = I(f)
      ;((C.modifier = N.node), (h = N.nextConsumeToken || f.nextToken()))
    }
    switch (
      (h.type !== 9 &&
        r(f, F.UNEXPECTED_LEXICAL_ANALYSIS, p.lastStartLoc, 0, se(h)),
      (h = f.nextToken()),
      h.type === 2 && (h = f.nextToken()),
      h.type)
    ) {
      case 10:
        ;(h.value == null &&
          r(f, F.UNEXPECTED_LEXICAL_ANALYSIS, p.lastStartLoc, 0, se(h)),
          (C.key = g(f, h.value || '')))
        break
      case 4:
        ;(h.value == null &&
          r(f, F.UNEXPECTED_LEXICAL_ANALYSIS, p.lastStartLoc, 0, se(h)),
          (C.key = u(f, h.value || '')))
        break
      case 5:
        ;(h.value == null &&
          r(f, F.UNEXPECTED_LEXICAL_ANALYSIS, p.lastStartLoc, 0, se(h)),
          (C.key = c(f, h.value || '')))
        break
      case 6:
        ;(h.value == null &&
          r(f, F.UNEXPECTED_LEXICAL_ANALYSIS, p.lastStartLoc, 0, se(h)),
          (C.key = m(f, h.value || '')))
        break
      default: {
        r(f, F.UNEXPECTED_EMPTY_LINKED_KEY, p.lastStartLoc, 0)
        const N = f.context(),
          S = a(7, N.offset, N.startLoc)
        return (
          (S.value = ''),
          s(S, N.offset, N.startLoc),
          (C.key = S),
          s(C, N.offset, N.startLoc),
          { nextConsumeToken: h, node: C }
        )
      }
    }
    return (s(C, f.currentOffset(), f.currentPosition()), { node: C })
  }
  function T(f) {
    const p = f.context(),
      C = p.currentType === 1 ? f.currentOffset() : p.offset,
      h = p.currentType === 1 ? p.endLoc : p.startLoc,
      N = a(2, C, h)
    N.items = []
    let S = null
    do {
      const R = S || f.nextToken()
      switch (((S = null), R.type)) {
        case 0:
          ;(R.value == null &&
            r(f, F.UNEXPECTED_LEXICAL_ANALYSIS, p.lastStartLoc, 0, se(R)),
            N.items.push(o(f, R.value || '')))
          break
        case 5:
          ;(R.value == null &&
            r(f, F.UNEXPECTED_LEXICAL_ANALYSIS, p.lastStartLoc, 0, se(R)),
            N.items.push(c(f, R.value || '')))
          break
        case 4:
          ;(R.value == null &&
            r(f, F.UNEXPECTED_LEXICAL_ANALYSIS, p.lastStartLoc, 0, se(R)),
            N.items.push(u(f, R.value || '')))
          break
        case 6:
          ;(R.value == null &&
            r(f, F.UNEXPECTED_LEXICAL_ANALYSIS, p.lastStartLoc, 0, se(R)),
            N.items.push(m(f, R.value || '')))
          break
        case 7: {
          const V = E(f)
          ;(N.items.push(V.node), (S = V.nextConsumeToken || null))
          break
        }
      }
    } while (p.currentType !== 13 && p.currentType !== 1)
    const L = p.currentType === 1 ? p.lastOffset : f.currentOffset(),
      U = p.currentType === 1 ? p.lastEndLoc : f.currentPosition()
    return (s(N, L, U), N)
  }
  function P(f, p, C, h) {
    const N = f.context()
    let S = h.items.length === 0
    const L = a(1, p, C)
    ;((L.cases = []), L.cases.push(h))
    do {
      const U = T(f)
      ;(S || (S = U.items.length === 0), L.cases.push(U))
    } while (N.currentType !== 13)
    return (
      S && r(f, F.MUST_HAVE_MESSAGES_IN_PLURAL, C, 0),
      s(L, f.currentOffset(), f.currentPosition()),
      L
    )
  }
  function y(f) {
    const p = f.context(),
      { offset: C, startLoc: h } = p,
      N = T(f)
    return p.currentType === 13 ? N : P(f, C, h, N)
  }
  function k(f) {
    const p = _a(f, Y({}, e)),
      C = p.context(),
      h = a(0, C.offset, C.startLoc)
    return (
      t && h.loc && (h.loc.source = f),
      (h.body = y(p)),
      e.onCacheKey && (h.cacheKey = e.onCacheKey(f)),
      C.currentType !== 13 &&
        r(
          p,
          F.UNEXPECTED_LEXICAL_ANALYSIS,
          C.lastStartLoc,
          0,
          f[C.offset] || ''
        ),
      s(h, p.currentOffset(), p.currentPosition()),
      h
    )
  }
  return { parse: k }
}
function se(e) {
  if (e.type === 13) return 'EOF'
  const t = (e.value || '').replace(/\r?\n/gu, '\\n')
  return t.length > 10 ? t.slice(0, 9) + '…' : t
}
function La(e, t = {}) {
  const n = { ast: e, helpers: new Set() }
  return { context: () => n, helper: (s) => (n.helpers.add(s), s) }
}
function Bt(e, t) {
  for (let n = 0; n < e.length; n++) wt(e[n], t)
}
function wt(e, t) {
  switch (e.type) {
    case 1:
      ;(Bt(e.cases, t), t.helper('plural'))
      break
    case 2:
      Bt(e.items, t)
      break
    case 6: {
      ;(wt(e.key, t), t.helper('linked'), t.helper('type'))
      break
    }
    case 5:
      ;(t.helper('interpolate'), t.helper('list'))
      break
    case 4:
      ;(t.helper('interpolate'), t.helper('named'))
      break
  }
}
function Ia(e, t = {}) {
  const n = La(e)
  ;(n.helper('normalize'), e.body && wt(e.body, n))
  const r = n.context()
  e.helpers = Array.from(r.helpers)
}
function Ta(e) {
  const t = e.body
  return (t.type === 2 ? qt(t) : t.cases.forEach((n) => qt(n)), e)
}
function qt(e) {
  if (e.items.length === 1) {
    const t = e.items[0]
    ;(t.type === 3 || t.type === 9) && ((e.static = t.value), delete t.value)
  } else {
    const t = []
    for (let n = 0; n < e.items.length; n++) {
      const r = e.items[n]
      if (!(r.type === 3 || r.type === 9) || r.value == null) break
      t.push(r.value)
    }
    if (t.length === e.items.length) {
      e.static = Dt(t)
      for (let n = 0; n < e.items.length; n++) {
        const r = e.items[n]
        ;(r.type === 3 || r.type === 9) && delete r.value
      }
    }
  }
}
function Ce(e) {
  switch (((e.t = e.type), e.type)) {
    case 0: {
      const t = e
      ;(Ce(t.body), (t.b = t.body), delete t.body)
      break
    }
    case 1: {
      const t = e,
        n = t.cases
      for (let r = 0; r < n.length; r++) Ce(n[r])
      ;((t.c = n), delete t.cases)
      break
    }
    case 2: {
      const t = e,
        n = t.items
      for (let r = 0; r < n.length; r++) Ce(n[r])
      ;((t.i = n),
        delete t.items,
        t.static && ((t.s = t.static), delete t.static))
      break
    }
    case 3:
    case 9:
    case 8:
    case 7: {
      const t = e
      t.value && ((t.v = t.value), delete t.value)
      break
    }
    case 6: {
      const t = e
      ;(Ce(t.key),
        (t.k = t.key),
        delete t.key,
        t.modifier && (Ce(t.modifier), (t.m = t.modifier), delete t.modifier))
      break
    }
    case 5: {
      const t = e
      ;((t.i = t.index), delete t.index)
      break
    }
    case 4: {
      const t = e
      ;((t.k = t.key), delete t.key)
      break
    }
  }
  delete e.type
}
function Na(e, t) {
  const { filename: n, breakLineCode: r, needIndent: a } = t,
    s = t.location !== !1,
    o = {
      filename: n,
      code: '',
      column: 1,
      line: 1,
      offset: 0,
      map: void 0,
      breakLineCode: r,
      needIndent: a,
      indentLevel: 0,
    }
  s && e.loc && (o.source = e.loc.source)
  const c = () => o
  function u(y, k) {
    o.code += y
  }
  function m(y, k = !0) {
    const f = k ? r : ''
    u(a ? f + '  '.repeat(y) : f)
  }
  function I(y = !0) {
    const k = ++o.indentLevel
    y && m(k)
  }
  function g(y = !0) {
    const k = --o.indentLevel
    y && m(k)
  }
  function E() {
    m(o.indentLevel)
  }
  return {
    context: c,
    push: u,
    indent: I,
    deindent: g,
    newline: E,
    helper: (y) => `_${y}`,
    needIndent: () => o.needIndent,
  }
}
function Ca(e, t) {
  const { helper: n } = e
  ;(e.push(`${n('linked')}(`),
    ye(e, t.key),
    t.modifier
      ? (e.push(', '), ye(e, t.modifier), e.push(', _type'))
      : e.push(', undefined, _type'),
    e.push(')'))
}
function Oa(e, t) {
  const { helper: n, needIndent: r } = e
  ;(e.push(`${n('normalize')}([`), e.indent(r()))
  const a = t.items.length
  for (let s = 0; s < a && (ye(e, t.items[s]), s !== a - 1); s++) e.push(', ')
  ;(e.deindent(r()), e.push('])'))
}
function Pa(e, t) {
  const { helper: n, needIndent: r } = e
  if (t.cases.length > 1) {
    ;(e.push(`${n('plural')}([`), e.indent(r()))
    const a = t.cases.length
    for (let s = 0; s < a && (ye(e, t.cases[s]), s !== a - 1); s++) e.push(', ')
    ;(e.deindent(r()), e.push('])'))
  }
}
function ya(e, t) {
  t.body ? ye(e, t.body) : e.push('null')
}
function ye(e, t) {
  const { helper: n } = e
  switch (t.type) {
    case 0:
      ya(e, t)
      break
    case 1:
      Pa(e, t)
      break
    case 2:
      Oa(e, t)
      break
    case 6:
      Ca(e, t)
      break
    case 8:
      e.push(JSON.stringify(t.value), t)
      break
    case 7:
      e.push(JSON.stringify(t.value), t)
      break
    case 5:
      e.push(`${n('interpolate')}(${n('list')}(${t.index}))`, t)
      break
    case 4:
      e.push(`${n('interpolate')}(${n('named')}(${JSON.stringify(t.key)}))`, t)
      break
    case 9:
      e.push(JSON.stringify(t.value), t)
      break
    case 3:
      e.push(JSON.stringify(t.value), t)
      break
  }
}
const Sa = (e, t = {}) => {
  const n = O(t.mode) ? t.mode : 'normal',
    r = O(t.filename) ? t.filename : 'message.intl'
  t.sourceMap
  const a =
      t.breakLineCode != null
        ? t.breakLineCode
        : n === 'arrow'
          ? ';'
          : `
`,
    s = t.needIndent ? t.needIndent : n !== 'arrow',
    o = e.helpers || [],
    c = Na(e, { filename: r, breakLineCode: a, needIndent: s })
  ;(c.push(n === 'normal' ? 'function __msg__ (ctx) {' : '(ctx) => {'),
    c.indent(s),
    o.length > 0 &&
      (c.push(
        `const { ${Dt(
          o.map((I) => `${I}: _${I}`),
          ', '
        )} } = ctx`
      ),
      c.newline()),
    c.push('return '),
    ye(c, e),
    c.deindent(s),
    c.push('}'),
    delete e.helpers)
  const { code: u, map: m } = c.context()
  return { ast: e, code: u, map: m ? m.toJSON() : void 0 }
}
function ka(e, t = {}) {
  const n = Y({}, t),
    r = !!n.jit,
    a = !!n.minify,
    s = n.optimize == null ? !0 : n.optimize,
    c = ba(n).parse(e)
  return r
    ? (s && Ta(c), a && Ce(c), { ast: c, code: '' })
    : (Ia(c, n), Sa(c, n))
}
/*!
 * core-base v11.4.23
 * (c) 2026 kazuya kawaguchi
 * Released under the MIT License.
 */ function Aa() {
  ;(typeof __INTLIFY_PROD_DEVTOOLS__ != 'boolean' &&
    (_e().__INTLIFY_PROD_DEVTOOLS__ = !1),
    typeof __INTLIFY_DROP_MESSAGE_COMPILER__ != 'boolean' &&
      (_e().__INTLIFY_DROP_MESSAGE_COMPILER__ = !1))
}
function be(e) {
  return v(e) && Ut(e) === 0 && (te(e, 'b') || te(e, 'body'))
}
const wn = ['b', 'body']
function va(e) {
  return ge(e, wn)
}
const Un = ['c', 'cases']
function Ra(e) {
  return ge(e, Un, [])
}
const Wn = ['s', 'static']
function Fa(e) {
  return ge(e, Wn)
}
const xn = ['i', 'items']
function Da(e) {
  return ge(e, xn, [])
}
const $n = ['t', 'type']
function Ut(e) {
  return ge(e, $n)
}
const Vn = ['v', 'value']
function Ve(e, t) {
  const n = ge(e, Vn)
  if (n != null) return n
  throw ve(t)
}
const Hn = ['m', 'modifier']
function Ma(e) {
  return ge(e, Hn)
}
const Yn = ['k', 'key']
function wa(e) {
  const t = ge(e, Yn)
  if (t) return t
  throw ve(6)
}
function ge(e, t, n) {
  for (let r = 0; r < t.length; r++) {
    const a = t[r]
    if (te(e, a) && e[a] != null) return e[a]
  }
  return n
}
const jn = [...wn, ...Un, ...Wn, ...xn, ...Yn, ...Hn, ...Vn, ...$n]
function ve(e) {
  return new Error(`unhandled node type: ${e}`)
}
function gt(e) {
  return (n) => Ua(n, e)
}
function Ua(e, t) {
  const n = va(t)
  if (n == null) throw ve(0)
  if (Ut(n) === 1) {
    const s = Ra(n)
    return e.plural(s.reduce((o, c) => [...o, Jt(e, c)], []))
  } else return Jt(e, n)
}
function Jt(e, t) {
  const n = Fa(t)
  if (n != null) return e.type === 'text' ? n : e.normalize([n])
  {
    const r = Da(t).reduce((a, s) => [...a, Nt(e, s)], [])
    return e.normalize(r)
  }
}
function Nt(e, t) {
  const n = Ut(t)
  switch (n) {
    case 3:
      return Ve(t, n)
    case 9:
      return Ve(t, n)
    case 4: {
      const r = t
      if (te(r, 'k') && r.k) return e.interpolate(e.named(r.k))
      if (te(r, 'key') && r.key) return e.interpolate(e.named(r.key))
      throw ve(n)
    }
    case 5: {
      const r = t
      if (te(r, 'i') && K(r.i)) return e.interpolate(e.list(r.i))
      if (te(r, 'index') && K(r.index)) return e.interpolate(e.list(r.index))
      throw ve(n)
    }
    case 6: {
      const r = t,
        a = Ma(r),
        s = wa(r)
      return e.linked(Nt(e, s), a ? Nt(e, a) : void 0, e.type)
    }
    case 7:
      return Ve(t, n)
    case 8:
      return Ve(t, n)
    default:
      throw new Error(`unhandled node on format message part: ${n}`)
  }
}
const Wa = (e) => e
let He = D()
function xa(e, t = {}) {
  let n = !1
  const r = t.onError || oa
  return (
    (t.onError = (a) => {
      ;((n = !0), r(a))
    }),
    { ...ka(e, t), detectError: n }
  )
}
function $a(e, t) {
  if (!__INTLIFY_DROP_MESSAGE_COMPILER__ && O(e)) {
    M(t.warnHtmlMessage) && t.warnHtmlMessage
    const r = (t.onCacheKey || Wa)(e),
      a = He[r]
    if (a) return a
    const { ast: s, detectError: o } = xa(e, { ...t, location: !1, jit: !0 }),
      c = gt(s)
    return o ? c : (He[r] = c)
  } else {
    if (!be(e)) return () => e
    const n = e.cacheKey
    if (n) {
      const r = He[n]
      return r || (He[n] = gt(e))
    } else return gt(e)
  }
}
let Re = null
function Va(e) {
  Re = e
}
function Ha(e, t, n) {
  Re &&
    Re.emit('i18n:init', {
      timestamp: Date.now(),
      i18n: e,
      version: t,
      meta: n,
    })
}
const Ya = ja('function:translate')
function ja(e) {
  return (t) => Re && Re.emit(e, t)
}
const ce = {
    INVALID_ARGUMENT: la,
    INVALID_DATE_ARGUMENT: 18,
    INVALID_ISO_DATE_ARGUMENT: 19,
    NOT_SUPPORT_LOCALE_PROMISE_VALUE: 21,
    NOT_SUPPORT_LOCALE_ASYNC_FUNCTION: 22,
    NOT_SUPPORT_LOCALE_TYPE: 23,
  },
  Ga = 24
function ie(e) {
  return Qe(e, null, void 0)
}
function Wt(e, t) {
  return t.locale != null ? Qt(t.locale) : Qt(e.locale)
}
let Et
function Qt(e) {
  if (O(e)) return e
  if (x(e)) {
    if (e.resolvedOnce && Et != null) return Et
    if (e.constructor.name === 'Function') {
      const t = e()
      if (Ar(t)) throw ie(ce.NOT_SUPPORT_LOCALE_PROMISE_VALUE)
      return (Et = t)
    } else throw ie(ce.NOT_SUPPORT_LOCALE_ASYNC_FUNCTION)
  } else throw ie(ce.NOT_SUPPORT_LOCALE_TYPE)
}
function Ka(e, t, n) {
  return [
    ...new Set([
      n,
      ...($(t)
        ? t
        : v(t)
          ? Object.keys(t).filter((r) => r !== 'default')
          : O(t)
            ? [t]
            : [n]),
    ]),
  ]
}
function Xa(e, t, n) {
  const r = O(n) ? n : Fe,
    a = e
  let s
  v(t)
    ? (a.__localeChainObjectCache ||
        (a.__localeChainObjectCache = new WeakMap()),
      (s = a.__localeChainObjectCache.get(t)),
      s || ((s = new Map()), a.__localeChainObjectCache.set(t, s)))
    : (a.__localeChainCache || (a.__localeChainCache = new Map()),
      (s = a.__localeChainCache.get(t)),
      s || ((s = new Map()), a.__localeChainCache.set(t, s)))
  const o = s.get(r)
  if (o) return o
  const c = []
  let u = [n]
  for (; $(u); ) u = Zt(c, u, t)
  const m = $(t) || !w(t) ? t : t.default ? t.default : null
  return ((u = O(m) ? [m] : m), $(u) && Zt(c, u, !1), s.set(r, c), c)
}
function Zt(e, t, n) {
  let r = !0
  for (let a = 0; a < t.length && M(r); a++) {
    const s = t[a]
    O(s) && (r = Ba(e, t[a], n))
  }
  return r
}
function Ba(e, t, n) {
  let r
  const a = t.split('-')
  do {
    const s = a.join('-')
    ;((r = qa(e, s, n)), a.splice(-1, 1))
  } while (a.length && r === !0)
  return r
}
function qa(e, t, n) {
  let r = !1
  if (!e.includes(t) && ((r = !0), t)) {
    r = t[t.length - 1] !== '!'
    const a = t.replace(/!/g, '')
    ;(e.push(a), ($(n) || w(n)) && n[a] && (r = n[a]))
  }
  return r
}
const Ee = []
Ee[0] = { w: [0], i: [3, 0], '[': [4], o: [7] }
Ee[1] = { w: [1], '.': [2], '[': [4], o: [7] }
Ee[2] = { w: [2], i: [3, 0], 0: [3, 0] }
Ee[3] = { i: [3, 0], 0: [3, 0], w: [1, 1], '.': [2, 1], '[': [4, 1], o: [7, 1] }
Ee[4] = { "'": [5, 0], '"': [6, 0], '[': [4, 2], ']': [1, 3], o: 8, l: [4, 0] }
Ee[5] = { "'": [4, 0], o: 8, l: [5, 0] }
Ee[6] = { '"': [4, 0], o: 8, l: [6, 0] }
const Ja = /^\s?(?:true|false|-?[\d.]+|'[^']*'|"[^"]*")\s?$/
function Qa(e) {
  return Ja.test(e)
}
function Za(e) {
  const t = e.charCodeAt(0),
    n = e.charCodeAt(e.length - 1)
  return t === n && (t === 34 || t === 39) ? e.slice(1, -1) : e
}
function za(e) {
  if (e == null) return 'o'
  switch (e.charCodeAt(0)) {
    case 91:
    case 93:
    case 46:
    case 34:
    case 39:
      return e
    case 95:
    case 36:
    case 45:
      return 'i'
    case 9:
    case 10:
    case 13:
    case 160:
    case 65279:
    case 8232:
    case 8233:
      return 'w'
  }
  return 'i'
}
function es(e) {
  const t = e.trim()
  return e.charAt(0) === '0' && isNaN(parseInt(e))
    ? !1
    : Qa(t)
      ? Za(t)
      : '*' + t
}
function ts(e) {
  const t = []
  let n = -1,
    r = 0,
    a = 0,
    s,
    o,
    c,
    u,
    m,
    I,
    g
  const E = []
  ;((E[0] = () => {
    o === void 0 ? (o = c) : (o += c)
  }),
    (E[1] = () => {
      o !== void 0 && (t.push(o), (o = void 0))
    }),
    (E[2] = () => {
      ;(E[0](), a++)
    }),
    (E[3] = () => {
      if (a > 0) (a--, (r = 4), E[0]())
      else {
        if (((a = 0), o === void 0 || ((o = es(o)), o === !1))) return !1
        E[1]()
      }
    }))
  function T() {
    const P = e[n + 1]
    if ((r === 5 && P === "'") || (r === 6 && P === '"'))
      return (n++, (c = '\\' + P), E[0](), !0)
  }
  for (; r !== null; )
    if ((n++, (s = e[n]), !(s === '\\' && T()))) {
      if (
        ((u = za(s)),
        (g = Ee[r]),
        (m = g[u] || g.l || 8),
        m === 8 ||
          ((r = m[0]),
          m[1] !== void 0 && ((I = E[m[1]]), I && ((c = s), I() === !1))))
      )
        return
      if (r === 7) return t
    }
}
const zt = new Map()
function ns(e, t) {
  return v(e) ? q(e, t) : null
}
function rs(e, t) {
  if (!v(e)) return null
  let n = zt.get(t)
  if ((n || ((n = ts(t)), n && zt.set(t, n)), !n)) return null
  const r = n.length
  let a = e,
    s = 0
  for (; s < r; ) {
    const o = n[s]
    if ((jn.includes(o) && be(a)) || !v(a) || !te(a, o)) return null
    const c = a[o]
    if (c === void 0 || x(a)) return null
    ;((a = c), s++)
  }
  return a
}
const as = '11.4.23',
  Ze = -1,
  Fe = 'en-US',
  Be = '',
  en = (e) => `${e.charAt(0).toLocaleUpperCase()}${e.substr(1)}`
function ss() {
  return {
    upper: (e, t) =>
      t === 'text' && O(e)
        ? e.toUpperCase()
        : t === 'vnode' && v(e) && '__v_isVNode' in e
          ? e.children.toUpperCase()
          : e,
    lower: (e, t) =>
      t === 'text' && O(e)
        ? e.toLowerCase()
        : t === 'vnode' && v(e) && '__v_isVNode' in e
          ? e.children.toLowerCase()
          : e,
    capitalize: (e, t) =>
      t === 'text' && O(e)
        ? en(e)
        : t === 'vnode' && v(e) && '__v_isVNode' in e
          ? en(e.children)
          : e,
  }
}
let Gn
function ls(e) {
  Gn = e
}
let Kn
function os(e) {
  Kn = e
}
let Xn
function cs(e) {
  Xn = e
}
let Bn = null
const is = (e) => {
    Bn = e
  },
  us = () => Bn
let qn = null
const tn = (e) => {
    qn = e
  },
  fs = () => qn
let nn = 0
function ms(e = {}) {
  const t = x(e.onWarn) ? e.onWarn : vr,
    n = O(e.version) ? e.version : as,
    r = O(e.locale) || x(e.locale) ? e.locale : Fe,
    a = x(r) ? Fe : r,
    s =
      $(e.fallbackLocale) ||
      w(e.fallbackLocale) ||
      O(e.fallbackLocale) ||
      e.fallbackLocale === !1
        ? e.fallbackLocale
        : a,
    o = w(e.messages) ? e.messages : pt(a),
    c = w(e.datetimeFormats) ? e.datetimeFormats : pt(a),
    u = w(e.numberFormats) ? e.numberFormats : pt(a),
    m = Y(D(), e.modifiers, ss()),
    I = e.pluralRules || D(),
    g = x(e.missing) ? e.missing : null,
    E = M(e.missingWarn) || he(e.missingWarn) ? e.missingWarn : !0,
    T = M(e.fallbackWarn) || he(e.fallbackWarn) ? e.fallbackWarn : !0,
    P = !!e.fallbackFormat,
    y = !!e.unresolving,
    k = x(e.postTranslation) ? e.postTranslation : null,
    f = w(e.processor) ? e.processor : null,
    p = M(e.warnHtmlMessage) ? e.warnHtmlMessage : !0,
    C = !!e.escapeParameter,
    h = x(e.messageCompiler) ? e.messageCompiler : Gn,
    N = x(e.messageResolver) ? e.messageResolver : Kn || ns,
    S = x(e.localeFallbacker) ? e.localeFallbacker : Xn || Ka,
    L = v(e.fallbackContext) ? e.fallbackContext : void 0,
    U = e,
    R = v(U.__datetimeFormatters) ? U.__datetimeFormatters : new Map(),
    V = v(U.__numberFormatters) ? U.__numberFormatters : new Map(),
    J = v(U.__meta) ? U.__meta : {}
  nn++
  const W = {
    version: n,
    cid: nn,
    locale: r,
    fallbackLocale: s,
    messages: o,
    modifiers: m,
    pluralRules: I,
    missing: g,
    missingWarn: E,
    fallbackWarn: T,
    fallbackFormat: P,
    unresolving: y,
    postTranslation: k,
    processor: f,
    warnHtmlMessage: p,
    escapeParameter: C,
    messageCompiler: h,
    messageResolver: N,
    localeFallbacker: S,
    fallbackContext: L,
    onWarn: t,
    __meta: J,
  }
  return (
    (W.datetimeFormats = c),
    (W.numberFormats = u),
    (W.__datetimeFormatters = R),
    (W.__numberFormatters = V),
    __INTLIFY_PROD_DEVTOOLS__ && Ha(W, n, J),
    W
  )
}
const pt = (e) => ({ [e]: D() })
function Jn(e, t, n, r, a) {
  const { missing: s, onWarn: o } = e
  if (s !== null) {
    const c = s(e, n, t, a)
    return O(c) ? c : t
  } else return t
}
function rn(e, t) {
  var r, a
  const n = e
  v(t)
    ? (r = n.__localeChainObjectCache) == null || r.delete(t)
    : (a = n.__localeChainCache) == null || a.delete(t)
}
function Ye(e, t, n) {
  ;(rn(e, n),
    e.fallbackContext && rn(e.fallbackContext, n),
    e.localeFallbacker(e, n, t))
}
function _s(e, t) {
  return e === t ? !1 : e.split('-')[0] === t.split('-')[0]
}
function ds(e, t) {
  const n = t.indexOf(e)
  if (n === -1) return !1
  for (let r = n + 1; r < t.length; r++) if (_s(e, t[r])) return !0
  return !1
}
function Qn(e, t, n, r, a, s, o) {
  const { fallbackLocale: c, localeFallbacker: u, onWarn: m } = e,
    I = u(e, c, n)
  for (let g = 0; g < I.length; g++) {
    const E = I[g],
      T = q(q(r, E) || {}, t)
    if (w(T) && O(E)) return E
    Jn(e, t, E, a, o)
  }
  return null
}
function Zn(e, t, n) {
  let r = `${e}__${t}`
  return (w(n) && !Rt(n) && (r = `${r}__${JSON.stringify(n)}`), r)
}
function zn(e, t, n) {
  for (const r in n) {
    const a = `${t}__${r}`
    for (const s of e.keys()) (s === a || s.startsWith(`${a}__`)) && e.delete(s)
  }
}
function er(e, t, n, r) {
  const [, a, s, o] = e
  let c = n
  return (
    O(a)
      ? (t.key = a)
      : w(a) &&
        Object.keys(a).forEach((u) => {
          r.includes(u) ? (c[u] = a[u]) : (t[u] = a[u])
        }),
    O(s) ? (t.locale = s) : w(s) && (c = s),
    w(o) && (c = o),
    c
  )
}
function an(e, ...t) {
  const { datetimeFormats: n, unresolving: r, onWarn: a } = e,
    { __datetimeFormatters: s } = e
  if (!O(t[0]) && !Pn(t[0]) && !K(t[0])) return Be
  const [o, c, u, m] = Ct(...t),
    I = M(u.missingWarn) ? u.missingWarn : e.missingWarn,
    g = M(u.fallbackWarn) ? u.fallbackWarn : e.fallbackWarn,
    E = !!u.part,
    T = Wt(e, u)
  if (!O(o) || o === '') {
    const p = new Intl.DateTimeFormat(T.replace(/!/g, ''), m)
    return E ? p.formatToParts(c) : p.format(c)
  }
  const P = Qn(e, o, T, n, I, g, 'datetime format')
  if (!O(P)) return r ? Ze : o
  const y = n[P][o],
    k = Zn(P, o, m)
  let f = s.get(k)
  return (
    f || ((f = new Intl.DateTimeFormat(P, Y({}, y, m))), s.set(k, f)),
    E ? f.formatToParts(c) : f.format(c)
  )
}
const tr = [
  'localeMatcher',
  'weekday',
  'era',
  'year',
  'month',
  'day',
  'hour',
  'minute',
  'second',
  'timeZoneName',
  'formatMatcher',
  'hour12',
  'timeZone',
  'dateStyle',
  'timeStyle',
  'calendar',
  'dayPeriod',
  'numberingSystem',
  'hourCycle',
  'fractionalSecondDigits',
]
function Ct(...e) {
  const [t] = e,
    n = D(),
    r = D()
  let a
  if (O(t)) {
    const o = t.match(/(\d{4}-\d{2}-\d{2})(T|\s)?(.*)/)
    if (!o) throw ie(ce.INVALID_ISO_DATE_ARGUMENT)
    const c = o[3]
      ? o[3].trim().startsWith('T')
        ? `${o[1].trim()}${o[3].trim()}`
        : `${o[1].trim()}T${o[3].trim()}`
      : o[1].trim()
    a = new Date(c)
    try {
      a.toISOString()
    } catch {
      throw ie(ce.INVALID_ISO_DATE_ARGUMENT)
    }
  } else if (Pn(t)) {
    if (isNaN(t.getTime())) throw ie(ce.INVALID_DATE_ARGUMENT)
    a = t
  } else if (K(t)) a = t
  else throw ie(ce.INVALID_ARGUMENT)
  const s = er(e, n, r, tr)
  return [n.key || '', a, n, s]
}
function sn(e, t, n) {
  zn(e.__datetimeFormatters, t, n)
}
function ln(e, ...t) {
  const { numberFormats: n, unresolving: r, onWarn: a } = e,
    { __numberFormatters: s } = e
  if (!K(t[0])) return Be
  const [o, c, u, m] = Ot(...t),
    I = M(u.missingWarn) ? u.missingWarn : e.missingWarn,
    g = M(u.fallbackWarn) ? u.fallbackWarn : e.fallbackWarn,
    E = !!u.part,
    T = Wt(e, u)
  if (!O(o) || o === '') {
    const p = new Intl.NumberFormat(T.replace(/!/g, ''), m)
    return E ? p.formatToParts(c) : p.format(c)
  }
  const P = Qn(e, o, T, n, I, g, 'number format')
  if (!O(P)) return r ? Ze : o
  const y = n[P][o],
    k = Zn(P, o, m)
  let f = s.get(k)
  return (
    f || ((f = new Intl.NumberFormat(P, Y({}, y, m))), s.set(k, f)),
    E ? f.formatToParts(c) : f.format(c)
  )
}
const nr = [
  'localeMatcher',
  'style',
  'currency',
  'currencyDisplay',
  'currencySign',
  'useGrouping',
  'minimumIntegerDigits',
  'minimumFractionDigits',
  'maximumFractionDigits',
  'minimumSignificantDigits',
  'maximumSignificantDigits',
  'compactDisplay',
  'notation',
  'signDisplay',
  'unit',
  'unitDisplay',
  'roundingMode',
  'roundingPriority',
  'roundingIncrement',
  'trailingZeroDisplay',
]
function Ot(...e) {
  const [t] = e,
    n = D(),
    r = D()
  if (!K(t)) throw ie(ce.INVALID_ARGUMENT)
  const a = t,
    s = er(e, n, r, nr)
  return [n.key || '', a, n, s]
}
function on(e, t, n) {
  zn(e.__numberFormatters, t, n)
}
const gs = (e) => e,
  Es = (e) => '',
  ps = 'text',
  hs = (e) => (e.length === 0 ? '' : Dt(e)),
  bs = kn
function ht(e, t) {
  return ((e = Math.abs(e)), t === 2 ? (e === 1 ? 0 : 1) : Math.min(e, 2))
}
function Ls(e) {
  var n, r
  const t = K(e.pluralIndex) ? e.pluralIndex : -1
  return K((n = e.named) == null ? void 0 : n.count)
    ? e.named.count
    : K((r = e.named) == null ? void 0 : r.n)
      ? e.named.n
      : t
}
function Is(e = {}) {
  var p, C, h
  const t = e.locale,
    n = Ls(e),
    r = O(t) && e.pluralRules && x(q(e.pluralRules, t)) ? e.pluralRules[t] : ht,
    a = r === ht ? void 0 : ht,
    s = (N) => N[r(n, N.length, a)],
    o = e.list || [],
    c = (N) => o[N],
    u = e.named || D(),
    m = K(e.pluralIndex),
    I = (N) => {
      const S = yn(N) ? q(u, N) : u[N]
      return m && !S && (N === 'count' || N === 'n') ? e.pluralIndex : S
    }
  function g(N, S) {
    const L = x(e.messages)
      ? e.messages(N, !!S)
      : v(e.messages)
        ? e.messages[N]
        : !1
    return L || (e.parent ? e.parent.message(N) : Es)
  }
  const E = (N) => (e.modifiers ? q(e.modifiers, N) : gs),
    T = x((p = e.processor) == null ? void 0 : p.normalize)
      ? e.processor.normalize
      : hs,
    P = x((C = e.processor) == null ? void 0 : C.interpolate)
      ? e.processor.interpolate
      : bs,
    y = O((h = e.processor) == null ? void 0 : h.type) ? e.processor.type : ps,
    f = {
      list: c,
      named: I,
      plural: s,
      linked: (N, ...S) => {
        const [L, U] = S
        let R = 'text',
          V = ''
        S.length === 1
          ? v(L)
            ? ((V = L.modifier || V), (R = L.type || R))
            : O(L) && (V = L || V)
          : S.length === 2 && (O(L) && (V = L || V), O(U) && (R = U || R))
        const J = g(N, !0)(f),
          W = J === '' || J === void 0 ? N : J,
          ne = R === 'vnode' && $(W) && V ? W[0] : W
        if (!V) return ne
        const Le = E(V)
        return x(Le) ? Le(ne, R) : ne
      },
      message: g,
      type: y,
      interpolate: P,
      normalize: T,
      values: Y(D(), o, u, m ? { count: I('count'), n: I('n') } : {}),
    }
  return f
}
const cn = () => '',
  ue = (e) => x(e),
  qe = (e) => O(e) || be(e) || ue(e)
function un(e, ...t) {
  const {
      fallbackFormat: n,
      postTranslation: r,
      unresolving: a,
      messageCompiler: s,
      fallbackLocale: o,
      messages: c,
    } = e,
    [u, m] = Pt(...t),
    I = M(m.missingWarn) ? m.missingWarn : e.missingWarn,
    g = M(m.fallbackWarn) ? m.fallbackWarn : e.fallbackWarn,
    E = M(m.escapeParameter) ? m.escapeParameter : e.escapeParameter,
    T = !!m.resolvedMessage,
    P =
      O(m.default) || M(m.default)
        ? M(m.default)
          ? s
            ? u
            : () => u
          : m.default
        : n
          ? s
            ? u
            : () => u
          : null,
    y = n || (P != null && (O(P) || x(P))),
    k = Wt(e, m)
  E && Ts(m)
  let [f, p, C] = T ? [u, k, q(c, k) || D()] : rr(e, u, k, o, g, I),
    h = f,
    N = u
  if ((!T && !qe(h) && y && ((h = P), (N = h)), !T && (!qe(h) || !O(p))))
    return a ? Ze : u
  let S = !1
  const L = () => {
      S = !0
    },
    U = ue(h) ? h : ar(e, u, p, h, N, L)
  if (S) return h
  const R = ys(e, p, C, m, E),
    V = Is(R),
    J = Os(e, U, V)
  let W = r ? r(J, u) : J
  if ((E && O(W) && (W = aa(W)), __INTLIFY_PROD_DEVTOOLS__)) {
    const ne = {
      timestamp: Date.now(),
      key: O(u) ? u : ue(h) ? h.key : '',
      locale: p || (ue(h) ? h.locale : ''),
      format: O(h) ? h : ue(h) ? h.source : '',
      message: W,
    }
    ;((ne.meta = Y({}, e.__meta, us() || {})), Ya(ne))
  }
  return W
}
function Ts(e) {
  if (
    ($(e.list) && (e.list = e.list.map((t) => (O(t) ? Lt(t) : t))), v(e.named))
  ) {
    const t = e.named,
      n = D()
    for (const r of Object.keys(t)) {
      const a = t[r]
      n[r] = O(a) ? Lt(a) : a
    }
    e.named = n
  }
}
function Ns(e) {
  return O(e) ? e : Lt(kn(e))
}
function Cs(e, t) {
  return !t || x(e == null ? void 0 : e.interpolate)
    ? e
    : Y({}, e, { interpolate: Ns })
}
function rr(e, t, n, r, a, s) {
  const { messages: o, onWarn: c, messageResolver: u, localeFallbacker: m } = e,
    I = m(e, r, n)
  let g = D(),
    E,
    T = null
  const P = 'translate'
  for (
    let y = 0;
    y < I.length &&
    ((E = I[y]),
    (g = q(o, E) || D()),
    (T = u(g, t)) === null && (T = q(g, t)),
    !qe(T));
    y++
  )
    if (!ds(E, I)) {
      const k = Jn(e, t, E, s, P)
      k !== t && (T = k)
    }
  return [T, E, g]
}
function ar(e, t, n, r, a, s) {
  const { messageCompiler: o, warnHtmlMessage: c } = e
  if (ue(r)) {
    const m = r
    return ((m.locale = m.locale || n), (m.key = m.key || t), m)
  }
  if (o == null) {
    const m = () => r
    return ((m.locale = n), (m.key = t), m)
  }
  const u = o(r, Ps(e, n, a, r, c, s))
  return ((u.locale = n), (u.key = t), (u.source = r), u)
}
function Os(e, t, n) {
  return t(n)
}
function Pt(...e) {
  const [t, n, r] = e,
    a = D()
  if (!O(t) && !K(t) && !ue(t) && !be(t)) throw ie(ce.INVALID_ARGUMENT)
  const s = K(t) ? String(t) : (ue(t), t)
  return (
    K(n)
      ? (a.plural = n)
      : O(n)
        ? (a.default = n)
        : w(n) && !Rt(n)
          ? (a.named = n)
          : $(n) && (a.list = n),
    K(r) ? (a.plural = r) : O(r) ? (a.default = r) : w(r) && Y(a, r),
    [s, a]
  )
}
function Ps(e, t, n, r, a, s) {
  return {
    locale: t,
    key: n,
    warnHtmlMessage: a,
    onError: (o) => {
      throw (s && s(o), o)
    },
    onCacheKey: (o) => Pr(t, n, o),
  }
}
function ys(e, t, n, r, a) {
  const {
      modifiers: s,
      pluralRules: o,
      messageResolver: c,
      fallbackLocale: u,
      fallbackWarn: m,
      missingWarn: I,
      fallbackContext: g,
    } = e,
    T = {
      locale: t,
      modifiers: s,
      pluralRules: o,
      messages: (y, k) => {
        let f = c(n, y)
        if (f == null && (g || k)) {
          const [p, , C] = rr(g || e, y, t, u, m, I)
          f = p ?? c(C, y)
        }
        if (O(f) || be(f)) {
          let p = !1
          const h = ar(e, y, t, f, y, () => {
            p = !0
          })
          return p ? cn : h
        } else return ue(f) ? f : cn
      },
    },
    P = Cs(e.processor, a)
  return (
    P && (T.processor = P),
    r.list && (T.list = r.list),
    r.named && (T.named = r.named),
    K(r.plural) && (T.pluralIndex = r.plural),
    T
  )
}
Aa()
/*!
 * vue-i18n v11.4.23
 * (c) 2026 kazuya kawaguchi
 * Released under the MIT License.
 */ const Ss = '11.4.23'
function ks() {
  ;(typeof __VUE_I18N_FULL_INSTALL__ != 'boolean' &&
    (_e().__VUE_I18N_FULL_INSTALL__ = !0),
    typeof __VUE_I18N_LEGACY_API__ != 'boolean' &&
      (_e().__VUE_I18N_LEGACY_API__ = !0),
    typeof __INTLIFY_DROP_MESSAGE_COMPILER__ != 'boolean' &&
      (_e().__INTLIFY_DROP_MESSAGE_COMPILER__ = !1),
    typeof __INTLIFY_PROD_DEVTOOLS__ != 'boolean' &&
      (_e().__INTLIFY_PROD_DEVTOOLS__ = !1))
}
const Z = {
  UNEXPECTED_RETURN_TYPE: Ga,
  INVALID_ARGUMENT: 25,
  MUST_BE_CALL_SETUP_TOP: 26,
  NOT_INSTALLED: 27,
  REQUIRED_VALUE: 28,
  INVALID_VALUE: 29,
  NOT_INSTALLED_WITH_PROVIDE: 31,
  UNEXPECTED_ERROR: 32,
  NOT_AVAILABLE_COMPOSITION_IN_LEGACY: 34,
}
function z(e, ...t) {
  return Qe(e, null, void 0)
}
const yt = de('__translateVNode'),
  St = de('__datetimeParts'),
  kt = de('__numberParts'),
  sr = de('__setPluralRules'),
  lr = de('__injectWithOption'),
  Oe = de('__dispose')
let or = null
{
  const e = _e().__VUE_INSTANCE_SETTERS__
  $(e) &&
    e.push((t) => {
      or = t
    })
}
function me(e) {
  return !!yn(e)
}
function De(e) {
  if (!v(e) || be(e)) return e
  for (const t in e)
    if (te(e, t))
      if (!t.includes('.')) v(e[t]) && De(e[t])
      else {
        const n = t.split('.'),
          r = n.length - 1
        let a = e,
          s = !1
        for (let c = 0; c < r; c++) {
          if (n[c] === '__proto__') throw new Error(`unsafe key: ${n[c]}`)
          if ((n[c] in a || (a[n[c]] = D()), !v(a[n[c]]))) {
            s = !0
            break
          }
          if (
            be(a[n[c]]) &&
            (jn.includes(n[c + 1]) || n[c + 1] === 'cacheKey')
          ) {
            s = !0
            break
          }
          a = a[n[c]]
        }
        s || ((a[n[r]] = e[t]), delete e[t])
        const o = a[n[r]]
        v(o) && De(o)
      }
  return e
}
function xt(e, t) {
  const { messages: n, __i18n: r, messageResolver: a, flatJson: s } = t,
    o = w(n) ? n : $(r) ? D() : { [e]: D() }
  if (
    ($(r) &&
      r.forEach((c) => {
        if ('locale' in c && 'resource' in c) {
          const { locale: u, resource: m } = c
          if (u) {
            if (me(u)) return
            ;((o[u] = q(o, u) || D()), Ge(m, o[u]))
          } else Ge(m, o)
        } else O(c) && Ge(JSON.parse(c), o)
      }),
    a == null && s)
  )
    for (const c in o) te(o, c) && De(o[c])
  return o
}
function cr(e) {
  return e.type
}
function ir(e, t, n) {
  let r = v(t.messages) ? t.messages : D()
  '__i18nGlobal' in n &&
    (r = xt(e.locale.value, { messages: r, __i18n: n.__i18nGlobal }))
  const a = Object.keys(r)
  a.length &&
    a.forEach((s) => {
      e.mergeLocaleMessage(s, r[s])
    })
  {
    if (v(t.datetimeFormats)) {
      const s = Object.keys(t.datetimeFormats)
      s.length &&
        s.forEach((o) => {
          e.mergeDateTimeFormat(o, t.datetimeFormats[o])
        })
    }
    if (v(t.numberFormats)) {
      const s = Object.keys(t.numberFormats)
      s.length &&
        s.forEach((o) => {
          e.mergeNumberFormat(o, t.numberFormats[o])
        })
    }
  }
}
function fn(e) {
  return Cr(Or, null, e, 0)
}
function Me() {
  return or ?? Lr()
}
function ur(e) {
  return e.scope
}
function fr(e, t) {
  const n = ur(e)
  n.active ? n.run(() => Cn(t)) : t()
}
const mn = '__INTLIFY_META__',
  _n = () => [],
  As = () => !1
let dn = 0
function gn(e) {
  return (t, n, r, a) => e(n, r, Me() || void 0, a)
}
const vs = () => {
  const e = Me()
  let t = null
  return e && (t = cr(e)[mn]) ? { [mn]: t } : null
}
function Je(e = {}) {
  const { __root: t, __injectWithOption: n } = e,
    r = t === void 0,
    a = e.flatJson,
    s = Xe ? pr : hr
  let o = M(e.inheritLocale) ? e.inheritLocale : !0
  const c = s(t && o ? t.locale.value : O(e.locale) ? e.locale : Fe),
    u = s(
      t && o
        ? t.fallbackLocale.value
        : O(e.fallbackLocale) ||
            $(e.fallbackLocale) ||
            w(e.fallbackLocale) ||
            e.fallbackLocale === !1
          ? e.fallbackLocale
          : c.value
    ),
    m = s(xt(c.value, e)),
    I = s(w(e.datetimeFormats) ? e.datetimeFormats : { [c.value]: {} }),
    g = s(w(e.numberFormats) ? e.numberFormats : { [c.value]: {} })
  let E = t
      ? t.missingWarn
      : M(e.missingWarn) || he(e.missingWarn)
        ? e.missingWarn
        : !0,
    T = t
      ? t.fallbackWarn
      : M(e.fallbackWarn) || he(e.fallbackWarn)
        ? e.fallbackWarn
        : !0,
    P = t ? t.fallbackRoot : M(e.fallbackRoot) ? e.fallbackRoot : !0,
    y = !!e.fallbackFormat,
    k = x(e.missing) ? e.missing : null,
    f = x(e.missing) ? gn(e.missing) : null,
    p = x(e.postTranslation) ? e.postTranslation : null,
    C = t ? t.warnHtmlMessage : M(e.warnHtmlMessage) ? e.warnHtmlMessage : !0,
    h = !!e.escapeParameter
  const N = t ? t.modifiers : w(e.modifiers) ? e.modifiers : {}
  let S = e.pluralRules || (t && t.pluralRules),
    L
  ;((L = (() => {
    r && tn(null)
    const _ = {
      version: Ss,
      locale: c.value,
      fallbackLocale: u.value,
      messages: m.value,
      modifiers: N,
      pluralRules: S,
      missing: f === null ? void 0 : f,
      missingWarn: E,
      fallbackWarn: T,
      fallbackFormat: y,
      unresolving: !0,
      postTranslation: p === null ? void 0 : p,
      warnHtmlMessage: C,
      escapeParameter: h,
      messageResolver: e.messageResolver,
      messageCompiler: e.messageCompiler,
      __meta: { framework: 'vue' },
    }
    ;((_.datetimeFormats = I.value), (_.numberFormats = g.value))
    const b = ms(_)
    return (r && tn(b), b)
  })()),
    Ye(L, c.value, u.value))
  function R() {
    return [c.value, u.value, m.value, I.value, g.value]
  }
  const V = Ae({
    get: () => c.value,
    set: (_) => {
      ;((L.locale = _), (c.value = _))
    },
  })
  function J(_) {
    r || (L.fallbackContext = fs())
    try {
      return _()
    } finally {
      r || (L.fallbackContext = void 0)
    }
  }
  function W(_) {
    J(() => Ye(L, c.value, _))
  }
  const ne = Ae({
      get: () => u.value,
      set: (_) => {
        ;((u.value = _), (L.fallbackLocale = u.value), W(u.value))
      },
    }),
    Le = Ae(() => m.value),
    ze = Ae(() => I.value),
    et = Ae(() => g.value)
  function tt() {
    return x(p) ? p : null
  }
  function nt(_) {
    ;((p = _), (L.postTranslation = _))
  }
  function rt() {
    return k
  }
  function at(_) {
    ;(_ !== null && (f = gn(_)), (k = _), (L.missing = f))
  }
  const re = (_, b, G, X, fe, dr) => {
    R()
    let Ne
    try {
      ;(__INTLIFY_PROD_DEVTOOLS__, (Ne = J(() => _(L))))
    } finally {
      __INTLIFY_PROD_DEVTOOLS__
    }
    if (
      (G !== 'translate exists' && K(Ne) && Ne === Ze) ||
      (G === 'translate exists' && !Ne)
    ) {
      const [gr, Qs] = b()
      return t && P ? X(t) : fe(gr)
    } else {
      if (dr(Ne)) return Ne
      throw z(Z.UNEXPECTED_RETURN_TYPE)
    }
  }
  function we(..._) {
    return re(
      (b) => Reflect.apply(un, null, [b, ..._]),
      () => Pt(..._),
      'translate',
      (b) => Reflect.apply(b.t, b, [..._]),
      (b) => b,
      (b) => O(b)
    )
  }
  function st(..._) {
    const [b, G, X] = _
    if (X && !v(X)) throw z(Z.INVALID_ARGUMENT)
    return we(b, G, Y({ resolvedMessage: !0 }, X || {}))
  }
  function lt(..._) {
    return re(
      (b) => Reflect.apply(an, null, [b, ..._]),
      () => Ct(..._),
      'datetime format',
      (b) => Reflect.apply(b.d, b, [..._]),
      () => Be,
      (b) => O(b) || $(b)
    )
  }
  function ot(..._) {
    return re(
      (b) => Reflect.apply(ln, null, [b, ..._]),
      () => Ot(..._),
      'number format',
      (b) => Reflect.apply(b.n, b, [..._]),
      () => Be,
      (b) => O(b) || $(b)
    )
  }
  function ct(_) {
    return _.map((b) => (O(b) || K(b) || M(b) ? fn(String(b)) : b))
  }
  const Ue = { normalize: ct, interpolate: (_) => _, type: 'vnode' }
  function it(..._) {
    return re(
      (b) => {
        let G
        const X = b
        try {
          ;((X.processor = Ue), (G = Reflect.apply(un, null, [X, ..._])))
        } finally {
          X.processor = null
        }
        return G
      },
      () => Pt(..._),
      'translate',
      (b) => b[yt](..._),
      (b) => [fn(b)],
      (b) => $(b)
    )
  }
  function We(..._) {
    return re(
      (b) => Reflect.apply(ln, null, [b, ..._]),
      () => Ot(..._),
      'number format',
      (b) => b[kt](..._),
      _n,
      (b) => O(b) || $(b)
    )
  }
  function ut(..._) {
    return re(
      (b) => Reflect.apply(an, null, [b, ..._]),
      () => Ct(..._),
      'datetime format',
      (b) => b[St](..._),
      _n,
      (b) => O(b) || $(b)
    )
  }
  function ft(_) {
    ;((S = _), (L.pluralRules = S))
  }
  function xe(_, b) {
    const G = Te(_),
      X = L.messageResolver(G, b)
    return X === null ? q(G, b) : X
  }
  function Se(_, b) {
    return re(
      () => {
        if (!_) return !1
        const G = O(b) ? b : c.value,
          X = O(b) ? [G] : L.localeFallbacker(L, u.value, G)
        for (let fe = 0; fe < X.length; fe++) if (qe(xe(X[fe], _))) return !0
        return !1
      },
      () => [_],
      'translate exists',
      (G) => Reflect.apply(G.te, G, [_, b]),
      As,
      (G) => M(G)
    )
  }
  function ke(_) {
    let b = null
    const G = L.localeFallbacker(L, u.value, c.value)
    for (let X = 0; X < G.length; X++) {
      const fe = xe(G[X], _)
      if (fe != null) {
        b = fe
        break
      }
    }
    return b
  }
  function Ie(_) {
    const b = ke(_)
    return b ?? (t ? t.tm(_) || {} : {})
  }
  function Te(_) {
    return q(m.value, _) || {}
  }
  function mt(_, b) {
    me(_) || (a && De(b), (m.value[_] = b), (L.messages = m.value))
  }
  function l(_, b) {
    me(_) ||
      ((m.value[_] = q(m.value, _) || {}),
      a && De(b),
      Ge(b, m.value[_]),
      (L.messages = m.value))
  }
  function i(_) {
    return q(I.value, _) || {}
  }
  function d(_, b) {
    me(_) || ((I.value[_] = b), (L.datetimeFormats = I.value), sn(L, _, b))
  }
  function A(_, b) {
    me(_) ||
      ((I.value[_] = Y(q(I.value, _) || {}, b)),
      (L.datetimeFormats = I.value),
      sn(L, _, b))
  }
  function H(_) {
    return q(g.value, _) || {}
  }
  function j(_, b) {
    me(_) || ((g.value[_] = b), (L.numberFormats = g.value), on(L, _, b))
  }
  function ee(_, b) {
    me(_) ||
      ((g.value[_] = Y(q(g.value, _) || {}, b)),
      (L.numberFormats = g.value),
      on(L, _, b))
  }
  ;(dn++,
    je(u, () => W(u.value), { deep: !0, flush: 'sync' }),
    t &&
      Xe &&
      (je(t.locale, (_) => {
        o && ((c.value = _), (L.locale = _), Ye(L, c.value, u.value))
      }),
      je(t.fallbackLocale, (_) => {
        o &&
          ((u.value = _), (L.fallbackLocale = u.value), Ye(L, c.value, u.value))
      })))
  const B = {
    id: dn,
    locale: V,
    fallbackLocale: ne,
    get inheritLocale() {
      return o
    },
    set inheritLocale(_) {
      ;((o = _),
        _ &&
          t &&
          ((V.value = t.locale.value), (ne.value = t.fallbackLocale.value)))
    },
    get availableLocales() {
      return Object.keys(m.value).sort()
    },
    messages: Le,
    get modifiers() {
      return N
    },
    get pluralRules() {
      return S || {}
    },
    get isGlobal() {
      return r
    },
    get missingWarn() {
      return E
    },
    set missingWarn(_) {
      ;((E = _), (L.missingWarn = E))
    },
    get fallbackWarn() {
      return T
    },
    set fallbackWarn(_) {
      ;((T = _), (L.fallbackWarn = T))
    },
    get fallbackRoot() {
      return P
    },
    set fallbackRoot(_) {
      P = _
    },
    get fallbackFormat() {
      return y
    },
    set fallbackFormat(_) {
      ;((y = _), (L.fallbackFormat = y))
    },
    get warnHtmlMessage() {
      return C
    },
    set warnHtmlMessage(_) {
      ;((C = _), (L.warnHtmlMessage = _))
    },
    get escapeParameter() {
      return h
    },
    set escapeParameter(_) {
      ;((h = _), (L.escapeParameter = _))
    },
    t: we,
    getLocaleMessage: Te,
    setLocaleMessage: mt,
    mergeLocaleMessage: l,
    getPostTranslationHandler: tt,
    setPostTranslationHandler: nt,
    getMissingHandler: rt,
    setMissingHandler: at,
    [sr]: ft,
  }
  return (
    (B.datetimeFormats = ze),
    (B.numberFormats = et),
    (B.rt = st),
    (B.te = Se),
    (B.tm = Ie),
    (B.d = lt),
    (B.n = ot),
    (B.getDateTimeFormat = i),
    (B.setDateTimeFormat = d),
    (B.mergeDateTimeFormat = A),
    (B.getNumberFormat = H),
    (B.setNumberFormat = j),
    (B.mergeNumberFormat = ee),
    (B[lr] = n),
    (B[yt] = it),
    (B[St] = ut),
    (B[kt] = We),
    B
  )
}
const bt = new WeakMap()
function Pe(e) {
  if (!he(e)) return !e
  let t = bt.get(e)
  return (
    t ||
      ((t = new RegExp(
        `^(?![\\s\\S]*(?:${e.source}))`,
        e.flags.replace(/[gy]/g, '')
      )),
      bt.set(e, t),
      bt.set(t, e)),
    t
  )
}
function Rs(e) {
  const t = O(e.locale) ? e.locale : Fe,
    n =
      O(e.fallbackLocale) ||
      $(e.fallbackLocale) ||
      w(e.fallbackLocale) ||
      e.fallbackLocale === !1
        ? e.fallbackLocale
        : t,
    r = x(e.missing) ? e.missing : void 0,
    a =
      M(e.silentTranslationWarn) || he(e.silentTranslationWarn)
        ? Pe(e.silentTranslationWarn)
        : !0,
    s =
      M(e.silentFallbackWarn) || he(e.silentFallbackWarn)
        ? Pe(e.silentFallbackWarn)
        : !0,
    o = M(e.fallbackRoot) ? e.fallbackRoot : !0,
    c = !!e.formatFallbackMessages,
    u = w(e.modifiers) ? e.modifiers : {},
    m = e.pluralizationRules,
    I = x(e.postTranslation) ? e.postTranslation : void 0,
    g = O(e.warnHtmlInMessage) ? e.warnHtmlInMessage !== 'off' : !0,
    E = !!e.escapeParameterHtml,
    T = M(e.sync) ? e.sync : !0
  let P = e.messages
  if (w(e.sharedMessages)) {
    const N = e.sharedMessages
    P = Object.keys(N).reduce((L, U) => {
      if (me(U)) return L
      const R = q(L, U) || (L[U] = {})
      return (Y(R, N[U]), L)
    }, P || {})
  }
  const { __i18n: y, __root: k, __injectWithOption: f } = e,
    p = e.datetimeFormats,
    C = e.numberFormats,
    h = e.flatJson
  return {
    locale: t,
    fallbackLocale: n,
    messages: P,
    flatJson: h,
    datetimeFormats: p,
    numberFormats: C,
    missing: r,
    missingWarn: a,
    fallbackWarn: s,
    fallbackRoot: o,
    fallbackFormat: c,
    modifiers: u,
    pluralRules: m,
    postTranslation: I,
    warnHtmlMessage: g,
    escapeParameter: E,
    messageResolver: e.messageResolver,
    inheritLocale: T,
    __i18n: y,
    __root: k,
    __injectWithOption: f,
  }
}
function At(e = {}) {
  const t = Je(Rs(e)),
    { __extender: n } = e,
    r = {
      id: t.id,
      get locale() {
        return t.locale.value
      },
      set locale(a) {
        t.locale.value = a
      },
      get fallbackLocale() {
        return t.fallbackLocale.value
      },
      set fallbackLocale(a) {
        t.fallbackLocale.value = a
      },
      get messages() {
        return t.messages.value
      },
      get datetimeFormats() {
        return t.datetimeFormats.value
      },
      get numberFormats() {
        return t.numberFormats.value
      },
      get availableLocales() {
        return t.availableLocales
      },
      get missing() {
        return t.getMissingHandler()
      },
      set missing(a) {
        t.setMissingHandler(a)
      },
      get silentTranslationWarn() {
        return Pe(t.missingWarn)
      },
      set silentTranslationWarn(a) {
        t.missingWarn = Pe(a)
      },
      get silentFallbackWarn() {
        return Pe(t.fallbackWarn)
      },
      set silentFallbackWarn(a) {
        t.fallbackWarn = Pe(a)
      },
      get modifiers() {
        return t.modifiers
      },
      get formatFallbackMessages() {
        return t.fallbackFormat
      },
      set formatFallbackMessages(a) {
        t.fallbackFormat = a
      },
      get postTranslation() {
        return t.getPostTranslationHandler()
      },
      set postTranslation(a) {
        t.setPostTranslationHandler(a)
      },
      get sync() {
        return t.inheritLocale
      },
      set sync(a) {
        t.inheritLocale = a
      },
      get warnHtmlInMessage() {
        return t.warnHtmlMessage ? 'warn' : 'off'
      },
      set warnHtmlInMessage(a) {
        t.warnHtmlMessage = a !== 'off'
      },
      get escapeParameterHtml() {
        return t.escapeParameter
      },
      set escapeParameterHtml(a) {
        t.escapeParameter = a
      },
      get pluralizationRules() {
        return t.pluralRules || {}
      },
      __composer: t,
      t(...a) {
        return Reflect.apply(t.t, t, [...a])
      },
      rt(...a) {
        return Reflect.apply(t.rt, t, [...a])
      },
      te(a, s) {
        return t.te(a, s)
      },
      tm(a) {
        return t.tm(a)
      },
      getLocaleMessage(a) {
        return t.getLocaleMessage(a)
      },
      setLocaleMessage(a, s) {
        t.setLocaleMessage(a, s)
      },
      mergeLocaleMessage(a, s) {
        t.mergeLocaleMessage(a, s)
      },
      d(...a) {
        return Reflect.apply(t.d, t, [...a])
      },
      getDateTimeFormat(a) {
        return t.getDateTimeFormat(a)
      },
      setDateTimeFormat(a, s) {
        t.setDateTimeFormat(a, s)
      },
      mergeDateTimeFormat(a, s) {
        t.mergeDateTimeFormat(a, s)
      },
      n(...a) {
        return Reflect.apply(t.n, t, [...a])
      },
      getNumberFormat(a) {
        return t.getNumberFormat(a)
      },
      setNumberFormat(a, s) {
        t.setNumberFormat(a, s)
      },
      mergeNumberFormat(a, s) {
        t.mergeNumberFormat(a, s)
      },
    }
  return ((r.__extender = n), r)
}
function Fs(e, t, n) {
  return {
    beforeCreate() {
      const r = Me()
      if (!r) throw z(Z.UNEXPECTED_ERROR)
      const a = this.$options
      if (a.i18n) {
        const o = Y({}, a.i18n)
        if (
          (a.__i18n && (o.__i18n = a.__i18n),
          (o.__root = t),
          this === this.$root)
        )
          this.$i18n = En(e, o)
        else {
          ;((o.__injectWithOption = !0),
            (o.__extender = n.__vueI18nExtend),
            (this.$i18n = At(o)))
          const c = this.$i18n
          c.__extender && (c.__disposer = c.__extender(this.$i18n))
        }
      } else if (a.__i18n)
        if (this === this.$root) this.$i18n = En(e, a)
        else {
          this.$i18n = At({
            __i18n: a.__i18n,
            __injectWithOption: !0,
            __extender: n.__vueI18nExtend,
            __root: t,
          })
          const o = this.$i18n
          o.__extender && (o.__disposer = o.__extender(this.$i18n))
        }
      else this.$i18n = e
      ;(a.__i18nGlobal && ir(t, a, a),
        (this.$t = (...o) => this.$i18n.t(...o)),
        (this.$rt = (...o) => this.$i18n.rt(...o)),
        (this.$te = (o, c) => this.$i18n.te(o, c)),
        (this.$d = (...o) => this.$i18n.d(...o)),
        (this.$n = (...o) => this.$i18n.n(...o)),
        (this.$tm = (o) => this.$i18n.tm(o)),
        n.__setInstance(r, this.$i18n))
      const s = this.$i18n
      fr(r, () => {
        ;(s.__disposer &&
          (s.__disposer(), delete s.__disposer, delete s.__extender),
          n.__deleteInstance(r))
      })
    },
    mounted() {},
    unmounted() {
      const r = Me()
      if (!r) throw z(Z.UNEXPECTED_ERROR)
      const a = this.$i18n
      a &&
        (delete this.$t,
        delete this.$rt,
        delete this.$te,
        delete this.$d,
        delete this.$n,
        delete this.$tm,
        a != null &&
          a.__disposer &&
          (a.__disposer(), delete a.__disposer, delete a.__extender),
        n.__deleteInstance(r),
        delete this.$i18n)
    },
  }
}
function En(e, t) {
  ;((e.locale = t.locale || e.locale),
    (e.fallbackLocale = t.fallbackLocale || e.fallbackLocale),
    (e.missing = t.missing || e.missing),
    (e.silentTranslationWarn = t.silentTranslationWarn || e.silentFallbackWarn),
    (e.silentFallbackWarn = t.silentFallbackWarn || e.silentFallbackWarn),
    (e.formatFallbackMessages =
      t.formatFallbackMessages || e.formatFallbackMessages),
    (e.postTranslation = t.postTranslation || e.postTranslation),
    (e.warnHtmlInMessage = t.warnHtmlInMessage || e.warnHtmlInMessage),
    (e.escapeParameterHtml = t.escapeParameterHtml || e.escapeParameterHtml),
    (e.sync = t.sync || e.sync),
    e.__composer[sr](t.pluralizationRules || e.pluralizationRules))
  const n = xt(e.locale, { messages: t.messages, __i18n: t.__i18n })
  return (
    Object.keys(n).forEach((r) => e.mergeLocaleMessage(r, n[r])),
    t.datetimeFormats &&
      Object.keys(t.datetimeFormats).forEach((r) =>
        e.mergeDateTimeFormat(r, t.datetimeFormats[r])
      ),
    t.numberFormats &&
      Object.keys(t.numberFormats).forEach((r) =>
        e.mergeNumberFormat(r, t.numberFormats[r])
      ),
    e
  )
}
const $t = {
  tag: { type: [String, Object] },
  locale: { type: String },
  scope: {
    type: String,
    validator: (e) => e === 'parent' || e === 'global',
    default: 'parent',
  },
  i18n: { type: Object },
}
function Ds({ slots: e }, t) {
  return t.length === 1 && t[0] === 'default'
    ? (e.default ? e.default() : []).reduce(
        (r, a) => [...r, ...(a.type === On ? a.children : [a])],
        []
      )
    : t.reduce((n, r) => {
        const a = e[r]
        return (a && (n[r] = a()), n)
      }, D())
}
function mr() {
  return On
}
const Ms = vt({
    name: 'i18n-t',
    props: Y(
      {
        keypath: { type: String, required: !0 },
        plural: { type: [Number, String], validator: (e) => K(e) || !isNaN(e) },
      },
      $t
    ),
    setup(e, t) {
      const { slots: n, attrs: r } = t,
        a = e.i18n || Vt({ useScope: e.scope, __useComponent: !0 })
      return () => {
        const s = () => {
            const u = Object.keys(n).filter((g) => g[0] !== '_'),
              m = D()
            ;(e.locale && (m.locale = e.locale),
              e.plural !== void 0 &&
                (m.plural = O(e.plural) ? +e.plural : e.plural))
            const I = Ds(t, u)
            return a[yt](e.keypath, I, m)
          },
          o = Y(D(), r),
          c = O(e.tag) || v(e.tag) ? e.tag : mr()
        return v(c) ? Ke(c, o, { default: s }) : Ke(c, o, s())
      }
    },
  }),
  pn = Ms
function ws(e) {
  return $(e) && !O(e[0])
}
function _r(e, t, n, r) {
  const { slots: a, attrs: s } = t
  return () => {
    const o = () => {
        const m = { part: !0 }
        let I = D()
        ;(e.locale && (m.locale = e.locale),
          O(e.format)
            ? (m.key = e.format)
            : v(e.format) &&
              (O(e.format.key) && (m.key = e.format.key),
              (I = Object.keys(e.format).reduce(
                (T, P) => (n.includes(P) ? Y(D(), T, { [P]: e.format[P] }) : T),
                D()
              ))))
        const g = r(e.value, m, I)
        let E = [m.key]
        return (
          $(g)
            ? (E = g.map((T, P) => {
                const y = a[T.type],
                  k = y
                    ? y({ [T.type]: T.value, index: P, parts: g })
                    : [T.value]
                return (ws(k) && (k[0].key = `${T.type}-${P}`), k)
              }))
            : O(g) && (E = [g]),
          E
        )
      },
      c = Y(D(), s),
      u = O(e.tag) || v(e.tag) ? e.tag : mr()
    return v(u) ? Ke(u, c, { default: o }) : Ke(u, c, o())
  }
}
const Us = vt({
    name: 'i18n-n',
    props: Y(
      {
        value: { type: Number, required: !0 },
        format: { type: [String, Object] },
      },
      $t
    ),
    setup(e, t) {
      const n = e.i18n || Vt({ useScope: e.scope, __useComponent: !0 })
      return _r(e, t, nr, (...r) => n[kt](...r))
    },
  }),
  hn = Us
function Ws(e, t) {
  const n = e
  if (e.mode === 'composition') return n.__getInstance(t) || e.global
  {
    const r = n.__getInstance(t)
    return r != null ? r.__composer : e.global.__composer
  }
}
function xs(e) {
  const t = (o) => {
    const { instance: c, value: u } = o
    if (!c || !c.$) throw z(Z.UNEXPECTED_ERROR)
    const m = Ws(e, c.$),
      I = bn(u)
    return [Reflect.apply(m.t, m, [...Ln(I)]), m]
  }
  return {
    created: (o, c) => {
      const [u, m] = t(c)
      if (Xe) {
        const I = ur(c.instance.$)
        I.active &&
          (o.__i18nWatcher = I.run(() =>
            je(m.locale, () => {
              c.instance && c.instance.$forceUpdate()
            })
          ))
      }
      ;((o.__composer = m), (o.textContent = u))
    },
    unmounted: (o) => {
      ;(Xe &&
        o.__i18nWatcher &&
        (o.__i18nWatcher(), (o.__i18nWatcher = void 0), delete o.__i18nWatcher),
        o.__composer && ((o.__composer = void 0), delete o.__composer))
    },
    beforeUpdate: (o, { value: c }) => {
      if (o.__composer) {
        const u = o.__composer,
          m = bn(c)
        o.textContent = Reflect.apply(u.t, u, [...Ln(m)])
      }
    },
    getSSRProps: (o) => {
      const [c] = t(o)
      return { textContent: c }
    },
  }
}
function bn(e) {
  if (O(e)) return { path: e }
  if (w(e)) {
    if (!('path' in e)) throw z(Z.REQUIRED_VALUE, 'path')
    return e
  } else throw z(Z.INVALID_VALUE)
}
function Ln(e) {
  const { path: t, locale: n, args: r, choice: a, plural: s } = e,
    o = {},
    c = r || {}
  return (
    O(n) && (o.locale = n),
    K(a) && (o.plural = a),
    K(s) && (o.plural = s),
    [t, c, o]
  )
}
function $s(e, t, ...n) {
  const r = w(n[0]) ? n[0] : {}
  ;((M(r.globalInstall) ? r.globalInstall : !0) &&
    ([pn.name, 'I18nT'].forEach((s) => e.component(s, pn)),
    [hn.name, 'I18nN'].forEach((s) => e.component(s, hn)),
    [Nn.name, 'I18nD'].forEach((s) => e.component(s, Nn))),
    e.directive('t', xs(t)))
}
const Vs = de('global-vue-i18n')
function zs(e = {}) {
  const t =
      __VUE_I18N_LEGACY_API__ && M(e.legacy)
        ? e.legacy
        : __VUE_I18N_LEGACY_API__,
    n = M(e.globalInjection) ? e.globalInjection : !0,
    r = new Map(),
    [a, s] = Hs(e, t),
    o = de('')
  function c(g) {
    return r.get(g) || null
  }
  function u(g, E) {
    r.set(g, E)
  }
  function m(g) {
    r.delete(g)
  }
  const I = {
    get mode() {
      return __VUE_I18N_LEGACY_API__ && t ? 'legacy' : 'composition'
    },
    install(g, ...E) {
      if (
        ((g.__VUE_I18N_SYMBOL__ = o),
        g.provide(g.__VUE_I18N_SYMBOL__, I),
        w(E[0]))
      ) {
        const y = E[0]
        ;((I.__composerExtend = y.__composerExtend),
          (I.__vueI18nExtend = y.__vueI18nExtend))
      }
      let T = null
      ;(!t && n && (T = qs(g, I.global)),
        __VUE_I18N_FULL_INSTALL__ && $s(g, I, ...E),
        __VUE_I18N_LEGACY_API__ && t && g.mixin(Fs(s, s.__composer, I)))
      const P = g.unmount
      g.unmount = () => {
        ;(T && T(), I.dispose(), P())
      }
    },
    get global() {
      return s
    },
    dispose() {
      a.stop()
    },
    __instances: r,
    __getInstance: c,
    __setInstance: u,
    __deleteInstance: m,
  }
  return I
}
function Vt(e = {}) {
  const t = Me()
  if (t == null) throw z(Z.MUST_BE_CALL_SETUP_TOP)
  if (
    !t.isCE &&
    t.appContext.app != null &&
    !t.appContext.app.__VUE_I18N_SYMBOL__
  )
    throw z(Z.NOT_INSTALLED)
  const n = Ys(t),
    r = Gs(n),
    a = cr(t),
    s = js(e, a)
  if (s === 'global') return (ir(r, e, a), r)
  if (s === 'parent') {
    let u = In(n, t, e.__useComponent)
    return (u == null && (u = r), u)
  }
  if (s === 'isolated') {
    if (n.mode !== 'composition') throw z(Z.NOT_AVAILABLE_COMPOSITION_IN_LEGACY)
    const u = n,
      m = Y({}, e),
      I = In(n, t)
    m.__root = I || r
    const g = Je(m)
    return (
      u.__composerExtend && (g[Oe] = u.__composerExtend(g)),
      Tr() &&
        Cn(() => {
          const T = g[Oe]
          T && (T(), delete g[Oe])
        }),
      g
    )
  }
  const o = n
  let c = o.__getInstance(t)
  if (c == null) {
    const u = Y({}, e)
    ;('__i18n' in a && (u.__i18n = a.__i18n),
      r && (u.__root = r),
      (c = Je(u)),
      o.__composerExtend && (c[Oe] = o.__composerExtend(c)),
      o.__setInstance(t, c),
      Xs(o, t, c))
  }
  return c
}
function Hs(e, t) {
  const n = Er(),
    r = __VUE_I18N_LEGACY_API__ && t ? n.run(() => At(e)) : n.run(() => Je(e))
  if (r == null) throw z(Z.UNEXPECTED_ERROR)
  return [n, r]
}
function Ys(e) {
  const t = Ir(e.isCE ? Vs : e.appContext.app.__VUE_I18N_SYMBOL__)
  if (!t) throw z(e.isCE ? Z.NOT_INSTALLED_WITH_PROVIDE : Z.UNEXPECTED_ERROR)
  return t
}
function js(e, t) {
  return Rt(e)
    ? '__i18n' in t
      ? 'local'
      : 'global'
    : e.useScope
      ? e.useScope
      : 'local'
}
function Gs(e) {
  return e.mode === 'composition' ? e.global : e.global.__composer
}
function In(e, t, n = !1) {
  let r = null
  const a = t.root
  let s = Ks(t, n)
  for (; s != null; ) {
    const o = e
    if (e.mode === 'composition') r = o.__getInstance(s)
    else if (__VUE_I18N_LEGACY_API__) {
      const c = o.__getInstance(s)
      c != null && ((r = c.__composer), n && r && !r[lr] && (r = null))
    }
    if (r != null || a === s) break
    s = s.parent
  }
  return r
}
function Ks(e, t = !1) {
  return e == null ? null : (t && e.vnode.ctx) || e.parent
}
function Xs(e, t, n) {
  ;(Nr(() => {}, t),
    fr(t, () => {
      const r = n
      e.__deleteInstance(t)
      const a = r[Oe]
      a && (a(), delete r[Oe])
    }))
}
const Bs = ['locale', 'fallbackLocale', 'availableLocales'],
  Tn = ['t', 'rt', 'd', 'n', 'tm', 'te']
function qs(e, t) {
  const n = Object.create(null)
  return (
    Bs.forEach((a) => {
      const s = Object.getOwnPropertyDescriptor(t, a)
      if (!s) throw z(Z.UNEXPECTED_ERROR)
      const o = br(s.value)
        ? {
            get() {
              return s.value.value
            },
            set(c) {
              s.value.value = c
            },
          }
        : {
            get() {
              return s.get && s.get()
            },
          }
      Object.defineProperty(n, a, o)
    }),
    (e.config.globalProperties.$i18n = n),
    Tn.forEach((a) => {
      const s = Object.getOwnPropertyDescriptor(t, a)
      if (!s || !s.value) throw z(Z.UNEXPECTED_ERROR)
      Object.defineProperty(e.config.globalProperties, `$${a}`, s)
    }),
    () => {
      ;(delete e.config.globalProperties.$i18n,
        Tn.forEach((a) => {
          delete e.config.globalProperties[`$${a}`]
        }))
    }
  )
}
const Js = vt({
    name: 'i18n-d',
    props: Y(
      {
        value: { type: [Number, Date], required: !0 },
        format: { type: [String, Object] },
      },
      $t
    ),
    setup(e, t) {
      const n = e.i18n || Vt({ useScope: e.scope, __useComponent: !0 })
      return _r(e, t, tr, (...r) => n[St](...r))
    },
  }),
  Nn = Js
ks()
ls($a)
os(rs)
cs(Xa)
if (__INTLIFY_PROD_DEVTOOLS__) {
  const e = _e()
  ;((e.__INTLIFY__ = !0), Va(e.__INTLIFY_DEVTOOLS_GLOBAL_HOOK__))
}
export { zs as c, Vt as u }
