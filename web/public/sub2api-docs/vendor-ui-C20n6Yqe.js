import {
  e as Qe,
  k as De,
  f as Ze,
  a3 as ee,
  r as H,
  s as D,
  ao as Te,
  A as S,
  D as pt,
  ap as qe,
  o as fe,
  n as ke,
  b as Q,
  O as $e,
  y as he,
  w as x,
  g as G,
  aa as gt,
  c as R,
  m as ge,
  ad as et,
  j as yt,
  d as ue,
  B as At,
  z as de,
  C as wt,
} from './vendor-vue-D_sMkKro.js'
function Ct(e, t, n = {}) {
  let s,
    r,
    i,
    o = !0
  const u = () => {
    ;((o = !0), i())
  }
  x(e, u, { flush: 'sync', ...n })
  const c = typeof t == 'function' ? t : t.get,
    l = typeof t == 'function' ? void 0 : t.set,
    a = Te(
      (h, f) => (
        (r = h),
        (i = f),
        {
          get() {
            return (o && ((s = c(s)), (o = !1)), r(), s)
          },
          set(d) {
            l == null || l(d)
          },
        }
      )
    )
  return ((a.trigger = u), a)
}
function V(e, t) {
  return De() ? (Ze(e, t), !0) : !1
}
function Pe() {
  const e = new Set(),
    t = (i) => {
      e.delete(i)
    }
  return {
    on: (i) => {
      e.add(i)
      const o = () => t(i)
      return (V(o), { off: o })
    },
    off: t,
    trigger: (...i) => Promise.all(Array.from(e).map((o) => o(...i))),
    clear: () => {
      e.clear()
    },
  }
}
function ls(e) {
  let t = !1,
    n
  const s = Qe(!0)
  return (...r) => (t || ((n = s.run(() => e(...r))), (t = !0)), n)
}
const ve = new WeakMap(),
  Et = (...e) => {
    var t
    const n = e[0],
      s = (t = G()) === null || t === void 0 ? void 0 : t.proxy,
      r = s ?? De()
    if (r == null && !et())
      throw new Error('injectLocal must be called in setup')
    return r && ve.has(r) && n in ve.get(r) ? ve.get(r)[n] : yt(...e)
  }
function fs(e, t) {
  return t === !0 ? H(e) : D(e)
}
const J = typeof window < 'u' && typeof document < 'u'
typeof WorkerGlobalScope < 'u' && globalThis instanceof WorkerGlobalScope
const St = (e) => typeof e < 'u',
  bt = (e) => e != null,
  Mt = Object.prototype.toString,
  Ft = (e) => Mt.call(e) === '[object Object]',
  W = () => {},
  _t = (e, t) => Object.hasOwn(e, t),
  hs = Dt()
function Dt() {
  var e, t, n
  return (
    J &&
    !!(
      !(
        (e = window) === null ||
        e === void 0 ||
        (e = e.navigator) === null ||
        e === void 0
      ) && e.userAgent
    ) &&
    (/iP(?:ad|hone|od)/.test(window.navigator.userAgent) ||
      (((t = window) === null ||
      t === void 0 ||
      (t = t.navigator) === null ||
      t === void 0
        ? void 0
        : t.maxTouchPoints) > 2 &&
        /iPad|Macintosh/.test(
          (n = window) === null || n === void 0 ? void 0 : n.navigator.userAgent
        )))
  )
}
function Oe(...e) {
  if (e.length !== 1) return pt(...e)
  const t = e[0]
  return typeof t == 'function' ? qe(Te(() => ({ get: t, set: W }))) : H(t)
}
function Ie(e, t) {
  function n(...s) {
    return new Promise((r, i) => {
      Promise.resolve(
        e(() => t.apply(this, s), { fn: t, thisArg: this, args: s })
      )
        .then(r)
        .catch(i)
    })
  }
  return (
    'cancel' in e &&
      Object.assign(n, {
        cancel: e.cancel,
        flush: e.flush,
        isPending: e.isPending,
      }),
    n
  )
}
const tt = (e) => e()
function Tt(e, t = {}) {
  let n,
    s,
    r = W,
    i = W
  const o = D(!1),
    u = (a) => {
      ;(clearTimeout(a), r(), (r = W))
    }
  let c
  return Object.assign(
    (a) => {
      const h = S(e),
        f = S(t.maxWait)
      return (
        n && u(n),
        h <= 0 || (f !== void 0 && f <= 0)
          ? (s && (u(s), (s = void 0)), (o.value = !1), Promise.resolve(a()))
          : ((o.value = !0),
            new Promise((d, m) => {
              ;((r = t.rejectOnCancel ? m : d),
                (i = d),
                (c = a),
                f &&
                  !s &&
                  (s = setTimeout(() => {
                    ;(n && u(n), (s = void 0), (o.value = !1), d(c()))
                  }, f)),
                (n = setTimeout(() => {
                  ;(s && u(s), (s = void 0), (o.value = !1), d(a()))
                }, h)))
            }))
      )
    },
    {
      cancel: () => {
        ;(n && (u(n), (n = void 0)),
          s && (u(s), (s = void 0)),
          (o.value = !1),
          (i = W))
      },
      flush: () => {
        if (o.value) {
          ;(n && (clearTimeout(n), (n = void 0)),
            s && (clearTimeout(s), (s = void 0)),
            (o.value = !1))
          const a = i
          ;((r = W), (i = W), a(c()))
        }
      },
      isPending: ee(o),
    }
  )
}
function kt(...e) {
  let t = 0,
    n,
    s = !0,
    r = W,
    i,
    o,
    u,
    c,
    l
  !Q(e[0]) && typeof e[0] == 'object'
    ? ({
        delay: o,
        trailing: u = !0,
        leading: c = !0,
        rejectOnCancel: l = !1,
      } = e[0])
    : ([o, u = !0, c = !0, l = !1] = e)
  const a = () => {
    n && (clearTimeout(n), (n = void 0), r(), (r = W))
  }
  return (f) => {
    const d = S(o),
      m = Date.now() - t,
      p = () => (i = f())
    return (
      a(),
      d <= 0
        ? ((t = Date.now()), p())
        : (m > d
            ? ((t = Date.now()), (c || !s) && p())
            : u &&
              (i = new Promise((v, g) => {
                ;((r = l ? g : v),
                  (n = setTimeout(
                    () => {
                      ;((t = Date.now()), (s = !0), v(p()), a())
                    },
                    Math.max(0, d - m)
                  )))
              })),
          !c && !n && (n = setTimeout(() => (s = !0), d)),
          (s = !1),
          i)
    )
  }
}
function Ot(e = tt, t = {}) {
  const { initialState: n = 'active' } = t,
    s = Oe(n === 'active')
  function r() {
    s.value = !1
  }
  function i() {
    s.value = !0
  }
  const o = (...u) => {
    s.value && e(...u)
  }
  return { isActive: ee(s), pause: r, resume: i, eventFilter: o }
}
function ze(e) {
  return e.endsWith('rem') ? Number.parseFloat(e) * 16 : Number.parseFloat(e)
}
function re(e) {
  return Array.isArray(e) ? e : [e]
}
function It(e) {
  const t = Object.create(null)
  return (n) => t[n] || (t[n] = e(n))
}
const Bt = /-(\w)/g,
  Rt = It((e) => e.replace(Bt, (t, n) => (n ? n.toUpperCase() : '')))
function nt(e) {
  return G()
}
function ds(e) {
  if (!J) return e
  let t = 0,
    n,
    s
  const r = () => {
    ;((t -= 1), s && t <= 0 && (s.stop(), (n = void 0), (s = void 0)))
  }
  return (...i) => (
    (t += 1),
    s || ((s = Qe(!0)), (n = s.run(() => e(...i)))),
    V(r),
    n
  )
}
function Lt(e, t) {
  if (typeof Symbol < 'u') {
    const n = { ...e }
    return (
      Object.defineProperty(n, Symbol.iterator, {
        enumerable: !1,
        value() {
          let s = 0
          return { next: () => ({ value: t[s++], done: s > t.length }) }
        },
      }),
      n
    )
  } else return Object.assign([...t], e)
}
function xt(e) {
  return Q(e)
    ? $e(
        new Proxy(
          {},
          {
            get(t, n, s) {
              return he(Reflect.get(e.value, n, s))
            },
            set(t, n, s) {
              return (
                Q(e.value[n]) && !Q(s)
                  ? (e.value[n].value = s)
                  : (e.value[n] = s),
                !0
              )
            },
            deleteProperty(t, n) {
              return Reflect.deleteProperty(e.value, n)
            },
            has(t, n) {
              return Reflect.has(e.value, n)
            },
            ownKeys() {
              return Object.keys(e.value)
            },
            getOwnPropertyDescriptor() {
              return { enumerable: !0, configurable: !0 }
            },
          }
        )
      )
    : $e(e)
}
function st(e) {
  return xt(R(e))
}
function ms(e, ...t) {
  const n = t.flat(),
    s = n[0]
  return st(() =>
    Object.fromEntries(
      typeof s == 'function'
        ? Object.entries(ge(e)).filter(([r, i]) => !s(S(i), r))
        : Object.entries(ge(e)).filter((r) => !n.includes(r[0]))
    )
  )
}
function vs(e, ...t) {
  const n = t.flat(),
    s = n[0]
  return st(() =>
    Object.fromEntries(
      typeof s == 'function'
        ? Object.entries(ge(e)).filter(([r, i]) => s(S(i), r))
        : n.map((r) => [r, Oe(e, r)])
    )
  )
}
function ps(e, t = 1e4) {
  return Te((n, s) => {
    let r = S(e),
      i
    const o = () =>
      setTimeout(() => {
        ;((r = S(e)), s())
      }, S(t))
    return (
      V(() => {
        clearTimeout(i)
      }),
      {
        get() {
          return (n(), r)
        },
        set(u) {
          ;((r = u), s(), clearTimeout(i), (i = o()))
        },
      }
    )
  })
}
function Nt(e, t = 200, n = {}) {
  return Ie(Tt(t, n), e)
}
function gs(e, t = 200, n = {}) {
  const s = H(S(e)),
    r = Nt(
      () => {
        s.value = e.value
      },
      t,
      n
    )
  return (x(e, () => r()), ee(s))
}
function $t(e, t = 200, n = !1, s = !0, r = !1) {
  return Ie(kt(t, n, s, r), e)
}
function ys(e, t = 200, n = !0, s = !0) {
  if (t <= 0) return e
  const r = H(S(e)),
    i = $t(
      () => {
        r.value = e.value
      },
      t,
      n,
      s
    )
  return (x(e, () => i()), r)
}
function Pt(e, t, n = {}) {
  const { eventFilter: s = tt, ...r } = n
  return x(e, Ie(s, t), r)
}
function ye(e, t, n = {}) {
  const { eventFilter: s, initialState: r = 'active', ...i } = n,
    {
      eventFilter: o,
      pause: u,
      resume: c,
      isActive: l,
    } = Ot(s, { initialState: r })
  return {
    stop: Pt(e, t, { ...i, eventFilter: o }),
    pause: u,
    resume: c,
    isActive: l,
  }
}
function As(e, t, ...[n]) {
  const {
      flush: s = 'sync',
      deep: r = !1,
      immediate: i = !0,
      direction: o = 'both',
      transform: u = {},
    } = n || {},
    c = [],
    l = ('ltr' in u && u.ltr) || ((f) => f),
    a = ('rtl' in u && u.rtl) || ((f) => f)
  return (
    (o === 'both' || o === 'ltr') &&
      c.push(
        ye(
          e,
          (f) => {
            ;(c.forEach((d) => d.pause()),
              (t.value = l(f)),
              c.forEach((d) => d.resume()))
          },
          { flush: s, deep: r, immediate: i }
        )
      ),
    (o === 'both' || o === 'rtl') &&
      c.push(
        ye(
          t,
          (f) => {
            ;(c.forEach((d) => d.pause()),
              (e.value = a(f)),
              c.forEach((d) => d.resume()))
          },
          { flush: s, deep: r, immediate: i }
        )
      ),
    () => {
      c.forEach((f) => f.stop())
    }
  )
}
function ws(e, t) {
  nt() && gt(e, t)
}
function me(e, t = !0, n) {
  nt() ? fe(e, n) : t ? e() : ke(e)
}
function zt(e, t, n = {}) {
  const { immediate: s = !0, immediateCallback: r = !1 } = n,
    i = D(!1)
  let o
  function u() {
    o && (clearTimeout(o), (o = void 0))
  }
  function c() {
    ;((i.value = !1), u())
  }
  function l(...a) {
    ;(r && e(),
      u(),
      (i.value = !0),
      (o = setTimeout(() => {
        ;((i.value = !1), (o = void 0), e(...a))
      }, S(t))))
  }
  return (
    s && ((i.value = !0), J && l()),
    V(c),
    { isPending: ee(i), start: l, stop: c }
  )
}
function Cs(e = 1e3, t = {}) {
  const { controls: n = !1, callback: s } = t,
    r = zt(s ?? W, e, t),
    i = R(() => !r.isPending.value)
  return n ? { ready: i, ...r } : i
}
function jt(e, t, n) {
  return x(e, t, { ...n, immediate: !0 })
}
function Es(e = {}) {
  const { inheritAttrs: t = !0, name: n = 'ReusableTemplate' } = e,
    s = D(),
    r = ue({
      name: `${n}.define`,
      setup(o, { slots: u }) {
        return () => {
          s.value = u.default
        }
      },
    }),
    i = ue({
      inheritAttrs: t,
      name: `${n}.reuse`,
      props: e.props,
      setup(o, { attrs: u, slots: c }) {
        return () => {
          var l
          if (!s.value)
            throw new Error(
              '[VueUse] Failed to find the definition of reusable template'
            )
          const a =
            (l = s.value) === null || l === void 0
              ? void 0
              : l.call(s, { ...(e.props == null ? Wt(u) : o), $slots: c })
          return t && (a == null ? void 0 : a.length) === 1 ? a[0] : a
        }
      },
    })
  return Lt({ define: r, reuse: i }, [r, i])
}
function Wt(e) {
  const t = {}
  for (const n in e) t[Rt(n)] = e[n]
  return t
}
const P = J ? window : void 0,
  Ht = J ? window.document : void 0
