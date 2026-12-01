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
import { SidebarTrigger, useSidebar } from '@/components/ui/sidebar'
import { cn } from '@/lib/utils'

import { SystemBrand } from './system-brand'

type HeaderProps = React.HTMLAttributes<HTMLElement>

export function Header({ className, children, ...props }: HeaderProps) {
  const { state, isMobile } = useSidebar()
  return (
    <header
      className={cn(
        'navigation-header sticky top-0 z-40 w-full shrink-0',
        className
      )}
      {...props}
    >
      {!isMobile && (
        <div
          className={cn(
            'navigation-header-brand',
            state === 'collapsed' && 'is-collapsed'
          )}
        >
          <SystemBrand variant='inline' collapsed={state === 'collapsed'} />
        </div>
      )}
      <div className='navigation-header-inner'>
        <SidebarTrigger
          variant='ghost'
          className='size-9 shrink-0 self-center'
        />
        {children}
      </div>
    </header>
  )
}
