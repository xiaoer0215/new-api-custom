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
/**
 * Theme customization constants and types.
 *
 * Lives in `lib/` (not `context/`) so it can be imported alongside the
 * provider without breaking React Fast Refresh boundaries.
 */

export const DESK_BLUE = '#205bdc'
export const isHexColor = (value: string) => /^#[a-f\d]{6}$/i.test(value)

function rgbChannels(value: string) {
  const hex = isHexColor(value) ? value : DESK_BLUE
  return [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16))
}

function relativeLuminance(channels: number[]) {
  const linear = channels.map((channel) => {
    const normalized = channel / 255
    return normalized <= 0.04045
      ? normalized / 12.92
      : ((normalized + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]
}

// Use the closest tint or shade that reaches 4.5:1 on the active sidebar
// surface. The original picker value is kept separately for solid buttons.
export function readableAccent(value: string, mode: 'light' | 'dark') {
  const dark = mode === 'dark'
  const color = rgbChannels(value)
  const base = rgbChannels(dark ? '#1d232b' : '#fcfcfd')
  const opacity = dark ? 0.12 : 0.08
  for (let step = 0; step <= 100; step++) {
    const tone = color.map((v) =>
      Math.round(v + (((dark ? 255 : 0) - v) * step) / 100)
    )
    const surface = base.map((v, i) => v * (1 - opacity) + tone[i] * opacity)
    const ink = relativeLuminance(tone) + 0.05
    const paper = relativeLuminance(surface) + 0.05
    if ((dark ? ink / paper : paper / ink) >= 4.5) {
      return `#${tone.map((v) => v.toString(16).padStart(2, '0')).join('')}`
    }
  }
  return dark ? '#ffffff' : '#000000'
}

export function readableForeground(value: string) {
  const luminance = relativeLuminance(rgbChannels(value))
  const contrastWithBlack = (luminance + 0.05) / 0.05
  const contrastWithWhite = 1.05 / (luminance + 0.05)
  return contrastWithBlack >= contrastWithWhite ? '#000000' : '#ffffff'
}

export const THEME_PRESETS = [
  {
    value: 'default',
    name: 'Default',
    swatches: ['#c84c39', '#fff0ec'],
  },
  {
    value: 'desk-blue',
    name: 'Cobalt Blue',
    swatches: [DESK_BLUE, '#edf4ff'],
  },
  {
    value: 'custom',
    name: 'Custom',
    swatches: [DESK_BLUE, '#e0e7ff'],
  },
  {
    // Inspired by Anthropic's official brand language: warm cream canvas
    // (#faf9f5) paired with clay/coral (#d97757) as the single accent.
    // Swatches preview the canvas → accent gradient that defines the system.
    value: 'anthropic',
    name: 'Anthropic',
    swatches: ['oklch(0.984 0.005 95)', 'oklch(0.685 0.142 38)'],
  },
  {
    value: 'simple-large',
    name: 'Simple Large-font',
    swatches: ['oklch(0.15 0 0)', 'oklch(0.99 0 0)'],
  },
  {
    value: 'underground',
    name: 'Underground',
    swatches: ['oklch(0.5315 0.0694 156.19)', 'oklch(0.5748 0.0862 336.52)'],
  },
  {
    value: 'rose-garden',
    name: 'Rose Garden',
    swatches: ['oklch(0.5827 0.2418 12.23)', 'oklch(0.8131 0.1129 5.67)'],
  },
  {
    value: 'lake-view',
    name: 'Lake View',
    swatches: ['oklch(0.765 0.177 163.22)', 'oklch(0.551 0.0899 200.52)'],
  },
  {
    value: 'sunset-glow',
    name: 'Sunset Glow',
    swatches: ['oklch(0.5591 0.1882 25.33)', 'oklch(0.7938 0.1248 42.42)'],
  },
  {
    value: 'forest-whisper',
    name: 'Forest Whisper',
    swatches: ['oklch(0.5276 0.1072 182.22)', 'oklch(0.5236 0.0505 250.18)'],
  },
  {
    value: 'ocean-breeze',
    name: 'Ocean Breeze',
    swatches: ['oklch(0.5461 0.2152 262.88)', 'oklch(0.5854 0.2041 277.12)'],
  },
  {
    value: 'lavender-dream',
    name: 'Lavender Dream',
    swatches: ['oklch(0.5709 0.1808 306.89)', 'oklch(0.811 0.0589 201.14)'],
  },
] as const

export type ThemePreset = (typeof THEME_PRESETS)[number]['value']
export type ThemeRadius = 'default' | 'none' | '0.3' | '0.4' | '0.5' | '0.6'
export type ThemeScale = 'default' | 'sm' | 'lg' | 'xl'
export type ContentLayout = 'full' | 'centered'

export type ThemeCustomization = {
  preset: ThemePreset
  radius: ThemeRadius
  scale: ThemeScale
  contentLayout: ContentLayout
}

export const DEFAULT_THEME_CUSTOMIZATION: ThemeCustomization = {
  preset: 'default',
  radius: 'default',
  scale: 'default',
  contentLayout: 'full',
}

export const THEME_PRESET_VALUES = new Set(
  THEME_PRESETS.map((p) => p.value)
) as ReadonlySet<ThemePreset>

export const THEME_RADIUS_VALUES: ReadonlySet<ThemeRadius> = new Set([
  'default',
  'none',
  '0.3',
  '0.4',
  '0.5',
  '0.6',
])

export const THEME_SCALE_VALUES: ReadonlySet<ThemeScale> = new Set(['default'])

export const CONTENT_LAYOUT_VALUES: ReadonlySet<ContentLayout> = new Set([
  'full',
  'centered',
])