function K(e) {
  var t
  const n = S(e)
  return (t = n == null ? void 0 : n.$el) !== null && t !== void 0 ? t : n
}
function L(...e) {
  const t = (s, r, i, o) => (
      s.addEventListener(r, i, o),
      () => s.removeEventListener(r, i, o)
    ),
    n = R(() => {
      const s = re(S(e[0])).filter((r) => r != null)
      return s.every((r) => typeof r != 'string') ? s : void 0
    })
  return jt(
    () => {
      var s, r
      return [
        (s =
          (r = n.value) === null || r === void 0
            ? void 0
            : r.map((i) => K(i))) !== null && s !== void 0
          ? s
          : [P].filter((i) => i != null),
        re(S(n.value ? e[1] : e[0])),
        re(he(n.value ? e[2] : e[1])),
        S(n.value ? e[3] : e[2]),
      ]
    },
    ([s, r, i, o], u, c) => {
      if (
        !(s != null && s.length) ||
        !(r != null && r.length) ||
        !(i != null && i.length)
      )
        return
      const l = Ft(o) ? { ...o } : o,
        a = s.flatMap((h) => r.flatMap((f) => i.map((d) => t(h, f, d, l))))
      c(() => {
        a.forEach((h) => h())
      })
    },
    { flush: 'post' }
  )
}
function Kt() {
  const e = D(!1),
    t = G()
  return (
    t &&
      fe(() => {
        e.value = !0
      }, t),
    e
  )
}
function Be(e) {
  const t = Kt()
  return R(() => (t.value, !!e()))
}
function rt(e, t, n = {}) {
  const { window: s = P, ...r } = n
  let i
  const o = Be(() => s && 'MutationObserver' in s),
    u = () => {
      i && (i.disconnect(), (i = void 0))
    },
    c = x(
      R(() => {
        const h = re(S(e)).map(K).filter(bt)
        return new Set(h)
      }),
      (h) => {
        ;(u(),
          o.value &&
            h.size &&
            ((i = new MutationObserver(t)), h.forEach((f) => i.observe(f, r))))
      },
      { immediate: !0, flush: 'post' }
    ),
    l = () => (i == null ? void 0 : i.takeRecords()),
    a = () => {
      ;(c(), u())
    }
  return (V(a), { isSupported: o, stop: a, takeRecords: l })
}
function Vt(e, t, n = {}) {
  const {
    window: s = P,
    document: r = s == null ? void 0 : s.document,
    flush: i = 'sync',
  } = n
  if (!s || !r) return W
  let o
  const u = (a) => {
      ;(o == null || o(), (o = a))
    },
    c = de(
      () => {
        const a = K(e)
        if (a) {
          const { stop: h } = rt(
            r,
            (f) => {
              f
                .map((d) => [...d.removedNodes])
                .flat()
                .some((d) => d === a || d.contains(a)) && t(f)
            },
            { window: s, childList: !0, subtree: !0 }
          )
          u(h)
        }
      },
      { flush: i }
    ),
    l = () => {
      ;(c(), u())
    }
  return (V(l), l)
}
function Ut(e) {
  return typeof e == 'function'
    ? e
    : typeof e == 'string'
      ? (t) => t.key === e
      : Array.isArray(e)
        ? (t) => e.includes(t.key)
        : () => !0
}
function Ss(...e) {
  let t,
    n,
    s = {}
  e.length === 3
    ? ((t = e[0]), (n = e[1]), (s = e[2]))
    : e.length === 2
      ? typeof e[1] == 'object'
        ? ((t = !0), (n = e[0]), (s = e[1]))
        : ((t = e[0]), (n = e[1]))
      : ((t = !0), (n = e[0]))
  const {
      target: r = P,
      eventName: i = 'keydown',
      passive: o = !1,
      dedupe: u = !1,
    } = s,
    c = Ut(t)
  return L(
    r,
    i,
    (a) => {
      ;(a.repeat && S(u)) || (c(a) && n(a))
    },
    o
  )
}
function bs(e = {}) {
  var t
  const { window: n = P, deep: s = !0, triggerOnRemoval: r = !1 } = e,
    i =
      (t = e.document) !== null && t !== void 0
        ? t
        : n == null
          ? void 0
          : n.document,
    o = () => {
      let l = i == null ? void 0 : i.activeElement
      if (s)
        for (var a; l != null && l.shadowRoot; )
          l =
            l == null || (a = l.shadowRoot) === null || a === void 0
              ? void 0
              : a.activeElement
      return l
    },
    u = D(),
    c = () => {
      u.value = o()
    }
  if (n) {
    const l = { capture: !0, passive: !0 }
    ;(L(
      n,
      'blur',
      (a) => {
        a.relatedTarget === null && c()
      },
      l
    ),
      L(n, 'focus', c, l))
  }
  return (r && Vt(u, c, { document: i }), c(), u)
}
function Ms(e, t = {}) {
  const {
      immediate: n = !0,
      fpsLimit: s = null,
      window: r = P,
      once: i = !1,
    } = t,
    o = D(!1),
    u = R(() => {
      const d = S(s)
      return d ? 1e3 / d : null
    })
  let c = 0,
    l = null
  function a(d) {
    if (!o.value || !r) return
    c || (c = d)
    const m = d - c
    if (u.value && m < u.value) {
      l = r.requestAnimationFrame(a)
      return
    }
    if (((c = d), e({ delta: m, timestamp: d }), i)) {
      ;((o.value = !1), (l = null))
      return
    }
    l = r.requestAnimationFrame(a)
  }
  function h() {
    !o.value && r && ((o.value = !0), (c = 0), (l = r.requestAnimationFrame(a)))
  }
  function f() {
    ;((o.value = !1), l != null && r && (r.cancelAnimationFrame(l), (l = null)))
  }
  return (n && h(), V(f), { isActive: ee(o), pause: f, resume: h })
}
const Yt = Symbol('vueuse-ssr-width')
function Gt() {
  const e = et() ? Et(Yt, null) : null
  return typeof e == 'number' ? e : void 0
}
function Jt(e, t = {}) {
  const { window: n = P, ssrWidth: s = Gt() } = t,
    r = Be(() => n && 'matchMedia' in n && typeof n.matchMedia == 'function'),
    i = D(typeof s == 'number'),
    o = D(),
    u = D(!1),
    c = (l) => {
      u.value = l.matches
    }
  return (
    de(() => {
      if (i.value) {
        i.value = !r.value
        const l = S(e).split(',')
        u.value = l.some((a) => {
          const h = a.includes('not all'),
            f = a.match(/\(\s*min-width:\s*(-?\d+(?:\.\d*)?[a-z]+\s*)\)/),
            d = a.match(/\(\s*max-width:\s*(-?\d+(?:\.\d*)?[a-z]+\s*)\)/)
          let m = !!(f || d)
          return (
            f && m && (m = s >= ze(f[1])),
            d && m && (m = s <= ze(d[1])),
            h ? !m : m
          )
        })
        return
      }
      r.value && ((o.value = n.matchMedia(S(e))), (u.value = o.value.matches))
    }),
    L(o, 'change', c, { passive: !0 }),
    R(() => u.value)
  )
}
function Xt(e) {
  return JSON.parse(JSON.stringify(e))
}
const te =
    typeof globalThis < 'u'
      ? globalThis
      : typeof window < 'u'
        ? window
        : typeof global < 'u'
          ? global
          : typeof self < 'u'
            ? self
            : {},
  ne = '__vueuse_ssr_handlers__',
  Qt = Zt()
function Zt() {
  return (ne in te || (te[ne] = te[ne] || {}), te[ne])
}
function it(e, t) {
  return Qt[e] || t
}
function qt(e) {
  return Jt('(prefers-color-scheme: dark)', e)
}
function en(e) {
  return e == null
    ? 'any'
    : e instanceof Set
      ? 'set'
      : e instanceof Map
        ? 'map'
        : e instanceof Date
          ? 'date'
          : typeof e == 'boolean'
            ? 'boolean'
            : typeof e == 'string'
              ? 'string'
              : typeof e == 'object'
                ? 'object'
                : Number.isNaN(e)
                  ? 'any'
                  : 'number'
}
const tn = {
    boolean: { read: (e) => e === 'true', write: (e) => String(e) },
    object: { read: (e) => JSON.parse(e), write: (e) => JSON.stringify(e) },
    number: { read: (e) => Number.parseFloat(e), write: (e) => String(e) },
    any: { read: (e) => e, write: (e) => String(e) },
    string: { read: (e) => e, write: (e) => String(e) },
    map: {
      read: (e) => new Map(JSON.parse(e)),
      write: (e) => JSON.stringify(Array.from(e.entries())),
    },
    set: {
      read: (e) => new Set(JSON.parse(e)),
      write: (e) => JSON.stringify(Array.from(e)),
    },
    date: { read: (e) => new Date(e), write: (e) => e.toISOString() },
  },
  je = 'vueuse-storage'
