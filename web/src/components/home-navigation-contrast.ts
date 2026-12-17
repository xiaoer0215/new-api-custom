// Relative luminance of a computed sRGB color, using the WCAG transfer curve.
function luminance(color: string) {
  const channels = color.match(/[\d.]+/g)?.map(Number)
  if (
    !color.startsWith('rgb') ||
    !channels ||
    channels.length < 3 ||
    (channels[3] ?? 1) < 0.7
  ) {
    return undefined
  }
  const [r, g, b] = channels.slice(0, 3).map((value) => {
    const s = value / 255
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export type HomeBackdrop = 'dark' | 'light'

// When every visible stop is dark (or light), the author's text color
// doesn't need to be a proxy for the gradient. Mixed artwork still uses it.
function gradientBackdrop(image: string): HomeBackdrop | undefined {
  if (
    !image.startsWith('linear-gradient(') &&
    !image.startsWith('radial-gradient(')
  )
    return
  if (
    image.includes('url(') ||
    /(?:oklch|oklab|color|lab|lch|hsl)\(/.test(image)
  )
    return
  const colors = image.match(/rgba?\([^)]*\)/g) ?? []
  let backdrop: HomeBackdrop | undefined
  for (const color of colors) {
    const value = luminance(color)
    if (value === undefined) return
    const stop = value < 0.179 ? 'dark' : 'light'
    if (backdrop && backdrop !== stop) return
    backdrop = stop
  }
  return backdrop
}

function backdropAtPoint(
  root: ShadowRoot,
  x: number,
  y: number
): HomeBackdrop | undefined {
  for (const el of root.elementsFromPoint(x, y)) {
    if (el.getRootNode() !== root) continue
    const style = getComputedStyle(el)
    const before = getComputedStyle(el, '::before')
    const image =
      before.content !== 'none' && before.backgroundImage !== 'none'
        ? before.backgroundImage
        : style.backgroundImage
    if (image !== 'none') {
      const gradient = gradientBackdrop(image)
      if (gradient) return gradient
      const ink = luminance(style.color)
      if (ink !== undefined) return ink > 0.179 ? 'dark' : 'light'
    }
    if (before.content !== 'none') {
      const value = luminance(before.backgroundColor)
      if (value !== undefined) return value < 0.179 ? 'dark' : 'light'
    }
    const lightness = luminance(style.backgroundColor)
    if (lightness !== undefined) return lightness < 0.179 ? 'dark' : 'light'
  }
}

export function watchHomeNavigationContrast(
  host: HTMLElement,
  root: ShadowRoot,
  onLogoBackdropChange?: (backdrop?: HomeBackdrop) => void
) {
  const bar = host
    .closest('.public-custom-home')
    ?.querySelector<HTMLElement>('.legacy-public-bar')
  if (!bar || typeof root.elementsFromPoint !== 'function') return
  let frame = 0
  let lastLogoBackdrop: HomeBackdrop | undefined
  const update = () => {
    frame = 0
    const bounds = bar.getBoundingClientRect()
    const y = bounds.top + bounds.height / 2
    const votes = []
    for (const fraction of [0.15, 0.5, 0.85]) {
      const backdrop = backdropAtPoint(
        root,
        bounds.left + bounds.width * fraction,
        y
      )
      if (backdrop) votes.push(backdrop === 'dark')
    }
    if (!votes.length) {
      delete bar.dataset.backdrop
    } else {
      bar.dataset.backdrop =
        votes.filter(Boolean).length > votes.length / 2 ? 'dark' : 'light'
    }
    const logo = bar
      .querySelector('[data-home-nav-logo]')
      ?.getBoundingClientRect()
    const logoBackdrop =
      logo &&
      backdropAtPoint(
        root,
        logo.left + logo.width * 0.65,
        logo.top + logo.height / 2
      )
    if (lastLogoBackdrop !== logoBackdrop) {
      lastLogoBackdrop = logoBackdrop
      onLogoBackdropChange?.(logoBackdrop)
    }
  }
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(update)
  }
  update()
  const resize = new ResizeObserver(schedule)
  resize.observe(host)
  resize.observe(bar)
  bar.parentElement?.addEventListener('transitionend', schedule)
  const theme = new MutationObserver(schedule)
  theme.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class', 'style'],
  })
  window.addEventListener('scroll', schedule, { passive: true })
  window.addEventListener('resize', schedule)
  return () => {
    cancelAnimationFrame(frame)
    resize.disconnect()
    bar.parentElement?.removeEventListener('transitionend', schedule)
    theme.disconnect()
    window.removeEventListener('scroll', schedule)
    window.removeEventListener('resize', schedule)
    delete bar.dataset.backdrop
    onLogoBackdropChange?.(undefined)
  }
}
