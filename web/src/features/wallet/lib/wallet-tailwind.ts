const scriptId = 'wallet-tailwind-cdn'

export function loadWalletTailwind(): void {
  if (document.querySelector(`#${scriptId}`)) return

  const script = document.createElement('script')
  script.id = scriptId
  script.src = 'https://cdn.tailwindcss.com/3.4.17'
  script.async = true
  script.addEventListener(
    'load',
    () => {
      const runtime = (
        window as Window & { tailwind?: { config: Record<string, unknown> } }
      ).tailwind
      if (!runtime) {
        script.remove()
        return
      }
      // The app also uses compiled Tailwind 4. Scope CDN utilities to the wallet
      // and enable only its layout utilities. Tailwind 3's global transform/ring
      // defaults would otherwise override Tailwind 4's dialog positioning.
      runtime.config = {
        prefix: 'wallet-tw-',
        important: '#wallet-cdn-scope',
        darkMode: 'class',
        corePlugins: [
          'display',
          'flex',
          'flexDirection',
          'width',
          'maxWidth',
          'minHeight',
          'margin',
          'padding',
          'gap',
          'overflow',
          'fontSize',
          'fontWeight',
          'letterSpacing',
        ],
      }
    },
    { once: true }
  )
  // Local layout styles keep the wallet usable if the CDN is unreachable.
  script.addEventListener('error', () => script.remove(), { once: true })
  document.head.append(script)
}
