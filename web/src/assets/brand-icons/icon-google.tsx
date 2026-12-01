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
import { type SVGProps } from 'react'

import { cn } from '@/lib/utils'

export function IconGoogle({ className, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      role='img'
      viewBox='0 0 24 24'
      xmlns='http://www.w3.org/2000/svg'
      width='24'
      height='24'
      className={cn(className)}
      {...props}
    >
      <title>Google</title>
      <path
        fill='#4285F4'
        d='M21.35 12.04c0-.77-.07-1.51-.22-2.22H12v4.2h5.24a4.48 4.48 0 0 1-2.17 3.27v2.72h3.51c2.06-1.9 3.25-4.7 3.25-7.97Z'
      />
      <path
        fill='#34A853'
        d='M12 21.99c2.95 0 5.43-.98 7.24-2.66l-3.51-2.72c-.98.66-2.23 1.05-3.73 1.05-2.86 0-5.29-1.93-6.16-4.53H2.21v2.81A10.94 10.94 0 0 0 12 21.99Z'
      />
      <path
        fill='#FBBC05'
        d='M5.84 13.13a6.58 6.58 0 0 1-.34-2.09c0-.73.13-1.43.34-2.09V6.14H2.21A10.97 10.97 0 0 0 1.04 11.04c0 1.77.42 3.44 1.17 4.9l3.63-2.81Z'
      />
      <path
        fill='#EA4335'
        d='M12 4.42c1.61 0 3.06.55 4.2 1.64l3.15-3.15C17.43 1.1 14.95 0 12 0A10.94 10.94 0 0 0 2.21 6.14l3.63 2.81C6.71 6.35 9.14 4.42 12 4.42Z'
      />
    </svg>
  )
}