function nn(e, t, n, s = {}) {
  var r
  const {
      flush: i = 'pre',
      deep: o = !0,
      listenToStorageChanges: u = !0,
      writeDefaults: c = !0,
      mergeDefaults: l = !1,
      shallow: a,
      window: h = P,
      eventFilter: f,
      onError: d = (C) => {
        console.error(C)
      },
      initOnMounted: m,
    } = s,
    p = (a ? D : H)(typeof t == 'function' ? t() : t),
    v = R(() => S(e))
  if (!n)
    try {
      n = it('getDefaultStorage', () => (P == null ? void 0 : P.localStorage))()
    } catch (C) {
      d(C)
    }
  if (!n) return p
  const g = S(t),
    y = en(g),
    w = (r = s.serializer) !== null && r !== void 0 ? r : tn[y],
    { pause: b, resume: T } = ye(p, (C) => _(C), {
      flush: i,
      deep: o,
      eventFilter: f,
    })
  x(v, () => B(), { flush: i })
  let O = !1
  const E = (C) => {
      ;(m && !O) || B(C)
    },
    I = (C) => {
      ;(m && !O) || j(C)
    }
  ;(h &&
    u &&
    (n instanceof Storage ? L(h, 'storage', E, { passive: !0 }) : L(h, je, I)),
    m
      ? me(() => {
          ;((O = !0), B())
        })
      : B())
  function M(C, F) {
    if (h) {
      const $ = { key: v.value, oldValue: C, newValue: F, storageArea: n }
      h.dispatchEvent(
        n instanceof Storage
          ? new StorageEvent('storage', $)
          : new CustomEvent(je, { detail: $ })
      )
    }
  }
  function _(C) {
    try {
      const F = n.getItem(v.value)
      if (C == null) (M(F, null), n.removeItem(v.value))
      else {
        const $ = w.write(C)
        F !== $ && (n.setItem(v.value, $), M(F, $))
      }
    } catch (F) {
      d(F)
    }
  }
  function k(C) {
    const F = C ? C.newValue : n.getItem(v.value)
    if (F == null) return (c && g != null && n.setItem(v.value, w.write(g)), g)
    if (!C && l) {
      const $ = w.read(F)
      return typeof l == 'function'
        ? l($, g)
        : y === 'object' && !Array.isArray($)
          ? { ...g, ...$ }
          : $
    } else return typeof F != 'string' ? F : w.read(F)
  }
  function B(C) {
    if (!(C && C.storageArea !== n)) {
      if (C && C.key == null) {
        p.value = g
        return
      }
      if (!(C && C.key !== v.value)) {
        b()
        try {
          const F = w.write(p.value)
          ;(C === void 0 || (C == null ? void 0 : C.newValue) !== F) &&
            (p.value = k(C))
        } catch (F) {
          d(F)
        } finally {
          C ? ke(T) : T()
        }
      }
    }
  }
  function j(C) {
    B(C.detail)
  }
  return p
}
const sn =
  '*,*::before,*::after{-webkit-transition:none!important;-moz-transition:none!important;-o-transition:none!important;-ms-transition:none!important;transition:none!important}'
function Fs(e = {}) {
  const {
      selector: t = 'html',
      attribute: n = 'class',
      initialValue: s = 'auto',
      window: r = P,
      storage: i,
      storageKey: o = 'vueuse-color-scheme',
      listenToStorageChanges: u = !0,
      storageRef: c,
      emitAuto: l,
      disableTransition: a = !0,
    } = e,
    h = { auto: '', light: 'light', dark: 'dark', ...(e.modes || {}) },
    f = qt({ window: r }),
    d = R(() => (f.value ? 'dark' : 'light')),
    m =
      c ||
      (o == null
        ? Oe(s)
        : nn(o, s, i, { window: r, listenToStorageChanges: u })),
    p = R(() => (m.value === 'auto' ? d.value : m.value)),
    v = it('updateHTMLAttrs', (b, T, O) => {
      const E =
        typeof b == 'string'
          ? r == null
            ? void 0
            : r.document.querySelector(b)
          : K(b)
      if (!E) return
      const I = new Set(),
        M = new Set()
      let _ = null
      if (T === 'class') {
        const B = O.split(/\s/g)
        Object.values(h)
          .flatMap((j) => (j || '').split(/\s/g))
          .filter(Boolean)
          .forEach((j) => {
            B.includes(j) ? I.add(j) : M.add(j)
          })
      } else _ = { key: T, value: O }
      if (I.size === 0 && M.size === 0 && _ === null) return
      let k
      a &&
        ((k = r.document.createElement('style')),
        k.appendChild(document.createTextNode(sn)),
        r.document.head.appendChild(k))
      for (const B of I) E.classList.add(B)
      for (const B of M) E.classList.remove(B)
      ;(_ && E.setAttribute(_.key, _.value),
        a && (r.getComputedStyle(k).opacity, document.head.removeChild(k)))
    })
  function g(b) {
    var T
    v(t, n, (T = h[b]) !== null && T !== void 0 ? T : b)
  }
  function y(b) {
    e.onChanged ? e.onChanged(b, g) : g(b)
  }
  ;(x(p, y, { flush: 'post', immediate: !0 }), me(() => y(p.value)))
  const w = R({
    get() {
      return l ? m.value : p.value
    },
    set(b) {
      m.value = b
    },
  })
  return Object.assign(w, { store: m, system: d, state: p })
}
function rn(e) {
  const t = G(),
    n = Ct(
      () => null,
      () => t.proxy.$el
    )
  return (At(n.trigger), fe(n.trigger), n)
}
function _s(e, t = {}) {
  const n = D(!1),
    s = D(null)
  let r = 0,
    i = !0
  if (J) {
    var o, u
    const c = typeof t == 'function' ? { onDrop: t } : t,
      l = (o = c.multiple) !== null && o !== void 0 ? o : !0,
      a = (u = c.preventDefaultForUnhandled) !== null && u !== void 0 ? u : !1,
      h = (v) => {
        var g, y
        const w = Array.from(
          (g =
            (y = v.dataTransfer) === null || y === void 0
              ? void 0
              : y.files) !== null && g !== void 0
            ? g
            : []
        )
        return w.length === 0 ? null : l ? w : [w[0]]
      },
      f = (v) => {
        const g = he(c.dataTypes)
        return typeof g == 'function'
          ? g(v)
          : g != null && g.length
            ? v.length === 0
              ? !1
              : v.every((y) => g.some((w) => y.includes(w)))
            : !0
      },
      d = (v) => {
        if (c.checkValidity) return c.checkValidity(v)
        const g = Array.from(v ?? []).map((b) => b.type),
          y = f(g),
          w = l || v.length <= 1
        return y && w
      },
      m = () =>
        /^(?:(?!chrome|android).)*safari/i.test(navigator.userAgent) &&
        !('chrome' in window),
      p = (v, g) => {
        var y, w
        const b =
          (y = v.dataTransfer) === null || y === void 0 ? void 0 : y.items
        if (
          ((i = (w = b && d(b)) !== null && w !== void 0 ? w : !1),
          a && v.preventDefault(),
          !m() && !i)
        ) {
          v.dataTransfer && (v.dataTransfer.dropEffect = 'none')
          return
        }
        ;(v.preventDefault(),
          v.dataTransfer && (v.dataTransfer.dropEffect = 'copy'))
        const T = h(v)
        switch (g) {
          case 'enter':
            var O
            ;((r += 1),
              (n.value = !0),
              (O = c.onEnter) === null || O === void 0 || O.call(c, null, v))
            break
          case 'over':
            var E
            ;(E = c.onOver) === null || E === void 0 || E.call(c, null, v)
            break
          case 'leave':
            var I
            ;((r -= 1),
              r === 0 && (n.value = !1),
              (I = c.onLeave) === null || I === void 0 || I.call(c, null, v))
            break
          case 'drop':
            if (((r = 0), (n.value = !1), i)) {
              var M
              ;((s.value = T),
                (M = c.onDrop) === null || M === void 0 || M.call(c, T, v))
            }
            break
        }
      }
    ;(L(e, 'dragenter', (v) => p(v, 'enter')),
      L(e, 'dragover', (v) => p(v, 'over')),
      L(e, 'dragleave', (v) => p(v, 'leave')),
      L(e, 'drop', (v) => p(v, 'drop')))
  }
  return { files: s, isOverDropZone: n }
}
function on(e, t, n = {}) {
  const { window: s = P, ...r } = n
  let i
  const o = Be(() => s && 'ResizeObserver' in s),
    u = () => {
      i && (i.disconnect(), (i = void 0))
    },
    c = x(
      R(() => {
        const a = S(e)
        return Array.isArray(a) ? a.map((h) => K(h)) : [K(a)]
      }),
      (a) => {
        if ((u(), o.value && s)) {
          i = new ResizeObserver(t)
          for (const h of a) h && i.observe(h, r)
        }
      },
      { immediate: !0, flush: 'post' }
    ),
    l = () => {
      ;(u(), c())
    }
  return (V(l), { isSupported: o, stop: l })
}
const X = new Map()
function Ds(e) {
  function t(o) {
    const u = X.get(e) || new Set()
    ;(u.add(o), X.set(e, u))
    const c = () => s(o)
    return (V(c), c)
  }
  function n(o) {
    function u(...c) {
      ;(s(u), o(...c))
    }
    return t(u)
  }
  function s(o) {
    const u = X.get(e)
    u && (u.delete(o), u.size || r())
  }
  function r() {
    X.delete(e)
  }
  function i(o, u) {
    var c
    ;(c = X.get(e)) === null || c === void 0 || c.forEach((l) => l(o, u))
  }
  return { on: t, once: n, off: s, emit: i, reset: r }
}
const un = { multiple: !0, accept: '*', reset: !1, directory: !1 }
function cn(e) {
  if (!e) return null
  if (e instanceof FileList) return e
  const t = new DataTransfer()
  for (const n of e) t.items.add(n)
  return t.files
}
function Ts(e = {}) {
  const { document: t = Ht } = e,
    n = H(cn(e.initialFiles)),
    { on: s, trigger: r } = Pe(),
    { on: i, trigger: o } = Pe(),
    u = R(() => {
      var h
      const f =
        (h = K(e.input)) !== null && h !== void 0
          ? h
          : t
            ? t.createElement('input')
            : void 0
      return (
        f &&
          ((f.type = 'file'),
          (f.onchange = (d) => {
            const m = d.target
            ;((n.value = m.files), r(n.value))
          }),
          (f.oncancel = () => {
            o()
          })),
        f
      )
    }),
    c = () => {
      ;((n.value = null),
        u.value && u.value.value && ((u.value.value = ''), r(null)))
    },
    l = (h) => {
      const f = u.value
      f &&
        ((f.multiple = S(h.multiple)),
        (f.accept = S(h.accept)),
        (f.webkitdirectory = S(h.directory)),
        _t(h, 'capture') && (f.capture = S(h.capture)))
    },
    a = (h) => {
      const f = u.value
      if (!f) return
      const d = { ...un, ...e, ...h }
      ;(l(d), S(d.reset) && c(), f.click())
    }
  return (
    de(() => {
      l(e)
    }),
    { files: qe(n), open: a, reset: c, onCancel: i, onChange: s }
  )
}
const an = {
  page: (e) => [e.pageX, e.pageY],
  client: (e) => [e.clientX, e.clientY],
  screen: (e) => [e.screenX, e.screenY],
  movement: (e) =>
    e instanceof MouseEvent ? [e.movementX, e.movementY] : null,
}
function ln(e = {}) {
  const {
    type: t = 'page',
    touch: n = !0,
    resetOnTouchEnds: s = !1,
    initialValue: r = { x: 0, y: 0 },
    window: i = P,
    target: o = i,
    scroll: u = !0,
    eventFilter: c,
  } = e
  let l = null,
    a = 0,
    h = 0
  const f = D(r.x),
    d = D(r.y),
    m = D(null),
    p = typeof t == 'function' ? t : an[t],
    v = (E) => {
      const I = p(E)
      ;((l = E),
        I && (([f.value, d.value] = I), (m.value = 'mouse')),
        i && ((a = i.scrollX), (h = i.scrollY)))
    },
    g = (E) => {
      if (E.touches.length > 0) {
        const I = p(E.touches[0])
        I && (([f.value, d.value] = I), (m.value = 'touch'))
      }
    },
    y = () => {
      if (!l || !i) return
      const E = p(l)
      l instanceof MouseEvent &&
        E &&
        ((f.value = E[0] + i.scrollX - a), (d.value = E[1] + i.scrollY - h))
    },
    w = () => {
      ;((f.value = r.x), (d.value = r.y))
    },
    b = c ? (E) => c(() => v(E), {}) : (E) => v(E),
    T = c ? (E) => c(() => g(E), {}) : (E) => g(E),
    O = c ? () => c(() => y(), {}) : () => y()
  if (o) {
    const E = { passive: !0 }
    ;(L(o, ['mousemove', 'dragover'], b, E),
      n &&
        t !== 'movement' &&
        (L(o, ['touchstart', 'touchmove'], T, E), s && L(o, 'touchend', w, E)),
      u && t === 'page' && L(i, 'scroll', O, E))
  }
  return { x: f, y: d, sourceType: m }
}
function ks(e, t = {}) {
  const {
      windowResize: n = !0,
      windowScroll: s = !0,
      handleOutside: r = !0,
      window: i = P,
    } = t,
    o = t.type || 'page',
    { x: u, y: c, sourceType: l } = ln(t),
    a = D(e ?? (i == null ? void 0 : i.document.body)),
    h = D(0),
    f = D(0),
    d = D(0),
    m = D(0),
    p = D(0),
    v = D(0),
    g = D(!0)
  function y() {
    if (!i) return
    const T = K(a)
    if (!(!T || !(T instanceof Element)))
      for (const O of T.getClientRects()) {
        const { left: E, top: I, width: M, height: _ } = O
        ;((d.value = E + (o === 'page' ? i.pageXOffset : 0)),
          (m.value = I + (o === 'page' ? i.pageYOffset : 0)),
          (p.value = _),
          (v.value = M))
        const k = u.value - d.value,
          B = c.value - m.value
        if (
          ((g.value = M === 0 || _ === 0 || k < 0 || B < 0 || k > M || B > _),
          (r || !g.value) && ((h.value = k), (f.value = B)),
          !g.value)
        )
          break
      }
  }
  const w = []
  function b() {
    ;(w.forEach((T) => T()), (w.length = 0))
  }
  if (
    (me(() => {
      y()
    }),
    i)
  ) {
    const { stop: T } = on(a, y),
      { stop: O } = rt(a, y, { attributeFilter: ['style', 'class'] }),
      E = x([a, u, c], y)
    ;(w.push(T, O, E),
      L(document, 'mouseleave', () => (g.value = !0), { passive: !0 }),
      s && w.push(L('scroll', y, { capture: !0, passive: !0 })),
      n && w.push(L('resize', y, { passive: !0 })))
  }
  return {
    x: u,
    y: c,
    sourceType: l,
    elementX: h,
    elementY: f,
    elementPositionX: d,
    elementPositionY: m,
    elementHeight: p,
    elementWidth: v,
    isOutside: g,
    stop: b,
  }
}
function Os(e = rn()) {
  const t = D(),
    n = () => {
      const s = K(e)
      s && (t.value = s.parentElement)
    }
  return (me(n), x(() => S(e), n), t)
}
function Is(e, t, n, s = {}) {
  var r, i
  const {
      clone: o = !1,
      passive: u = !1,
      eventName: c,
      deep: l = !1,
      defaultValue: a,
      shouldEmit: h,
    } = s,
    f = G(),
    d =
      n ||
      (f == null ? void 0 : f.emit) ||
      (f == null || (r = f.$emit) === null || r === void 0
        ? void 0
        : r.bind(f)) ||
      (f == null ||
      (i = f.proxy) === null ||
      i === void 0 ||
      (i = i.$emit) === null ||
      i === void 0
        ? void 0
        : i.bind(f == null ? void 0 : f.proxy))
  let m = c
  ;(t || (t = 'modelValue'), (m = m || `update:${t.toString()}`))
  const p = (y) => (o ? (typeof o == 'function' ? o(y) : Xt(y)) : y),
    v = () => (St(e[t]) ? p(e[t]) : a),
    g = (y) => {
      h ? h(y) && d(m, y) : d(m, y)
    }
  if (u) {
    const y = H(v())
    let w = !1
    return (
      x(
        () => e[t],
        (b) => {
          w || ((w = !0), (y.value = p(b)), ke(() => (w = !1)))
        }
      ),
      x(
        y,
        (b) => {
          !w && (b !== e[t] || l) && g(b)
        },
        { deep: l }
      ),
      y
    )
  } else
    return R({
      get() {
        return v()
      },
      set(y) {
        g(y)
      },
    })
}
function ce(e) {
  return De() ? (Ze(e), !0) : !1
}
function fn(e, t) {
  if (typeof Symbol < 'u') {
    const n = { ...e }
    return (
      Object.defineProperty(n, Symbol.iterator, {
        enumerable: !1,
        value() {
          let s = 0
          return { next: () => ({ value: t[s++], done: s > t.length }) }
        },
      }),
      n
    )
  } else return Object.assign([...t], e)
}
function Z(e) {
  return typeof e == 'function' ? e() : he(e)
}
const Ae = typeof window < 'u' && typeof document < 'u'
typeof WorkerGlobalScope < 'u' && globalThis instanceof WorkerGlobalScope
const We = () => {}
function hn(e, t) {
  function n(...s) {
    return new Promise((r, i) => {
      Promise.resolve(
        e(() => t.apply(this, s), { fn: t, thisArg: this, args: s })
      )
        .then(r)
        .catch(i)
    })
  }
  return n
}
function dn(e, t = {}) {
  let n,
    s,
    r = We
  const i = (u) => {
    ;(clearTimeout(u), r(), (r = We))
  }
  return (u) => {
    const c = Z(e),
      l = Z(t.maxWait)
    return (
      n && i(n),
      c <= 0 || (l !== void 0 && l <= 0)
        ? (s && (i(s), (s = null)), Promise.resolve(u()))
        : new Promise((a, h) => {
            ;((r = t.rejectOnCancel ? h : a),
              l &&
                !s &&
                (s = setTimeout(() => {
                  ;(n && i(n), (s = null), a(u()))
                }, l)),
              (n = setTimeout(() => {
                ;(s && i(s), (s = null), a(u()))
              }, c)))
          })
    )
  }
}
function mn(e) {
  const t = Object.create(null)
  return (n) => t[n] || (t[n] = e(n))
}
const vn = /-(\w)/g,
  pn = mn((e) => e.replace(vn, (t, n) => (n ? n.toUpperCase() : '')))
