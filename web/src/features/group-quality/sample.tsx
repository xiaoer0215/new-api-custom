/*
Copyright (C) 2023-2026 QuantumNous
*/
import { ImageOff, Pause, Play } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useGroupSample } from './api'
import type { Run } from './quality'

// Use image mode for generated markup. The canvas only retains the frame
// visible at pause time. No SVG nodes enter the application's document.
export function Sample({
  group,
  run,
  open,
  obscured = false,
}: {
  group: string
  run?: Run
  open?: () => void
  obscured?: boolean
}) {
  const { t } = useTranslation()
  const container = useRef<HTMLDivElement>(null)
  const image = useRef<HTMLImageElement>(null)
  const freeze = useRef<HTMLCanvasElement>(null)
  const [visible, setVisible] = useState(false)
  const [paused, setPaused] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
  const [failed, setFailed] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [aspect, setAspect] = useState(16 / 9)
  useEffect(() => {
    const node = container.current
    if (!node) return
    const observe = new IntersectionObserver(([entry]) =>
      setVisible(entry.isIntersecting && !document.hidden)
    )
    const resync = () => {
      observe.disconnect()
      observe.observe(node)
    }
    resync()
    document.addEventListener('visibilitychange', resync)
    return () => {
      observe.disconnect()
      document.removeEventListener('visibilitychange', resync)
    }
  }, [])
  const show = visible && !obscured
  const query = useGroupSample(group, run?.id ?? 0, show && !!run?.has_svg)
  const source = query.data
  const capture = () => {
    const canvas = freeze.current,
      img = image.current
    if (!canvas || !img?.naturalWidth || !img.naturalHeight) return
    const scale = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = Math.round(canvas.clientWidth * scale)
    canvas.height = Math.min(
      2048,
      Math.max(
        1,
        Math.round((canvas.width * img.naturalHeight) / img.naturalWidth)
      )
    )
    canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height)
  }
  const missing =
    !run?.has_svg || failed || query.isError || (query.isSuccess && !source)
  const stopped = paused && loaded
  return (
    <div
      ref={container}
      className='relative isolate mx-auto flex w-full shrink-0 items-center justify-center overflow-hidden rounded-md bg-slate-100 text-slate-600 dark:bg-slate-950 dark:text-slate-300'
      style={{
        aspectRatio: aspect,
        maxWidth: open ? undefined : `calc(${aspect} * min(46dvh, 23rem))`,
      }}
    >
      {missing ? (
        <div className='flex flex-col items-center gap-2 text-xs'>
          <ImageOff size={22} />
          {run ? t('No SVG available') : t('No tests in this period')}
        </div>
      ) : (
        <>
          <canvas
            className='absolute inset-0 h-full w-full'
            style={{ visibility: stopped ? 'visible' : 'hidden' }}
            aria-hidden='true'
            ref={freeze}
          />
          {show && source && !stopped && (
            <img
              className='absolute inset-0 size-full object-contain'
              ref={image}
              alt={t('SVG preview')}
              src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(source)}`}
              onLoad={({ currentTarget: img }) => {
                if (img.naturalWidth && img.naturalHeight) {
                  setAspect(img.naturalWidth / img.naturalHeight)
                }
                if (paused) capture()
                setLoaded(true)
              }}
              onError={() => setFailed(true)}
            />
          )}
          {!loaded && (
            <div
              className='bg-muted absolute inset-0 motion-safe:animate-pulse'
              role='status'
              aria-label={t('Loading')}
            />
          )}
          {open && (
            <button
              type='button'
              onClick={open}
              aria-label={t('Details')}
              className='absolute inset-0 cursor-zoom-in focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-500'
            />
          )}
          {loaded && (
            <button
              type='button'
              className='absolute right-2 bottom-2 grid size-8 place-items-center rounded-md border border-white/30 bg-slate-950/85 text-white hover:bg-slate-700'
              onClick={() => {
                if (!paused) capture()
                setPaused(!paused)
              }}
              aria-label={paused ? t('Play animation') : t('Pause animation')}
            >
              {paused ? <Play size={15} /> : <Pause size={15} />}
            </button>
          )}
        </>
      )}
    </div>
  )
}
