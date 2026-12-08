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

import { cropSiteLogo } from '@/lib/crop-site-logo'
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
    const url = cropSiteLogo(event.currentTarget)
    if (!url) return
    if (croppedLogos.size >= 16) croppedLogos.clear()
    croppedLogos.set(props.src, url)
    setCropped({ source: props.src, url })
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
