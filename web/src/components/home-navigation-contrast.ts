// Relative luminance of a computed sRGB color, using the WCAG transfer curve.
function luminance(color: string) {
  const channels = color.match(/[\d.]+/g)?.map(Number)
  if (
    !color.startsWith('rgb') ||
    !channels ||
    channels.length < 3 ||
    (channels[3] ?? 1) < 0.7
  )
    return undefined
  const [r, g, b] = channels.slice(0, 3).map((value) => {
    const s = value / 255
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function watchHomeNavigationContrast(
  host: HTMLElement,
  root: ShadowRoot
) {
  const bar = host
    .closest('.public-custom-home')
    ?.querySelector<HTMLElement>('.legacy-public-bar')
  if (!bar || typeof root.elementsFromPoint !== 'function') return
  let frame = 0
  const update = () => {
    frame = 0
    const bounds = bar.getBoundingClientRect()
    const y = bounds.top + bounds.height / 2
    const votes = []
    for (const fraction of [0.15, 0.5, 0.85]) {
      const elements = root.elementsFromPoint(
        bounds.left + bounds.width * fraction,
        y
      )
      for (const el of elements) {
        if (el.getRootNode() !== root) continue
        const style = getComputedStyle(el)
        const before = getComputedStyle(el, '::before')
        // Full-width section backdrops are often painted by a pseudo-element.
        // For artwork and gradients use the section's own contrasting text.
        if (
          style.backgroundImage !== 'none' ||
          (before.content !== 'none' && before.backgroundImage !== 'none')
        ) {
          const ink = luminance(style.color)
          if (ink !== undefined) {
            votes.push(ink > 0.179)
            break
          }
        }
        const lightness = luminance(style.backgroundColor)
        if (lightness !== undefined) {
          votes.push(lightness < 0.179)
          break
        }
      }
    }
    if (!votes.length) delete bar.dataset.backdrop
    else
      bar.dataset.backdrop =
        votes.filter(Boolean).length > votes.length / 2 ? 'dark' : 'light'
  }
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(update)
  }
  update()
  const resize = new ResizeObserver(schedule)
  resize.observe(host)
  resize.observe(bar)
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
    theme.disconnect()
    window.removeEventListener('scroll', schedule)
    window.removeEventListener('resize', schedule)
    delete bar.dataset.backdrop
  }
}
