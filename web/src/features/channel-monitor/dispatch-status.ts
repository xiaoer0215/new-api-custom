// These modes block the entire channel in the current monitor view.
const blockedDispatchModes = new Set([
  'manual_block',
  'automatic_block',
  'excluded',
  'matched_block',
  'balance_insufficient',
  'rate_limit_429',
  'manual_fuse',
  'slow_block',
  'standby_blocked',
  'empty_circuit',
  'request_error_circuit',
])

export function isDispatchBlocked(mode?: string) {
  return blockedDispatchModes.has(mode ?? '')
}
