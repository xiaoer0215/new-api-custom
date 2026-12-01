type DeviceSignalSource = {
  platform: string
  screen: string
  hardware: string
  canvas: string
  webgl: string
  timezone: string
}

export function serializeDeviceSignals(signals: DeviceSignalSource) {
  return JSON.stringify(signals)
}

export async function getStableDeviceFingerprint(): Promise<string> {
  if (typeof window === 'undefined') return ''

  try {
    const canvas = document.createElement('canvas')
    canvas.width = 280
    canvas.height = 60
    const context = canvas.getContext('2d')
    context?.fillText('device-check-7f3a', 8, 32)
    const canvasSignal = canvas.toDataURL()

    let webglSignal = ''
    const webglCanvas = document.createElement('canvas')
    const gl = webglCanvas.getContext('webgl')
    if (gl) {
      const extension = gl.getExtension('WEBGL_debug_renderer_info')
      webglSignal = extension
        ? `${gl.getParameter(extension.UNMASKED_VENDOR_WEBGL)}|${gl.getParameter(extension.UNMASKED_RENDERER_WEBGL)}`
        : `${gl.getParameter(gl.VENDOR)}|${gl.getParameter(gl.RENDERER)}`
    }

    const signals: DeviceSignalSource = {
      platform: navigator.platform || '',
      screen: `${screen.width}x${screen.height}:${screen.colorDepth}:${window.devicePixelRatio}`,
      hardware: `${navigator.hardwareConcurrency || 0}:${Reflect.get(navigator, 'deviceMemory') || 0}:${navigator.maxTouchPoints || 0}`,
      canvas: canvasSignal,
      webgl: webglSignal,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || '',
    }
    const material = serializeDeviceSignals(signals)
    if (globalThis.crypto?.subtle) {
      const bytes = new TextEncoder().encode(material)
      const digest = await crypto.subtle.digest('SHA-256', bytes)
      return Array.from(new Uint8Array(digest), (byte) =>
        byte.toString(16).padStart(2, '0')
      ).join('')
    }
    return fallbackDeviceHash(material)
  } catch {
    return ''
  }
}

function fallbackDeviceHash(value: string) {
  const hashes = [2166136261, 2246822519, 3266489917, 668265263]
  for (let index = 0; index < value.length; index += 1) {
    for (let seed = 0; seed < hashes.length; seed += 1) {
      hashes[seed] = Math.imul(
        hashes[seed] ^ value.charCodeAt(index),
        16777619 + seed * 2
      )
    }
  }
  return hashes
    .map((hash) => (hash >>> 0).toString(16).padStart(8, '0'))
    .join('')
}
