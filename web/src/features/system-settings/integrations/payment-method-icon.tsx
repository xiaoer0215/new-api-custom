/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { ReactIconByName } from '@/components/react-icon-by-name'

type PaymentMethodIconProps = {
  value?: string
  className?: string
  title?: string
}

function normalizeHttpsIconUrl(value: string | undefined): string | null {
  const raw = value?.trim()
  if (!raw || !/^https:\/\//i.test(raw)) return null

  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:' || url.username || url.password) return null
    return url.toString()
  } catch {
    return null
  }
}

export function PaymentMethodIcon({
  value,
  className,
  title,
}: PaymentMethodIconProps) {
  const iconUrl = normalizeHttpsIconUrl(value)
  if (iconUrl) {
    return (
      <img
        src={iconUrl}
        alt={title || 'payment method'}
        className={className}
        style={{ objectFit: 'contain' }}
        loading='lazy'
        decoding='async'
        referrerPolicy='no-referrer'
      />
    )
  }

  return <ReactIconByName name={value} className={className} title={title} />
}
