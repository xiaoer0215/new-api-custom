/** Keep slow upstreams from holding up completed checks or the next queued item. */
export async function runModelAvailabilityChecks<T>(
  items: readonly T[],
  check: (item: T) => Promise<void>,
  signal: AbortSignal
): Promise<void> {
  const queue = items.values()
  await Promise.all(
    Array.from({ length: Math.min(4, items.length) }, async () => {
      while (!signal.aborted) {
        const item = queue.next()
        if (item.done) return
        await check(item.value)
      }
    })
  )
}