function Bs(e, t = 200, n = {}) {
  return hn(dn(t, n), e)
}
function Rs(e, t = 1e3, n = {}) {
  const { immediate: s = !0, immediateCallback: r = !1 } = n
  let i = null
  const o = H(!1)
  function u() {
    i && (clearInterval(i), (i = null))
  }
  function c() {
    ;((o.value = !1), u())
  }
  function l() {
    const a = Z(t)
    a <= 0 || ((o.value = !0), r && e(), u(), (i = setInterval(e, a)))
  }
  if ((s && Ae && l(), Q(t) || typeof t == 'function')) {
    const a = x(t, () => {
      o.value && Ae && l()
    })
    ce(a)
  }
  return (ce(c), { isActive: o, pause: c, resume: l })
}
function Ls(e = {}) {
  const { inheritAttrs: t = !0 } = e,
    n = D(),
    s = ue({
      setup(i, { slots: o }) {
        return () => {
          n.value = o.default
        }
      },
    }),
    r = ue({
      inheritAttrs: t,
      setup(i, { attrs: o, slots: u }) {
        return () => {
          var c
          n.value
          const l =
            (c = n.value) == null ? void 0 : c.call(n, { ...gn(o), $slots: u })
          return t && (l == null ? void 0 : l.length) === 1 ? l[0] : l
        }
      },
    })
  return fn({ define: s, reuse: r }, [s, r])
}
function gn(e) {
  const t = {}
  for (const n in e) t[pn(n)] = e[n]
  return t
}
function He(e) {
  var t
  const n = Z(e)
  return (t = n == null ? void 0 : n.$el) != null ? t : n
}
const ot = Ae ? window : void 0
function yn() {
  const e = H(!1),
    t = G()
  return (
    t &&
      fe(() => {
        e.value = !0
      }, t),
    e
  )
}
function ut(e) {
  const t = yn()
  return R(() => (t.value, !!e()))
}
function An(e, t = {}) {
  const { window: n = ot } = t,
    s = ut(() => n && 'matchMedia' in n && typeof n.matchMedia == 'function')
  let r
  const i = H(!1),
    o = (l) => {
      i.value = l.matches
    },
    u = () => {
      r &&
        ('removeEventListener' in r
          ? r.removeEventListener('change', o)
          : r.removeListener(o))
    },
    c = de(() => {
      s.value &&
        (u(),
        (r = n.matchMedia(Z(e))),
        'addEventListener' in r
          ? r.addEventListener('change', o)
          : r.addListener(o),
        (i.value = r.matches))
    })
  return (
    ce(() => {
      ;(c(), u(), (r = void 0))
    }),
    i
  )
}
function xs(e, t, n = {}) {
  const { window: s = ot, ...r } = n
  let i
  const o = ut(() => s && 'ResizeObserver' in s),
    u = () => {
      i && (i.disconnect(), (i = void 0))
    },
    c = R(() => (Array.isArray(e) ? e.map((h) => He(h)) : [He(e)])),
    l = x(
      c,
      (h) => {
        if ((u(), o.value && s)) {
          i = new ResizeObserver(t)
          for (const f of h) f && i.observe(f, r)
        }
      },
      { immediate: !0, flush: 'post' }
    ),
    a = () => {
      ;(u(), l())
    }
  return (ce(a), { isSupported: o, stop: a })
}
function Ns(e) {
  const t = An('(prefers-reduced-motion: reduce)', e)
  return R(() => (t.value ? 'reduce' : 'no-preference'))
}
function U(e) {
  return Array.isArray ? Array.isArray(e) : at(e) === '[object Array]'
}
function wn(e) {
  if (typeof e == 'string') return e
  if (typeof e == 'bigint') return e.toString()
  const t = e + ''
  return t == '0' && 1 / e == -1 / 0 ? '-0' : t
}
function we(e) {
  return e == null ? '' : wn(e)
}
function N(e) {
  return typeof e == 'string'
}
function ie(e) {
  return typeof e == 'number'
}
function Cn(e) {
  return e === !0 || e === !1 || (En(e) && at(e) == '[object Boolean]')
}
function ct(e) {
  return typeof e == 'object'
}
function En(e) {
  return ct(e) && e !== null
}
function z(e) {
  return e != null
}
function se(e) {
  return !e.trim().length
}
function at(e) {
  return e == null
    ? e === void 0
      ? '[object Undefined]'
      : '[object Null]'
    : Object.prototype.toString.call(e)
}
const Sn = "Incorrect 'index' type",
  Ce =
    'Invalid doc index: must be a non-negative integer within the bounds of the docs array',
  bn = (e) => `Invalid value for key ${e}`,
  Mn = (e) => `Pattern length exceeds max of ${e}.`,
  Fn = (e) => `Missing ${e} property in key`,
  _n = (e) => `Property 'weight' in key '${e}' must be a positive integer`,
  Dn =
    'Fuse.match does not support useTokenSearch: token search requires corpus-level statistics (df, fieldCount) that a one-off string comparison does not have. Use new Fuse(...).search(...) instead.',
  Ke = Object.prototype.hasOwnProperty
