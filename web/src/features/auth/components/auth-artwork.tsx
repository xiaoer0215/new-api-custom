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
import { Pause, Play } from 'lucide-react'
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'

import {
  parseAuthArtworkConfig,
  resolveAuthArtwork,
  svgImageSource,
  type AuthArtworkConfig,
} from './auth-artwork-config'

export function AuthArtwork(props: {
  configuration?: string | AuthArtworkConfig
  language?: string
  onBackdropChange?: (dark: boolean) => void
}) {
  const { t, i18n } = useTranslation()
  const config = useMemo(
    () => parseAuthArtworkConfig(props.configuration),
    [props.configuration]
  )
  const content = resolveAuthArtwork(
    config,
    props.language || i18n.language,
    props.language ? i18n.getFixedT(props.language) : t
  )
  const language = props.language || i18n.language
  const gridId = useId()
  const panelRef = useRef<HTMLElement>(null)
  const imageRef = useRef<HTMLImageElement>(null)
  const [paused, setPaused] = useState(false)
  const [reducedMotion, setReducedMotion] = useState(false)
  const [pageHidden, setPageHidden] = useState(false)

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const updateMotion = () => setReducedMotion(media.matches)
    const updateVisibility = () => setPageHidden(document.hidden)
    updateMotion()
    updateVisibility()
    media.addEventListener('change', updateMotion)
    document.addEventListener('visibilitychange', updateVisibility)
    return () => {
      media.removeEventListener('change', updateMotion)
      document.removeEventListener('visibilitychange', updateVisibility)
    }
  }, [])

  const stopped = paused || reducedMotion || pageHidden
  // SMIL lives inside the image, so the only way to honour the motion control
  // is to re-embed the artwork with its animation nodes stripped.
  const customImage = useMemo(
    () =>
      svgImageSource(content.svg, language, config.defaultLanguage, {
        freeze: stopped,
      }),
    [content.svg, language, config.defaultLanguage, stopped]
  )
  const { onBackdropChange } = props
  useLayoutEffect(() => {
    if (!onBackdropChange) return
    const image = imageRef.current
    if (!customImage || !image) {
      onBackdropChange(true)
      return
    }

    // Sample the strip behind the wordmark using the same top-aligned
    // cover crop as the artwork. Transparent pixels show the panel surface.
    const update = () => {
      if (!image.naturalWidth || !image.naturalHeight || !image.clientWidth) {
        return
      }
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 1
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      const scale = Math.max(
        image.clientWidth / image.naturalWidth,
        image.clientHeight / image.naturalHeight
      )
      const width = image.naturalWidth * scale
      ctx.fillStyle = getComputedStyle(
        panelRef.current ?? image
      ).backgroundColor
      ctx.fillRect(0, 0, 1, 1)
      ctx.drawImage(
        image,
        ((image.clientWidth - width) / 2 - 36) / 108,
        -12 / 32,
        width / 108,
        (image.naturalHeight * scale) / 32
      )
      const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
      onBackdropChange(0.2126 * r + 0.7152 * g + 0.0722 * b < 128)
    }
    const observer = new ResizeObserver(update)
    observer.observe(image)
    image.addEventListener('load', update)
    if (image.complete) update()
    return () => {
      observer.disconnect()
      image.removeEventListener('load', update)
    }
  }, [customImage, onBackdropChange])

  const showText = !customImage && (!config.enabled || config.showText)
  let motionLabel = t('Pause motion')
  if (reducedMotion) motionLabel = t('Reduced motion')
  else if (paused) motionLabel = t('Play motion')

  return (
    <aside
      ref={panelRef}
      className='auth-art-panel'
      data-motion-paused={stopped}
      data-custom-artwork={Boolean(customImage)}
    >
      <div className={customImage ? 'auth-art-motion-float' : 'auth-art-top'}>
        {!customImage && <span>{showText ? content.eyebrow : ''}</span>}
        <button
          type='button'
          className='auth-motion-control'
          aria-pressed={paused || reducedMotion}
          disabled={reducedMotion}
          onClick={() => setPaused((value) => !value)}
        >
          {stopped ? <Play aria-hidden='true' /> : <Pause aria-hidden='true' />}
          <span>{motionLabel}</span>
        </button>
      </div>
      <div
        className='auth-art-scene'
        onPointerMove={(event) => {
          if (
            customImage ||
            stopped ||
            !window.matchMedia('(hover: hover) and (pointer: fine)').matches
          ) {
            return
          }
          const rect = event.currentTarget.getBoundingClientRect()
          panelRef.current?.style.setProperty(
            '--scene-x',
            `${((event.clientX - rect.left) / rect.width - 0.5) * 12}px`
          )
          panelRef.current?.style.setProperty(
            '--scene-y',
            `${((event.clientY - rect.top) / rect.height - 0.5) * 8}px`
          )
        }}
        onPointerLeave={() => {
          panelRef.current?.style.setProperty('--scene-x', '0px')
          panelRef.current?.style.setProperty('--scene-y', '0px')
        }}
      >
        {customImage ? (
          <img
            ref={imageRef}
            className='auth-art-svg auth-art-custom'
            src={customImage}
            alt=''
            aria-hidden='true'
          />
        ) : (
          <svg
            className='auth-art-svg'
            aria-hidden='true'
            viewBox='0 0 740 860'
            preserveAspectRatio='xMidYMid slice'
            xmlns='http://www.w3.org/2000/svg'
          >
            <defs>
              <pattern
                id={gridId}
                width='74'
                height='74'
                patternUnits='userSpaceOnUse'
              >
                <path
                  d='M74 0H0V74'
                  fill='none'
                  stroke='#fff'
                  strokeOpacity='.045'
                />
              </pattern>
            </defs>
            <rect width='740' height='860' fill='#2549eb' />
            <rect width='740' height='860' fill={`url(#${gridId})`} />
            <circle
              cx='724'
              cy='190'
              r='176'
              fill='none'
              stroke='#aab7ff'
              strokeOpacity='.25'
            />
            <circle
              cx='724'
              cy='190'
              r='142'
              fill='none'
              stroke='#aab7ff'
              strokeOpacity='.18'
            />
            <path
              d='M-140 420C130 250 340 325 500 502S754 655 876 500'
              fill='none'
              stroke='#aab7ff'
              strokeOpacity='.34'
            />
            <g transform='translate(0 125)'>
              <g className='panel-sculpture'>
                <g transform='rotate(48 310 615)'>
                  <rect
                    x='120'
                    y='330'
                    width='380'
                    height='570'
                    rx='190'
                    fill='none'
                    stroke='#dfff80'
                    strokeWidth='100'
                  />
                  <rect
                    x='120'
                    y='330'
                    width='380'
                    height='570'
                    rx='190'
                    fill='none'
                    stroke='#f4ffd2'
                    strokeWidth='1.5'
                  />
                </g>
                <g transform='rotate(48 682 804)'>
                  <rect
                    x='526'
                    y='570'
                    width='312'
                    height='468'
                    rx='156'
                    fill='none'
                    stroke='#b7a4ff'
                    strokeWidth='84'
                  />
                  <rect
                    x='526'
                    y='570'
                    width='312'
                    height='468'
                    rx='156'
                    fill='none'
                    stroke='#d5caff'
                    strokeWidth='1'
                  />
                </g>
              </g>
            </g>
            <g className='panel-orbit'>
              <circle cx='601' cy='405' r='51' fill='#ff956b' />
              <path
                d='M579 405h44m-22-22v44'
                stroke='#502b34'
                strokeWidth='1.5'
              />
            </g>
            <g transform='translate(96 672) rotate(-12)'>
              <rect
                x='-20'
                y='-23'
                width='159'
                height='46'
                rx='23'
                fill='#fffdf2'
              />
              <circle cx='5' r='4' fill='#2549eb' />
              <text
                x='20'
                y='4'
                fill='#222f5c'
                fontFamily='Arial,sans-serif'
                fontSize='10'
                letterSpacing='1.1'
              >
                {showText ? content.badge : ''}
              </text>
            </g>
            <g
              stroke='#e2e9ff'
              strokeWidth='1.3'
              transform='translate(660 296)'
            >
              <path d='M-13 0h26M0-13v26M-9-9 18 18M-9 9 18-18' />
            </g>
            <text
              x='47'
              y='783'
              fill='#fff'
              fillOpacity='.7'
              fontFamily='monospace'
              fontSize='9'
              letterSpacing='2'
              transform='rotate(-90 47 783)'
            >
              {showText ? content.sideText : ''}
            </text>
          </svg>
        )}
      </div>
      {showText && (
        <div className='auth-art-copy'>
          <h2>
            <span className='auth-art-multiline'>{content.title}</span>
            {content.title && content.highlight && <br />}
            <em className='auth-art-multiline'>{content.highlight}</em>
          </h2>
          <p className='auth-art-multiline'>{content.description}</p>
        </div>
      )}
      {showText && (
        <div className='auth-art-bottom'>
          <div>
            {[...new Set(content.brands.split('\n').filter(Boolean))].map(
              (brand) => (
                <span
                  key={brand}
                  className={brand === 'Claude' ? 'auth-claude' : undefined}
                >
                  {brand}
                </span>
              )
            )}
          </div>
          <span>
            {content.footer}
            {content.footer && ' ↗'}
          </span>
        </div>
      )}
    </aside>
  )
}
