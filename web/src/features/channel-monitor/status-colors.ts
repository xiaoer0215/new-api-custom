export const tones = {
  healthy: 'text-success',
  warning: 'text-warning',
  danger: 'text-destructive',
  muted: 'text-muted-foreground',
  info: 'text-blue-700 dark:text-blue-400',
  secondary: 'text-violet-700 dark:text-violet-400',
}

const rateColors = {
  healthy: {
    text: tones.healthy,
    fill: 'bg-(--status-good)',
    trace: 'text-(--status-good)',
  },
  warning: {
    text: tones.warning,
    fill: 'bg-(--status-caution)',
    trace: 'text-(--status-slow)',
  },
  danger: {
    text: tones.danger,
    fill: 'bg-(--status-error)',
    trace: 'text-(--status-error)',
  },
}

export function successRateColors(value: number) {
  if (value < 60) return rateColors.danger
  if (value < 90) return rateColors.warning
  return rateColors.healthy
}