var Tn = class {
  constructor(e) {
    ;((this._keys = []), (this._keyMap = {}))
    let t = 0
    ;(e.forEach((n) => {
      const s = lt(n)
      ;(this._keys.push(s), (this._keyMap[s.id] = s), (t += s.weight))
    }),
      this._keys.forEach((n) => {
        n.weight /= t
      }))
  }
  get(e) {
    return this._keyMap[e]
  }
  keys() {
    return this._keys
  }
  toJSON() {
    return JSON.stringify(this._keys)
  }
}
function lt(e) {
  let t = null,
    n = null,
    s = null,
    r = 1,
    i = null
  if (N(e) || U(e)) ((s = e), (t = Ve(e)), (n = oe(e)))
  else {
    if (!Ke.call(e, 'name')) throw new Error(Fn('name'))
    const o = e.name
    if (
      ((s = o),
      Ke.call(e, 'weight') && e.weight !== void 0 && ((r = e.weight), r <= 0))
    )
      throw new Error(_n(oe(o)))
    ;((t = Ve(o)), (n = oe(o)), (i = e.getFn ?? null))
  }
  return { path: t, id: n, weight: r, src: s, getFn: i }
}
function Ve(e) {
  return U(e) ? e : e.split('.')
}
function oe(e) {
  return U(e) ? e.join('.') : e
}
function kn(e, t) {
  const n = []
  let s = !1
  const r = (i, o, u, c) => {
    if (z(i))
      if (!o[u]) n.push(c !== void 0 ? { v: i, i: c } : i)
      else {
        const l = i[o[u]]
        if (!z(l)) return
        if (
          u === o.length - 1 &&
          (N(l) || ie(l) || Cn(l) || typeof l == 'bigint')
        )
          n.push(c !== void 0 ? { v: we(l), i: c } : we(l))
        else if (U(l)) {
          s = !0
          for (let a = 0, h = l.length; a < h; a += 1) r(l[a], o, u + 1, a)
        } else o.length && r(l, o, u + 1, c)
      }
  }
  return (r(e, N(t) ? t.split('.') : t, 0), s ? n : n[0])
}
const On = { includeMatches: !1, findAllMatches: !1, minMatchCharLength: 1 },
  In = {
    isCaseSensitive: !1,
    ignoreDiacritics: !1,
    includeScore: !1,
    keys: [],
    shouldSort: !0,
    sortFn: (e, t) =>
      e.score === t.score
        ? e.idx < t.idx
          ? -1
          : 1
        : e.score < t.score
          ? -1
          : 1,
  },
  Bn = { location: 0, threshold: 0.6, distance: 100 },
  Rn = {
    useExtendedSearch: !1,
    useTokenSearch: !1,
    tokenize: void 0,
    tokenMatch: 'any',
    getFn: kn,
    ignoreLocation: !1,
    ignoreFieldNorm: !1,
    fieldNormWeight: 1,
  },
  A = Object.freeze({ ...In, ...On, ...Bn, ...Rn })
function Ln(e) {
  return (e >= 9 && e <= 13) || e === 32 || e === 160
}
function xn(e = 1, t = 3) {
  const n = new Map(),
    s = Math.pow(10, t)
  return {
    get(r) {
      let i = 0,
        o = !1
      for (let c = 0; c < r.length; c++)
        Ln(r.charCodeAt(c)) ? (o = !1) : o || (i++, (o = !0))
      if ((i === 0 && (i = 1), n.has(i))) return n.get(i)
      const u = Math.round(s / Math.pow(i, 0.5 * e)) / s
      return (n.set(i, u), u)
    },
    clear() {
      n.clear()
    },
  }
}
var Re = class {
  constructor({
    getFn: e = A.getFn,
    fieldNormWeight: t = A.fieldNormWeight,
  } = {}) {
    ;((this.norm = xn(t, 3)),
      (this.getFn = e),
      (this.isCreated = !1),
      (this.docs = []),
      (this.keys = []),
      (this._keysMap = {}),
      this.setIndexRecords())
  }
  setSources(e = []) {
    this.docs = e
  }
  setIndexRecords(e = []) {
    this.records = e
  }
  setKeys(e = []) {
    ;((this.keys = e),
      (this._keysMap = {}),
      e.forEach((t, n) => {
        this._keysMap[t.id] = n
      }))
  }
  create() {
    if (this.isCreated || !this.docs.length) return
    this.isCreated = !0
    const e = this.docs.length
    this.records = new Array(e)
    let t = 0
    if (N(this.docs[0]))
      for (let n = 0; n < e; n++) {
        const s = this._createStringRecord(this.docs[n], n)
        s && (this.records[t++] = s)
      }
    else
      for (let n = 0; n < e; n++)
        this.records[t++] = this._createObjectRecord(this.docs[n], n)
    ;((this.records.length = t), this.norm.clear())
  }
  add(e, t) {
    if (!Number.isInteger(t) || t < 0) throw new Error(Ce)
    if (N(e)) {
      const s = this._createStringRecord(e, t)
      return (s && this.records.push(s), s)
    }
    const n = this._createObjectRecord(e, t)
    return (this.records.push(n), n)
  }
  removeAt(e) {
    if (!Number.isInteger(e) || e < 0) throw new Error(Ce)
    for (let t = 0, n = this.records.length; t < n; t += 1)
      if (this.records[t].i === e) {
        this.records.splice(t, 1)
        break
      }
    for (let t = 0, n = this.records.length; t < n; t += 1)
      this.records[t].i > e && (this.records[t].i -= 1)
  }
  removeAll(e) {
    const t = new Set()
    for (const s of e) Number.isInteger(s) && s >= 0 && t.add(s)
    if (t.size === 0) return
    this.records = this.records.filter((s) => !t.has(s.i))
    const n = Array.from(t).sort((s, r) => s - r)
    for (const s of this.records) {
      let r = 0,
        i = n.length
      for (; r < i; ) {
        const o = (r + i) >>> 1
        n[o] < s.i ? (r = o + 1) : (i = o)
      }
      s.i -= r
    }
  }
  getValueForItemAtKeyId(e, t) {
    return e[this._keysMap[t]]
  }
  size() {
    return this.records.length
  }
  _createStringRecord(e, t) {
    return !z(e) || se(e) ? null : { v: e, i: t, n: this.norm.get(e) }
  }
  _createObjectRecord(e, t) {
    const n = { i: t, $: {} }
    for (let s = 0, r = this.keys.length; s < r; s++) {
      const i = this.keys[s],
        o = i.getFn ? i.getFn(e) : this.getFn(e, i.path)
      if (z(o)) {
        if (U(o)) {
          const u = []
          for (let c = 0, l = o.length; c < l; c += 1) {
            const a = o[c]
            if (z(a)) {
              if (N(a)) {
                if (!se(a)) {
                  const h = { v: a, i: c, n: this.norm.get(a) }
                  u.push(h)
                }
              } else if (z(a.v)) {
                const h = N(a.v) ? a.v : we(a.v)
                if (!se(h)) {
                  const f = { v: h, i: a.i, n: this.norm.get(h) }
                  u.push(f)
                }
              }
            }
          }
          n.$[s] = u
        } else if (N(o) && !se(o)) {
          const u = { v: o, n: this.norm.get(o) }
          n.$[s] = u
        }
      }
    }
    return n
  }
  toJSON() {
    return {
      keys: this.keys.map(({ getFn: e, ...t }) => t),
      records: this.records,
    }
  }
}
function ft(
  e,
  t,
  { getFn: n = A.getFn, fieldNormWeight: s = A.fieldNormWeight } = {}
) {
  const r = new Re({ getFn: n, fieldNormWeight: s })
  return (r.setKeys(e.map(lt)), r.setSources(t), r.create(), r)
}
function Nn(
  e,
  { getFn: t = A.getFn, fieldNormWeight: n = A.fieldNormWeight } = {}
) {
  const { keys: s, records: r } = e,
    i = new Re({ getFn: t, fieldNormWeight: n })
  return (i.setKeys(s), i.setIndexRecords(r), i)
}
function $n(e = [], t = A.minMatchCharLength) {
  const n = []
  let s = -1,
    r = -1,
    i = 0
  for (let o = e.length; i < o; i += 1) {
    const u = e[i]
    u && s === -1
      ? (s = i)
      : !u &&
        s !== -1 &&
        ((r = i - 1), r - s + 1 >= t && n.push([s, r]), (s = -1))
  }
  return (e[i - 1] && i - s >= t && n.push([s, i - 1]), n)
}
function Pn(
  e,
  t,
  n,
  {
    location: s = A.location,
    distance: r = A.distance,
    threshold: i = A.threshold,
    findAllMatches: o = A.findAllMatches,
    minMatchCharLength: u = A.minMatchCharLength,
    includeMatches: c = A.includeMatches,
    ignoreLocation: l = A.ignoreLocation,
  } = {}
) {
  if (t.length > 32) throw new Error(Mn(32))
  const a = t.length,
    h = e.length,
    f = Math.max(0, Math.min(s, h))
  let d = i,
    m = f
  const p = (M, _) => {
      const k = M / a
      if (l) return k
      const B = Math.abs(f - _)
      return r ? k + B / r : B ? 1 : k
    },
    v = u > 1 || c,
    g = v ? Array(h) : []
  let y
  for (; (y = e.indexOf(t, m)) > -1; ) {
    const M = p(0, y)
    if (((d = Math.min(M, d)), (m = y + a), v)) {
      let _ = 0
      for (; _ < a; ) ((g[y + _] = 1), (_ += 1))
    }
  }
  m = -1
  let w = [],
    b = 1,
    T = 0,
    O = a + h
  const E = 1 << (a - 1)
  for (let M = 0; M < a; M += 1) {
    let _ = 0,
      k = O
    for (; _ < k; )
      (p(M, f + k) <= d ? (_ = k) : (O = k), (k = Math.floor((O - _) / 2 + _)))
    O = k
    let B = Math.max(1, f - k + 1)
    const j = o ? h : Math.min(f + k, h) + a,
      C = Array(j + 2)
    C[j + 1] = (1 << M) - 1
    for (let F = j; F >= B; F -= 1) {
      const $ = F - 1,
        vt = n[e[$]]
      if (
        ((C[F] = ((C[F + 1] << 1) | 1) & vt),
        M && (C[F] |= ((w[F + 1] | w[F]) << 1) | 1 | w[F + 1]),
        C[F] & E && ((b = p(M, $)), b <= d))
      ) {
        if (((d = b), (m = $), (T = M), m <= f)) break
        B = Math.max(1, 2 * f - m)
      }
    }
    if (p(M + 1, f) > d) break
    w = C
  }
  if (v && m >= 0) {
    const M = Math.min(h - 1, m + a - 1 + T)
    for (let _ = m; _ <= M; _ += 1) n[e[_]] && (g[_] = 1)
  }
  const I = { isMatch: m >= 0, score: Math.max(0.001, b) }
  if (v) {
    const M = $n(g, u)
    M.length ? c && (I.indices = M) : (I.isMatch = !1)
  }
  return I
}
function zn(e) {
  const t = {}
  for (let n = 0, s = e.length; n < s; n += 1) {
    const r = e.charAt(n)
    t[r] = (t[r] || 0) | (1 << (s - n - 1))
  }
  return t
}
function Le(e) {
  if (e.length <= 1) return e
  e.sort((n, s) => n[0] - s[0] || n[1] - s[1])
  const t = [e[0]]
  for (let n = 1, s = e.length; n < s; n += 1) {
    const r = t[t.length - 1],
      i = e[n]
    i[0] <= r[1] + 1 ? (r[1] = Math.max(r[1], i[1])) : t.push(i)
  }
  return t
}
const ht = {
    ł: 'l',
    Ł: 'L',
    đ: 'd',
    Đ: 'D',
    ø: 'o',
    Ø: 'O',
    ħ: 'h',
    Ħ: 'H',
    ŧ: 't',
    Ŧ: 'T',
    ı: 'i',
    ß: 'ss',
  },
  jn = new RegExp('[' + Object.keys(ht).join('') + ']', 'g'),
  q =
    typeof String.prototype.normalize == 'function'
      ? (e) =>
          e
            .normalize('NFD')
            .replace(
              /[\u0300-\u036F\u0483-\u0489\u0591-\u05BD\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E4\u06E7\u06E8\u06EA-\u06ED\u0711\u0730-\u074A\u07A6-\u07B0\u07EB-\u07F3\u07FD\u0816-\u0819\u081B-\u0823\u0825-\u0827\u0829-\u082D\u0859-\u085B\u08D3-\u08E1\u08E3-\u0903\u093A-\u093C\u093E-\u094F\u0951-\u0957\u0962\u0963\u0981-\u0983\u09BC\u09BE-\u09C4\u09C7\u09C8\u09CB-\u09CD\u09D7\u09E2\u09E3\u09FE\u0A01-\u0A03\u0A3C\u0A3E-\u0A42\u0A47\u0A48\u0A4B-\u0A4D\u0A51\u0A70\u0A71\u0A75\u0A81-\u0A83\u0ABC\u0ABE-\u0AC5\u0AC7-\u0AC9\u0ACB-\u0ACD\u0AE2\u0AE3\u0AFA-\u0AFF\u0B01-\u0B03\u0B3C\u0B3E-\u0B44\u0B47\u0B48\u0B4B-\u0B4D\u0B56\u0B57\u0B62\u0B63\u0B82\u0BBE-\u0BC2\u0BC6-\u0BC8\u0BCA-\u0BCD\u0BD7\u0C00-\u0C04\u0C3E-\u0C44\u0C46-\u0C48\u0C4A-\u0C4D\u0C55\u0C56\u0C62\u0C63\u0C81-\u0C83\u0CBC\u0CBE-\u0CC4\u0CC6-\u0CC8\u0CCA-\u0CCD\u0CD5\u0CD6\u0CE2\u0CE3\u0D00-\u0D03\u0D3B\u0D3C\u0D3E-\u0D44\u0D46-\u0D48\u0D4A-\u0D4D\u0D57\u0D62\u0D63\u0D82\u0D83\u0DCA\u0DCF-\u0DD4\u0DD6\u0DD8-\u0DDF\u0DF2\u0DF3\u0E31\u0E34-\u0E3A\u0E47-\u0E4E\u0EB1\u0EB4-\u0EB9\u0EBB\u0EBC\u0EC8-\u0ECD\u0F18\u0F19\u0F35\u0F37\u0F39\u0F3E\u0F3F\u0F71-\u0F84\u0F86\u0F87\u0F8D-\u0F97\u0F99-\u0FBC\u0FC6\u102B-\u103E\u1056-\u1059\u105E-\u1060\u1062-\u1064\u1067-\u106D\u1071-\u1074\u1082-\u108D\u108F\u109A-\u109D\u135D-\u135F\u1712-\u1714\u1732-\u1734\u1752\u1753\u1772\u1773\u17B4-\u17D3\u17DD\u180B-\u180D\u1885\u1886\u18A9\u1920-\u192B\u1930-\u193B\u1A17-\u1A1B\u1A55-\u1A5E\u1A60-\u1A7C\u1A7F\u1AB0-\u1ABE\u1B00-\u1B04\u1B34-\u1B44\u1B6B-\u1B73\u1B80-\u1B82\u1BA1-\u1BAD\u1BE6-\u1BF3\u1C24-\u1C37\u1CD0-\u1CD2\u1CD4-\u1CE8\u1CED\u1CF2-\u1CF4\u1CF7-\u1CF9\u1DC0-\u1DF9\u1DFB-\u1DFF\u20D0-\u20F0\u2CEF-\u2CF1\u2D7F\u2DE0-\u2DFF\u302A-\u302F\u3099\u309A\uA66F-\uA672\uA674-\uA67D\uA69E\uA69F\uA6F0\uA6F1\uA802\uA806\uA80B\uA823-\uA827\uA880\uA881\uA8B4-\uA8C5\uA8E0-\uA8F1\uA8FF\uA926-\uA92D\uA947-\uA953\uA980-\uA983\uA9B3-\uA9C0\uA9E5\uAA29-\uAA36\uAA43\uAA4C\uAA4D\uAA7B-\uAA7D\uAAB0\uAAB2-\uAAB4\uAAB7\uAAB8\uAABE\uAABF\uAAC1\uAAEB-\uAAEF\uAAF5\uAAF6\uABE3-\uABEA\uABEC\uABED\uFB1E\uFE00-\uFE0F\uFE20-\uFE2F]/g,
              ''
            )
            .replace(jn, (t) => ht[t])
      : (e) => e
