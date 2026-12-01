const w = 'cubic-bezier(0.23, 1, 0.32, 1)'
const o = new WeakMap(),
  c = new WeakMap(),
  l = new WeakMap()
function M() {
  return (
    typeof window < 'u' &&
    typeof window.matchMedia == 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}
function f(n) {
  c.has(n) && ((n.style.overflow = c.get(n) ?? ''), c.delete(n))
}
function p(n, t, i) {
  const e = n
  let a = null
  const s = l.get(e)
  ;(l.delete(e), s && performance.now() - s.at < 50 && (a = s.height))
  const u = o.get(e)
  if (
    (u &&
      ((a = a ?? e.getBoundingClientRect().height), o.delete(e), u.cancel()),
    M() || typeof e.animate != 'function')
  ) {
    ;(f(e), i())
    return
  }
  const h = e.scrollHeight,
    d = a ?? (t === 'open' ? 0 : h),
    g = t === 'open' ? h : 0
  ;(c.has(e) || c.set(e, e.style.overflow), (e.style.overflow = 'hidden'))
  const r = e.animate(
    [
      { height: `${d}px`, opacity: t === 'open' ? 0 : 1 },
      { height: `${g}px`, opacity: t === 'open' ? 1 : 0 },
    ],
    { duration: 220, easing: w }
  )
  ;(o.set(e, r),
    (r.onfinish = () => {
      o.get(e) === r && (o.delete(e), f(e), i())
    }))
}
const m = (n, t) => p(n, 'open', t),
  y = (n, t) => p(n, 'close', t)
function L(n) {
  const t = n,
    i = o.get(t)
  i &&
    (l.set(t, {
      height: t.getBoundingClientRect().height,
      at: performance.now(),
    }),
    o.delete(t),
    i.cancel(),
    queueMicrotask(() => {
      o.has(t) || f(t)
    }))
}
export { y as a, L as c, m as e }
