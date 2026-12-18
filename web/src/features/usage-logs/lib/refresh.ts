/*
Copyright (C) 2023-2026 QuantumNous
*/
export function commonLogRefresh(range: {
  startTime?: number
  endTime?: number
}) {
  const now = Date.now()
  const live =
    (!range.startTime || range.startTime <= now) &&
    (!range.endTime || range.endTime >= now)
  return {
    staleTime: live ? 60_000 : Infinity,
    refetchInterval: live ? 60_000 : false,
    refetchIntervalInBackground: false,
  } as const
}