var xe = class {
  constructor(
    e,
    {
      location: t = A.location,
      threshold: n = A.threshold,
      distance: s = A.distance,
      includeMatches: r = A.includeMatches,
      findAllMatches: i = A.findAllMatches,
      minMatchCharLength: o = A.minMatchCharLength,
      isCaseSensitive: u = A.isCaseSensitive,
      ignoreDiacritics: c = A.ignoreDiacritics,
      ignoreLocation: l = A.ignoreLocation,
    } = {}
  ) {
    if (
      ((this.options = {
        location: t,
        threshold: n,
        distance: s,
        includeMatches: r,
        findAllMatches: i,
        minMatchCharLength: o,
        isCaseSensitive: u,
        ignoreDiacritics: c,
        ignoreLocation: l,
      }),
      (e = u ? e : e.toLowerCase()),
      (e = c ? q(e) : e),
      (this.pattern = e),
      (this.chunks = []),
      !this.pattern.length)
    )
      return
    const a = (f, d) => {
        this.chunks.push({ pattern: f, alphabet: zn(f), startIndex: d })
      },
      h = this.pattern.length
    if (h > 32) {
      let f = 0
      const d = h % 32,
        m = h - d
      for (; f < m; ) (a(this.pattern.substr(f, 32), f), (f += 32))
      if (d) {
        const p = h - 32
        a(this.pattern.substr(p), p)
      }
    } else a(this.pattern, 0)
  }
  searchIn(e) {
    const {
      isCaseSensitive: t,
      ignoreDiacritics: n,
      includeMatches: s,
    } = this.options
    if (
      ((e = t ? e : e.toLowerCase()), (e = n ? q(e) : e), this.pattern === e)
    ) {
      if (e.length < this.options.minMatchCharLength)
        return { isMatch: !1, score: 1 }
      const m = { isMatch: !0, score: 0 }
      return (s && (m.indices = [[0, e.length - 1]]), m)
    }
    const {
        location: r,
        distance: i,
        threshold: o,
        findAllMatches: u,
        minMatchCharLength: c,
        ignoreLocation: l,
      } = this.options,
      a = []
    let h = 0,
      f = !1
    this.chunks.forEach(({ pattern: m, alphabet: p, startIndex: v }) => {
      const {
        isMatch: g,
        score: y,
        indices: w,
      } = Pn(e, m, p, {
        location: r + v,
        distance: i,
        threshold: o,
        findAllMatches: u,
        minMatchCharLength: c,
        includeMatches: s,
        ignoreLocation: l,
      })
      ;(g && (f = !0), (h += y), g && w && a.push(...w))
    })
    const d = { isMatch: f, score: f ? h / this.chunks.length : 1 }
    return (f && s && (d.indices = Le(a)), d)
  }
}
const Wn = new Set(['fuzzy', 'include'])
function Hn(e) {
  return e.startsWith('inverse')
}
const Ee = [
    {
      type: 'exact',
      multiRegex: /^="(.*)"$/,
      singleRegex: /^=(.*)$/,
      create: (e) => ({
        type: 'exact',
        search(t) {
          const n = t === e
          return { isMatch: n, score: n ? 0 : 1, indices: [0, e.length - 1] }
        },
      }),
    },
    {
      type: 'include',
      multiRegex: /^'"(.*)"$/,
      singleRegex: /^'(.*)$/,
      create: (e) => ({
        type: 'include',
        search(t) {
          let n = 0,
            s
          const r = [],
            i = e.length
          for (; (s = t.indexOf(e, n)) > -1; ) ((n = s + i), r.push([s, n - 1]))
          const o = !!r.length
          return { isMatch: o, score: o ? 0 : 1, indices: r }
        },
      }),
    },
    {
      type: 'prefix-exact',
      multiRegex: /^\^"(.*)"$/,
      singleRegex: /^\^(.*)$/,
      create: (e) => ({
        type: 'prefix-exact',
        search(t) {
          const n = t.startsWith(e)
          return { isMatch: n, score: n ? 0 : 1, indices: [0, e.length - 1] }
        },
      }),
    },
    {
      type: 'inverse-prefix-exact',
      multiRegex: /^!\^"(.*)"$/,
      singleRegex: /^!\^(.*)$/,
      create: (e) => ({
        type: 'inverse-prefix-exact',
        search(t) {
          const n = !t.startsWith(e)
          return { isMatch: n, score: n ? 0 : 1, indices: [0, t.length - 1] }
        },
      }),
    },
    {
      type: 'inverse-suffix-exact',
      multiRegex: /^!"(.*)"\$$/,
      singleRegex: /^!(.*)\$$/,
      create: (e) => ({
        type: 'inverse-suffix-exact',
        search(t) {
          const n = !t.endsWith(e)
          return { isMatch: n, score: n ? 0 : 1, indices: [0, t.length - 1] }
        },
      }),
    },
    {
      type: 'suffix-exact',
      multiRegex: /^"(.*)"\$$/,
      singleRegex: /^(.*)\$$/,
      create: (e) => ({
        type: 'suffix-exact',
        search(t) {
          const n = t.endsWith(e)
          return {
            isMatch: n,
            score: n ? 0 : 1,
            indices: [t.length - e.length, t.length - 1],
          }
        },
      }),
    },
    {
      type: 'inverse-exact',
      multiRegex: /^!"(.*)"$/,
      singleRegex: /^!(.*)$/,
      create: (e) => ({
        type: 'inverse-exact',
        search(t) {
          const n = t.indexOf(e) === -1
          return { isMatch: n, score: n ? 0 : 1, indices: [0, t.length - 1] }
        },
      }),
    },
    {
      type: 'fuzzy',
      multiRegex: /^"(.*)"$/,
      singleRegex: /^(.*)$/,
      create: (e, t = {}) => {
        const n = new xe(e, {
          location: t.location ?? A.location,
          threshold: t.threshold ?? A.threshold,
          distance: t.distance ?? A.distance,
          includeMatches: t.includeMatches ?? A.includeMatches,
          findAllMatches: t.findAllMatches ?? A.findAllMatches,
          minMatchCharLength: t.minMatchCharLength ?? A.minMatchCharLength,
          isCaseSensitive: t.isCaseSensitive ?? A.isCaseSensitive,
          ignoreDiacritics: t.ignoreDiacritics ?? A.ignoreDiacritics,
          ignoreLocation: t.ignoreLocation ?? A.ignoreLocation,
        })
        return {
          type: 'fuzzy',
          search(s) {
            return n.searchIn(s)
          },
        }
      },
    },
  ],
  Ue = Ee.length,
  Kn = '\0',
  Vn = '|'
