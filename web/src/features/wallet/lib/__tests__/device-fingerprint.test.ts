import assert from 'node:assert/strict'

import { test } from 'vitest'

import { serializeDeviceSignals } from '../device-fingerprint'

test('device signal serialization is stable and changes when the device profile changes', () => {
  const base = {
    platform: 'Win32',
    screen: '1920x1080:24:1',
    hardware: '8:16:0',
    canvas: 'canvas-a',
    webgl: 'vendor|renderer',
    timezone: 'Asia/Shanghai',
  }

  assert.equal(
    serializeDeviceSignals(base),
    serializeDeviceSignals({ ...base })
  )
  assert.notEqual(
    serializeDeviceSignals(base),
    serializeDeviceSignals({ ...base, canvas: 'canvas-b' })
  )
})
