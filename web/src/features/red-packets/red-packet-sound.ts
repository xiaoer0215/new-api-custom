export function playRedPacketClaimSound() {
  if (typeof window === 'undefined') return

  try {
    const AudioContextConstructor =
      window.AudioContext ||
      (
        window as Window &
          typeof globalThis & {
            webkitAudioContext?: typeof AudioContext
          }
      ).webkitAudioContext
    if (!AudioContextConstructor) return

    const context = new AudioContextConstructor()
    const gain = context.createGain()
    const oscillator = context.createOscillator()
    const now = context.currentTime

    oscillator.type = 'sine'
    oscillator.frequency.setValueAtTime(660, now)
    oscillator.frequency.exponentialRampToValueAtTime(990, now + 0.12)
    oscillator.frequency.exponentialRampToValueAtTime(1320, now + 0.24)
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(0.12, now + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34)
    oscillator.connect(gain)
    gain.connect(context.destination)
    oscillator.start(now)
    oscillator.stop(now + 0.36)
    oscillator.addEventListener('ended', () => {
      void context.close()
    })
  } catch {
    // Audio feedback is optional and must never interrupt claiming.
  }
}
