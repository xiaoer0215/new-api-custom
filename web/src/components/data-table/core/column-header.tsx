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
import type { Column } from '@tanstack/react-table'
import {
  ArrowDown as ArrowDownIcon,
  ArrowUp as ArrowUpIcon,
  ArrowDownUp as SortIcon,
  EyeOff as EyeNoneIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

type DataTableColumnHeaderProps<TData, TValue> =
  React.HTMLAttributes<HTMLDivElement> & {
    column: Column<TData, TValue>
    title: React.ReactNode
  }

export function DataTableColumnHeader<TData, TValue>({
  column,
  title,
  className,
}: DataTableColumnHeaderProps<TData, TValue>) {
  const { t } = useTranslation()
  if (!column.getCanSort()) {
    return <div className={cn(className)}>{title}</div>
  }

  let sortIcon = (
    <SortIcon
      aria-hidden='true'
      className='text-muted-foreground size-3.5 shrink-0 md:size-4'
      strokeWidth={2}
    />
  )
  if (column.getIsSorted() === 'desc') {
    sortIcon = (
      <ArrowDownIcon
        aria-hidden='true'
        className='text-foreground size-3.5 shrink-0 md:size-4'
        strokeWidth={2.25}
      />
    )
  } else if (column.getIsSorted() === 'asc') {
    sortIcon = (
      <ArrowUpIcon
        aria-hidden='true'
        className='text-foreground size-3.5 shrink-0 md:size-4'
        strokeWidth={2.25}
      />
    )
  }

  return (
    <div className={cn('flex min-w-0 items-center gap-1 md:gap-2', className)}>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant='ghost'
              size='sm'
              className='data-popup-open:bg-accent -ms-2 h-8 min-w-0 gap-1 px-2 md:-ms-3 md:gap-2 md:px-3'
            />
          }
        >
          <span className='min-w-0 truncate'>{title}</span>
          {sortIcon}
        </DropdownMenuTrigger>
        <DropdownMenuContent align='start'>
          <DropdownMenuItem onClick={() => column.toggleSorting(false)}>
            <ArrowUpIcon
              aria-hidden='true'
              className='text-muted-foreground size-3.5'
              strokeWidth={2.25}
            />
            {t('Asc')}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => column.toggleSorting(true)}>
            <ArrowDownIcon
              aria-hidden='true'
              className='text-muted-foreground size-3.5'
              strokeWidth={2.25}
            />
            {t('Desc')}
          </DropdownMenuItem>
          {column.getCanHide() && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => column.toggleVisibility(false)}>
                <EyeNoneIcon className='text-muted-foreground/70 size-3.5' />
                {t('Hide')}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
