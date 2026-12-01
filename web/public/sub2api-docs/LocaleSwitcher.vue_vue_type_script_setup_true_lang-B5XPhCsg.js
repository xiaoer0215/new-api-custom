import { d as f, s as U } from './adapter.js'
import { u as z } from './vendor-i18n-BwfSm6wq.js'
import { e as L, _ as y, b as C } from './vendor-misc-D9uhRcKV.js'
import {
  d as k,
  J as B,
  L as o,
  c as l,
  r as p,
  l as v,
  a8 as c,
  a7 as i,
  ah as S,
  K as $,
} from './vendor-vue-D_sMkKro.js'
const D = { class: 'text-base leading-none' },
  I = { class: 'hidden sm:inline' },
  N = { class: 'text-base leading-none' },
  j = k({
    __name: 'LocaleSwitcher',
    setup(V) {
      const { locale: r } = z(),
        t = p(!1),
        s = p(!1),
        u = l(() => r.value),
        n = l(() => f.find((e) => e.code === r.value)),
        h = l(() =>
          f.map((e) => ({
            label: e.name,
            flag: e.flag,
            type: 'checkbox',
            checked: e.code === u.value,
            disabled: s.value,
            onSelect: () => g(e.code),
          }))
        )
      async function g(e) {
        if (s.value || e === u.value) {
          t.value = !1
          return
        }
        s.value = !0
        try {
          ;(await U(e), (t.value = !1))
        } finally {
          s.value = !1
        }
      }
      return (e, d) => {
        const x = y,
          b = C,
          w = L
        return (
          $(),
          B(
            w,
            {
              open: t.value,
              'onUpdate:open': d[0] || (d[0] = (a) => (t.value = a)),
              items: h.value,
              content: { align: 'end' },
              ui: { content: 'w-36' },
            },
            {
              'item-leading': o(({ item: a }) => [c('span', N, i(a.flag), 1)]),
              default: o(() => {
                var a
                return [
                  v(
                    b,
                    {
                      color: 'neutral',
                      variant: 'ghost',
                      disabled: s.value,
                      title: (a = n.value) == null ? void 0 : a.name,
                      class:
                        'gap-1.5 px-2 font-medium text-muted hover:text-highlighted',
                    },
                    {
                      default: o(() => {
                        var m, _
                        return [
                          c(
                            'span',
                            D,
                            i((m = n.value) == null ? void 0 : m.flag),
                            1
                          ),
                          c(
                            'span',
                            I,
                            i(
                              (_ = n.value) == null
                                ? void 0
                                : _.code.toUpperCase()
                            ),
                            1
                          ),
                          v(
                            x,
                            {
                              name: 'i-lucide-chevron-down',
                              class: S([
                                'size-3.5 text-dimmed transition-transform duration-200',
                                { 'rotate-180': t.value },
                              ]),
                            },
                            null,
                            8,
                            ['class']
                          ),
                        ]
                      }),
                      _: 1,
                    },
                    8,
                    ['disabled', 'title']
                  ),
                ]
              }),
              _: 1,
            },
            8,
            ['open', 'items']
          )
        )
      }
    },
  })
export { j as _ }
