import { z } from 'zod'

export const alertSettingsSchema = z.object({
  enabled: z.boolean(),
  email: z.boolean(),
  site_message: z.boolean(),
  load_percent: z.number().int().min(1).max(100),
  cache_percent: z.number().int().min(0).max(100),
  delay_minutes: z.number().int().min(0).max(1440),
  silent_until: z.number().int().nonnegative(),
})

export type AlertSettings = z.infer<typeof alertSettingsSchema>

export interface AlertRecord {
  id: number
  channel_id: number
  target: string
  kind: string
  unit: string
  critical: boolean
  reading: number
  threshold: number
  started_at: number
  raised_at: number
  notified_at: number
  silenced_at: number
  last_at: number
  acknowledged_at: number
  acknowledged_by: number
  recovered_at: number
  email_state: string
  recovery_email: string
}

export interface AlertReport {
  settings: AlertSettings & { recipient_id: number }
  overflow_percent: number
  server_time: number
  records: AlertRecord[]
}
