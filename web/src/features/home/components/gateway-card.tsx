/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { useTranslation } from 'react-i18next'

import { Separator } from '@/components/ui/separator'

import { getGatewayFeatures } from '../constants'

interface GatewayCardProps {
  logo: string
  systemName: string
}

/**
 * Central gateway card with features grid
 */
export function GatewayCard({ logo, systemName }: GatewayCardProps) {
  const { t } = useTranslation()
  const features = getGatewayFeatures(t)

  return (
    <div className='bg-card group border-border/60 relative overflow-hidden rounded-xl border p-6 shadow-sm transition-colors duration-300 sm:p-8'>
      {/* Top gradient border effect */}
      <Separator className='via-brand/70 absolute top-0 left-[10%] h-px w-[80%] bg-gradient-to-r from-transparent to-transparent' />

      {/* Ambient glow behind card */}
      <div className='from-brand/15 to-brand/0 absolute -top-32 left-1/2 h-64 w-[120%] -translate-x-1/2 rounded-full bg-radial opacity-70 blur-3xl transition-opacity duration-500 group-hover:opacity-100' />

      <div className='relative'>
        {/* Gateway Header */}
        <div className='mb-8 flex items-center justify-center gap-3'>
          <img
            src={logo}
            alt={systemName}
            className='h-12 w-12 rounded-lg object-cover'
          />
          <h3 className='from-foreground to-foreground/70 bg-gradient-to-r bg-clip-text text-2xl font-bold text-transparent'>
            {systemName}
          </h3>
        </div>

        {/* Features Grid */}
        <div className='grid grid-cols-2 gap-3'>
          {features.map((feature) => (
            <div
              key={feature}
              className='group/item border-border/50 bg-muted/20 hover:border-brand/40 hover:bg-accent relative overflow-hidden rounded-md border px-4 py-3.5 text-center transition-colors duration-300'
            >
              <div className='from-brand/0 to-brand/0 group-hover/item:from-brand/10 absolute inset-0 bg-gradient-to-br transition-all duration-300' />
              <span className='text-foreground/90 group-hover/item:text-foreground relative text-sm font-medium'>
                {feature}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
