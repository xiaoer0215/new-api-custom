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
import { useState, type SyntheticEvent } from 'react'

import { normalizeSiteAssetUrl } from '@/lib/site-asset-url'
import { cn } from '@/lib/utils'

const croppedLogos = new Map<string, string>()

type SiteLogoProps = {
  src: string
  alt: string
  custom: boolean
  className?: string
}

export function SiteLogo(props: SiteLogoProps) {
  const [cropped, setCropped] = useState<{ source: string; url: string }>()
  let displayedSource = props.src
  if (props.custom) {
    displayedSource = croppedLogos.get(props.src) || props.src
    if (cropped?.source === props.src) displayedSource = cropped.url
  }

  function handleLoad(event: SyntheticEvent<HTMLImageElement>) {
    if (!props.custom || displayedSource !== props.src) return
    const image = event.currentTarget
    try {
      const canvas = document.createElement('canvas')
      const scale = Math.min(
        1,
        1024 / Math.max(image.naturalWidth, image.naturalHeight)
      )
      const width = Math.round(image.naturalWidth * scale)
      const height = Math.round(image.naturalHeight * scale)
      if (!width || !height) return
      canvas.width = width
      canvas.height = height
      const context = canvas.getContext('2d')
      if (!context) return
      context.drawImage(image, 0, 0, width, height)
      const pixels = context.getImageData(0, 0, width, height).data
      const corners = [
        0,
        (width - 1) * 4,
        (height - 1) * width * 4,
        (width * height - 1) * 4,
      ]
      const transparent = corners.every((offset) => pixels[offset + 3] <= 16)
      const white = corners.every(
        (offset) =>
          pixels[offset] >= 240 &&
          pixels[offset + 1] >= 240 &&
          pixels[offset + 2] >= 240
      )
      if (!transparent && !white) return

      let left = width
      let top = height
      let right = -1
      let bottom = -1
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const offset = (y * width + x) * 4
          const isBackground =
            pixels[offset + 3] <= 16 ||
            (!transparent &&
              pixels[offset] >= 240 &&
              pixels[offset + 1] >= 240 &&
              pixels[offset + 2] >= 240)
          if (isBackground) continue
          left = Math.min(left, x)
          right = Math.max(right, x)
          top = Math.min(top, y)
          bottom = Math.max(bottom, y)
        }
      }
      if (right < left || bottom < top) return
      // Preserve a small margin so antialiased edges remain intact.
      left = Math.max(0, left - 2)
      top = Math.max(0, top - 2)
      right = Math.min(width - 1, right + 2)
      bottom = Math.min(height - 1, bottom + 2)
      if (
        left === 0 &&
        top === 0 &&
        right === width - 1 &&
        bottom === height - 1
      ) {
        return
      }
      const croppedCanvas = document.createElement('canvas')
      croppedCanvas.width = right - left + 1
      croppedCanvas.height = bottom - top + 1
      const croppedContext = croppedCanvas.getContext('2d')
      if (!croppedContext) return
      croppedContext.drawImage(
        canvas,
        left,
        top,
        croppedCanvas.width,
        croppedCanvas.height,
        0,
        0,
        croppedCanvas.width,
        croppedCanvas.height
      )
      const url = croppedCanvas.toDataURL('image/png')
      if (croppedLogos.size >= 16) croppedLogos.clear()
      croppedLogos.set(props.src, url)
      setCropped({ source: props.src, url })
    } catch {
      // Cross-origin images without CORS keep their original source.
    }
  }

  return (
    <img
      src={normalizeSiteAssetUrl(displayedSource)}
      alt={props.alt}
      className={cn('object-contain', props.className)}
      onLoad={handleLoad}
    />
  )
}
