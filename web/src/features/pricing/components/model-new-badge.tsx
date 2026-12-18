export function ModelNewBadge(props: { label: string }) {
  return (
    <span
      role='status'
      className='relative z-20 shrink-0 rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[11px] leading-4 font-semibold text-rose-700 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-300'
    >
      {props.label}
    </span>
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
