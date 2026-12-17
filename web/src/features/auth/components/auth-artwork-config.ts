/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import DOMPurify from 'dompurify'
import { z } from 'zod'

import { normalizeInterfaceLanguage } from '@/i18n/languages'

export const artworkFields = {
  eyebrow: 'Artwork top label',
  title: 'Artwork title',
  highlight: 'Artwork highlighted text',
  description: 'Artwork description',
  badge: 'Artwork badge text',
  sideText: 'Artwork side text',
  footer: 'Artwork footer text',
  brands: 'Artwork brand names',
} as const

export type ArtworkTextField = keyof typeof artworkFields

// Keep the allowed targets in sync with setting/system_setting/auth_artwork.go.
const animatedAttributes = new Set([
  'opacity',
  'fill',
  'fill-opacity',
  'stroke',
  'stroke-opacity',
  'stroke-width',
  'stroke-dasharray',
  'stroke-dashoffset',
  'stop-color',
  'stop-opacity',
  'color',
  'flood-color',
  'flood-opacity',
  'x',
  'y',
  'x1',
  'x2',
  'y1',
  'y2',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'fx',
  'fy',
  'width',
  'height',
  'offset',
  'd',
  'points',
  'stdDeviation',
])

function validArtworkAnimation(node: Element) {
  const target = node.getAttribute('attributeName') ?? ''
  if (
    [...node.attributes].some(
      ({ localName, value }) =>
        ['href', 'style'].includes(localName.toLowerCase()) ||
        /url\(/i.test(value)
    )
  ) {
    return false
  }
  switch (node.localName) {
    case 'animate':
      return animatedAttributes.has(target)
    case 'animateTransform':
      return (
        ['transform', 'gradientTransform', 'patternTransform'].includes(
          target
        ) &&
        ['translate', 'scale', 'rotate', 'skewX', 'skewY'].includes(
          node.getAttribute('type') ?? ''
        )
      )
    case 'animateMotion':
      return !target
    default:
      return false
  }
}

function artworkLanguage(value: string): string {
  const tag = value.trim().replaceAll('_', '-').toLowerCase()
  if (['zhcn', 'zh-cn', 'zh-sg'].includes(tag) || tag.startsWith('zh-hans')) {
    return 'zh-cn'
  }
  if (
    ['zhtw', 'zh-tw', 'zh-hk', 'zh-mo'].includes(tag) ||
    tag.startsWith('zh-hant')
  ) {
    return 'zh-tw'
  }
  return tag
}

export function svgImageSource(
  source: string,
  language = 'en',
  fallbackLanguage = 'en',
  options: { freeze?: boolean } = {}
): string {
  if (!source.trim() || new TextEncoder().encode(source).length > 256 * 1024) {
    return ''
  }
  const document = new DOMParser().parseFromString(source, 'image/svg+xml')
  if (
    document.querySelector('parsererror') ||
    document.doctype ||
    document.documentElement.localName !== 'svg' ||
    (document.documentElement.namespaceURI !== null &&
      document.documentElement.namespaceURI !== 'http://www.w3.org/2000/svg')
  ) {
    return ''
  }
  for (const node of document.querySelectorAll('*')) {
    const tag = node.localName.toLowerCase()
    if (
      ['script', 'foreignobject', 'style', 'set'].includes(tag) ||
      (tag.startsWith('animate') && !validArtworkAnimation(node))
    ) {
      return ''
    }
    for (const attribute of node.attributes) {
      const name = attribute.localName.toLowerCase()
      if (
        name.startsWith('on') ||
        (name === 'href' && !attribute.value.trim().startsWith('#'))
      ) {
        return ''
      }
    }
  }
  // Resolve before embedding: native SVG switch would use the browser language.
  for (const branch of [...document.querySelectorAll('switch')].reverse()) {
    const children = [...branch.children]
    const findLanguage = (value: string) => {
      const target = artworkLanguage(value)
      const exact = children.find((child) =>
        child
          .getAttribute('systemLanguage')
          ?.split(',')
          .some((item) => artworkLanguage(item) === target)
      )
      if (exact) return exact
      return children.find((child) =>
        child
          .getAttribute('systemLanguage')
          ?.split(',')
          .some((item) => {
            const tag = artworkLanguage(item)
            return tag !== '' && target.startsWith(`${tag}-`)
          })
      )
    }
    const selected =
      findLanguage(language) ||
      findLanguage(fallbackLanguage) ||
      children.find((child) => !child.hasAttribute('systemLanguage'))
    const group = document.createElementNS('http://www.w3.org/2000/svg', 'g')
    for (const attribute of branch.attributes) {
      if (attribute.localName !== 'systemLanguage') {
        group.setAttributeNS(
          attribute.namespaceURI,
          attribute.name,
          attribute.value
        )
      }
    }
    if (selected) {
      selected.removeAttribute('systemLanguage')
      group.appendChild(selected)
    }
    branch.replaceWith(group)
  }
  if (options.freeze) {
    // querySelectorAll returns a static list, so removing while iterating is safe.
    for (const node of document.querySelectorAll('*')) {
      if (node.localName.toLowerCase().startsWith('animate')) node.remove()
    }
  }
  // An SVG image cannot access the login DOM. Sanitize before encoding as well.
  const clean = DOMPurify.sanitize(document.documentElement.outerHTML, {
    USE_PROFILES: { svg: true, svgFilters: true },
    FORBID_TAGS: ['style', 'script', 'foreignObject', 'set'],
    // DOMPurify's SVG profile keeps animateMotion/animateTransform but drops
    // plain <animate>; the validator above already limits us to SMIL only.
    ADD_TAGS: ['animate'],
  })
  const svgDocument = new DOMParser().parseFromString(clean, 'image/svg+xml')
  svgDocument.documentElement.setAttribute(
    'xmlns',
    'http://www.w3.org/2000/svg'
  )
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svgDocument))}`
}

const svgSchema = z
  .string()
  .refine(
    (value) => !value.trim() || Boolean(svgImageSource(value)),
    'Invalid artwork SVG'
  )
const textSchema = z.string().max(2000).optional()
export const authArtworkSchema = z
  .object({
    version: z.literal(1),
    enabled: z.boolean(),
    showText: z.boolean(),
    defaultLanguage: z.enum(['en', 'zhCN', 'zhTW', 'fr', 'ru', 'ja', 'vi']),
    svg: svgSchema,
    locales: z.partialRecord(
      z.enum(['en', 'zhCN', 'zhTW', 'fr', 'ru', 'ja', 'vi']),
      z.object({
        eyebrow: textSchema,
        title: textSchema,
        highlight: textSchema,
        description: textSchema,
        badge: textSchema,
        sideText: textSchema,
        footer: textSchema,
        brands: textSchema,
        svg: svgSchema.optional(),
      })
    ),
  })
  .refine(
    (value) =>
      new TextEncoder().encode(JSON.stringify(value)).length <= 1024 * 1024,
    'Artwork configuration exceeds 1 MiB'
  )

export type AuthArtworkConfig = z.infer<typeof authArtworkSchema>

export function parseAuthArtworkConfig(value: unknown): AuthArtworkConfig {
  const fallback: AuthArtworkConfig = {
    version: 1,
    enabled: false,
    showText: true,
    defaultLanguage: 'en',
    svg: '',
    locales: {},
  }
  try {
    const parsed = authArtworkSchema.safeParse(
      typeof value === 'string' ? JSON.parse(value) : value
    )
    return parsed.success ? parsed.data : fallback
  } catch {
    return fallback
  }
}

export function resolveAuthArtwork(
  config: AuthArtworkConfig,
  language: string,
  translate: (key: string) => string
) {
  const defaults = {
    eyebrow: translate('IDEAS INTO REALITY'),
    title: `${translate('Make room')}\n${translate('for your next')}`,
    highlight: translate('big idea.'),
    description: `${translate('Your favorite models. One open canvas.')}\n${translate('Let’s see what you’ll create.')}`,
    badge: translate('HELLO, POSSIBILITY'),
    sideText: translate('LESS FRICTION. MORE CREATION.'),
    footer: translate('YOUR NEXT CHAPTER STARTS HERE'),
    brands: 'OpenAI\nClaude\nGemini',
    svg: '',
  }
  if (!config.enabled) return defaults
  const current =
    config.locales[
      normalizeInterfaceLanguage(
        language
      ) as AuthArtworkConfig['defaultLanguage']
    ]
  const fallback = config.locales[config.defaultLanguage]
  return {
    ...defaults,
    ...fallback,
    ...current,
    svg: config.svg || current?.svg || fallback?.svg || '',
  }
}