function Un(e) {
  const t = [],
    n = e.length
  let s = 0
  for (; s < n; ) {
    for (; s < n && e[s] === ' '; ) s++
    if (s >= n) break
    let r = s
    for (; r < n && e[r] !== ' ' && e[r] !== '"'; ) r++
    if (r < n && e[r] === '"') {
      for (r++; r < n; ) {
        if (e[r] === '"') {
          const i = r + 1
          if (i >= n || e[i] === ' ') {
            r++
            break
          }
          if (e[i] === '$' && (i + 1 >= n || e[i + 1] === ' ')) {
            r += 2
            break
          }
        }
        r++
      }
      ;(t.push(e.substring(s, r)), (s = r))
    } else {
      for (; r < n && e[r] !== ' '; ) r++
      ;(t.push(e.substring(s, r)), (s = r))
    }
  }
  return t
}
function Ye(e, t) {
  const n = e.match(t)
  return n ? n[1] : null
}
function Yn(e, t = {}) {
  return e
    .replace(/\\\|/g, Kn)
    .split(Vn)
    .map((n) => {
      const s = Un(n.replace(/\u0000/g, '|').trim()).filter(
          (i) => i && !!i.trim()
        ),
        r = []
      for (let i = 0, o = s.length; i < o; i += 1) {
        const u = s[i]
        let c = !1,
          l = -1
        for (; !c && ++l < Ue; ) {
          const a = Ee[l],
            h = Ye(u, a.multiRegex)
          h && (r.push(a.create(h, t)), (c = !0))
        }
        if (!c)
          for (l = -1; ++l < Ue; ) {
            const a = Ee[l],
              h = Ye(u, a.singleRegex)
            if (h) {
              r.push(a.create(h, t))
              break
            }
          }
      }
      return r
    })
}
var Gn = class {
  constructor(
    e,
    {
      isCaseSensitive: t = A.isCaseSensitive,
      ignoreDiacritics: n = A.ignoreDiacritics,
      includeMatches: s = A.includeMatches,
      minMatchCharLength: r = A.minMatchCharLength,
      ignoreLocation: i = A.ignoreLocation,
      findAllMatches: o = A.findAllMatches,
      location: u = A.location,
      threshold: c = A.threshold,
      distance: l = A.distance,
    } = {}
  ) {
    ;((this.query = null),
      (this.options = {
        isCaseSensitive: t,
        ignoreDiacritics: n,
        includeMatches: s,
        minMatchCharLength: r,
        findAllMatches: o,
        ignoreLocation: i,
        location: u,
        threshold: c,
        distance: l,
      }),
      (e = t ? e : e.toLowerCase()),
      (e = n ? q(e) : e),
      (this.pattern = e),
      (this.query = Yn(this.pattern, this.options)))
  }
  static condition(e, t) {
    return t.useExtendedSearch
  }
  searchIn(e) {
    const t = this.query
    if (!t) return { isMatch: !1, score: 1 }
    const {
      includeMatches: n,
      isCaseSensitive: s,
      ignoreDiacritics: r,
    } = this.options
    ;((e = s ? e : e.toLowerCase()), (e = r ? q(e) : e))
    let i = 0
    const o = []
    let u = 0,
      c = !1
    for (let l = 0, a = t.length; l < a; l += 1) {
      const h = t[l]
      ;((o.length = 0), (i = 0), (c = !1))
      for (let f = 0, d = h.length; f < d; f += 1) {
        const m = h[f],
          { isMatch: p, indices: v, score: g } = m.search(e)
        if (p)
          ((i += 1),
            (u += g),
            Hn(m.type) && (c = !0),
            n && (Wn.has(m.type) ? o.push(...v) : o.push(v)))
        else {
          ;((u = 0), (i = 0), (o.length = 0), (c = !1))
          break
        }
      }
      if (i) {
        const f = { isMatch: !0, score: u / i }
        return (c && (f.hasInverse = !0), n && (f.indices = Le(o)), f)
      }
    }
    return { isMatch: !1, score: 1 }
  }
}
const Se = []
function Ne(...e) {
  Se.push(...e)
}
function ae(e, t) {
  for (let n = 0, s = Se.length; n < s; n += 1) {
    const r = Se[n]
    if (r.condition(e, t)) return new r(e, t)
  }
  return new xe(e, t)
}
const le = { AND: '$and', OR: '$or' },
  be = { PATH: '$path', PATTERN: '$val' },
  Me = (e) => !!(e[le.AND] || e[le.OR]),
  Jn = (e) => !!e[be.PATH],
  Xn = (e) => !U(e) && ct(e) && !Me(e),
  Ge = (e) => ({ [le.AND]: Object.keys(e).map((t) => ({ [t]: e[t] })) })
function dt(e, t, { auto: n = !0 } = {}) {
  const s = (r) => {
    if (N(r)) {
      const c = { keyId: null, pattern: r }
      return (n && (c.searcher = ae(r, t)), c)
    }
    const i = Object.keys(r),
      o = Jn(r)
    if (!o && i.length > 1 && !Me(r)) return s(Ge(r))
    if (Xn(r)) {
      const c = o ? r[be.PATH] : i[0],
        l = o ? r[be.PATTERN] : r[c]
      if (!N(l)) throw new Error(bn(c))
      const a = { keyId: oe(c), pattern: l }
      return (n && (a.searcher = ae(l, t)), a)
    }
    const u = { children: [], operator: i[0] }
    return (
      i.forEach((c) => {
        const l = r[c]
        U(l) &&
          l.forEach((a) => {
            u.children.push(s(a))
          })
      }),
      u
    )
  }
  return (Me(e) || (e = Ge(e)), s(e))
}
function Fe(e, { ignoreFieldNorm: t = A.ignoreFieldNorm }) {
  let n = 1
  return (
    e.forEach(({ key: s, norm: r, score: i }) => {
      const o = s ? s.weight : null
      n *= Math.pow(i === 0 && o ? Number.EPSILON : i, (o || 1) * (t ? 1 : r))
    }),
    n
  )
}
function Qn(e, { ignoreFieldNorm: t = A.ignoreFieldNorm }) {
  e.forEach((n) => {
    n.score = Fe(n.matches, { ignoreFieldNorm: t })
  })
}
var Zn = class {
  constructor(e, t) {
    ;((this.limit = e), (this.heap = []), (this.comparator = t))
  }
  get size() {
    return this.heap.length
  }
  insert(e) {
    this.size < this.limit
      ? (this.heap.push(e), this._bubbleUp(this.size - 1))
      : this.comparator(e, this.heap[0]) < 0 &&
        ((this.heap[0] = e), this._sinkDown(0))
  }
  extractSorted() {
    return this.heap.sort(this.comparator)
  }
  _bubbleUp(e) {
    const t = this.heap
    for (; e > 0; ) {
      const n = (e - 1) >> 1
      if (this.comparator(t[e], t[n]) <= 0) break
      const s = t[e]
      ;((t[e] = t[n]), (t[n] = s), (e = n))
    }
  }
  _sinkDown(e) {
    const t = this.heap,
      n = t.length
    let s = e
    do {
      e = s
      const r = 2 * e + 1,
        i = 2 * e + 2
      if (
        (r < n && this.comparator(t[r], t[s]) > 0 && (s = r),
        i < n && this.comparator(t[i], t[s]) > 0 && (s = i),
        s !== e)
      ) {
        const o = t[e]
        ;((t[e] = t[s]), (t[s] = o))
      }
    } while (s !== e)
  }
}
function qn(e) {
  const t = []
  return (
    e.matches.forEach((n) => {
      if (!z(n.indices) || !n.indices.length) return
      const s = { indices: n.indices, value: n.value }
      ;(n.key && (s.key = n.key.id),
        n.idx > -1 && (s.refIndex = n.idx),
        t.push(s))
    }),
    t
  )
}
function es(
  e,
  t,
  {
    includeMatches: n = A.includeMatches,
    includeScore: s = A.includeScore,
  } = {}
) {
  return e.map((r) => {
    const { idx: i } = r,
      o = { item: t[i], refIndex: i }
    return (n && (o.matches = qn(r)), s && (o.score = r.score), o)
  })
}
const ts = /[\p{L}\p{M}\p{N}_]+/gu,
  Je = new WeakSet()
