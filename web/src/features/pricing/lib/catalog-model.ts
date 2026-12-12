import { hasLobeIcon } from '@/lib/lobe-icon'
import { resolveModelProvider } from '@/lib/model-provider'

import type { PricingModel } from '../types'

export function catalogModelName(id: string) {
  return id.replace(
    /^claude-(opus|haiku|sonnet)-(\d+)-(\d+)(?=-|$)/i,
    (_, family: string, major: string, minor: string) =>
      `Claude ${family[0].toUpperCase()}${family.slice(1)} ${major}.${minor}`
  )
}

export function getPricingModelIcon(
  model: Pick<PricingModel, 'model_name' | 'icon' | 'vendor_icon'>
) {
  if (hasLobeIcon(model.icon)) return model.icon
  if (hasLobeIcon(model.vendor_icon)) return model.vendor_icon
  return (
    resolveModelProvider(model.model_name)?.icon ??
    (model.icon || model.vendor_icon)
  )
}
