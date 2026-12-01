import {
  A as Qe,
  _ as et,
  u as wt,
  c as St,
  a0 as $t,
  a1 as Ct,
  a3 as zt,
} from './adapter.js'
import {
  _ as ke,
  b as gt,
  r as kt,
  c as ft,
  d as vt,
  e as _t,
  f as yt,
} from './agentSetupGuides-DSdXRL6A.js'
import { c as He, a as At, e as Tt } from './collapseMotion-QWfTg-P1.js'
import { _ as u } from './Icon.vue_vue_type_script_setup_true_lang-6ee_kP64.js'
import { _ as ht } from './LocaleSwitcher.vue_vue_type_script_setup_true_lang-B5XPhCsg.js'
import { u as tt } from './vendor-i18n-BwfSm6wq.js'
import {
  d as Ve,
  w as W,
  o as We,
  aa as Ye,
  Y as d,
  J as E,
  c as v,
  F as y,
  a8 as e,
  M as f,
  l as i,
  L as w,
  at as Ze,
  a7 as t,
  y as s,
  r as L,
  ah as S,
  a6 as O,
  Z as z,
  Q as Ie,
  ar as Je,
  U as pt,
  ay as Xe,
  S as _e,
  K as n,
  O as qe,
  ak as xt,
  n as ie,
  R as bt,
  as as mt,
} from './vendor-vue-D_sMkKro.js'
import './vendor-misc-D9uhRcKV.js'
import './vendor-ui-C20n6Yqe.js'
import './PlatformIcon.vue_vue_type_style_index_0_lang-OWsJSDtF.js'
import './ccswitchImport-Dt8Grvdn.js'
const jt = '/sub2api-docs/ccswitch-apps-Bq0Djc6J.webp',
  Lt = '/sub2api-docs/site-create-key-CTYDU1ie.webp',
  qt = '/sub2api-docs/site-key-receipt-AIbYp-2X.webp',
  It = '/sub2api-docs/site-import-ccs-BzzsxGDY.webp',
  Et = '/sub2api-docs/site-usage-records-Dcw2BuId.webp',
  Rt = { class: 'agent-setup min-w-0', 'data-testid': 'agent-setup-guide' },
  Kt = { class: 'mb-7' },
  Mt = {
    class: 'mb-10 border-b border-slate-200 pb-10 dark:border-dark-700',
    'data-testid': 'agent-detail-header',
  },
  Pt = { class: 'flex flex-wrap items-start gap-5' },
  Ut = {
    class:
      'flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 dark:border-dark-700 dark:bg-dark-900',
  },
  Dt = { class: 'min-w-0 flex-1' },
  Bt = {
    class:
      'text-balance text-[34px] font-semibold leading-[1.14] tracking-[-0.03em] text-slate-950 dark:text-slate-50 sm:text-[42px]',
  },
  Ot = {
    class:
      'mt-4 max-w-2xl text-[17px] leading-[1.68] text-slate-600 dark:text-slate-300',
  },
  Ft = { class: 'mt-7 flex flex-wrap items-center gap-3' },
  Nt = ['href'],
  Gt = ['href'],
  Ht = {
    class:
      'mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-[14px] text-slate-500 dark:text-slate-400',
  },
  Vt = { class: 'font-mono text-xs text-slate-400 dark:text-slate-500' },
  Wt = ['aria-label'],
  Yt = {
    class:
      'min-w-0 rounded-2xl border border-slate-200/90 bg-white p-4.5 dark:border-dark-700 dark:bg-dark-950/80',
  },
  Zt = {
    class: 'block text-xs font-medium text-slate-400 dark:text-slate-500',
  },
  Jt = {
    class:
      'mt-2 text-[15px] font-semibold leading-6 text-slate-900 dark:text-slate-100',
  },
  Xt = {
    class:
      'min-w-0 rounded-2xl border border-slate-200/90 bg-white p-4.5 dark:border-dark-700 dark:bg-dark-950/80',
  },
  Qt = {
    class: 'block text-xs font-medium text-slate-400 dark:text-slate-500',
  },
  ea = {
    class:
      'mt-2 font-mono text-[15px] font-semibold leading-6 text-slate-900 dark:text-slate-100',
  },
  ta = {
    class:
      'min-w-0 rounded-2xl border border-slate-200/90 bg-white p-4.5 dark:border-dark-700 dark:bg-dark-950/80',
  },
  aa = { class: 'flex items-center justify-between gap-2' },
  sa = { class: 'text-xs font-medium text-slate-400 dark:text-slate-500' },
  la = {
    class:
      'mt-2 block truncate font-mono text-[14px] font-semibold text-slate-900 dark:text-slate-100',
  },
  oa = { class: 'mt-1.5 text-xs leading-5 text-slate-500 dark:text-slate-400' },
  ra = { id: 'quick-start', class: 'mb-16 scroll-mt-36' },
  na = { class: 'mb-7 flex flex-wrap items-center justify-between gap-4' },
  da = {
    class:
      'text-[24px] font-semibold leading-[1.2] tracking-[-0.025em] text-slate-950 dark:text-slate-50 sm:text-[28px]',
  },
  ia = ['aria-label'],
  ca = ['aria-selected'],
  ua = ['aria-selected'],
  pa = { key: 0, 'data-testid': 'agent-ccswitch-panel', class: 'space-y-6' },
  xa = {
    class: 'space-y-10 border-l border-slate-200 pl-7 dark:border-dark-700',
  },
  ba = { class: 'relative' },
  ma = {
    class:
      'text-[19px] font-semibold tracking-[-0.015em] text-slate-950 dark:text-slate-50',
  },
  ha = {
    class:
      'mt-2 max-w-2xl text-[15px] leading-7 text-slate-600 dark:text-slate-300',
  },
  ga = { class: 'mt-4 max-w-2xl' },
  ka = ['src', 'alt'],
  fa = {
    class:
      'absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-full bg-slate-900/80 px-3 py-1 text-xs font-medium text-white backdrop-blur-xs',
  },
  va = { class: 'mt-2.5 text-[14px] text-slate-500 dark:text-slate-400' },
  _a = { class: 'relative' },
  ya = {
    class:
      'text-[19px] font-semibold tracking-[-0.015em] text-slate-950 dark:text-slate-50',
  },
  wa = {
    class:
      'mt-2 max-w-2xl text-[15px] leading-7 text-slate-600 dark:text-slate-300',
  },
  Sa = { class: 'mt-4 flex flex-wrap items-center gap-3' },
  $a = { class: 'mt-4 max-w-2xl' },
  Ca = ['src', 'alt'],
  za = {
    class:
      'absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-full bg-slate-900/75 px-3 py-1 text-xs font-medium text-white backdrop-blur-xs',
  },
  Aa = { class: 'mt-2.5 text-[14px] text-slate-500 dark:text-slate-400' },
  Ta = { class: 'relative' },
  ja = {
    class:
      'text-[19px] font-semibold tracking-[-0.015em] text-slate-950 dark:text-slate-50',
  },
  La = {
    class:
      'mt-2 max-w-2xl text-[15px] leading-7 text-slate-600 dark:text-slate-300',
  },
  qa = { class: 'mt-4 grid max-w-3xl grid-cols-1 gap-4 sm:grid-cols-2' },
  Ia = ['src', 'alt'],
  Ea = {
    class:
      'absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-full bg-slate-900/75 px-2.5 py-1 text-xs font-medium text-white',
  },
  Ra = { class: 'mt-2 text-[13px] text-slate-500 dark:text-slate-400' },
  Ka = ['src', 'alt'],
  Ma = {
    class:
      'absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-full bg-slate-900/75 px-2.5 py-1 text-xs font-medium text-white',
  },
  Pa = { class: 'mt-2 text-[13px] text-slate-500 dark:text-slate-400' },
  Ua = {
    class:
      'agent-details group mt-5 max-w-2xl rounded-2xl border border-slate-200 bg-white dark:border-dark-700 dark:bg-dark-900/50',
  },
  Da = {
    class:
      'flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-3.5 text-[14px] font-medium text-slate-700 dark:text-slate-200',
  },
  Ba = { class: 'border-t border-slate-200 dark:border-dark-700' },
  Oa = { class: 'w-full border-collapse text-left text-[14px]' },
  Fa = {
    class:
      'w-36 bg-slate-50 px-4 py-3 font-medium text-slate-600 dark:bg-dark-900 dark:text-slate-300',
  },
  Na = {
    class: 'px-4 py-3 font-mono text-[13px] text-slate-800 dark:text-slate-100',
  },
  Ga = { class: 'w-16 px-2 py-2.5 text-right' },
  Ha = ['aria-label', 'onClick'],
  Va = { class: 'relative' },
  Wa = {
    class:
      'text-[19px] font-semibold tracking-[-0.015em] text-slate-950 dark:text-slate-50',
  },
  Ya = {
    class:
      'mt-2 max-w-2xl text-[15px] leading-7 text-slate-600 dark:text-slate-300',
  },
  Za = {
    class:
      'mt-4 max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-[#f8f9fb] dark:border-dark-700 dark:bg-dark-900',
  },
  Ja = {
    class:
      'flex items-center justify-between border-b border-slate-200 px-4 py-2.5 dark:border-dark-700',
  },
  Xa = { class: 'font-mono text-xs text-slate-500' },
  Qa = {
    class:
      'overflow-x-auto p-5 font-mono text-[13.5px] leading-7 text-slate-800 dark:text-slate-200',
  },
  es = { class: 'mt-4 flex flex-wrap gap-3' },
  ts = { key: 1, 'data-testid': 'agent-manual-panel', class: 'space-y-7' },
  as = {
    class:
      'flex flex-wrap items-end justify-between gap-5 rounded-2xl border border-slate-200 bg-[#f8f9fb] p-5 dark:border-dark-700 dark:bg-dark-900/70',
  },
  ss = {
    class: 'block text-xs font-medium text-slate-500 dark:text-slate-400',
  },
  ls = ['aria-label'],
  os = ['data-testid', 'aria-pressed', 'onClick'],
  rs = { class: 'min-w-[240px] flex-1' },
  ns = {
    for: 'agent-model-input',
    class: 'block text-xs font-medium text-slate-500 dark:text-slate-400',
  },
  ds = { class: 'mt-2 flex flex-wrap items-center gap-2' },
  is = ['placeholder'],
  cs = ['onClick'],
  us = {
    class: 'space-y-8 border-l border-slate-200 pl-7 dark:border-dark-700',
  },
  ps = {
    class:
      'absolute -left-[41px] top-0.5 flex h-7 w-7 items-center justify-center rounded-full border border-slate-300 bg-white font-mono text-xs font-semibold text-slate-700 dark:border-dark-600 dark:bg-dark-900 dark:text-slate-200',
  },
  xs = {
    class:
      'text-[19px] font-semibold tracking-[-0.015em] text-slate-950 dark:text-slate-50',
  },
  bs = {
    class:
      'mt-2 max-w-2xl text-[15px] leading-7 text-slate-600 dark:text-slate-300',
  },
  ms = {
    class:
      'flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5 dark:border-dark-700',
  },
  hs = {
    class:
      'min-w-0 truncate font-mono text-xs text-slate-600 dark:text-slate-300',
  },
  gs = ['data-testid', 'onClick'],
  ks = {
    class:
      'overflow-x-auto p-5 font-mono text-[13.5px] leading-7 text-slate-800 dark:text-slate-200',
  },
  fs = {
    key: 0,
    class:
      'border-t border-slate-200 px-5 py-3 text-[13px] leading-6 text-slate-500 dark:border-dark-700 dark:text-slate-400',
  },
  vs = { id: 'verify-connection', class: 'mb-16 scroll-mt-36' },
  _s = {
    class:
      'text-[24px] font-semibold leading-[1.2] tracking-[-0.025em] text-slate-950 dark:text-slate-50 sm:text-[28px]',
  },
  ys = {
    class:
      'mt-2.5 max-w-2xl text-[15px] leading-7 text-slate-600 dark:text-slate-300',
  },
  ws = {
    key: 0,
    class:
      'mt-5 mb-8 max-w-3xl overflow-hidden rounded-2xl border border-slate-200 bg-[#f8f9fb] dark:border-dark-700 dark:bg-dark-900',
  },
  Ss = {
    class:
      'flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5 dark:border-dark-700',
  },
  $s = { class: 'font-mono text-xs text-slate-500' },
  Cs = {
    class:
      'overflow-x-auto p-5 font-mono text-[13.5px] leading-7 text-slate-800 dark:text-slate-200',
  },
  zs = {
    class: 'mb-3.5 text-[18px] font-semibold text-slate-950 dark:text-slate-50',
  },
  As = { class: 'max-w-3xl space-y-3' },
  Ts = { class: 'text-[15px] leading-7 text-slate-700 dark:text-slate-200' },
  js = ['aria-label', 'onClick'],
  Ls = {
    key: 1,
    class:
      'mt-7 max-w-3xl rounded-2xl border border-blue-200/80 bg-blue-50/50 p-5 dark:border-blue-800/70 dark:bg-blue-500/10',
  },
  qs = { class: 'text-[15px] font-semibold text-blue-900 dark:text-blue-200' },
  Is = {
    class:
      'mt-2.5 list-disc space-y-2 pl-5 text-[15px] leading-7 text-blue-800 dark:text-blue-200/90',
  },
  Es = { key: 0, id: 'agent-faq', class: 'mb-14 scroll-mt-36' },
  Rs = {
    class:
      'mb-5 text-[24px] font-semibold leading-[1.2] tracking-[-0.025em] text-slate-950 dark:text-slate-50 sm:text-[28px]',
  },
  Ks = { class: 'max-w-3xl space-y-3' },
  Ms = {
    class:
      'flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-[16px] font-medium text-slate-900 dark:text-slate-100',
  },
  Ps = {
    class:
      'border-t border-slate-100 px-5 py-4 text-[15px] leading-7 text-slate-600 dark:border-dark-800 dark:text-slate-300',
  },
  Us = { key: 1, id: 'agent-troubleshooting', class: 'mb-14 scroll-mt-36' },
  Ds = {
    class:
      'mb-5 text-[24px] font-semibold leading-[1.2] tracking-[-0.025em] text-slate-950 dark:text-slate-50 sm:text-[28px]',
  },
  Bs = { class: 'max-w-3xl space-y-3' },
  Os = {
    class:
      'flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-[16px] font-medium text-slate-900 dark:text-slate-100',
  },
  Fs = {
    class:
      'border-t border-slate-100 px-5 py-4 text-[15px] leading-7 text-slate-600 dark:border-dark-800 dark:text-slate-300',
  },
  Ns = {
    id: 'other-agents',
    class:
      'mb-4 scroll-mt-36 border-t border-slate-200 pt-10 dark:border-dark-700',
  },
  Gs = {
    class:
      'mb-6 text-[24px] font-semibold leading-[1.2] tracking-[-0.025em] text-slate-950 dark:text-slate-50 sm:text-[28px]',
  },
  Hs = { class: 'grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3' },
  Vs = { class: 'min-w-0' },
  Ws = { class: 'flex min-w-0 items-center gap-3' },
  Ys = {
    class:
      'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 dark:border-dark-700 dark:bg-dark-950',
  },
  Zs = {
    class:
      'truncate text-[16px] font-semibold text-slate-900 dark:text-slate-100',
  },
  Js = {
    class:
      'mt-3 line-clamp-2 text-[14px] leading-6 text-slate-500 dark:text-slate-400',
  },
  Xs = {
    class:
      'mt-4 inline-flex items-center gap-1.5 text-[14px] font-medium text-blue-600 dark:text-blue-400',
  },
  Qs = { class: 'mb-16 pb-2' },
  el = { class: 'text-[14px] font-medium text-blue-600 dark:text-blue-400' },
  tl = {
    class:
      'mt-3 text-balance text-[36px] font-semibold leading-[1.12] tracking-[-0.03em] text-slate-950 dark:text-slate-50 sm:text-[46px]',
  },
  al = {
    class:
      'mt-5 max-w-2xl text-[17px] leading-[1.68] text-slate-600 dark:text-slate-300 sm:text-[19px]',
  },
  sl = {
    class: 'mt-8 flex flex-wrap items-center gap-3.5',
    'data-testid': 'agent-quick-actions',
  },
  ll = ['href'],
  ol = {
    class:
      'mt-5 flex flex-wrap items-center gap-x-6 gap-y-2.5 text-[14px] text-slate-500 dark:text-slate-400',
  },
  rl = ['title'],
  nl = {
    class:
      'hidden font-mono text-xs text-slate-400 dark:text-slate-500 sm:inline',
  },
  dl = {
    id: 'site-ccswitch-workflow',
    'data-testid': 'site-ccswitch-workflow',
    class: 'mb-20 scroll-mt-36',
  },
  il = { class: 'flex flex-wrap items-end justify-between gap-4' },
  cl = {
    class:
      'text-[26px] font-semibold leading-[1.18] tracking-[-0.025em] text-slate-950 dark:text-slate-50 sm:text-[32px]',
  },
  ul = {
    class: 'mt-2 text-[15px] leading-7 text-slate-500 dark:text-slate-400',
  },
  pl = { class: 'mt-8 grid grid-cols-1 gap-7 lg:grid-cols-12 lg:items-start' },
  xl = { class: 'space-y-3 lg:col-span-5' },
  bl = ['data-testid', 'aria-pressed', 'onClick'],
  ml = { class: 'min-w-0 flex-1' },
  hl = { class: 'flex items-center justify-between gap-2' },
  gl = {
    class:
      'text-[17px] font-semibold leading-6 text-slate-950 dark:text-slate-50',
  },
  kl = { class: 'min-w-0 lg:sticky lg:top-32 lg:col-span-7' },
  fl = {
    class:
      'rounded-3xl border border-slate-200/90 bg-slate-50/80 p-4 dark:border-dark-700 dark:bg-dark-900/80 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] sm:p-5',
  },
  vl = {
    class: 'mb-3.5 flex flex-wrap items-center justify-between gap-3 px-1',
  },
  _l = {
    class:
      'font-mono text-xs font-medium tracking-wide text-slate-500 dark:text-slate-400',
  },
  yl = {
    key: 0,
    class:
      'inline-flex rounded-full border border-slate-200 bg-white p-0.5 dark:border-dark-700 dark:bg-dark-950',
    role: 'tablist',
  },
  wl = ['aria-selected'],
  Sl = ['aria-selected'],
  $l = ['src', 'alt'],
  Cl = {
    class:
      'absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-full bg-slate-900/80 px-3 py-1 text-xs font-medium text-white backdrop-blur-xs',
  },
  zl = { class: 'mt-4 flex flex-wrap items-center justify-between gap-4 px-1' },
  Al = {
    class:
      'min-w-0 flex-1 text-[14px] leading-6 text-slate-600 dark:text-slate-300',
  },
  Tl = ['href'],
  jl = { id: 'pick-your-agent', class: 'mb-20 scroll-mt-36' },
  Ll = { class: 'flex flex-wrap items-end justify-between gap-4' },
  ql = {
    class:
      'text-[26px] font-semibold leading-[1.18] tracking-[-0.025em] text-slate-950 dark:text-slate-50 sm:text-[32px]',
  },
  Il = {
    class: 'mt-2 text-[15px] leading-7 text-slate-500 dark:text-slate-400',
  },
  El = { class: 'text-sm tabular-nums text-slate-400 dark:text-slate-500' },
  Rl = ['aria-label'],
  Kl = ['data-testid', 'aria-pressed', 'onClick'],
  Ml = { class: 'tabular-nums opacity-65' },
  Pl = {
    key: 0,
    class: 'mt-7 grid grid-cols-1 gap-5 sm:grid-cols-2 2xl:grid-cols-3',
    'data-testid': 'agent-card-grid',
  },
  Ul = { class: 'min-w-0' },
  Dl = { class: 'flex items-center justify-between gap-3' },
  Bl = { class: 'flex min-w-0 items-center gap-3.5' },
  Ol = {
    class:
      'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 dark:border-dark-700 dark:bg-dark-950',
  },
  Fl = {
    class:
      'truncate text-[18px] font-semibold tracking-[-0.015em] text-slate-950 dark:text-slate-50',
  },
  Nl = {
    key: 0,
    class:
      'shrink-0 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-500/12 dark:text-emerald-300',
  },
  Gl = {
    class: 'mt-4 text-[15px] leading-7 text-slate-600 dark:text-slate-300',
  },
  Hl = { class: 'mt-5 flex items-center justify-between gap-3' },
  Vl = {
    class:
      'inline-flex items-center gap-1.5 text-[14px] font-medium text-blue-600 dark:text-blue-400',
  },
  Wl = {
    key: 1,
    class:
      'mt-7 rounded-2xl border border-dashed border-slate-300 p-10 text-center dark:border-dark-700',
  },
  Yl = { class: 'text-[15px] text-slate-500 dark:text-slate-400' },
  Zl = { id: 'troubleshooting', class: 'mb-6 scroll-mt-36' },
  Jl = {
    class:
      'mb-6 text-[26px] font-semibold leading-[1.18] tracking-[-0.025em] text-slate-950 dark:text-slate-50 sm:text-[32px]',
  },
  Xl = { class: 'space-y-3' },
  Ql = {
    class:
      'agent-details group rounded-2xl border border-slate-200 bg-white dark:border-dark-700 dark:bg-dark-900/55',
  },
  eo = {
    class:
      'flex cursor-pointer list-none items-center justify-between gap-4 px-6 py-4.5 text-[16px] font-medium text-slate-950 dark:text-slate-100',
  },
  to = {
    class: 'overflow-x-auto border-t border-slate-200 dark:border-dark-700',
  },
  ao = {
    class: 'w-full min-w-[760px] border-collapse text-left text-[14px]',
    'data-testid': 'agent-compare-table',
  },
  so = {
    class:
      'bg-slate-50 text-xs text-slate-500 dark:bg-dark-900 dark:text-slate-400',
  },
  lo = { class: 'whitespace-nowrap px-6 py-4 font-medium' },
  oo = { class: 'whitespace-nowrap px-6 py-4 font-medium' },
  ro = { class: 'whitespace-nowrap px-6 py-4 font-medium' },
  no = { class: 'whitespace-nowrap px-6 py-4 font-medium' },
  io = { class: 'whitespace-nowrap px-6 py-4 font-medium' },
  co = {
    class: 'whitespace-nowrap px-6 py-4 text-slate-600 dark:text-slate-300',
  },
  uo = { class: 'whitespace-nowrap px-6 py-4 text-[13px]' },
  po = {
    key: 0,
    class:
      'inline-flex items-center gap-1 whitespace-nowrap font-medium text-emerald-700 dark:text-emerald-400',
  },
  xo = { key: 1, class: 'whitespace-nowrap text-slate-400' },
  bo = { class: 'whitespace-nowrap px-6 py-4' },
  mo = {
    class:
      'whitespace-nowrap font-mono text-[13px] text-slate-600 dark:text-slate-300',
  },
  ho = {
    class:
      'flex cursor-pointer list-none items-center justify-between gap-4 px-6 py-4.5 text-[16px] font-medium text-slate-950 dark:text-slate-100',
  },
  go = {
    class:
      'border-t border-slate-100 px-6 py-4 text-[15px] leading-7 text-slate-600 dark:border-dark-800 dark:text-slate-300',
  },
  ko = ['aria-label'],
  fo = {
    class:
      'agent-lightbox-panel relative max-h-[90vh] w-full max-w-5xl overflow-hidden rounded-2xl border border-dark-700 bg-dark-900 shadow-2xl',
  },
  vo = {
    class:
      'flex items-center justify-between gap-4 border-b border-dark-700 px-5 py-3.5',
  },
  _o = { class: 'min-w-0 truncate text-[14px] font-medium text-slate-200' },
  yo = ['aria-label'],
  wo = { class: 'max-h-[calc(90vh-58px)] overflow-auto bg-dark-950 p-3' },
  So = ['src', 'alt'],
  $o = Ve({
    __name: 'AgentSetupGuide',
    props: {
      origin: {},
      siteName: {},
      isAuthenticated: { type: Boolean },
      selectedAgentId: {},
    },
    emits: ['toc-change'],
    setup(ae, { emit: H }) {
      const se = ae,
        F = H,
        { t: l, locale: m } = tt(),
        { copyToClipboard: ye } = Qe(),
        Y = L('all'),
        q = L(0),
        Z = L('unix'),
        M = L(''),
        g = L('ccswitch'),
        B = L('receipt'),
        P = L(null),
        j = L('')
      let J
      const I = v(() => gt(m.value, se.origin, M.value)),
        p = v(() => kt(I.value.agents, se.selectedAgentId)),
        we = v(() =>
          p.value ? I.value.agents.filter((b) => b.id !== p.value.id) : []
        ),
        ce = v(() => (se.isAuthenticated ? '/keys' : '/login')),
        ue = v(() => (se.isAuthenticated ? '/usage' : '/login')),
        Se = v(() => (se.isAuthenticated ? '/monitor' : '/login')),
        ve = { path: '/docs', query: { page: 'agent-setup' } },
        N = (b) => ({
          path: '/docs',
          query: { page: 'agent-setup', agent: b },
        }),
        $ = v(() => ({
          ccsApps: {
            src: jt,
            alt: l('docs.agentSetup.shotCcsAppsAlt'),
            caption: l('docs.agentSetup.shotCcsAppsCaption'),
          },
          createKey: {
            src: Lt,
            alt: l('docs.agentSetup.shotCreateKeyAlt'),
            caption: l('docs.agentSetup.shotCreateKeyCaption'),
          },
          keyReceipt: {
            src: qt,
            alt: l('docs.agentSetup.shotKeyReceiptAlt'),
            caption: l('docs.agentSetup.shotKeyReceiptCaption'),
          },
          importCcs: {
            src: It,
            alt: l('docs.agentSetup.shotImportCcsAlt'),
            caption: l('docs.agentSetup.shotImportCcsCaption'),
          },
          usageRecords: {
            src: Et,
            alt: l('docs.agentSetup.shotUsageRecordsAlt'),
            caption: l('docs.agentSetup.shotUsageRecordsCaption'),
          },
        })),
        U = v(() =>
          B.value === 'modal' ? $.value.importCcs : $.value.keyReceipt
        ),
        pe = v(
          () =>
            I.value.siteWorkflowSteps[q.value] ?? I.value.siteWorkflowSteps[0]
        ),
        te = v(() => {
          switch (q.value) {
            case 0:
              return $.value.ccsApps
            case 1:
              return $.value.createKey
            case 2:
              return U.value
            default:
              return $.value.usageRecords
          }
        })
      function T(b) {
        P.value = b
      }
      function xe() {
        P.value = null
      }
      function fe(b) {
        b.key === 'Escape' && P.value && xe()
      }
      const be = [
          { id: 'unix', label: 'macOS / Linux' },
          { id: 'powershell', label: 'Windows PowerShell' },
          { id: 'cmd', label: 'Windows CMD' },
        ],
        le = v(() => {
          var b
          return (
            ((b = be.find((c) => c.id === Z.value)) == null
              ? void 0
              : b.label) ?? 'macOS / Linux'
          )
        }),
        me = v(() => M.value.trim() || 'YOUR_MODEL_ID'),
        oe = v(() => {
          const b = I.value.agents,
            c = (h) => b.filter(h).length
          return [
            {
              key: 'all',
              label: l('docs.agentSetup.filterAll'),
              count: b.length,
            },
            {
              key: 'ccswitch',
              label: l('docs.agentSetup.filterCcSwitch'),
              count: c((h) => h.ccSwitch.supported),
            },
            {
              key: 'terminal',
              label: l('docs.agentSetup.workflowTerminal'),
              count: c((h) => h.workflows.includes('terminal')),
            },
            {
              key: 'ide',
              label: l('docs.agentSetup.workflowIde'),
              count: c(
                (h) =>
                  h.workflows.includes('ide') ||
                  h.workflows.includes('extension')
              ),
            },
            {
              key: 'desktop',
              label: l('docs.agentSetup.workflowDesktop'),
              count: c((h) => h.workflows.includes('desktop')),
            },
          ]
        }),
        X = v(() => {
          const b = I.value.agents
          switch (Y.value) {
            case 'all':
              return b
            case 'ide':
              return b.filter(
                (c) =>
                  c.workflows.includes('ide') ||
                  c.workflows.includes('extension')
              )
            case 'ccswitch':
              return b.filter((c) => c.ccSwitch.supported)
            default:
              return b.filter((c) => c.workflows.includes(Y.value))
          }
        }),
        re = v(() => {
          if (!p.value) return []
          const b = p.value.ccSwitch,
            c = M.value.trim() || b.defaultModel
          return [
            {
              key: 'app',
              label: l('docs.agentSetup.ccsFieldApp'),
              value: b.appLabel,
              copyable: !1,
            },
            {
              key: 'endpoint',
              label: l('docs.agentSetup.ccsFieldBaseUrl'),
              value: b.endpoint,
              copyable: !0,
            },
            {
              key: 'protocol',
              label: l('docs.agentSetup.ccsFieldProtocol'),
              value: b.protocolLabel,
              copyable: !1,
            },
            {
              key: 'model',
              label: l('docs.agentSetup.ccsFieldModel'),
              value: c,
              copyable: !0,
            },
            {
              key: 'key',
              label: l('docs.agentSetup.ccsFieldKey'),
              value: 'YOUR_API_KEY',
              copyable: !1,
            },
          ]
        }),
        Q = v(
          () =>
            (p.value &&
              (p.value.verifyCommands[Z.value] ||
                p.value.verifyCommands.unix)) ||
            ''
        )
      function $e(b) {
        var r, k
        const c =
            ((r = b.snippets) == null ? void 0 : r[Z.value]) ??
            ((k = b.snippets) == null ? void 0 : k.unix) ??
            [],
          h = b.genericSnippets ?? []
        return [...c, ...h]
      }
      async function R(b, c) {
        c &&
          (await ye(c, l('docs.copied'))) &&
          ((j.value = b),
          J && clearTimeout(J),
          (J = setTimeout(() => {
            j.value = ''
          }, 2e3)))
      }
      const ne = v(() => {
        if (p.value) {
          const b = [
            { id: 'quick-start', title: l('docs.agentSetup.quickStartTitle') },
            {
              id: 'verify-connection',
              title: l('docs.agentSetup.verifyTitle'),
            },
          ]
          return (
            p.value.faq.length &&
              b.push({ id: 'agent-faq', title: l('docs.agentSetup.faqTitle') }),
            p.value.troubleshooting.length &&
              b.push({
                id: 'agent-troubleshooting',
                title: l('docs.agentSetup.detailTroubleshootingTitle'),
              }),
            b.push({
              id: 'other-agents',
              title: l('docs.agentSetup.otherAgentsTitle'),
            }),
            b
          )
        }
        return [
          {
            id: 'site-ccswitch-workflow',
            title: l('docs.agentSetup.workflowSectionTitle'),
          },
          { id: 'pick-your-agent', title: l('docs.agentSetup.pickTitle') },
          {
            id: 'troubleshooting',
            title: l('docs.agentSetup.troubleshootingTitle'),
          },
        ]
      })
      return (
        W(
          () => {
            var b
            return (b = p.value) == null ? void 0 : b.id
          },
          () => {
            var b
            ;((M.value = ''),
              (g.value =
                (b = p.value) != null && b.ccSwitch.supported
                  ? 'ccswitch'
                  : 'manual'))
          },
          { immediate: !0 }
        ),
        W(
          ne,
          (b) => {
            F('toc-change', b)
          },
          { immediate: !0 }
        ),
        We(() => {
          document.addEventListener('keydown', fe)
        }),
        Ye(() => {
          ;(J && clearTimeout(J), document.removeEventListener('keydown', fe))
        }),
        (b, c) => {
          const h = Ze('router-link')
          return (
            n(),
            d('div', Rt, [
              p.value
                ? (n(),
                  d(
                    y,
                    { key: 0 },
                    [
                      e('div', Kt, [
                        i(
                          h,
                          {
                            to: ve,
                            'data-testid': 'agent-back-all',
                            class:
                              'inline-flex items-center gap-2 text-[15px] font-medium text-slate-500 transition hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400',
                          },
                          {
                            default: w(() => [
                              i(u, { name: 'arrowLeft', size: 'sm' }),
                              e(
                                'span',
                                null,
                                t(s(l)('docs.agentSetup.allAgents')),
                                1
                              ),
                            ]),
                            _: 1,
                          }
                        ),
                      ]),
                      e('header', Mt, [
                        e('div', Pt, [
                          e('div', Ut, [
                            i(
                              ke,
                              {
                                'icon-key': p.value.iconKey,
                                platform: p.value.platform,
                                size: 'lg',
                              },
                              null,
                              8,
                              ['icon-key', 'platform']
                            ),
                          ]),
                          e('div', Dt, [
                            e(
                              'h1',
                              Bt,
                              t(p.value.name) + ' + ' + t(ae.siteName),
                              1
                            ),
                            e('p', Ot, t(p.value.description), 1),
                          ]),
                        ]),
                        e('div', Ft, [
                          i(
                            h,
                            {
                              to: ce.value,
                              'data-testid': 'agent-detail-keys-cta',
                              class:
                                'inline-flex min-h-11 items-center gap-2 rounded-full bg-slate-950 px-6 py-2.5 text-[15px] font-medium text-white transition hover:bg-slate-800 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-200',
                            },
                            {
                              default: w(() => [
                                i(u, { name: 'key', size: 'sm' }),
                                e(
                                  'span',
                                  null,
                                  t(
                                    ae.isAuthenticated
                                      ? s(l)(
                                          'docs.agentSetup.goCreateKeyAndImport'
                                        )
                                      : s(l)('docs.agentSetup.signInForKey')
                                  ),
                                  1
                                ),
                              ]),
                              _: 1,
                            },
                            8,
                            ['to']
                          ),
                          p.value.ccSwitch.supported
                            ? (n(),
                              d(
                                'a',
                                {
                                  key: 0,
                                  href: I.value.ccSwitchUrl,
                                  target: '_blank',
                                  rel: 'noopener noreferrer',
                                  class:
                                    'inline-flex min-h-11 items-center gap-2 rounded-full border border-slate-300 bg-white px-5 py-2.5 text-[15px] font-medium text-slate-800 transition hover:border-slate-400 hover:bg-slate-50 dark:border-dark-600 dark:bg-dark-900 dark:text-slate-100 dark:hover:bg-dark-800',
                                },
                                [
                                  i(ke, { 'icon-key': 'ccswitch', size: 'sm' }),
                                  e(
                                    'span',
                                    null,
                                    t(s(l)('docs.agentSetup.downloadCcSwitch')),
                                    1
                                  ),
                                  i(u, { name: 'externalLink', size: 'xs' }),
                                ],
                                8,
                                Nt
                              ))
                            : f('', !0),
                          e(
                            'a',
                            {
                              href: p.value.officialDocsUrl,
                              target: '_blank',
                              rel: 'noopener noreferrer',
                              class:
                                'inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 py-2 text-[14px] font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-dark-800 dark:hover:text-white',
                            },
                            [
                              e(
                                'span',
                                null,
                                t(s(l)('docs.agentSetup.officialDocs')),
                                1
                              ),
                              i(u, { name: 'externalLink', size: 'xs' }),
                            ],
                            8,
                            Gt
                          ),
                        ]),
                        e('div', Ht, [
                          i(
                            h,
                            {
                              to: '/model-plaza',
                              class:
                                'inline-flex items-center gap-1.5 transition hover:text-slate-950 dark:hover:text-white',
                            },
                            {
                              default: w(() => [
                                i(u, { name: 'grid', size: 'xs' }),
                                e(
                                  'span',
                                  null,
                                  t(s(l)('docs.agentSetup.browseModelPlaza')),
                                  1
                                ),
                              ]),
                              _: 1,
                            }
                          ),
                          i(
                            h,
                            {
                              to: ue.value,
                              class:
                                'inline-flex items-center gap-1.5 transition hover:text-slate-950 dark:hover:text-white',
                            },
                            {
                              default: w(() => [
                                i(u, { name: 'chartBar', size: 'xs' }),
                                e(
                                  'span',
                                  null,
                                  t(s(l)('docs.agentSetup.openUsageRecords')),
                                  1
                                ),
                              ]),
                              _: 1,
                            },
                            8,
                            ['to']
                          ),
                          e('span', Vt, t(p.value.protocolLabel), 1),
                        ]),
                      ]),
                      e(
                        'section',
                        {
                          class:
                            'mb-12 grid grid-cols-1 gap-4 rounded-3xl border border-slate-200 bg-slate-50/75 p-5 dark:border-dark-700 dark:bg-dark-900/70 md:grid-cols-3',
                          'aria-label': s(l)(
                            'docs.agentSetup.siteSummaryLabel'
                          ),
                        },
                        [
                          e('div', Yt, [
                            e(
                              'span',
                              Zt,
                              t(s(l)('docs.agentSetup.recommendedGroupLabel')),
                              1
                            ),
                            e('p', Jt, t(p.value.siteGroupAdvice), 1),
                          ]),
                          e('div', Xt, [
                            e(
                              'span',
                              Qt,
                              t(s(l)('docs.agentSetup.ccsAppSelectionLabel')),
                              1
                            ),
                            e('p', ea, t(p.value.ccSwitch.appLabel), 1),
                          ]),
                          e('div', ta, [
                            e('div', aa, [
                              e(
                                'span',
                                sa,
                                t(s(l)('docs.agentSetup.recommendedBaseUrl')),
                                1
                              ),
                              e(
                                'button',
                                {
                                  type: 'button',
                                  'data-testid': 'agent-copy-baseurl',
                                  class:
                                    'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-dark-800 dark:hover:text-white',
                                  onClick:
                                    c[0] ||
                                    (c[0] = (r) =>
                                      R('agent-base-url', p.value.baseUrl)),
                                },
                                [
                                  i(
                                    u,
                                    {
                                      name:
                                        j.value === 'agent-base-url'
                                          ? 'check'
                                          : 'copy',
                                      size: 'xs',
                                    },
                                    null,
                                    8,
                                    ['name']
                                  ),
                                  e(
                                    'span',
                                    null,
                                    t(
                                      j.value === 'agent-base-url'
                                        ? s(l)('docs.copied')
                                        : s(l)('docs.copy')
                                    ),
                                    1
                                  ),
                                ]
                              ),
                            ]),
                            e('code', la, t(p.value.baseUrl), 1),
                            e('p', oa, t(p.value.baseUrlRule), 1),
                          ]),
                        ],
                        8,
                        Wt
                      ),
                      e('section', ra, [
                        e('div', na, [
                          e(
                            'h2',
                            da,
                            t(s(l)('docs.agentSetup.quickStartTitle')),
                            1
                          ),
                          p.value.ccSwitch.supported
                            ? (n(),
                              d(
                                'div',
                                {
                                  key: 0,
                                  class:
                                    'inline-flex rounded-full border border-slate-200 bg-slate-100/80 p-1 dark:border-dark-700 dark:bg-dark-900',
                                  role: 'tablist',
                                  'aria-label': s(l)(
                                    'docs.agentSetup.setupMethodLabel'
                                  ),
                                },
                                [
                                  e(
                                    'button',
                                    {
                                      type: 'button',
                                      role: 'tab',
                                      'data-testid': 'setup-mode-ccswitch',
                                      'aria-selected': g.value === 'ccswitch',
                                      class: S([
                                        'inline-flex min-h-9 items-center gap-1.5 rounded-full px-4 py-1.5 text-[14px] font-medium transition',
                                        g.value === 'ccswitch'
                                          ? 'bg-white text-slate-950 shadow-xs dark:bg-dark-800 dark:text-white'
                                          : 'text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white',
                                      ]),
                                      onClick:
                                        c[1] ||
                                        (c[1] = (r) => (g.value = 'ccswitch')),
                                    },
                                    [
                                      i(u, { name: 'bolt', size: 'xs' }),
                                      e(
                                        'span',
                                        null,
                                        t(s(l)('docs.agentSetup.modeCcSwitch')),
                                        1
                                      ),
                                    ],
                                    10,
                                    ca
                                  ),
                                  e(
                                    'button',
                                    {
                                      type: 'button',
                                      role: 'tab',
                                      'data-testid': 'setup-mode-manual',
                                      'aria-selected': g.value === 'manual',
                                      class: S([
                                        'inline-flex min-h-9 items-center gap-1.5 rounded-full px-4 py-1.5 text-[14px] font-medium transition',
                                        g.value === 'manual'
                                          ? 'bg-white text-slate-950 shadow-xs dark:bg-dark-800 dark:text-white'
                                          : 'text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white',
                                      ]),
                                      onClick:
                                        c[2] ||
                                        (c[2] = (r) => (g.value = 'manual')),
                                    },
                                    [
                                      i(u, { name: 'terminal', size: 'xs' }),
                                      e(
                                        'span',
                                        null,
                                        t(s(l)('docs.agentSetup.modeManual')),
                                        1
                                      ),
                                    ],
                                    10,
                                    ua
                                  ),
                                ],
                                8,
                                ia
                              ))
                            : f('', !0),
                        ]),
                        p.value.ccSwitch.supported && g.value === 'ccswitch'
                          ? (n(),
                            d('div', pa, [
                              e('ol', xa, [
                                e('li', ba, [
                                  c[15] ||
                                    (c[15] = e(
                                      'span',
                                      {
                                        class:
                                          'absolute -left-[41px] top-0.5 flex h-7 w-7 items-center justify-center rounded-full border border-blue-200 bg-blue-50 font-mono text-xs font-semibold text-blue-700 dark:border-blue-800 dark:bg-blue-500/15 dark:text-blue-300',
                                      },
                                      '1',
                                      -1
                                    )),
                                  e(
                                    'h3',
                                    ma,
                                    t(
                                      p.value.ccSwitch.oneClickInstallInApp
                                        ? s(l)(
                                            'docs.agentSetup.ccsStep1InAppTitle',
                                            {
                                              agent:
                                                p.value.ccSwitch.sidebarName,
                                            }
                                          )
                                        : s(l)(
                                            'docs.agentSetup.ccsStep1EnableTitle',
                                            {
                                              agent:
                                                p.value.ccSwitch.sidebarName,
                                            }
                                          )
                                    ),
                                    1
                                  ),
                                  e(
                                    'p',
                                    ha,
                                    t(p.value.ccSwitch.installNote),
                                    1
                                  ),
                                  e('figure', ga, [
                                    e(
                                      'button',
                                      {
                                        type: 'button',
                                        'data-testid': 'detail-shot-ccs-apps',
                                        class:
                                          'group relative block w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 text-left transition hover:border-blue-400 dark:border-dark-700',
                                        onClick:
                                          c[3] ||
                                          (c[3] = (r) => T($.value.ccsApps)),
                                      },
                                      [
                                        e(
                                          'img',
                                          {
                                            src: $.value.ccsApps.src,
                                            alt: $.value.ccsApps.alt,
                                            loading: 'lazy',
                                            class: 'block w-full object-cover',
                                          },
                                          null,
                                          8,
                                          ka
                                        ),
                                        e('span', fa, [
                                          i(u, { name: 'search', size: 'xs' }),
                                          O(
                                            ' ' +
                                              t(
                                                s(l)(
                                                  'docs.agentSetup.screenshotZoomHint'
                                                )
                                              ),
                                            1
                                          ),
                                        ]),
                                      ]
                                    ),
                                    e(
                                      'figcaption',
                                      va,
                                      t($.value.ccsApps.caption),
                                      1
                                    ),
                                  ]),
                                ]),
                                e('li', _a, [
                                  c[16] ||
                                    (c[16] = e(
                                      'span',
                                      {
                                        class:
                                          'absolute -left-[41px] top-0.5 flex h-7 w-7 items-center justify-center rounded-full border border-blue-200 bg-blue-50 font-mono text-xs font-semibold text-blue-700 dark:border-blue-800 dark:bg-blue-500/15 dark:text-blue-300',
                                      },
                                      '2',
                                      -1
                                    )),
                                  e(
                                    'h3',
                                    ya,
                                    t(s(l)('docs.agentSetup.ccsStep2Title')),
                                    1
                                  ),
                                  e(
                                    'p',
                                    wa,
                                    t(
                                      s(l)('docs.agentSetup.ccsStep2SiteDesc', {
                                        group: p.value.siteGroupAdvice,
                                      })
                                    ),
                                    1
                                  ),
                                  e('div', Sa, [
                                    i(
                                      h,
                                      {
                                        to: ce.value,
                                        class:
                                          'inline-flex min-h-10 items-center gap-2 rounded-full bg-blue-600 px-5 py-2 text-[14px] font-medium text-white transition hover:bg-blue-700',
                                      },
                                      {
                                        default: w(() => [
                                          i(u, { name: 'key', size: 'xs' }),
                                          e(
                                            'span',
                                            null,
                                            t(
                                              ae.isAuthenticated
                                                ? s(l)(
                                                    'docs.agentSetup.openKeys'
                                                  )
                                                : s(l)(
                                                    'docs.agentSetup.signInForKey'
                                                  )
                                            ),
                                            1
                                          ),
                                        ]),
                                        _: 1,
                                      },
                                      8,
                                      ['to']
                                    ),
                                    i(
                                      h,
                                      {
                                        to: '/model-plaza',
                                        class:
                                          'inline-flex min-h-10 items-center gap-2 rounded-full border border-slate-200 bg-white px-5 py-2 text-[14px] font-medium text-slate-700 transition hover:bg-slate-50 dark:border-dark-700 dark:bg-dark-900 dark:text-slate-200 dark:hover:bg-dark-800',
                                      },
                                      {
                                        default: w(() => [
                                          i(u, { name: 'grid', size: 'xs' }),
                                          e(
                                            'span',
                                            null,
                                            t(
                                              s(l)(
                                                'docs.agentSetup.browseModelPlaza'
                                              )
                                            ),
                                            1
                                          ),
                                        ]),
                                        _: 1,
                                      }
                                    ),
                                  ]),
                                  e('figure', $a, [
                                    e(
                                      'button',
                                      {
                                        type: 'button',
                                        class:
                                          'group relative block w-full overflow-hidden rounded-2xl border border-slate-200 bg-white text-left transition hover:border-blue-400 dark:border-dark-700',
                                        onClick:
                                          c[4] ||
                                          (c[4] = (r) => T($.value.createKey)),
                                      },
                                      [
                                        e(
                                          'img',
                                          {
                                            src: $.value.createKey.src,
                                            alt: $.value.createKey.alt,
                                            loading: 'lazy',
                                            class:
                                              'agent-shot-light block w-full object-cover',
                                          },
                                          null,
                                          8,
                                          Ca
                                        ),
                                        e('span', za, [
                                          i(u, { name: 'search', size: 'xs' }),
                                          O(
                                            ' ' +
                                              t(
                                                s(l)(
                                                  'docs.agentSetup.screenshotZoomHint'
                                                )
                                              ),
                                            1
                                          ),
                                        ]),
                                      ]
                                    ),
                                    e(
                                      'figcaption',
                                      Aa,
                                      t($.value.createKey.caption),
                                      1
                                    ),
                                  ]),
                                ]),
                                e('li', Ta, [
                                  c[17] ||
                                    (c[17] = e(
                                      'span',
                                      {
                                        class:
                                          'absolute -left-[41px] top-0.5 flex h-7 w-7 items-center justify-center rounded-full border border-blue-200 bg-blue-50 font-mono text-xs font-semibold text-blue-700 dark:border-blue-800 dark:bg-blue-500/15 dark:text-blue-300',
                                      },
                                      '3',
                                      -1
                                    )),
                                  e(
                                    'h3',
                                    ja,
                                    t(
                                      s(l)(
                                        'docs.agentSetup.ccsStep3ImportTitle'
                                      )
                                    ),
                                    1
                                  ),
                                  e('p', La, t(p.value.ccSwitch.importHint), 1),
                                  e('div', qa, [
                                    e('figure', null, [
                                      e(
                                        'button',
                                        {
                                          type: 'button',
                                          class:
                                            'group relative block w-full overflow-hidden rounded-2xl border border-slate-200 bg-white text-left transition hover:border-blue-400 dark:border-dark-700',
                                          onClick:
                                            c[5] ||
                                            (c[5] = (r) =>
                                              T($.value.keyReceipt)),
                                        },
                                        [
                                          e(
                                            'img',
                                            {
                                              src: $.value.keyReceipt.src,
                                              alt: $.value.keyReceipt.alt,
                                              loading: 'lazy',
                                              class:
                                                'agent-shot-light block w-full object-cover',
                                            },
                                            null,
                                            8,
                                            Ia
                                          ),
                                          e('span', Ea, [
                                            i(u, {
                                              name: 'search',
                                              size: 'xs',
                                            }),
                                          ]),
                                        ]
                                      ),
                                      e(
                                        'figcaption',
                                        Ra,
                                        t($.value.keyReceipt.caption),
                                        1
                                      ),
                                    ]),
                                    e('figure', null, [
                                      e(
                                        'button',
                                        {
                                          type: 'button',
                                          class:
                                            'group relative block w-full overflow-hidden rounded-2xl border border-slate-200 bg-white text-left transition hover:border-blue-400 dark:border-dark-700',
                                          onClick:
                                            c[6] ||
                                            (c[6] = (r) =>
                                              T($.value.importCcs)),
                                        },
                                        [
                                          e(
                                            'img',
                                            {
                                              src: $.value.importCcs.src,
                                              alt: $.value.importCcs.alt,
                                              loading: 'lazy',
                                              class:
                                                'agent-shot-light block w-full object-cover',
                                            },
                                            null,
                                            8,
                                            Ka
                                          ),
                                          e('span', Ma, [
                                            i(u, {
                                              name: 'search',
                                              size: 'xs',
                                            }),
                                          ]),
                                        ]
                                      ),
                                      e(
                                        'figcaption',
                                        Pa,
                                        t($.value.importCcs.caption),
                                        1
                                      ),
                                    ]),
                                  ]),
                                  e('details', Ua, [
                                    e('summary', Da, [
                                      e(
                                        'span',
                                        null,
                                        t(
                                          s(l)(
                                            'docs.agentSetup.ccsManualFieldsToggle'
                                          )
                                        ),
                                        1
                                      ),
                                      i(u, {
                                        name: 'chevronDown',
                                        size: 'sm',
                                        class:
                                          'shrink-0 text-slate-400 transition-transform group-open:rotate-180',
                                      }),
                                    ]),
                                    e('div', Ba, [
                                      e('table', Oa, [
                                        e('tbody', null, [
                                          (n(!0),
                                          d(
                                            y,
                                            null,
                                            z(
                                              re.value,
                                              (r) => (
                                                n(),
                                                d(
                                                  'tr',
                                                  {
                                                    key: r.key,
                                                    class:
                                                      'border-b border-slate-200 last:border-b-0 dark:border-dark-700',
                                                  },
                                                  [
                                                    e('th', Fa, t(r.label), 1),
                                                    e('td', Na, t(r.value), 1),
                                                    e('td', Ga, [
                                                      r.copyable
                                                        ? (n(),
                                                          d(
                                                            'button',
                                                            {
                                                              key: 0,
                                                              type: 'button',
                                                              class:
                                                                'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-dark-800 dark:hover:text-white',
                                                              'aria-label':
                                                                s(l)(
                                                                  'docs.copy'
                                                                ),
                                                              onClick: (k) =>
                                                                R(
                                                                  `ccs-field-${r.key}`,
                                                                  r.value
                                                                ),
                                                            },
                                                            [
                                                              i(
                                                                u,
                                                                {
                                                                  name:
                                                                    j.value ===
                                                                    `ccs-field-${r.key}`
                                                                      ? 'check'
                                                                      : 'copy',
                                                                  size: 'xs',
                                                                },
                                                                null,
                                                                8,
                                                                ['name']
                                                              ),
                                                            ],
                                                            8,
                                                            Ha
                                                          ))
                                                        : f('', !0),
                                                    ]),
                                                  ]
                                                )
                                              )
                                            ),
                                            128
                                          )),
                                        ]),
                                      ]),
                                    ]),
                                  ]),
                                ]),
                                e('li', Va, [
                                  c[18] ||
                                    (c[18] = e(
                                      'span',
                                      {
                                        class:
                                          'absolute -left-[41px] top-0.5 flex h-7 w-7 items-center justify-center rounded-full border border-blue-200 bg-blue-50 font-mono text-xs font-semibold text-blue-700 dark:border-blue-800 dark:bg-blue-500/15 dark:text-blue-300',
                                      },
                                      '4',
                                      -1
                                    )),
                                  e(
                                    'h3',
                                    Wa,
                                    t(s(l)('docs.agentSetup.ccsStep4Title')),
                                    1
                                  ),
                                  e('p', Ya, t(p.value.firstLaunchNote), 1),
                                  e('div', Za, [
                                    e('div', Ja, [
                                      e(
                                        'span',
                                        Xa,
                                        t(
                                          s(l)(
                                            'docs.agentSetup.launchCommandLabel'
                                          )
                                        ),
                                        1
                                      ),
                                      e(
                                        'button',
                                        {
                                          type: 'button',
                                          class:
                                            'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium text-slate-600 hover:bg-white hover:text-slate-950 dark:text-slate-300 dark:hover:bg-dark-800 dark:hover:text-white',
                                          onClick:
                                            c[7] ||
                                            (c[7] = (r) =>
                                              R(
                                                'ccs-launch',
                                                p.value.launchCommand
                                              )),
                                        },
                                        [
                                          i(
                                            u,
                                            {
                                              name:
                                                j.value === 'ccs-launch'
                                                  ? 'check'
                                                  : 'copy',
                                              size: 'xs',
                                            },
                                            null,
                                            8,
                                            ['name']
                                          ),
                                          e(
                                            'span',
                                            null,
                                            t(
                                              j.value === 'ccs-launch'
                                                ? s(l)('docs.copied')
                                                : s(l)('docs.copy')
                                            ),
                                            1
                                          ),
                                        ]
                                      ),
                                    ]),
                                    e('pre', Qa, [
                                      e(
                                        'code',
                                        null,
                                        t(p.value.launchCommand),
                                        1
                                      ),
                                    ]),
                                  ]),
                                  e('div', es, [
                                    i(
                                      h,
                                      {
                                        to: ue.value,
                                        class:
                                          'inline-flex min-h-10 items-center gap-2 rounded-full border border-slate-200 bg-white px-4.5 py-2 text-[14px] font-medium text-slate-700 hover:bg-slate-50 dark:border-dark-700 dark:bg-dark-900 dark:text-slate-200 dark:hover:bg-dark-800',
                                      },
                                      {
                                        default: w(() => [
                                          i(u, {
                                            name: 'chartBar',
                                            size: 'xs',
                                          }),
                                          e(
                                            'span',
                                            null,
                                            t(
                                              s(l)(
                                                'docs.agentSetup.openUsageRecords'
                                              )
                                            ),
                                            1
                                          ),
                                        ]),
                                        _: 1,
                                      },
                                      8,
                                      ['to']
                                    ),
                                    i(
                                      h,
                                      {
                                        to: Se.value,
                                        class:
                                          'inline-flex min-h-10 items-center gap-2 rounded-full border border-slate-200 bg-white px-4.5 py-2 text-[14px] font-medium text-slate-700 hover:bg-slate-50 dark:border-dark-700 dark:bg-dark-900 dark:text-slate-200 dark:hover:bg-dark-800',
                                      },
                                      {
                                        default: w(() => [
                                          i(u, {
                                            name: 'trendingUp',
                                            size: 'xs',
                                          }),
                                          e(
                                            'span',
                                            null,
                                            t(
                                              s(l)(
                                                'docs.agentSetup.openChannelStatus'
                                              )
                                            ),
                                            1
                                          ),
                                        ]),
                                        _: 1,
                                      },
                                      8,
                                      ['to']
                                    ),
                                  ]),
                                ]),
                              ]),
                            ]))
                          : (n(),
                            d('div', ts, [
                              e('div', as, [
                                e('div', null, [
                                  e(
                                    'span',
                                    ss,
                                    t(s(l)('docs.agentSetup.shellSelector')),
                                    1
                                  ),
                                  e(
                                    'div',
                                    {
                                      class:
                                        'mt-2 inline-flex flex-wrap gap-1 rounded-full border border-slate-200 bg-white p-1 dark:border-dark-700 dark:bg-dark-950',
                                      role: 'group',
                                      'aria-label': s(l)(
                                        'docs.agentSetup.shellSelector'
                                      ),
                                    },
                                    [
                                      (n(),
                                      d(
                                        y,
                                        null,
                                        z(be, (r) =>
                                          e(
                                            'button',
                                            {
                                              key: r.id,
                                              type: 'button',
                                              'data-testid': `agent-os-${r.id}`,
                                              'aria-pressed': Z.value === r.id,
                                              class: S([
                                                'rounded-full px-3.5 py-1.5 text-[13px] font-medium transition',
                                                Z.value === r.id
                                                  ? 'bg-slate-900 text-white dark:bg-blue-500 dark:text-white'
                                                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white',
                                              ]),
                                              onClick: (k) => (Z.value = r.id),
                                            },
                                            t(r.label),
                                            11,
                                            os
                                          )
                                        ),
                                        64
                                      )),
                                    ],
                                    8,
                                    ls
                                  ),
                                ]),
                                e('div', rs, [
                                  e(
                                    'label',
                                    ns,
                                    t(s(l)('docs.agentSetup.modelSelector')),
                                    1
                                  ),
                                  e('div', ds, [
                                    Ie(
                                      e(
                                        'input',
                                        {
                                          id: 'agent-model-input',
                                          'onUpdate:modelValue':
                                            c[8] ||
                                            (c[8] = (r) => (M.value = r)),
                                          'data-testid': 'agent-model-input',
                                          type: 'text',
                                          placeholder: p.value.defaultModel,
                                          class:
                                            'min-w-[160px] flex-1 rounded-full border border-slate-200 bg-white px-4 py-2 font-mono text-[13px] text-slate-800 outline-hidden transition focus:border-blue-500 dark:border-dark-700 dark:bg-dark-950 dark:text-slate-100',
                                        },
                                        null,
                                        8,
                                        is
                                      ),
                                      [[Je, M.value]]
                                    ),
                                    (n(!0),
                                    d(
                                      y,
                                      null,
                                      z(
                                        p.value.modelPresets.slice(0, 3),
                                        (r) => (
                                          n(),
                                          d(
                                            'button',
                                            {
                                              key: r,
                                              type: 'button',
                                              class: S([
                                                'rounded-full border px-3 py-1.5 font-mono text-xs transition',
                                                me.value === r
                                                  ? 'border-blue-500 bg-blue-50 text-blue-700 dark:border-blue-400 dark:bg-blue-500/15 dark:text-blue-300'
                                                  : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-dark-700 dark:bg-dark-950 dark:text-slate-300',
                                              ]),
                                              onClick: (k) =>
                                                (M.value =
                                                  r === 'YOUR_MODEL_ID'
                                                    ? ''
                                                    : r),
                                            },
                                            t(r),
                                            11,
                                            cs
                                          )
                                        )
                                      ),
                                      128
                                    )),
                                  ]),
                                ]),
                              ]),
                              e('ol', us, [
                                (n(!0),
                                d(
                                  y,
                                  null,
                                  z(
                                    p.value.manualSteps,
                                    (r, k) => (
                                      n(),
                                      d(
                                        'li',
                                        { key: r.title, class: 'relative' },
                                        [
                                          e('span', ps, t(k + 1), 1),
                                          e('h3', xs, t(r.title), 1),
                                          e('p', bs, t(r.description), 1),
                                          (n(!0),
                                          d(
                                            y,
                                            null,
                                            z(
                                              $e(r),
                                              (G, de) => (
                                                n(),
                                                d(
                                                  'div',
                                                  {
                                                    key: `${k}-${de}-${G.label}`,
                                                    class:
                                                      'mt-4 max-w-3xl overflow-hidden rounded-2xl border border-slate-200 bg-[#f8f9fb] dark:border-dark-700 dark:bg-dark-900',
                                                  },
                                                  [
                                                    e('div', ms, [
                                                      e(
                                                        'span',
                                                        hs,
                                                        t(G.path || G.label),
                                                        1
                                                      ),
                                                      e(
                                                        'button',
                                                        {
                                                          type: 'button',
                                                          'data-testid': `agent-copy-step-${k}-${de}`,
                                                          class:
                                                            'inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium text-slate-600 hover:bg-white hover:text-slate-950 dark:text-slate-300 dark:hover:bg-dark-800 dark:hover:text-white',
                                                          onClick: (Ee) =>
                                                            R(
                                                              `manual-${k}-${de}`,
                                                              G.code
                                                            ),
                                                        },
                                                        [
                                                          i(
                                                            u,
                                                            {
                                                              name:
                                                                j.value ===
                                                                `manual-${k}-${de}`
                                                                  ? 'check'
                                                                  : 'copy',
                                                              size: 'xs',
                                                            },
                                                            null,
                                                            8,
                                                            ['name']
                                                          ),
                                                          e(
                                                            'span',
                                                            null,
                                                            t(
                                                              j.value ===
                                                                `manual-${k}-${de}`
                                                                ? s(l)(
                                                                    'docs.copied'
                                                                  )
                                                                : s(l)(
                                                                    'docs.copy'
                                                                  )
                                                            ),
                                                            1
                                                          ),
                                                        ],
                                                        8,
                                                        gs
                                                      ),
                                                    ]),
                                                    e('pre', ks, [
                                                      e(
                                                        'code',
                                                        null,
                                                        t(G.code),
                                                        1
                                                      ),
                                                    ]),
                                                    G.note
                                                      ? (n(),
                                                        d(
                                                          'p',
                                                          fs,
                                                          t(G.note),
                                                          1
                                                        ))
                                                      : f('', !0),
                                                  ]
                                                )
                                              )
                                            ),
                                            128
                                          )),
                                        ]
                                      )
                                    )
                                  ),
                                  128
                                )),
                              ]),
                            ])),
                      ]),
                      e('section', vs, [
                        e('h2', _s, t(s(l)('docs.agentSetup.verifyTitle')), 1),
                        e('p', ys, t(s(l)('docs.agentSetup.verifyDesc')), 1),
                        Q.value
                          ? (n(),
                            d('div', ws, [
                              e('div', Ss, [
                                e('span', $s, t(le.value), 1),
                                e(
                                  'button',
                                  {
                                    type: 'button',
                                    'data-testid': 'agent-copy-verify',
                                    class:
                                      'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium text-slate-600 hover:bg-white hover:text-slate-950 dark:text-slate-300 dark:hover:bg-dark-800 dark:hover:text-white',
                                    onClick:
                                      c[9] ||
                                      (c[9] = (r) =>
                                        R('agent-verify', Q.value)),
                                  },
                                  [
                                    i(
                                      u,
                                      {
                                        name:
                                          j.value === 'agent-verify'
                                            ? 'check'
                                            : 'copy',
                                        size: 'xs',
                                      },
                                      null,
                                      8,
                                      ['name']
                                    ),
                                    e(
                                      'span',
                                      null,
                                      t(
                                        j.value === 'agent-verify'
                                          ? s(l)('docs.copied')
                                          : s(l)('docs.copy')
                                      ),
                                      1
                                    ),
                                  ]
                                ),
                              ]),
                              e('pre', Cs, [e('code', null, t(Q.value), 1)]),
                            ]))
                          : f('', !0),
                        e(
                          'h3',
                          zs,
                          t(s(l)('docs.agentSetup.examplePromptsTitle')),
                          1
                        ),
                        e('div', As, [
                          (n(!0),
                          d(
                            y,
                            null,
                            z(
                              p.value.examplePrompts,
                              (r, k) => (
                                n(),
                                d(
                                  'div',
                                  {
                                    key: k,
                                    class:
                                      'flex items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-white px-5 py-4 dark:border-dark-700 dark:bg-dark-900/60',
                                  },
                                  [
                                    e('p', Ts, t(r), 1),
                                    e(
                                      'button',
                                      {
                                        type: 'button',
                                        class:
                                          'inline-flex shrink-0 items-center gap-1 rounded-full p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-dark-800 dark:hover:text-white',
                                        'aria-label': s(l)('docs.copy'),
                                        onClick: (G) => R(`prompt-${k}`, r),
                                      },
                                      [
                                        i(
                                          u,
                                          {
                                            name:
                                              j.value === `prompt-${k}`
                                                ? 'check'
                                                : 'copy',
                                            size: 'xs',
                                          },
                                          null,
                                          8,
                                          ['name']
                                        ),
                                      ],
                                      8,
                                      js
                                    ),
                                  ]
                                )
                              )
                            ),
                            128
                          )),
                        ]),
                        p.value.tips.length
                          ? (n(),
                            d('div', Ls, [
                              e(
                                'h3',
                                qs,
                                t(s(l)('docs.agentSetup.tipsTitle')),
                                1
                              ),
                              e('ul', Is, [
                                (n(!0),
                                d(
                                  y,
                                  null,
                                  z(
                                    p.value.tips,
                                    (r) => (n(), d('li', { key: r }, t(r), 1))
                                  ),
                                  128
                                )),
                              ]),
                            ]))
                          : f('', !0),
                      ]),
                      p.value.faq.length
                        ? (n(),
                          d('section', Es, [
                            e('h2', Rs, t(s(l)('docs.agentSetup.faqTitle')), 1),
                            e('div', Ks, [
                              (n(!0),
                              d(
                                y,
                                null,
                                z(
                                  p.value.faq,
                                  (r) => (
                                    n(),
                                    d(
                                      'details',
                                      {
                                        key: r.question,
                                        class:
                                          'agent-details group rounded-2xl border border-slate-200 bg-white dark:border-dark-700 dark:bg-dark-900/50',
                                      },
                                      [
                                        e('summary', Ms, [
                                          e('span', null, t(r.question), 1),
                                          i(u, {
                                            name: 'chevronDown',
                                            size: 'sm',
                                            class:
                                              'shrink-0 text-slate-400 transition-transform group-open:rotate-180',
                                          }),
                                        ]),
                                        e('div', Ps, t(r.answer), 1),
                                      ]
                                    )
                                  )
                                ),
                                128
                              )),
                            ]),
                          ]))
                        : f('', !0),
                      p.value.troubleshooting.length
                        ? (n(),
                          d('section', Us, [
                            e(
                              'h2',
                              Ds,
                              t(
                                s(l)(
                                  'docs.agentSetup.detailTroubleshootingTitle'
                                )
                              ),
                              1
                            ),
                            e('div', Bs, [
                              (n(!0),
                              d(
                                y,
                                null,
                                z(
                                  p.value.troubleshooting,
                                  (r) => (
                                    n(),
                                    d(
                                      'details',
                                      {
                                        key: r.question,
                                        class:
                                          'agent-details group rounded-2xl border border-slate-200 bg-white dark:border-dark-700 dark:bg-dark-900/50',
                                      },
                                      [
                                        e('summary', Os, [
                                          e('span', null, t(r.question), 1),
                                          i(u, {
                                            name: 'chevronDown',
                                            size: 'sm',
                                            class:
                                              'shrink-0 text-slate-400 transition-transform group-open:rotate-180',
                                          }),
                                        ]),
                                        e('div', Fs, t(r.answer), 1),
                                      ]
                                    )
                                  )
                                ),
                                128
                              )),
                            ]),
                          ]))
                        : f('', !0),
                      e('section', Ns, [
                        e(
                          'h2',
                          Gs,
                          t(s(l)('docs.agentSetup.otherAgentsTitle')),
                          1
                        ),
                        e('div', Hs, [
                          (n(!0),
                          d(
                            y,
                            null,
                            z(
                              we.value,
                              (r) => (
                                n(),
                                E(
                                  h,
                                  {
                                    key: r.id,
                                    to: N(r.id),
                                    class:
                                      'agent-card-interactive group flex min-w-0 flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 dark:border-dark-700 dark:bg-dark-900/50',
                                  },
                                  {
                                    default: w(() => [
                                      e('div', Vs, [
                                        e('div', Ws, [
                                          e('span', Ys, [
                                            i(
                                              ke,
                                              {
                                                'icon-key': r.iconKey,
                                                platform: r.platform,
                                                size: 'md',
                                              },
                                              null,
                                              8,
                                              ['icon-key', 'platform']
                                            ),
                                          ]),
                                          e('p', Zs, t(r.name), 1),
                                        ]),
                                        e('p', Js, t(r.summary), 1),
                                      ]),
                                      e('span', Xs, [
                                        e(
                                          'span',
                                          null,
                                          t(s(l)('docs.agentSetup.viewGuide')),
                                          1
                                        ),
                                        i(u, {
                                          name: 'arrowRight',
                                          size: 'xs',
                                          class:
                                            'transition-transform group-hover:translate-x-0.5',
                                        }),
                                      ]),
                                    ]),
                                    _: 2,
                                  },
                                  1032,
                                  ['to']
                                )
                              )
                            ),
                            128
                          )),
                        ]),
                      ]),
                    ],
                    64
                  ))
                : (n(),
                  d(
                    y,
                    { key: 1 },
                    [
                      e('header', Qs, [
                        e('p', el, t(s(l)('docs.category.integrations')), 1),
                        e('h1', tl, t(s(l)('docs.agentSetup.title')), 1),
                        e('p', al, t(s(l)('docs.agentSetup.subtitle')), 1),
                        e('div', sl, [
                          i(
                            h,
                            {
                              to: ce.value,
                              'data-testid': 'agent-overview-keys-cta',
                              class:
                                'inline-flex min-h-12 items-center gap-2.5 rounded-full bg-slate-950 px-7 py-3 text-[15px] font-medium text-white transition hover:bg-slate-800 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-200',
                            },
                            {
                              default: w(() => [
                                i(u, { name: 'key', size: 'sm' }),
                                e(
                                  'span',
                                  null,
                                  t(
                                    ae.isAuthenticated
                                      ? s(l)('docs.agentSetup.openKeys')
                                      : s(l)('docs.agentSetup.signInForKey')
                                  ),
                                  1
                                ),
                              ]),
                              _: 1,
                            },
                            8,
                            ['to']
                          ),
                          e(
                            'a',
                            {
                              href: I.value.ccSwitchUrl,
                              target: '_blank',
                              rel: 'noopener noreferrer',
                              class:
                                'inline-flex min-h-12 items-center gap-2.5 rounded-full border border-slate-300 bg-white px-6 py-3 text-[15px] font-medium text-slate-800 transition hover:border-slate-400 hover:bg-slate-50 dark:border-dark-600 dark:bg-dark-900 dark:text-slate-100 dark:hover:bg-dark-800',
                            },
                            [
                              i(ke, { 'icon-key': 'ccswitch', size: 'sm' }),
                              e(
                                'span',
                                null,
                                t(s(l)('docs.agentSetup.downloadCcSwitch')),
                                1
                              ),
                              i(u, { name: 'externalLink', size: 'xs' }),
                            ],
                            8,
                            ll
                          ),
                        ]),
                        e('div', ol, [
                          i(
                            h,
                            {
                              to: '/model-plaza',
                              'data-testid': 'agent-quick-plaza',
                              class:
                                'inline-flex items-center gap-1.5 transition hover:text-slate-950 dark:hover:text-white',
                            },
                            {
                              default: w(() => [
                                i(u, { name: 'grid', size: 'xs' }),
                                e(
                                  'span',
                                  null,
                                  t(s(l)('docs.agentSetup.browseModelPlaza')),
                                  1
                                ),
                              ]),
                              _: 1,
                            }
                          ),
                          i(
                            h,
                            {
                              to: ue.value,
                              'data-testid': 'agent-quick-usage',
                              class:
                                'inline-flex items-center gap-1.5 transition hover:text-slate-950 dark:hover:text-white',
                            },
                            {
                              default: w(() => [
                                i(u, { name: 'chartBar', size: 'xs' }),
                                e(
                                  'span',
                                  null,
                                  t(s(l)('docs.agentSetup.openUsageRecords')),
                                  1
                                ),
                              ]),
                              _: 1,
                            },
                            8,
                            ['to']
                          ),
                          e(
                            'button',
                            {
                              type: 'button',
                              'data-testid': 'agent-copy-gateway',
                              class:
                                'inline-flex items-center gap-1.5 transition hover:text-slate-950 dark:hover:text-white',
                              title: s(l)('docs.copy'),
                              onClick:
                                c[10] ||
                                (c[10] = (r) =>
                                  R('overview-origin', I.value.origin)),
                            },
                            [
                              i(
                                u,
                                {
                                  name:
                                    j.value === 'overview-origin'
                                      ? 'check'
                                      : 'copy',
                                  size: 'xs',
                                },
                                null,
                                8,
                                ['name']
                              ),
                              e(
                                'span',
                                null,
                                t(
                                  j.value === 'overview-origin'
                                    ? s(l)('docs.copied')
                                    : s(l)('docs.agentSetup.copyGatewayUrl')
                                ),
                                1
                              ),
                              e('code', nl, t(I.value.origin), 1),
                            ],
                            8,
                            rl
                          ),
                        ]),
                      ]),
                      e('section', dl, [
                        e('div', il, [
                          e('div', null, [
                            e(
                              'h2',
                              cl,
                              t(s(l)('docs.agentSetup.workflowSectionTitle')),
                              1
                            ),
                            e(
                              'p',
                              ul,
                              t(
                                s(l)('docs.agentSetup.workflowSectionSubtitle')
                              ),
                              1
                            ),
                          ]),
                        ]),
                        e('div', pl, [
                          e('ol', xl, [
                            (n(!0),
                            d(
                              y,
                              null,
                              z(
                                I.value.siteWorkflowSteps,
                                (r, k) => (
                                  n(),
                                  d('li', { key: r.step, class: 'min-w-0' }, [
                                    e(
                                      'button',
                                      {
                                        type: 'button',
                                        'data-testid': `workflow-step-${k + 1}`,
                                        'aria-pressed': q.value === k,
                                        class: S([
                                          'group flex w-full items-start gap-4 rounded-2xl border p-5 text-left transition',
                                          q.value === k
                                            ? 'border-blue-500/70 bg-blue-50/55 shadow-xs dark:border-blue-400/50 dark:bg-blue-500/[0.09]'
                                            : 'border-slate-200/90 bg-white hover:border-slate-300 dark:border-dark-700/90 dark:bg-dark-900/55 dark:hover:border-dark-600',
                                        ]),
                                        onClick: (G) => (q.value = k),
                                      },
                                      [
                                        e(
                                          'span',
                                          {
                                            class: S([
                                              'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-mono text-xs font-semibold transition',
                                              q.value === k
                                                ? 'bg-blue-600 text-white dark:bg-blue-500'
                                                : 'bg-slate-100 text-slate-500 dark:bg-dark-800 dark:text-slate-400',
                                            ]),
                                          },
                                          t(r.step),
                                          3
                                        ),
                                        e('div', ml, [
                                          e('div', hl, [
                                            e('h3', gl, t(r.title), 1),
                                          ]),
                                          e(
                                            'p',
                                            {
                                              class: S([
                                                'mt-1.5 text-[14px] leading-6 transition-colors',
                                                q.value === k
                                                  ? 'text-slate-700 dark:text-slate-200'
                                                  : 'text-slate-500 dark:text-slate-400',
                                              ]),
                                            },
                                            t(r.description),
                                            3
                                          ),
                                        ]),
                                      ],
                                      10,
                                      bl
                                    ),
                                  ])
                                )
                              ),
                              128
                            )),
                          ]),
                          e('div', kl, [
                            e('div', fl, [
                              e('div', vl, [
                                e(
                                  'span',
                                  _l,
                                  ' STEP ' +
                                    t(pe.value.step) +
                                    ' · ' +
                                    t(pe.value.where),
                                  1
                                ),
                                q.value === 2
                                  ? (n(),
                                    d('div', yl, [
                                      e(
                                        'button',
                                        {
                                          type: 'button',
                                          role: 'tab',
                                          'data-testid':
                                            'step3-shot-tab-receipt',
                                          'aria-selected':
                                            B.value === 'receipt',
                                          class: S([
                                            'rounded-full px-3 py-1 text-xs font-medium transition',
                                            B.value === 'receipt'
                                              ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                                              : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white',
                                          ]),
                                          onClick:
                                            c[11] ||
                                            (c[11] = (r) =>
                                              (B.value = 'receipt')),
                                        },
                                        t(
                                          s(l)('docs.agentSetup.tabReceiptShot')
                                        ),
                                        11,
                                        wl
                                      ),
                                      e(
                                        'button',
                                        {
                                          type: 'button',
                                          role: 'tab',
                                          'data-testid': 'step3-shot-tab-modal',
                                          'aria-selected': B.value === 'modal',
                                          class: S([
                                            'rounded-full px-3 py-1 text-xs font-medium transition',
                                            B.value === 'modal'
                                              ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                                              : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white',
                                          ]),
                                          onClick:
                                            c[12] ||
                                            (c[12] = (r) =>
                                              (B.value = 'modal')),
                                        },
                                        t(s(l)('docs.agentSetup.tabModalShot')),
                                        11,
                                        Sl
                                      ),
                                    ]))
                                  : f('', !0),
                              ]),
                              e('figure', null, [
                                e(
                                  'button',
                                  {
                                    type: 'button',
                                    'data-testid': 'overview-active-shot',
                                    class:
                                      'group relative block w-full overflow-hidden rounded-2xl border border-slate-200 bg-white text-left transition hover:border-blue-400 dark:border-dark-700 dark:bg-slate-950',
                                    onClick:
                                      c[13] || (c[13] = (r) => T(te.value)),
                                  },
                                  [
                                    (n(),
                                    d(
                                      'img',
                                      {
                                        key: te.value.src,
                                        src: te.value.src,
                                        alt: te.value.alt,
                                        class: S([
                                          'stage-shot-enter block aspect-[16/10] w-full object-cover',
                                          [
                                            q.value === 2
                                              ? 'object-center'
                                              : 'object-top',
                                            q.value === 0
                                              ? ''
                                              : 'agent-shot-light',
                                          ],
                                        ]),
                                      },
                                      null,
                                      10,
                                      $l
                                    )),
                                    e('span', Cl, [
                                      i(u, { name: 'search', size: 'xs' }),
                                      O(
                                        ' ' +
                                          t(
                                            s(l)(
                                              'docs.agentSetup.screenshotZoomHint'
                                            )
                                          ),
                                        1
                                      ),
                                    ]),
                                  ]
                                ),
                                e('figcaption', zl, [
                                  e('span', Al, t(te.value.caption), 1),
                                  q.value === 0
                                    ? (n(),
                                      d(
                                        'a',
                                        {
                                          key: 0,
                                          href: I.value.ccSwitchUrl,
                                          target: '_blank',
                                          rel: 'noopener noreferrer',
                                          class:
                                            'inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-slate-300 bg-white px-4 py-1.5 text-[13px] font-medium text-slate-800 transition hover:bg-slate-50 dark:border-dark-600 dark:bg-dark-950 dark:text-slate-100 dark:hover:bg-dark-800',
                                        },
                                        [
                                          e(
                                            'span',
                                            null,
                                            t(
                                              s(l)(
                                                'docs.agentSetup.downloadCcSwitch'
                                              )
                                            ),
                                            1
                                          ),
                                          i(u, {
                                            name: 'externalLink',
                                            size: 'xs',
                                          }),
                                        ],
                                        8,
                                        Tl
                                      ))
                                    : q.value === 1 || q.value === 2
                                      ? (n(),
                                        E(
                                          h,
                                          {
                                            key: 1,
                                            to: ce.value,
                                            class:
                                              'inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full bg-blue-600 px-4 py-1.5 text-[13px] font-medium text-white transition hover:bg-blue-700',
                                          },
                                          {
                                            default: w(() => [
                                              i(u, { name: 'key', size: 'xs' }),
                                              e(
                                                'span',
                                                null,
                                                t(
                                                  ae.isAuthenticated
                                                    ? s(l)(
                                                        'docs.agentSetup.openKeys'
                                                      )
                                                    : s(l)(
                                                        'docs.agentSetup.signInForKey'
                                                      )
                                                ),
                                                1
                                              ),
                                            ]),
                                            _: 1,
                                          },
                                          8,
                                          ['to']
                                        ))
                                      : (n(),
                                        E(
                                          h,
                                          {
                                            key: 2,
                                            to: ue.value,
                                            class:
                                              'inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-slate-300 bg-white px-4 py-1.5 text-[13px] font-medium text-slate-800 transition hover:bg-slate-50 dark:border-dark-600 dark:bg-dark-950 dark:text-slate-100 dark:hover:bg-dark-800',
                                          },
                                          {
                                            default: w(() => [
                                              i(u, {
                                                name: 'chartBar',
                                                size: 'xs',
                                              }),
                                              e(
                                                'span',
                                                null,
                                                t(
                                                  s(l)(
                                                    'docs.agentSetup.openUsageRecords'
                                                  )
                                                ),
                                                1
                                              ),
                                            ]),
                                            _: 1,
                                          },
                                          8,
                                          ['to']
                                        )),
                                ]),
                              ]),
                            ]),
                          ]),
                        ]),
                      ]),
                      e('section', jl, [
                        e('div', Ll, [
                          e('div', null, [
                            e(
                              'h2',
                              ql,
                              t(s(l)('docs.agentSetup.pickTitle')),
                              1
                            ),
                            e(
                              'p',
                              Il,
                              t(s(l)('docs.agentSetup.pickDescription')),
                              1
                            ),
                          ]),
                          e(
                            'span',
                            El,
                            t(
                              s(l)('docs.agentSetup.matchedCount', {
                                count: X.value.length,
                                total: I.value.agents.length,
                              })
                            ),
                            1
                          ),
                        ]),
                        e(
                          'div',
                          {
                            class: 'mt-6 flex flex-wrap items-center gap-2.5',
                            role: 'group',
                            'aria-label': s(l)(
                              'docs.agentSetup.filterByWorkflow'
                            ),
                          },
                          [
                            (n(!0),
                            d(
                              y,
                              null,
                              z(
                                oe.value,
                                (r) => (
                                  n(),
                                  d(
                                    'button',
                                    {
                                      key: r.key,
                                      type: 'button',
                                      'data-testid': `agent-filter-${r.key}`,
                                      'aria-pressed': Y.value === r.key,
                                      class: S([
                                        'inline-flex min-h-10 items-center gap-2 rounded-full border px-4.5 py-2 text-[14px] font-medium transition',
                                        Y.value === r.key
                                          ? 'border-slate-950 bg-slate-950 text-white dark:border-white dark:bg-white dark:text-slate-950'
                                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-950 dark:border-dark-700 dark:bg-dark-900 dark:text-slate-300 dark:hover:text-white',
                                      ]),
                                      onClick: (k) => (Y.value = r.key),
                                    },
                                    [
                                      e('span', null, t(r.label), 1),
                                      e('span', Ml, t(r.count), 1),
                                    ],
                                    10,
                                    Kl
                                  )
                                )
                              ),
                              128
                            )),
                          ],
                          8,
                          Rl
                        ),
                        X.value.length
                          ? (n(),
                            d('div', Pl, [
                              (n(!0),
                              d(
                                y,
                                null,
                                z(
                                  X.value,
                                  (r) => (
                                    n(),
                                    E(
                                      h,
                                      {
                                        key: r.id,
                                        to: N(r.id),
                                        'data-testid': `agent-card-${r.id}`,
                                        class:
                                          'agent-card-interactive group flex min-w-0 flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-6 dark:border-dark-700 dark:bg-dark-900/70 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] sm:p-7',
                                      },
                                      {
                                        default: w(() => [
                                          e('div', Ul, [
                                            e('div', Dl, [
                                              e('div', Bl, [
                                                e('span', Ol, [
                                                  i(
                                                    ke,
                                                    {
                                                      'icon-key': r.iconKey,
                                                      platform: r.platform,
                                                      size: 'md',
                                                    },
                                                    null,
                                                    8,
                                                    ['icon-key', 'platform']
                                                  ),
                                                ]),
                                                e('h3', Fl, t(r.name), 1),
                                              ]),
                                              r.ccSwitch.supported
                                                ? (n(),
                                                  d(
                                                    'span',
                                                    Nl,
                                                    t(
                                                      s(l)(
                                                        'docs.agentSetup.ccsImportBadge'
                                                      )
                                                    ),
                                                    1
                                                  ))
                                                : f('', !0),
                                            ]),
                                            e('p', Gl, t(r.summary), 1),
                                          ]),
                                          e('div', Hl, [
                                            e('span', Vl, [
                                              e(
                                                'span',
                                                null,
                                                t(
                                                  s(l)(
                                                    'docs.agentSetup.viewGuide'
                                                  )
                                                ),
                                                1
                                              ),
                                              i(u, {
                                                name: 'arrowRight',
                                                size: 'xs',
                                                class:
                                                  'transition-transform group-hover:translate-x-0.5',
                                              }),
                                            ]),
                                          ]),
                                        ]),
                                        _: 2,
                                      },
                                      1032,
                                      ['to', 'data-testid']
                                    )
                                  )
                                ),
                                128
                              )),
                            ]))
                          : (n(),
                            d('div', Wl, [
                              e(
                                'p',
                                Yl,
                                t(s(l)('docs.agentSetup.noMatchingAgents')),
                                1
                              ),
                              e(
                                'button',
                                {
                                  type: 'button',
                                  'data-testid': 'agent-clear-filter',
                                  class:
                                    'mt-4 rounded-full border border-slate-200 px-5 py-2 text-[14px] font-medium text-slate-700 hover:bg-slate-50 dark:border-dark-700 dark:text-slate-200 dark:hover:bg-dark-800',
                                  onClick:
                                    c[14] || (c[14] = (r) => (Y.value = 'all')),
                                },
                                t(s(l)('docs.agentSetup.clearFilter')),
                                1
                              ),
                            ])),
                      ]),
                      e('section', Zl, [
                        e(
                          'h2',
                          Jl,
                          t(s(l)('docs.agentSetup.troubleshootingTitle')),
                          1
                        ),
                        e('div', Xl, [
                          e('details', Ql, [
                            e('summary', eo, [
                              e(
                                'span',
                                null,
                                t(s(l)('docs.agentSetup.compareTitle')),
                                1
                              ),
                              i(u, {
                                name: 'chevronDown',
                                size: 'sm',
                                class:
                                  'shrink-0 text-slate-400 transition-transform group-open:rotate-180',
                              }),
                            ]),
                            e('div', to, [
                              e('table', ao, [
                                e('thead', so, [
                                  e('tr', null, [
                                    e(
                                      'th',
                                      lo,
                                      t(s(l)('docs.agentSetup.colAgent')),
                                      1
                                    ),
                                    e(
                                      'th',
                                      oo,
                                      t(s(l)('docs.agentSetup.colSiteGroup')),
                                      1
                                    ),
                                    e(
                                      'th',
                                      ro,
                                      t(s(l)('docs.agentSetup.colCcSwitch')),
                                      1
                                    ),
                                    e(
                                      'th',
                                      no,
                                      t(s(l)('docs.agentSetup.colBaseUrl')),
                                      1
                                    ),
                                  ]),
                                ]),
                                e('tbody', null, [
                                  (n(!0),
                                  d(
                                    y,
                                    null,
                                    z(
                                      I.value.agents,
                                      (r) => (
                                        n(),
                                        d(
                                          'tr',
                                          {
                                            key: r.id,
                                            class:
                                              'border-t border-slate-200 transition hover:bg-slate-50/70 dark:border-dark-700 dark:hover:bg-dark-900/50',
                                          },
                                          [
                                            e('td', io, [
                                              i(
                                                h,
                                                {
                                                  to: N(r.id),
                                                  class:
                                                    'inline-flex items-center gap-2.5 whitespace-nowrap text-blue-600 hover:underline dark:text-blue-400',
                                                },
                                                {
                                                  default: w(() => [
                                                    i(
                                                      ke,
                                                      {
                                                        'icon-key': r.iconKey,
                                                        platform: r.platform,
                                                        size: 'sm',
                                                      },
                                                      null,
                                                      8,
                                                      ['icon-key', 'platform']
                                                    ),
                                                    e(
                                                      'span',
                                                      null,
                                                      t(r.name),
                                                      1
                                                    ),
                                                  ]),
                                                  _: 2,
                                                },
                                                1032,
                                                ['to']
                                              ),
                                            ]),
                                            e(
                                              'td',
                                              co,
                                              t(r.siteGroupAdvice),
                                              1
                                            ),
                                            e('td', uo, [
                                              r.ccSwitch.supported
                                                ? (n(),
                                                  d('span', po, [
                                                    i(u, {
                                                      name: 'bolt',
                                                      size: 'xs',
                                                    }),
                                                    O(
                                                      ' ' +
                                                        t(
                                                          r.ccSwitch.appIds.join(
                                                            ', '
                                                          )
                                                        ),
                                                      1
                                                    ),
                                                  ]))
                                                : (n(),
                                                  d(
                                                    'span',
                                                    xo,
                                                    t(
                                                      s(l)(
                                                        'docs.agentSetup.inAppSettings'
                                                      )
                                                    ),
                                                    1
                                                  )),
                                            ]),
                                            e('td', bo, [
                                              e('code', mo, t(r.baseUrl), 1),
                                            ]),
                                          ]
                                        )
                                      )
                                    ),
                                    128
                                  )),
                                ]),
                              ]),
                            ]),
                          ]),
                          (n(!0),
                          d(
                            y,
                            null,
                            z(
                              I.value.globalTroubleshooting,
                              (r) => (
                                n(),
                                d(
                                  'details',
                                  {
                                    key: r.question,
                                    class:
                                      'agent-details group rounded-2xl border border-slate-200 bg-white dark:border-dark-700 dark:bg-dark-900/55',
                                  },
                                  [
                                    e('summary', ho, [
                                      e('span', null, t(r.question), 1),
                                      i(u, {
                                        name: 'chevronDown',
                                        size: 'sm',
                                        class:
                                          'shrink-0 text-slate-400 transition-transform group-open:rotate-180',
                                      }),
                                    ]),
                                    e('div', go, t(r.answer), 1),
                                  ]
                                )
                              )
                            ),
                            128
                          )),
                        ]),
                      ]),
                    ],
                    64
                  )),
              (n(),
              E(pt, { to: 'body' }, [
                i(
                  Xe,
                  { name: 'agent-lightbox' },
                  {
                    default: w(() => [
                      P.value
                        ? (n(),
                          d(
                            'div',
                            {
                              key: 0,
                              'data-testid': 'agent-screenshot-lightbox',
                              role: 'dialog',
                              'aria-modal': 'true',
                              'aria-label': P.value.alt,
                              class:
                                'agent-lightbox-backdrop fixed inset-0 z-70 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm sm:p-8',
                              onClick: _e(xe, ['self']),
                            },
                            [
                              e('div', fo, [
                                e('div', vo, [
                                  e('p', _o, t(P.value.caption), 1),
                                  e(
                                    'button',
                                    {
                                      type: 'button',
                                      'data-testid': 'agent-lightbox-close',
                                      class:
                                        'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-400 transition-colors duration-150 hover:bg-dark-800 hover:text-white active:scale-[0.95]',
                                      'aria-label': s(l)(
                                        'docs.agentSetup.closePreview'
                                      ),
                                      onClick: xe,
                                    },
                                    [i(u, { name: 'x', size: 'sm' })],
                                    8,
                                    yo
                                  ),
                                ]),
                                e('div', wo, [
                                  e(
                                    'img',
                                    {
                                      src: P.value.src,
                                      alt: P.value.alt,
                                      class:
                                        'mx-auto block max-h-[80vh] w-auto rounded-xl object-contain',
                                    },
                                    null,
                                    8,
                                    So
                                  ),
                                ]),
                              ]),
                            ],
                            8,
                            ko
                          ))
                        : f('', !0),
                    ]),
                    _: 1,
                  }
                ),
              ])),
            ])
          )
        }
      )
    },
  }),
  Co = et($o, [['__scopeId', 'data-v-9de02f05']]),
  zo = {
    class:
      'api-docs min-h-screen bg-white text-slate-900 dark:bg-dark-950 dark:text-slate-100',
  },
  Ao = {
    href: '#docs-content',
    class:
      'sr-only z-60 rounded-md bg-blue-600 px-4 py-3 text-sm text-white focus:not-sr-only focus:fixed focus:left-4 focus:top-4',
  },
  To = {
    class:
      'docs-header sticky top-0 z-40 border-b border-slate-200/90 bg-white/85 backdrop-blur-md backdrop-saturate-150 dark:border-dark-700/90 dark:bg-dark-950/82',
  },
  jo = { class: 'flex h-14 items-center justify-between gap-4 px-5 sm:px-7' },
  Lo = ['src'],
  qo = { class: 'truncate' },
  Io = ['aria-label'],
  Eo = { class: 'hidden font-medium sm:block', 'aria-current': 'page' },
  Ro = ['aria-label'],
  Ko = {
    class:
      'flex h-12 items-center gap-6 overflow-x-auto border-t border-slate-100 px-5 text-[14px] dark:border-dark-800 sm:px-7',
  },
  Mo = ['aria-expanded', 'aria-label'],
  Po = ['aria-label'],
  Uo = ['inert', 'aria-label'],
  Do = { class: 'relative block' },
  Bo = ['placeholder', 'aria-label'],
  Oo = ['data-testid'],
  Fo = { class: 'm-0' },
  No = ['data-testid', 'aria-expanded', 'aria-controls', 'onClick'],
  Go = { class: 'flex min-w-0 items-center gap-2' },
  Ho = { class: 'truncate' },
  Vo = {
    key: 0,
    class: 'h-1.5 w-1.5 shrink-0 rounded-full bg-blue-600 dark:bg-blue-400',
    'aria-hidden': 'true',
  },
  Wo = { class: 'flex shrink-0 items-center gap-1.5' },
  Yo = {
    class:
      'text-[11px] font-medium tabular-nums text-slate-400 dark:text-slate-500',
  },
  Zo = ['id', 'data-testid'],
  Jo = {
    class:
      'ml-3 mt-1 space-y-0.5 border-l border-slate-200/85 pb-2 pl-2.5 dark:border-dark-800',
  },
  Xo = { key: 0, class: 'px-3 text-sm text-slate-500' },
  Qo = { class: 'lg:pl-[272px]' },
  er = {
    class:
      'mb-3 text-[13px] font-medium tracking-wide text-blue-600 dark:text-blue-400',
  },
  tr = {
    class:
      'text-[34px] font-semibold leading-[1.15] tracking-[-0.025em] sm:text-[40px]',
  },
  ar = {
    class:
      'mt-5 text-[16px] leading-8 text-slate-600 dark:text-slate-300 sm:text-[17px]',
  },
  sr = {
    key: 0,
    class: 'mt-6 flex flex-wrap items-center gap-3',
    'data-testid': 'docs-quick-actions',
  },
  lr = {
    key: 0,
    class: 'mb-12 grid grid-cols-1 gap-3.5 sm:grid-cols-2',
    'data-testid': 'docs-summary-cards',
  },
  or = ['href', 'data-testid', 'onClick'],
  rr = { class: 'flex items-start justify-between gap-2.5' },
  nr = {
    class:
      'text-[15px] font-semibold leading-snug text-slate-900 transition-colors group-hover:text-blue-600 dark:text-slate-100 dark:group-hover:text-blue-400',
  },
  dr = { key: 0, class: 'mt-2.5 flex items-center justify-between gap-2' },
  ir = { class: 'flex min-w-0 flex-1 items-center gap-1.5' },
  cr = ['title'],
  ur = {
    class: 'mt-2 text-[13.5px] leading-6 text-slate-600 dark:text-slate-400',
  },
  pr = ['id'],
  xr = {
    class: 'mb-4 text-[22px] font-semibold tracking-[-0.02em] sm:text-[24px]',
  },
  br = ['href', 'onClick'],
  mr = ['data-testid'],
  hr = {
    class:
      'min-w-0 break-all rounded-md bg-white px-2.5 py-1 font-mono text-[13px] text-slate-800 ring-1 ring-inset ring-slate-200/80 dark:bg-dark-950 dark:text-slate-100 dark:ring-dark-700',
  },
  gr = ['data-testid', 'title', 'aria-label', 'onClick'],
  kr = ['data-testid'],
  fr = { class: 'min-w-0' },
  vr = {
    class: 'text-[15px] font-semibold text-slate-900 dark:text-slate-100',
  },
  _r = {
    class: 'mt-1 text-[14px] leading-6 text-slate-600 dark:text-slate-300',
  },
  yr = {
    key: 3,
    class:
      'my-6 overflow-x-auto rounded-2xl border border-slate-200 dark:border-dark-700',
  },
  wr = { class: 'w-full border-collapse text-left text-[14px]' },
  Sr = { class: 'bg-slate-50 text-xs text-slate-500 dark:bg-dark-900' },
  $r = { class: 'min-w-[160px] px-5 py-3.5 font-medium sm:w-[30%]' },
  Cr = { class: 'px-5 py-3.5 font-medium' },
  zr = { class: 'px-5 py-4' },
  Ar = {
    class:
      'inline-block max-w-full rounded-md bg-slate-100 px-2 py-1 font-mono text-[13px] leading-5 tabular-nums [overflow-wrap:anywhere] dark:bg-dark-800',
  },
  Tr = { class: 'mt-2 text-xs text-slate-400' },
  jr = { key: 0, class: 'ml-1.5 font-medium text-rose-500' },
  Lr = {
    class:
      'wrap-break-word px-5 py-4 leading-7 text-slate-600 dark:text-slate-300',
  },
  qr = {
    key: 4,
    class:
      'docs-code my-6 overflow-hidden rounded-2xl border border-slate-200 bg-[#f8f9fb] dark:border-dark-700 dark:bg-dark-900',
  },
  Ir = {
    class:
      'flex min-h-12 items-center justify-between gap-3 border-b border-slate-200 px-3.5 dark:border-dark-700',
  },
  Er = ['aria-label'],
  Rr = ['aria-pressed', 'onClick'],
  Kr = ['data-testid', 'title', 'aria-label', 'onClick'],
  Mr = { class: 'hidden sm:inline' },
  Pr = {
    class:
      'overflow-x-auto p-5 text-[13px] leading-7 text-slate-700 dark:text-slate-200',
  },
  Ur = { key: 5, class: 'mt-4 flex flex-wrap items-center gap-x-5 gap-y-2' },
  Dr = ['href'],
  Br = ['aria-label'],
  Or = { class: 'mb-1.5 block text-xs text-slate-400' },
  Fr = { class: 'text-[15px] font-medium' },
  Nr = { key: 1 },
  Gr = { class: 'mb-1.5 block text-xs text-slate-400' },
  Hr = { class: 'text-[15px] font-medium' },
  Vr = {
    class:
      'mt-10 flex flex-wrap items-center justify-between gap-3 pb-4 text-xs text-slate-400',
  },
  Wr = { class: 'font-mono' },
  Yr = { class: 'hidden xl:block' },
  Zr = ['aria-label'],
  Jr = { class: 'mb-4 font-medium text-slate-500' },
  Xr = {
    class: 'space-y-3 border-l border-slate-200 py-1 pl-4 dark:border-dark-700',
  },
  Qr = ['href', 'aria-current', 'onClick'],
  en = Ve({
    __name: 'DocsView',
    setup(ae) {
      const H = xt(),
        se = mt(),
        F = wt(),
        l = St(),
        { t: m, locale: ye } = tt(),
        { copyToClipboard: Y } = Qe(),
        q = ft(typeof window < 'u' ? window.location.origin : ''),
        Z = v(() => {
          var a
          return vt(
            F.apiBaseUrl ||
              ((a = F.cachedPublicSettings) == null ? void 0 : a.api_base_url),
            q
          )
        }),
        M = v(() => _t(ye.value, q)),
        g = v(() => yt(M.value, H.query.page)),
        B = v(() => g.value.id === 'agent-setup'),
        P = v(() => (typeof H.query.agent == 'string' ? H.query.agent : '')),
        j = L([]),
        J = v(() =>
          B.value && j.value.length
            ? j.value
            : g.value.sections.map((a) => ({ id: a.id, title: a.title }))
        )
      function I(a) {
        j.value = a
      }
      const p = v(() => {
          var a
          return (
            ((a = F.cachedPublicSettings) == null ? void 0 : a.site_name) ||
            F.siteName ||
            'Sub2API'
          )
        }),
        we = v(() => {
          var a
          return zt(
            ((a = F.cachedPublicSettings) == null ? void 0 : a.site_logo) ||
              F.siteLogo ||
              '',
            { allowRelative: !0, allowDataUrl: !0 }
          )
        }),
        ce = v(() => {
          var a
          return (
            ((a = F.cachedPublicSettings) == null
              ? void 0
              : a.model_plaza_enabled) === !0
          )
        }),
        ue = v(() =>
          l.isAuthenticated
            ? { path: '/model-plaza', query: { embedded: '1' } }
            : '/model-plaza'
        ),
        Se = v(() =>
          l.isAuthenticated
            ? l.isAdminObserver
              ? '/admin/usage'
              : l.isAdmin
                ? '/admin/dashboard'
                : '/dashboard'
            : '/login'
        ),
        ve = [
          'start',
          'guides',
          'media',
          'integrations',
          'account',
          'reference',
          'tools',
        ],
        N = L(''),
        $ = L(''),
        U = L(!1),
        pe = L(null),
        te = L(!1),
        T =
          typeof window < 'u' ? window.matchMedia('(min-width: 1024px)') : null,
        xe = L((T == null ? void 0 : T.matches) ?? !0),
        fe = L(
          typeof document < 'u' &&
            document.documentElement.classList.contains('dark')
        ),
        be = qe({}),
        le = L(''),
        me = L('')
      let oe, X, re
      const Q = new Set(),
        $e = {
          curl: 'cURL',
          python: 'Python',
          node: 'Node.js',
          json: 'JSON',
          toml: 'TOML',
          shell: 'Shell',
        },
        R = qe(new Set([g.value.category])),
        ne = new Set(),
        b = qe(new Set()),
        c = v(() => N.value.trim().length > 0)
      let h = null,
        r = !1
      function k(a) {
        return c.value ? !b.has(a) : R.has(a)
      }
      function G(a) {
        ;((h = null),
          (r = !1),
          c.value
            ? b.has(a)
              ? b.delete(a)
              : b.add(a)
            : R.has(a)
              ? (R.delete(a), ne.delete(a))
              : (R.add(a), a !== g.value.category && ne.add(a)),
          ie(ee))
      }
      function de(a) {
        const x = N.value.length > 0
        x && ((N.value = ''), b.clear())
        const _ = R.has(a)
        ;(R.add(a),
          (h = a),
          (r = !_ && !x),
          (a === g.value.category || x) && ie(ge))
      }
      function Ee(a) {
        if (h === a) {
          ;((h = null), (r = !1), ge())
          return
        }
        ee()
      }
      function at() {
        if (h && k(h)) {
          ;(r || (h = null), ge())
          return
        }
        ee()
      }
      function st(a, x) {
        return x
          ? [
              a.title,
              a.description,
              ...(a.summaryCards || []).flatMap((A) => [
                A.title,
                A.subtitle,
                A.path || '',
              ]),
              ...a.sections.flatMap((A) => {
                var V
                return [
                  A.title,
                  ((V = A.endpoint) == null ? void 0 : V.path) || '',
                  ...(A.paragraphs || []),
                  A.note || '',
                  ...(A.fields || []).flatMap((D) => [
                    D.name,
                    D.type,
                    D.description,
                  ]),
                  ...(A.links || []).map((D) => D.label),
                ]
              }),
            ]
              .join(' ')
              .toLowerCase()
              .includes(x)
          : !0
      }
      const Ce = v(() => {
          const a = N.value.trim().toLowerCase()
          return ve
            .map((x) => ({
              category: x,
              pages: M.value.filter((_) => _.category === x && st(_, a)),
            }))
            .filter((x) => x.pages.length)
        }),
        Re = v(() => M.value.findIndex((a) => a.id === g.value.id)),
        ze = v(() => M.value[Re.value - 1]),
        Ae = v(() => M.value[Re.value + 1]),
        he = (a) => ({ path: '/docs', query: { page: a } }),
        lt = (a) => {
          var x
          return (
            ((x = M.value.find((_) => _.category === a)) == null
              ? void 0
              : x.id) || 'quick-start'
          )
        },
        Te = (a) => Object.keys(a.examples || {}),
        je = (a) => (Te(a).includes(be[a.id]) ? be[a.id] : Te(a)[0]),
        Ke = (a) => {
          var x
          return ((x = a.examples) == null ? void 0 : x[je(a)]) || ''
        },
        ot = $t()
      W(ot.isDark, (a) => {
        fe.value = a
      })
      function rt() {
        Ct()
      }
      function Me(a) {
        switch (a) {
          case 'GET':
            return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'
          case 'POST':
            return 'bg-blue-50 text-blue-700 dark:bg-blue-500/10 dark:text-blue-300'
          case 'PUT':
            return 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300'
          case 'DELETE':
            return 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300'
          default:
            return 'bg-slate-100 text-slate-700 dark:bg-dark-800 dark:text-slate-200'
        }
      }
      function Pe(a) {
        return a.kind === 'createKey'
          ? l.isAuthenticated
            ? { path: '/keys', query: { action: 'create' } }
            : { path: '/login', query: { redirect: '/keys?action=create' } }
          : a.kind === 'manageKeys'
            ? l.isAuthenticated
              ? '/keys'
              : { path: '/login', query: { redirect: '/keys' } }
            : he(a.page || 'quick-start')
      }
      function Ue(a) {
        return a.kind !== 'doc' && !l.isAuthenticated && a.unauthenticatedLabel
          ? a.unauthenticatedLabel
          : a.label
      }
      function nt(a) {
        return a.kind === 'createKey'
          ? 'docs-quick-create-key'
          : a.kind === 'manageKeys'
            ? 'docs-quick-manage-keys'
            : `docs-quick-doc-${a.page || 'link'}`
      }
      function dt(a) {
        switch (a) {
          case 'primary':
            return 'bg-blue-600 px-5 py-2 text-white shadow-xs hover:bg-blue-700 dark:bg-blue-500 dark:text-white dark:hover:bg-blue-400'
          case 'secondary':
            return 'border border-slate-200/90 bg-white px-4.5 py-2 text-slate-700 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-950 dark:border-dark-700 dark:bg-dark-900 dark:text-slate-200 dark:hover:border-dark-600 dark:hover:bg-dark-800 dark:hover:text-white'
          default:
            return 'px-3.5 py-2 text-slate-600 hover:bg-slate-100/80 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-dark-800/80 dark:hover:text-white'
        }
      }
      function it(a) {
        switch (a) {
          case 'emerald':
            return 'bg-emerald-50 text-emerald-700 ring-emerald-200/80 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/25'
          case 'amber':
            return 'bg-amber-50 text-amber-700 ring-amber-200/80 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/25'
          case 'blue':
            return 'bg-blue-50 text-blue-700 ring-blue-200/80 dark:bg-blue-500/10 dark:text-blue-300 dark:ring-blue-500/25'
          default:
            return 'bg-slate-100 text-slate-600 ring-slate-200/80 dark:bg-dark-800 dark:text-slate-300 dark:ring-dark-700'
        }
      }
      function ee() {
        const a = pe.value
        te.value = !!a && a.scrollHeight - a.scrollTop - a.clientHeight > 4
      }
      function ge() {
        const a = pe.value
        if (!a || !k(g.value.category)) {
          ee()
          return
        }
        const x = a.querySelector('[aria-current="page"]')
        if (!x) {
          ee()
          return
        }
        const _ = x.offsetTop - a.offsetTop
        ;((_ < a.scrollTop ||
          _ + x.offsetHeight > a.scrollTop + a.clientHeight) &&
          (a.scrollTop = Math.max(
            0,
            _ - a.clientHeight / 2 + x.offsetHeight / 2
          )),
          ee())
      }
      function De(a) {
        ;((xe.value = a.matches), ie(ee))
      }
      function Be(a) {
        a.key === 'Escape' && (U.value = !1)
      }
      async function ct(a) {
        ;(await Y(Ke(a), m('docs.copied'))) &&
          ((le.value = a.id),
          oe && clearTimeout(oe),
          (oe = setTimeout(() => {
            le.value = ''
          }, 2e3)))
      }
      async function ut(a) {
        a.endpoint &&
          (await Y(`${q}${a.endpoint.path}`, m('docs.copied'))) &&
          ((me.value = a.id),
          X && clearTimeout(X),
          (X = setTimeout(() => {
            me.value = ''
          }, 2e3)))
      }
      async function Le(a) {
        var _
        const x = { page: g.value.id }
        ;(B.value && P.value && (x.agent = P.value),
          await se.replace({ path: '/docs', query: x, hash: `#${a}` }),
          (_ = document.getElementById(a)) == null ||
            _.scrollIntoView({
              behavior: window.matchMedia('(prefers-reduced-motion: reduce)')
                .matches
                ? 'auto'
                : 'smooth',
              block: 'start',
            }))
      }
      function Oe() {
        ;(re == null || re.disconnect(), (re = void 0), Q.clear())
      }
      function Fe() {
        if (
          (Oe(),
          ($.value = ''),
          typeof window > 'u' || typeof IntersectionObserver > 'u')
        )
          return
        const x = J.value
          .map((A) => document.getElementById(A.id))
          .filter((A) => A !== null)
        if (!x.length) return
        const _ = new IntersectionObserver(
          (A) => {
            for (const D of A)
              D.isIntersecting ? Q.add(D.target.id) : Q.delete(D.target.id)
            const V = J.value.find((D) => Q.has(D.id))
            V ? ($.value = V.id) : Q.size || ($.value = '')
          },
          { rootMargin: '-96px 0px -60% 0px', threshold: 0 }
        )
        ;(x.forEach((A) => _.observe(A)), (re = _))
      }
      return (
        W(N, () => {
          b.clear()
        }),
        W(
          () => g.value.category,
          (a, x) => {
            const _ = k(a),
              A = !!(x && x !== a && !ne.has(x) && k(x))
            if (
              (x && x !== a && !ne.has(x) && R.delete(x),
              R.add(a),
              ne.delete(a),
              !_ || A)
            ) {
              const V = h === a && r
              ;((h = a), (r = !_ || V))
            }
          }
        ),
        W(U, (a) => {
          a && ie(ge)
        }),
        W([() => g.value.id, P], async () => {
          ;(await ie(), Fe(), ge())
        }),
        W(Ce, async () => {
          ;(await ie(), ee())
        }),
        W(
          () => H.query.page,
          async () => {
            var a
            ;((U.value = !1),
              (le.value = ''),
              (me.value = ''),
              await ie(),
              H.hash &&
                ((a = document.getElementById(H.hash.slice(1))) == null ||
                  a.scrollIntoView({ block: 'start' })))
          }
        ),
        W(
          [() => g.value.title, p],
          () => {
            typeof document < 'u' &&
              (document.title = `${g.value.title} · ${m('docs.title')} - ${p.value}`)
          },
          { immediate: !0 }
        ),
        We(() => {
          var a, x
          ;((a = T == null ? void 0 : T.addEventListener) == null ||
            a.call(T, 'change', De),
            document.addEventListener('keydown', Be),
            Fe(),
            ge(),
            F.publicSettingsLoaded || F.fetchPublicSettings().catch(() => {}),
            H.hash &&
              ((x = document.getElementById(H.hash.slice(1))) == null ||
                x.scrollIntoView({ block: 'start' })))
        }),
        Ye(() => {
          var a
          ;(oe && clearTimeout(oe),
            X && clearTimeout(X),
            Oe(),
            (a = T == null ? void 0 : T.removeEventListener) == null ||
              a.call(T, 'change', De),
            document.removeEventListener('keydown', Be))
        }),
        (a, x) => {
          var A, V, D, Ne
          const _ = Ze('router-link')
          return (
            n(),
            d('div', zo, [
              e('a', Ao, t(s(m)('docs.skipToContent')), 1),
              e('header', To, [
                e('div', jo, [
                  i(
                    _,
                    {
                      to: '/home',
                      class:
                        'flex min-w-0 items-center gap-2.5 font-semibold tracking-tight',
                    },
                    {
                      default: w(() => [
                        e(
                          'img',
                          {
                            src: we.value || '/sub2api-docs/logo.svg',
                            alt: '',
                            class: 'h-7 w-7 shrink-0 object-contain',
                          },
                          null,
                          8,
                          Lo
                        ),
                        e('span', qo, t(p.value), 1),
                      ]),
                      _: 1,
                    }
                  ),
                  e(
                    'nav',
                    {
                      class: 'flex shrink-0 items-center gap-5 text-[14px]',
                      'aria-label': s(m)('docs.title'),
                    },
                    [
                      i(
                        _,
                        {
                          to: Se.value,
                          class:
                            'hidden text-slate-500 transition-colors hover:text-slate-900 dark:hover:text-white sm:block',
                        },
                        { default: w(() => [O(t(s(m)('docs.api')), 1)]), _: 1 },
                        8,
                        ['to']
                      ),
                      ce.value
                        ? (n(),
                          E(
                            _,
                            {
                              key: 0,
                              to: ue.value,
                              class:
                                'hidden text-slate-500 transition-colors hover:text-slate-900 dark:hover:text-white sm:block',
                            },
                            {
                              default: w(() => [O(t(s(m)('docs.models')), 1)]),
                              _: 1,
                            },
                            8,
                            ['to']
                          ))
                        : f('', !0),
                      e('span', Eo, t(s(m)('nav.docs')), 1),
                      i(ht),
                      e(
                        'button',
                        {
                          type: 'button',
                          class:
                            'rounded-full p-2 text-slate-500 hover:bg-slate-100 focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-blue-500 dark:hover:bg-dark-800',
                          'aria-label': s(m)('docs.theme'),
                          onClick: rt,
                        },
                        [
                          i(
                            u,
                            { name: fe.value ? 'sun' : 'moon', size: 'sm' },
                            null,
                            8,
                            ['name']
                          ),
                        ],
                        8,
                        Ro
                      ),
                    ],
                    8,
                    Io
                  ),
                ]),
                e('div', Ko, [
                  e(
                    'button',
                    {
                      type: 'button',
                      class:
                        'inline-flex shrink-0 items-center gap-2 font-semibold lg:pointer-events-none',
                      'aria-expanded': U.value,
                      'aria-controls': 'docs-sidebar',
                      'aria-label': U.value
                        ? s(m)('docs.closeNavigation')
                        : s(m)('docs.openNavigation'),
                      onClick: x[0] || (x[0] = (o) => (U.value = !U.value)),
                    },
                    [
                      i(u, { name: 'menu', size: 'sm', class: 'lg:hidden' }),
                      i(u, {
                        name: 'book',
                        size: 'sm',
                        class: 'hidden text-blue-600 lg:block',
                      }),
                      e('span', null, t(s(m)('docs.title')), 1),
                    ],
                    8,
                    Mo
                  ),
                  (n(),
                  d(
                    y,
                    null,
                    z(ve, (o) =>
                      i(
                        _,
                        {
                          key: o,
                          to: he(lt(o)),
                          class: S([
                            'docs-category flex h-full shrink-0 items-center border-b-2 px-0.5 transition-colors',
                            g.value.category === o
                              ? 'border-blue-600 font-medium text-blue-600 dark:text-blue-400'
                              : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-white',
                          ]),
                          'aria-current':
                            g.value.category === o ? 'page' : void 0,
                          onClick: (K) => de(o),
                        },
                        {
                          default: w(() => [
                            O(t(s(m)(`docs.category.${o}`)), 1),
                          ]),
                          _: 2,
                        },
                        1032,
                        ['to', 'class', 'aria-current', 'onClick']
                      )
                    ),
                    64
                  )),
                ]),
              ]),
              U.value
                ? (n(),
                  d(
                    'button',
                    {
                      key: 0,
                      class: 'fixed inset-0 z-40 bg-slate-900/30 lg:hidden',
                      'aria-label': s(m)('docs.closeNavigation'),
                      onClick: x[1] || (x[1] = (o) => (U.value = !1)),
                    },
                    null,
                    8,
                    Po
                  ))
                : f('', !0),
              e(
                'aside',
                {
                  id: 'docs-sidebar',
                  class: S([
                    'docs-sidebar fixed bottom-0 left-0 top-[105px] z-50 flex w-[272px] flex-col border-r border-slate-200 bg-white px-4 py-6 transition-transform dark:border-dark-700 dark:bg-dark-950 lg:z-30 lg:translate-x-0',
                    U.value ? 'translate-x-0' : '-translate-x-full',
                  ]),
                  inert: !U.value && !xe.value,
                  'aria-label': s(m)('docs.navigation'),
                },
                [
                  e('label', Do, [
                    i(u, {
                      name: 'search',
                      size: 'sm',
                      class:
                        'pointer-events-none absolute left-3.5 top-3 text-slate-400',
                    }),
                    Ie(
                      e(
                        'input',
                        {
                          'onUpdate:modelValue':
                            x[2] || (x[2] = (o) => (N.value = o)),
                          'data-testid': 'docs-search',
                          type: 'search',
                          class:
                            'w-full rounded-full border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-[14px] outline-hidden transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-dark-700 dark:bg-dark-900 dark:focus:ring-blue-900/30',
                          placeholder: s(m)('docs.search'),
                          'aria-label': s(m)('docs.search'),
                        },
                        null,
                        8,
                        Bo
                      ),
                      [[Je, N.value]]
                    ),
                  ]),
                  e(
                    'div',
                    {
                      class: S([
                        'docs-nav-wrap relative mt-5 min-h-0 flex-1',
                        { 'docs-nav-more': te.value },
                      ]),
                    },
                    [
                      e(
                        'nav',
                        {
                          ref_key: 'navRef',
                          ref: pe,
                          class: 'h-full space-y-1.5 overflow-y-auto pr-1',
                          onScrollPassive: ee,
                        },
                        [
                          (n(!0),
                          d(
                            y,
                            null,
                            z(
                              Ce.value,
                              (o) => (
                                n(),
                                d(
                                  'div',
                                  {
                                    key: o.category,
                                    'data-testid': `docs-group-${o.category}`,
                                  },
                                  [
                                    e('h2', Fo, [
                                      e(
                                        'button',
                                        {
                                          type: 'button',
                                          'data-testid': `docs-group-toggle-${o.category}`,
                                          'aria-expanded': k(o.category),
                                          'aria-controls': `docs-group-list-${o.category}`,
                                          class: S([
                                            'docs-group-toggle flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-[13px] font-semibold tracking-wide transition-colors focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-blue-500',
                                            o.category === g.value.category
                                              ? 'text-slate-950 hover:bg-slate-100/80 dark:text-slate-100 dark:hover:bg-dark-900'
                                              : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-dark-900 dark:hover:text-slate-100',
                                          ]),
                                          onClick: (K) => G(o.category),
                                        },
                                        [
                                          e('span', Go, [
                                            e(
                                              'span',
                                              Ho,
                                              t(
                                                s(m)(
                                                  `docs.category.${o.category}`
                                                )
                                              ),
                                              1
                                            ),
                                            o.category === g.value.category &&
                                            !k(o.category)
                                              ? (n(), d('span', Vo))
                                              : f('', !0),
                                          ]),
                                          e('span', Wo, [
                                            e('span', Yo, t(o.pages.length), 1),
                                            i(
                                              u,
                                              {
                                                name: 'chevronRight',
                                                size: 'xs',
                                                class: S([
                                                  'docs-group-chevron text-slate-400 dark:text-slate-500',
                                                  {
                                                    'rotate-90 text-blue-600 dark:text-blue-400':
                                                      k(o.category),
                                                  },
                                                ]),
                                              },
                                              null,
                                              8,
                                              ['class']
                                            ),
                                          ]),
                                        ],
                                        10,
                                        No
                                      ),
                                    ]),
                                    i(
                                      Xe,
                                      {
                                        css: !1,
                                        onEnter: s(Tt),
                                        onLeave: s(At),
                                        onEnterCancelled: s(He),
                                        onLeaveCancelled: s(He),
                                        onAfterEnter: (K) => Ee(o.category),
                                        onAfterLeave: at,
                                        persisted: '',
                                      },
                                      {
                                        default: w(() => [
                                          Ie(
                                            e(
                                              'div',
                                              {
                                                id: `docs-group-list-${o.category}`,
                                                'data-testid': `docs-group-list-${o.category}`,
                                              },
                                              [
                                                e('div', Jo, [
                                                  (n(!0),
                                                  d(
                                                    y,
                                                    null,
                                                    z(
                                                      o.pages,
                                                      (K) => (
                                                        n(),
                                                        E(
                                                          _,
                                                          {
                                                            key: K.id,
                                                            to: he(K.id),
                                                            class: S([
                                                              'flex min-h-9 items-center rounded-xl px-3 py-2 text-[14px] leading-5 transition-colors',
                                                              K.id ===
                                                              g.value.id
                                                                ? 'bg-blue-50/90 font-medium text-blue-600 dark:bg-blue-500/12 dark:text-blue-400'
                                                                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-dark-900 dark:hover:text-white',
                                                            ]),
                                                            'aria-current':
                                                              K.id ===
                                                              g.value.id
                                                                ? 'page'
                                                                : void 0,
                                                            onClick:
                                                              x[3] ||
                                                              (x[3] = (C) =>
                                                                (U.value = !1)),
                                                          },
                                                          {
                                                            default: w(() => [
                                                              O(t(K.title), 1),
                                                            ]),
                                                            _: 2,
                                                          },
                                                          1032,
                                                          [
                                                            'to',
                                                            'class',
                                                            'aria-current',
                                                          ]
                                                        )
                                                      )
                                                    ),
                                                    128
                                                  )),
                                                ]),
                                              ],
                                              8,
                                              Zo
                                            ),
                                            [[bt, k(o.category)]]
                                          ),
                                        ]),
                                        _: 2,
                                      },
                                      1032,
                                      [
                                        'onEnter',
                                        'onLeave',
                                        'onEnterCancelled',
                                        'onLeaveCancelled',
                                        'onAfterEnter',
                                      ]
                                    ),
                                  ],
                                  8,
                                  Oo
                                )
                              )
                            ),
                            128
                          )),
                          Ce.value.length
                            ? f('', !0)
                            : (n(), d('p', Xo, t(s(m)('docs.noResults')), 1)),
                        ],
                        544
                      ),
                    ],
                    2
                  ),
                ],
                10,
                Uo
              ),
              e('div', Qo, [
                e(
                  'main',
                  {
                    id: 'docs-content',
                    class: S([
                      'mx-auto grid max-w-[1720px] grid-cols-1 gap-10 px-6 py-10 sm:px-10 sm:py-14 xl:gap-14 xl:px-14',
                      B.value
                        ? 'xl:grid-cols-[minmax(0,1fr)_200px]'
                        : 'xl:grid-cols-[minmax(0,1040px)_200px]',
                    ]),
                  },
                  [
                    (n(),
                    d(
                      'article',
                      {
                        key: `${g.value.id}-${P.value}`,
                        class: S([
                          'docs-article-enter w-full min-w-0',
                          B.value ? 'max-w-[1360px]' : 'max-w-[1040px]',
                        ]),
                        'data-testid': 'docs-article',
                      },
                      [
                        B.value
                          ? (n(),
                            E(
                              Co,
                              {
                                key: 0,
                                origin: Z.value,
                                'site-name': p.value,
                                'is-authenticated': s(l).isAuthenticated,
                                'selected-agent-id': P.value,
                                onTocChange: I,
                              },
                              null,
                              8,
                              [
                                'origin',
                                'site-name',
                                'is-authenticated',
                                'selected-agent-id',
                              ]
                            ))
                          : (n(),
                            d(
                              y,
                              { key: 1 },
                              [
                                e(
                                  'div',
                                  {
                                    class: S([
                                      'mb-10',
                                      ((A = g.value.quickActions) != null &&
                                        A.length) ||
                                      ((V = g.value.summaryCards) != null &&
                                        V.length)
                                        ? 'border-b border-slate-200/85 pb-8 dark:border-dark-800'
                                        : '',
                                    ]),
                                  },
                                  [
                                    e(
                                      'p',
                                      er,
                                      t(
                                        s(m)(
                                          `docs.category.${g.value.category}`
                                        )
                                      ),
                                      1
                                    ),
                                    e('h1', tr, t(g.value.title), 1),
                                    e('p', ar, t(g.value.description), 1),
                                    (D = g.value.quickActions) != null &&
                                    D.length
                                      ? (n(),
                                        d('div', sr, [
                                          (n(!0),
                                          d(
                                            y,
                                            null,
                                            z(
                                              g.value.quickActions,
                                              (o, K) => (
                                                n(),
                                                E(
                                                  _,
                                                  {
                                                    key: `${o.kind}-${o.page || K}`,
                                                    to: Pe(o),
                                                    'data-testid': nt(o),
                                                    class: S([
                                                      'docs-quick-action inline-flex min-h-10 items-center gap-2 rounded-full text-[14px] font-medium transition focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500',
                                                      dt(o.variant),
                                                    ]),
                                                  },
                                                  {
                                                    default: w(() => [
                                                      o.kind === 'createKey'
                                                        ? (n(),
                                                          E(u, {
                                                            key: 0,
                                                            name: 'plus',
                                                            size: 'xs',
                                                          }))
                                                        : o.kind ===
                                                            'manageKeys'
                                                          ? (n(),
                                                            E(u, {
                                                              key: 1,
                                                              name: 'key',
                                                              size: 'xs',
                                                            }))
                                                          : f('', !0),
                                                      e(
                                                        'span',
                                                        null,
                                                        t(Ue(o)),
                                                        1
                                                      ),
                                                      o.kind === 'doc'
                                                        ? (n(),
                                                          E(u, {
                                                            key: 2,
                                                            name: 'arrowRight',
                                                            size: 'xs',
                                                          }))
                                                        : f('', !0),
                                                    ]),
                                                    _: 2,
                                                  },
                                                  1032,
                                                  ['to', 'data-testid', 'class']
                                                )
                                              )
                                            ),
                                            128
                                          )),
                                        ]))
                                      : f('', !0),
                                  ],
                                  2
                                ),
                                (Ne = g.value.summaryCards) != null && Ne.length
                                  ? (n(),
                                    d('div', lr, [
                                      (n(!0),
                                      d(
                                        y,
                                        null,
                                        z(
                                          g.value.summaryCards,
                                          (o) => (
                                            n(),
                                            d(
                                              'a',
                                              {
                                                key: o.sectionId,
                                                href: `#${o.sectionId}`,
                                                'data-testid': `docs-summary-card-${o.sectionId}`,
                                                class:
                                                  'docs-summary-card group flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-slate-50/55 p-4.5 text-left transition hover:border-blue-300/90 hover:bg-white hover:shadow-xs focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-blue-500 dark:border-dark-700/90 dark:bg-dark-900/65 dark:hover:border-blue-500/45 dark:hover:bg-dark-900',
                                                onClick: _e(
                                                  (K) => Le(o.sectionId),
                                                  ['prevent']
                                                ),
                                              },
                                              [
                                                e('div', null, [
                                                  e('div', rr, [
                                                    e(
                                                      'span',
                                                      nr,
                                                      t(o.title),
                                                      1
                                                    ),
                                                    o.badge
                                                      ? (n(),
                                                        d(
                                                          'span',
                                                          {
                                                            key: 0,
                                                            class: S([
                                                              'inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium ring-1 ring-inset',
                                                              it(o.badgeTone),
                                                            ]),
                                                          },
                                                          t(o.badge),
                                                          3
                                                        ))
                                                      : f('', !0),
                                                  ]),
                                                  o.method || o.path
                                                    ? (n(),
                                                      d('div', dr, [
                                                        e('div', ir, [
                                                          o.method
                                                            ? (n(),
                                                              d(
                                                                'span',
                                                                {
                                                                  key: 0,
                                                                  class: S([
                                                                    'shrink-0 rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold',
                                                                    Me(
                                                                      o.method
                                                                    ),
                                                                  ]),
                                                                },
                                                                t(o.method),
                                                                3
                                                              ))
                                                            : f('', !0),
                                                          o.path
                                                            ? (n(),
                                                              d(
                                                                'code',
                                                                {
                                                                  key: 1,
                                                                  title: o.path,
                                                                  class:
                                                                    'min-w-0 truncate font-mono text-[12px] text-slate-600 dark:text-slate-300',
                                                                },
                                                                t(o.path),
                                                                9,
                                                                cr
                                                              ))
                                                            : f('', !0),
                                                        ]),
                                                        i(u, {
                                                          name: 'arrowRight',
                                                          size: 'xs',
                                                          class:
                                                            'shrink-0 text-slate-400 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-blue-600 dark:text-slate-500 dark:group-hover:text-blue-400',
                                                        }),
                                                      ]))
                                                    : f('', !0),
                                                  e('p', ur, t(o.subtitle), 1),
                                                ]),
                                              ],
                                              8,
                                              or
                                            )
                                          )
                                        ),
                                        128
                                      )),
                                    ]))
                                  : f('', !0),
                                (n(!0),
                                d(
                                  y,
                                  null,
                                  z(g.value.sections, (o) => {
                                    var K
                                    return (
                                      n(),
                                      d(
                                        'section',
                                        {
                                          id: o.id,
                                          key: o.id,
                                          class:
                                            'docs-section mb-12 scroll-mt-36',
                                        },
                                        [
                                          e('h2', xr, [
                                            e(
                                              'a',
                                              {
                                                href: `#${o.id}`,
                                                class: 'group',
                                                onClick: _e(
                                                  (C) => Le(o.id),
                                                  ['prevent']
                                                ),
                                              },
                                              [
                                                O(t(o.title), 1),
                                                x[4] ||
                                                  (x[4] = e(
                                                    'span',
                                                    {
                                                      class:
                                                        'ml-2 text-blue-400 opacity-0 transition group-hover:opacity-100',
                                                      'aria-hidden': 'true',
                                                    },
                                                    '#',
                                                    -1
                                                  )),
                                              ],
                                              8,
                                              br
                                            ),
                                          ]),
                                          o.endpoint
                                            ? (n(),
                                              d(
                                                'div',
                                                {
                                                  key: 0,
                                                  class:
                                                    'docs-endpoint mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200/85 bg-slate-50/75 px-3 py-2 dark:border-dark-700/85 dark:bg-dark-900/75',
                                                  'data-testid': `docs-endpoint-${o.id}`,
                                                },
                                                [
                                                  e(
                                                    'span',
                                                    {
                                                      class: S([
                                                        'rounded-md px-2.5 py-1 font-mono text-xs font-semibold',
                                                        Me(o.endpoint.method),
                                                      ]),
                                                    },
                                                    t(o.endpoint.method),
                                                    3
                                                  ),
                                                  e(
                                                    'code',
                                                    hr,
                                                    t(o.endpoint.path),
                                                    1
                                                  ),
                                                  e(
                                                    'span',
                                                    {
                                                      class: S([
                                                        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset',
                                                        o.endpoint.auth ===
                                                        'apiKey'
                                                          ? 'bg-emerald-50/80 text-emerald-700 ring-emerald-200/80 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/25'
                                                          : 'bg-amber-50/80 text-amber-800 ring-amber-200/80 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/25',
                                                      ]),
                                                    },
                                                    [
                                                      i(
                                                        u,
                                                        {
                                                          name:
                                                            o.endpoint.auth ===
                                                            'apiKey'
                                                              ? 'key'
                                                              : 'user',
                                                          size: 'xs',
                                                        },
                                                        null,
                                                        8,
                                                        ['name']
                                                      ),
                                                      O(
                                                        t(
                                                          o.endpoint.auth ===
                                                            'apiKey'
                                                            ? s(m)(
                                                                'docs.authApiKey'
                                                              )
                                                            : s(m)(
                                                                'docs.authSession'
                                                              )
                                                        ),
                                                        1
                                                      ),
                                                    ],
                                                    2
                                                  ),
                                                  e(
                                                    'button',
                                                    {
                                                      type: 'button',
                                                      'data-testid': `docs-copy-endpoint-${o.id}`,
                                                      class:
                                                        'ml-auto inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-white hover:text-slate-900 focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-blue-500 dark:text-slate-500 dark:hover:bg-dark-800 dark:hover:text-white',
                                                      title:
                                                        s(m)(
                                                          'docs.copyEndpoint'
                                                        ),
                                                      'aria-label':
                                                        s(m)(
                                                          'docs.copyEndpoint'
                                                        ),
                                                      onClick: (C) => ut(o),
                                                    },
                                                    [
                                                      i(
                                                        u,
                                                        {
                                                          name:
                                                            me.value === o.id
                                                              ? 'check'
                                                              : 'copy',
                                                          size: 'xs',
                                                        },
                                                        null,
                                                        8,
                                                        ['name']
                                                      ),
                                                    ],
                                                    8,
                                                    gr
                                                  ),
                                                ],
                                                8,
                                                mr
                                              ))
                                            : f('', !0),
                                          (n(!0),
                                          d(
                                            y,
                                            null,
                                            z(
                                              o.paragraphs,
                                              (C) => (
                                                n(),
                                                d(
                                                  'p',
                                                  {
                                                    key: C,
                                                    class:
                                                      'my-3.5 text-[15px] leading-8 text-slate-600 dark:text-slate-300',
                                                  },
                                                  t(C),
                                                  1
                                                )
                                              )
                                            ),
                                            128
                                          )),
                                          o.note
                                            ? (n(),
                                              d(
                                                'div',
                                                {
                                                  key: 1,
                                                  class: S([
                                                    'my-6 flex gap-3 rounded-2xl border px-5 py-4 text-[15px] leading-7',
                                                    o.noteTone === 'warning'
                                                      ? 'border-amber-200/90 bg-amber-50/75 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200'
                                                      : 'border-blue-200 bg-blue-50/70 text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-300',
                                                  ]),
                                                },
                                                [
                                                  i(
                                                    u,
                                                    {
                                                      name:
                                                        o.noteTone === 'warning'
                                                          ? 'exclamationTriangle'
                                                          : 'infoCircle',
                                                      size: 'sm',
                                                      class: 'mt-1 shrink-0',
                                                    },
                                                    null,
                                                    8,
                                                    ['name']
                                                  ),
                                                  e('p', null, t(o.note), 1),
                                                ],
                                                2
                                              ))
                                            : f('', !0),
                                          o.action
                                            ? (n(),
                                              d(
                                                'div',
                                                {
                                                  key: 2,
                                                  'data-testid': `docs-section-action-card-${o.id}`,
                                                  class:
                                                    'my-6 flex flex-col justify-between gap-4 rounded-2xl border border-blue-200/85 bg-linear-to-br from-blue-50/75 to-white p-5 dark:border-blue-500/25 dark:from-blue-500/10 dark:to-dark-900/80 sm:flex-row sm:items-center',
                                                },
                                                [
                                                  e('div', fr, [
                                                    e(
                                                      'p',
                                                      vr,
                                                      t(o.action.title),
                                                      1
                                                    ),
                                                    e(
                                                      'p',
                                                      _r,
                                                      t(o.action.description),
                                                      1
                                                    ),
                                                  ]),
                                                  i(
                                                    _,
                                                    {
                                                      to: Pe(o.action),
                                                      'data-testid': `docs-section-action-${o.id}`,
                                                      class:
                                                        'docs-quick-action inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-full bg-blue-600 px-5 py-2 text-[14px] font-medium text-white shadow-xs transition hover:bg-blue-700 focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 dark:bg-blue-500 dark:hover:bg-blue-400',
                                                    },
                                                    {
                                                      default: w(() => [
                                                        o.action.kind ===
                                                        'createKey'
                                                          ? (n(),
                                                            E(u, {
                                                              key: 0,
                                                              name: 'plus',
                                                              size: 'xs',
                                                            }))
                                                          : o.action.kind ===
                                                              'manageKeys'
                                                            ? (n(),
                                                              E(u, {
                                                                key: 1,
                                                                name: 'key',
                                                                size: 'xs',
                                                              }))
                                                            : f('', !0),
                                                        e(
                                                          'span',
                                                          null,
                                                          t(Ue(o.action)),
                                                          1
                                                        ),
                                                      ]),
                                                      _: 2,
                                                    },
                                                    1032,
                                                    ['to', 'data-testid']
                                                  ),
                                                ],
                                                8,
                                                kr
                                              ))
                                            : f('', !0),
                                          o.fields
                                            ? (n(),
                                              d('div', yr, [
                                                e('table', wr, [
                                                  e('thead', Sr, [
                                                    e('tr', null, [
                                                      e(
                                                        'th',
                                                        $r,
                                                        t(s(m)('docs.field')),
                                                        1
                                                      ),
                                                      e(
                                                        'th',
                                                        Cr,
                                                        t(
                                                          s(m)(
                                                            'docs.description'
                                                          )
                                                        ),
                                                        1
                                                      ),
                                                    ]),
                                                  ]),
                                                  e('tbody', null, [
                                                    (n(!0),
                                                    d(
                                                      y,
                                                      null,
                                                      z(
                                                        o.fields,
                                                        (C) => (
                                                          n(),
                                                          d(
                                                            'tr',
                                                            {
                                                              key: C.name,
                                                              class:
                                                                'border-t border-slate-200 align-top transition-colors hover:bg-slate-50/60 dark:border-dark-700 dark:hover:bg-dark-900/50',
                                                            },
                                                            [
                                                              e('td', zr, [
                                                                e(
                                                                  'code',
                                                                  Ar,
                                                                  t(C.name),
                                                                  1
                                                                ),
                                                                e('div', Tr, [
                                                                  O(
                                                                    t(C.type),
                                                                    1
                                                                  ),
                                                                  C.required
                                                                    ? (n(),
                                                                      d(
                                                                        'span',
                                                                        jr,
                                                                        t(
                                                                          s(m)(
                                                                            'docs.required'
                                                                          )
                                                                        ),
                                                                        1
                                                                      ))
                                                                    : f('', !0),
                                                                ]),
                                                              ]),
                                                              e(
                                                                'td',
                                                                Lr,
                                                                t(
                                                                  C.description
                                                                ),
                                                                1
                                                              ),
                                                            ]
                                                          )
                                                        )
                                                      ),
                                                      128
                                                    )),
                                                  ]),
                                                ]),
                                              ]))
                                            : f('', !0),
                                          o.examples
                                            ? (n(),
                                              d('div', qr, [
                                                e('div', Ir, [
                                                  e(
                                                    'div',
                                                    {
                                                      class:
                                                        'flex min-w-0 gap-1 overflow-x-auto',
                                                      role: 'group',
                                                      'aria-label': o.title,
                                                    },
                                                    [
                                                      (n(!0),
                                                      d(
                                                        y,
                                                        null,
                                                        z(
                                                          Te(o),
                                                          (C) => (
                                                            n(),
                                                            d(
                                                              'button',
                                                              {
                                                                key: C,
                                                                type: 'button',
                                                                class: S([
                                                                  'min-h-9 rounded-full px-3.5 py-1.5 font-mono text-xs transition',
                                                                  je(o) === C
                                                                    ? 'bg-white font-medium text-blue-600 shadow-xs dark:bg-dark-800 dark:text-blue-400'
                                                                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white',
                                                                ]),
                                                                'aria-pressed':
                                                                  je(o) === C,
                                                                onClick: (Ge) =>
                                                                  (be[o.id] =
                                                                    C),
                                                              },
                                                              t($e[C]),
                                                              11,
                                                              Rr
                                                            )
                                                          )
                                                        ),
                                                        128
                                                      )),
                                                    ],
                                                    8,
                                                    Er
                                                  ),
                                                  e(
                                                    'button',
                                                    {
                                                      type: 'button',
                                                      'data-testid': `docs-copy-${o.id}`,
                                                      class:
                                                        'inline-flex min-h-9 min-w-9 shrink-0 items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-xs text-slate-500 hover:bg-white hover:text-slate-900 focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-blue-500 dark:hover:bg-dark-800 dark:hover:text-white',
                                                      title: s(m)('docs.copy'),
                                                      'aria-label':
                                                        s(m)('docs.copy'),
                                                      onClick: (C) => ct(o),
                                                    },
                                                    [
                                                      i(
                                                        u,
                                                        {
                                                          name:
                                                            le.value === o.id
                                                              ? 'check'
                                                              : 'copy',
                                                          size: 'sm',
                                                        },
                                                        null,
                                                        8,
                                                        ['name']
                                                      ),
                                                      e(
                                                        'span',
                                                        Mr,
                                                        t(
                                                          le.value === o.id
                                                            ? s(m)(
                                                                'docs.copied'
                                                              )
                                                            : s(m)('docs.copy')
                                                        ),
                                                        1
                                                      ),
                                                    ],
                                                    8,
                                                    Kr
                                                  ),
                                                ]),
                                                e('pre', Pr, [
                                                  e('code', null, t(Ke(o)), 1),
                                                ]),
                                              ]))
                                            : f('', !0),
                                          (K = o.links) != null && K.length
                                            ? (n(),
                                              d('div', Ur, [
                                                (n(!0),
                                                d(
                                                  y,
                                                  null,
                                                  z(
                                                    o.links,
                                                    (C, Ge) => (
                                                      n(),
                                                      d(
                                                        y,
                                                        {
                                                          key:
                                                            C.page ||
                                                            C.href ||
                                                            Ge,
                                                        },
                                                        [
                                                          C.page
                                                            ? (n(),
                                                              E(
                                                                _,
                                                                {
                                                                  key: 0,
                                                                  to: he(
                                                                    C.page
                                                                  ),
                                                                  class:
                                                                    'inline-flex items-center gap-1.5 text-[15px] text-blue-600 underline decoration-blue-200 underline-offset-4 hover:decoration-blue-600 dark:text-blue-400',
                                                                },
                                                                {
                                                                  default: w(
                                                                    () => [
                                                                      O(
                                                                        t(
                                                                          C.label
                                                                        ),
                                                                        1
                                                                      ),
                                                                      i(u, {
                                                                        name: 'arrowRight',
                                                                        size: 'xs',
                                                                      }),
                                                                    ]
                                                                  ),
                                                                  _: 2,
                                                                },
                                                                1032,
                                                                ['to']
                                                              ))
                                                            : C.href
                                                              ? (n(),
                                                                d(
                                                                  'a',
                                                                  {
                                                                    key: 1,
                                                                    href: C.href,
                                                                    target:
                                                                      '_blank',
                                                                    rel: 'noopener noreferrer',
                                                                    class:
                                                                      'inline-flex items-center gap-1.5 text-[15px] text-blue-600 underline decoration-blue-200 underline-offset-4 hover:decoration-blue-600 dark:text-blue-400',
                                                                  },
                                                                  [
                                                                    O(
                                                                      t(
                                                                        C.label
                                                                      ),
                                                                      1
                                                                    ),
                                                                    i(u, {
                                                                      name: 'externalLink',
                                                                      size: 'xs',
                                                                    }),
                                                                  ],
                                                                  8,
                                                                  Dr
                                                                ))
                                                              : f('', !0),
                                                        ],
                                                        64
                                                      )
                                                    )
                                                  ),
                                                  128
                                                )),
                                              ]))
                                            : f('', !0),
                                        ],
                                        8,
                                        pr
                                      )
                                    )
                                  }),
                                  128
                                )),
                              ],
                              64
                            )),
                        e(
                          'nav',
                          {
                            class:
                              'mt-14 grid grid-cols-2 gap-4 border-t border-slate-200 pt-7 dark:border-dark-700',
                            'aria-label': s(m)('docs.navigation'),
                          },
                          [
                            ze.value
                              ? (n(),
                                E(
                                  _,
                                  {
                                    key: 0,
                                    to: he(ze.value.id),
                                    class:
                                      'rounded-2xl border border-slate-200 p-5 transition hover:border-blue-300 hover:bg-blue-50/30 dark:border-dark-700 dark:hover:bg-blue-500/5',
                                  },
                                  {
                                    default: w(() => [
                                      e(
                                        'span',
                                        Or,
                                        t(s(m)('docs.previous')),
                                        1
                                      ),
                                      e('span', Fr, t(ze.value.title), 1),
                                    ]),
                                    _: 1,
                                  },
                                  8,
                                  ['to']
                                ))
                              : (n(), d('span', Nr)),
                            Ae.value
                              ? (n(),
                                E(
                                  _,
                                  {
                                    key: 2,
                                    to: he(Ae.value.id),
                                    class:
                                      'rounded-2xl border border-slate-200 p-5 text-right transition hover:border-blue-300 hover:bg-blue-50/30 dark:border-dark-700 dark:hover:bg-blue-500/5',
                                  },
                                  {
                                    default: w(() => [
                                      e('span', Gr, t(s(m)('docs.next')), 1),
                                      e('span', Hr, t(Ae.value.title), 1),
                                    ]),
                                    _: 1,
                                  },
                                  8,
                                  ['to']
                                ))
                              : f('', !0),
                          ],
                          8,
                          Br
                        ),
                        e('footer', Vr, [
                          e(
                            'span',
                            null,
                            t(p.value) + ' · ' + t(s(m)('docs.title')),
                            1
                          ),
                          e('span', Wr, t(Z.value), 1),
                        ]),
                      ],
                      2
                    )),
                    e('aside', Yr, [
                      e(
                        'nav',
                        {
                          class: 'sticky top-36 text-[13px]',
                          'aria-label': s(m)('docs.onThisPage'),
                        },
                        [
                          e('p', Jr, t(s(m)('docs.onThisPage')), 1),
                          e('div', Xr, [
                            (n(!0),
                            d(
                              y,
                              null,
                              z(
                                J.value,
                                (o) => (
                                  n(),
                                  d(
                                    'a',
                                    {
                                      key: o.id,
                                      href: `#${o.id}`,
                                      class: S([
                                        'block leading-6 transition-colors',
                                        $.value === o.id
                                          ? 'font-medium text-blue-600 dark:text-blue-400'
                                          : 'text-slate-500 hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400',
                                      ]),
                                      'aria-current':
                                        $.value === o.id ? 'location' : void 0,
                                      onClick: _e((K) => Le(o.id), ['prevent']),
                                    },
                                    t(o.title),
                                    11,
                                    Qr
                                  )
                                )
                              ),
                              128
                            )),
                          ]),
                        ],
                        8,
                        Zr
                      ),
                    ]),
                  ],
                  2
                ),
              ]),
            ])
          )
        }
      )
    },
  }),
  xn = et(en, [['__scopeId', 'data-v-9cf44f10']])
export { xn as default }