function ns(e) {
  Je.has(e) ||
    (Je.add(e),
    console.warn(
      `[Fuse] tokenize regex ${e} lacks the global flag; only the first match per text will be returned. Add the 'g' flag.`
    ))
}
function ss(e) {
  if (typeof e == 'function') {
    let t = !1
    return (n) => {
      const s = e(n)
      if (
        !t &&
        ((t = !0), !Array.isArray(s) || s.some((r) => typeof r != 'string'))
      )
        throw new Error(
          `[Fuse] tokenize function must return string[]; received ${Array.isArray(s) ? 'array containing non-strings' : typeof s}.`
        )
      return s
    }
  }
  return e instanceof RegExp
    ? (e.global || ns(e), (t) => t.match(e) || [])
    : (t) => t.match(ts) || []
}
function _e({
  isCaseSensitive: e = !1,
  ignoreDiacritics: t = !1,
  tokenize: n,
} = {}) {
  const s = ss(n)
  return {
    tokenize(r) {
      return (e || (r = r.toLowerCase()), t && (r = q(r)), s(r))
    },
  }
}
var rs = class {
  static condition(e, t) {
    return t.useTokenSearch
  }
  constructor(e, t) {
    ;((this.options = t),
      (this.analyzer = _e({
        isCaseSensitive: t.isCaseSensitive,
        ignoreDiacritics: t.ignoreDiacritics,
        tokenize: t.tokenize,
      })))
    const n = this.analyzer.tokenize(e),
      { df: s, fieldCount: r } = t._invertedIndex
    ;((this.termSearchers = []), (this.idfWeights = []))
    for (const i of n) {
      this.termSearchers.push(
        new xe(i, {
          location: t.location,
          threshold: t.threshold,
          distance: t.distance,
          includeMatches: t.includeMatches,
          findAllMatches: t.findAllMatches,
          minMatchCharLength: t.minMatchCharLength,
          isCaseSensitive: t.isCaseSensitive,
          ignoreDiacritics: t.ignoreDiacritics,
          ignoreLocation: !0,
        })
      )
      const o = s.get(i) || 0,
        u = Math.log(1 + (r - o + 0.5) / (o + 0.5))
      this.idfWeights.push(u)
    }
    ;((this.combineAll = t.tokenMatch === 'all'),
      (this.numTerms = this.termSearchers.length),
      (this.useMask = this.numTerms <= 31))
  }
  searchIn(e) {
    if (!this.termSearchers.length) return { isMatch: !1, score: 1 }
    const t = []
    let n = 0,
      s = 0,
      r = 0,
      i = 0
    const o = this.combineAll && !this.useMask ? new Set() : null
    for (let l = 0; l < this.termSearchers.length; l++) {
      const a = this.termSearchers[l].searchIn(e),
        h = this.idfWeights[l]
      ;((s += h),
        a.isMatch &&
          (r++,
          (n += h * (1 - a.score)),
          a.indices && t.push(...a.indices),
          this.combineAll && (this.useMask ? (i |= 1 << l) : o.add(l))))
    }
    if (r === 0) return { isMatch: !1, score: 1 }
    const u = s > 0 ? 1 - n / s : 0,
      c = { isMatch: !0, score: Math.max(0.001, u) }
    return (
      this.options.includeMatches && t.length && (c.indices = Le(t)),
      this.combineAll &&
        (this.useMask ? (c.matchedMask = i) : (c.matchedTerms = o),
        (c.termCount = this.numTerms)),
      c
    )
  }
}
function pe(e, t, n, s) {
  const r = s.tokenize(t)
  if (!r.length) return
  ;(e.fieldCount++, e.docFieldCount.set(n, (e.docFieldCount.get(n) || 0) + 1))
  const i = new Set(r)
  let o = e.docTermFieldHits.get(n)
  o || ((o = new Map()), e.docTermFieldHits.set(n, o))
  for (const u of i)
    (o.set(u, (o.get(u) || 0) + 1), e.df.set(u, (e.df.get(u) || 0) + 1))
}
function mt(e, t, n, s) {
  const { i: r, v: i, $: o } = t
  if (i !== void 0) {
    pe(e, i, r, s)
    return
  }
  if (o)
    for (let u = 0; u < n; u++) {
      const c = o[u]
      if (c)
        if (Array.isArray(c)) for (const l of c) pe(e, l.v, r, s)
        else pe(e, c.v, r, s)
    }
}
function is(e, t, n) {
  const s = {
    fieldCount: 0,
    df: new Map(),
    docFieldCount: new Map(),
    docTermFieldHits: new Map(),
  }
  for (const r of e) mt(s, r, t, n)
  return s
}
function os(e, t, n, s) {
  mt(e, t, n, s)
}
function us(e, t) {
  const n = e.docFieldCount.get(t)
  if (n === void 0) return
  ;((e.fieldCount -= n), e.docFieldCount.delete(t))
  const s = e.docTermFieldHits.get(t)
  if (s) {
    for (const [r, i] of s) {
      const o = (e.df.get(r) || 0) - i
      o <= 0 ? e.df.delete(r) : e.df.set(r, o)
    }
    e.docTermFieldHits.delete(t)
  }
}
function Xe(e, t) {
  if (t.length === 0) return
  const n = Array.from(new Set(t)).sort((u, c) => u - c)
  for (const u of n) us(e, u)
  const s = (u) => {
      let c = 0,
        l = n.length
      for (; c < l; ) {
        const a = (c + l) >>> 1
        n[a] < u ? (c = a + 1) : (l = a)
      }
      return u - c
    },
    r = n[0],
    i = new Map()
  for (const [u, c] of e.docFieldCount) i.set(u > r ? s(u) : u, c)
  e.docFieldCount = i
  const o = new Map()
  for (const [u, c] of e.docTermFieldHits) o.set(u > r ? s(u) : u, c)
  e.docTermFieldHits = o
}
var Y = class {
  constructor(e, t, n) {
    ;((this.options = { ...A, ...t }),
      this.options.useExtendedSearch,
      this.options.useTokenSearch,
      (this._keyStore = new Tn(this.options.keys)),
      (this._docs = e),
      (this._myIndex = null),
      (this._invertedIndex = null),
      this.setCollection(e, n),
      (this._lastQuery = null),
      (this._lastSearcher = null))
  }
  _getSearcher(e) {
    if (this._lastQuery === e) return this._lastSearcher
    const t = ae(
      e,
      this._invertedIndex
        ? { ...this.options, _invertedIndex: this._invertedIndex }
        : this.options
    )
    return ((this._lastQuery = e), (this._lastSearcher = t), t)
  }
  setCollection(e, t) {
    if (((this._docs = e), t && !(t instanceof Re))) throw new Error(Sn)
    if (
      ((this._myIndex =
        t ||
        ft(this.options.keys, this._docs, {
          getFn: this.options.getFn,
          fieldNormWeight: this.options.fieldNormWeight,
        })),
      this.options.useTokenSearch)
    ) {
      const n = _e({
        isCaseSensitive: this.options.isCaseSensitive,
        ignoreDiacritics: this.options.ignoreDiacritics,
        tokenize: this.options.tokenize,
      })
      this._invertedIndex = is(
        this._myIndex.records,
        this._myIndex.keys.length,
        n
      )
    }
    this._invalidateSearcherCache()
  }
  add(e) {
    if (!z(e)) return
    this._docs.push(e)
    const t = this._myIndex.add(e, this._docs.length - 1)
    if (this._invertedIndex && t) {
      const n = _e({
        isCaseSensitive: this.options.isCaseSensitive,
        ignoreDiacritics: this.options.ignoreDiacritics,
        tokenize: this.options.tokenize,
      })
      os(this._invertedIndex, t, this._myIndex.keys.length, n)
    }
    this._invalidateSearcherCache()
  }
  remove(e = () => !1) {
    const t = [],
      n = []
    for (let s = 0, r = this._docs.length; s < r; s += 1)
      e(this._docs[s], s) && (t.push(this._docs[s]), n.push(s))
    if (n.length) {
      this._invertedIndex && Xe(this._invertedIndex, n)
      const s = new Set(n)
      ;((this._docs = this._docs.filter((r, i) => !s.has(i))),
        this._myIndex.removeAll(n),
        this._invalidateSearcherCache())
    }
    return t
  }
  removeAt(e) {
    if (!Number.isInteger(e) || e < 0 || e >= this._docs.length)
      throw new Error(Ce)
    this._invertedIndex && Xe(this._invertedIndex, [e])
    const t = this._docs.splice(e, 1)[0]
    return (this._myIndex.removeAt(e), this._invalidateSearcherCache(), t)
  }
  _invalidateSearcherCache() {
    ;((this._lastQuery = null), (this._lastSearcher = null))
  }
  getIndex() {
    return this._myIndex
  }
  _normalizedKeys() {
    return this._myIndex.keys.map((e) => this._keyStore.get(e.id) || e)
  }
  search(e, t) {
    const { limit: n = -1 } = t || {},
      {
        includeMatches: s,
        includeScore: r,
        shouldSort: i,
        sortFn: o,
        ignoreFieldNorm: u,
      } = this.options
    if (N(e) && !e.trim()) {
      let f = this._docs.map((d, m) => ({ item: d, refIndex: m }))
      return (ie(n) && n > -1 && (f = f.slice(0, n)), f)
    }
    const c = i && ie(n) && n > 0 && N(e),
      l = o,
      a = (f, d) => l(f, d) || f.idx - d.idx
    let h
    if (c) {
      const f = new Zn(n, a)
      ;(N(this._docs[0])
        ? this._searchStringList(e, { heap: f, ignoreFieldNorm: u })
        : this._searchObjectList(e, { heap: f, ignoreFieldNorm: u }),
        (h = f.extractSorted()))
    } else
      ((h = N(e)
        ? N(this._docs[0])
          ? this._searchStringList(e)
          : this._searchObjectList(e)
        : this._searchLogical(e)),
        Qn(h, { ignoreFieldNorm: u }),
        i && h.sort(N(e) ? a : l),
        ie(n) && n > -1 && (h = h.slice(0, n)))
    return es(h, this._docs, { includeMatches: s, includeScore: r })
  }
  _searchStringList(e, { heap: t, ignoreFieldNorm: n } = {}) {
    const s = this._getSearcher(e),
      r = this.options.useTokenSearch && this.options.tokenMatch === 'all',
      { records: i } = this._myIndex,
      o = t ? null : []
    return (
      i.forEach(({ v: u, i: c, n: l }) => {
        if (!z(u)) return
        const a = s.searchIn(u)
        if (a.isMatch) {
          const h = { score: a.score, value: u, norm: l, indices: a.indices }
          r &&
            ((h.matchedMask = a.matchedMask),
            (h.matchedTerms = a.matchedTerms),
            (h.termCount = a.termCount))
          const f = [h]
          if (!r || this._coversAllTokens(f)) {
            const d = { item: u, idx: c, matches: f }
            t
              ? ((d.score = Fe(d.matches, { ignoreFieldNorm: n })), t.insert(d))
              : o.push(d)
          }
        }
      }),
      o
    )
  }
  _searchLogical(e) {
    const t = dt(e, this.options),
      n = this._normalizedKeys(),
      s = (u, c, l) => {
        if (!('children' in u)) {
          const { keyId: d, searcher: m } = u
          let p
          return (
            d === null
              ? ((p = []),
                n.forEach((v, g) => {
                  p.push(
                    ...this._findMatches({ key: v, value: c[g], searcher: m })
                  )
                }))
              : (p = this._findMatches({
                  key: this._keyStore.get(d),
                  value: this._myIndex.getValueForItemAtKeyId(c, d),
                  searcher: m,
                })),
            p && p.length ? [{ idx: l, item: c, matches: p }] : []
          )
        }
        const { children: a, operator: h } = u,
          f = []
        for (let d = 0, m = a.length; d < m; d += 1) {
          const p = a[d],
            v = s(p, c, l)
          if (v.length) f.push(...v)
          else if (h === le.AND) return []
        }
        return f
      },
      r = this._myIndex.records,
      i = new Map(),
      o = []
    return (
      r.forEach(({ $: u, i: c }) => {
        if (z(u)) {
          const l = s(t, u, c)
          l.length &&
            (i.has(c) ||
              (i.set(c, { idx: c, item: u, matches: [] }), o.push(i.get(c))),
            l.forEach(({ matches: a }) => {
              i.get(c).matches.push(...a)
            }))
        }
      }),
      o
    )
  }
  _searchObjectList(e, { heap: t, ignoreFieldNorm: n } = {}) {
    const s = this._getSearcher(e),
      r = this.options.useTokenSearch && this.options.tokenMatch === 'all',
      { records: i } = this._myIndex,
      o = this._normalizedKeys(),
      u = t ? null : []
    return (
      i.forEach(({ $: c, i: l }) => {
        if (!z(c)) return
        const a = []
        let h = !1,
          f = !1
        if (
          (o.forEach((d, m) => {
            const p = this._findMatches({ key: d, value: c[m], searcher: s })
            p.length ? (a.push(...p), p[0].hasInverse && (f = !0)) : (h = !0)
          }),
          !(f && h) && a.length && (!r || this._coversAllTokens(a)))
        ) {
          const d = { idx: l, item: c, matches: a }
          t
            ? ((d.score = Fe(d.matches, { ignoreFieldNorm: n })), t.insert(d))
            : u.push(d)
        }
      }),
      u
    )
  }
  _findMatches({ key: e, value: t, searcher: n }) {
    if (!z(t)) return []
    const s = []
    if (U(t))
      t.forEach(({ v: r, i, n: o }) => {
        if (!z(r)) return
        const u = n.searchIn(r)
        if (u.isMatch) {
          const c = {
            score: u.score,
            key: e,
            value: r,
            idx: i,
            norm: o,
            indices: u.indices,
            hasInverse: u.hasInverse,
          }
          ;(u.termCount !== void 0 &&
            ((c.matchedMask = u.matchedMask),
            (c.matchedTerms = u.matchedTerms),
            (c.termCount = u.termCount)),
            s.push(c))
        }
      })
    else {
      const { v: r, n: i } = t,
        o = n.searchIn(r)
      if (o.isMatch) {
        const u = {
          score: o.score,
          key: e,
          value: r,
          norm: i,
          indices: o.indices,
          hasInverse: o.hasInverse,
        }
        ;(o.termCount !== void 0 &&
          ((u.matchedMask = o.matchedMask),
          (u.matchedTerms = o.matchedTerms),
          (u.termCount = o.termCount)),
          s.push(u))
      }
    }
    return s
  }
  _coversAllTokens(e) {
    const t = e.length ? e[0].termCount : void 0
    if (t === void 0) return !0
    if (t <= 31) {
      let s = 0
      for (let r = 0; r < e.length; r++) s |= e[r].matchedMask || 0
      return s === 2 ** t - 1
    }
    const n = new Set()
    for (let s = 0; s < e.length; s++) {
      const r = e[s].matchedTerms
      if (r) for (const i of r) n.add(i)
    }
    return n.size === t
  }
}
Y.version = '7.5.0'
Y.createIndex = ft
Y.parseIndex = Nn
Y.config = A
Y.match = function (e, t, n) {
  if (n && n.useTokenSearch) throw new Error(Dn)
  return ae(e, { ...A, ...n }).searchIn(t)
}
Y.parseQuery = dt
Ne(Gn)
Ne(rs)
Y.use = function (...e) {
  e.forEach((t) => Ne(t))
}
var cs = Y
function $s(e, t, n) {
  const s = () => {
      var i, o
      return new cs(
        (i = S(t)) !== null && i !== void 0 ? i : [],
        (o = S(n)) === null || o === void 0 ? void 0 : o.fuseOptions
      )
    },
    r = D(s())
  return (
    x(
      () => {
        var i
        return (i = S(n)) === null || i === void 0 ? void 0 : i.fuseOptions
      },
      () => {
        r.value = s()
      },
      { deep: !0 }
    ),
    x(
      () => S(t),
      (i) => {
        ;(r.value.setCollection(i), wt(r))
      },
      { deep: !0 }
    ),
    {
      fuse: r,
      results: R(() => {
        const i = S(n)
        if (i != null && i.matchAllWhenSearchEmpty && !S(e))
          return S(t).map((u, c) => ({ item: u, refIndex: c }))
        const o = i == null ? void 0 : i.resultLimit
        return r.value.search(S(e), o ? { limit: o } : void 0)
      }),
    }
  )
}
export {
  nn as A,
  Bs as B,
  Rs as C,
  Ot as D,
  ks as E,
  Ts as F,
  _s as G,
  An as H,
  gs as I,
  $s as J,
  ys as K,
  xs as L,
  Ds as M,
  Ls as N,
  fs as O,
  Ns as P,
  hs as a,
  K as b,
  ds as c,
  V as d,
  Pe as e,
  P as f,
  Is as g,
  ls as h,
  J as i,
  Kt as j,
  Os as k,
  ms as l,
  Nt as m,
  on as n,
  Ss as o,
  Cs as p,
  Ms as q,
  ps as r,
  As as s,
  ws as t,
  L as u,
  zt as v,
  bs as w,
  Fs as x,
  vs as y,
  Es as z,
}
