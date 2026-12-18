import { ArrowDown, ArrowDownUp, ArrowUp } from 'lucide-react'

type PriceSortButtonProps = {
  label: string
  direction: 'asc' | 'desc' | null
  onSort: () => void
}

export function PriceSortButton(props: PriceSortButtonProps) {
  let icon = (
    <ArrowDownUp aria-hidden='true' className='size-3.5' strokeWidth={2} />
  )
  if (props.direction === 'asc') {
    icon = (
      <ArrowUp aria-hidden='true' className='size-3.5' strokeWidth={2.25} />
    )
  } else if (props.direction === 'desc') {
    icon = (
      <ArrowDown aria-hidden='true' className='size-3.5' strokeWidth={2.25} />
    )
  }

  return (
    <button
      type='button'
      aria-pressed={props.direction !== null}
      className='hover:text-foreground inline-flex items-center gap-1'
      onClick={props.onSort}
    >
      {icon}
      {props.label}
    </button>
  )
}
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
