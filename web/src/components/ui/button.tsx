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
import { Button as ButtonPrimitive } from '@base-ui/react/button'
import { cva, type VariantProps } from 'class-variance-authority'
import { isValidElement } from 'react'

import { cn } from '@/lib/utils'

import { stableControlLabels } from './control-label'

const primaryAction =
  'bg-action-solid text-primary-foreground hover:brightness-95 focus-visible:border-primary focus-visible:ring-primary/30'

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-md border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-colors outline-none select-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: primaryAction,
        info: 'bg-[#056eaf] text-white hover:bg-[#005b99] focus-visible:border-info focus-visible:ring-info/30',
        success:
          'bg-confirm-solid text-white hover:bg-[#006e58] focus-visible:border-success focus-visible:ring-success/30',
        warning:
          'bg-caution-solid text-white hover:bg-[#a14105] focus-visible:border-warning focus-visible:ring-warning/30',
        violet:
          'bg-creative-solid text-white hover:bg-[#5e30c9] focus-visible:border-creative focus-visible:ring-creative/30',
        outline:
          'border-input bg-card text-foreground hover:border-current/30 hover:bg-primary/5 hover:text-primary aria-expanded:bg-primary/8 aria-expanded:text-primary',
        secondary:
          'bg-current/8 text-primary hover:bg-current/10 aria-expanded:bg-current/10',
        ghost:
          'hover:bg-primary/7 hover:text-primary aria-expanded:bg-primary/9 aria-expanded:text-primary',
        destructive:
          'bg-destructive/9 text-destructive hover:bg-destructive/10 hover:text-rose-700 dark:hover:text-destructive focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30 dark:focus-visible:ring-destructive/40',
        link: 'text-primary underline-offset-4 hover:underline',
      },
      // A compact action can convey intent without becoming a filled CTA.
      tone: {
        info: 'text-info hover:bg-info/10 hover:text-info aria-expanded:bg-info/10 aria-expanded:text-info focus-visible:ring-info/25',
        success:
          'text-success hover:bg-success/10 hover:text-success aria-expanded:bg-success/10 aria-expanded:text-success focus-visible:ring-success/25',
        warning:
          'text-warning hover:bg-warning/10 hover:text-warning aria-expanded:bg-warning/10 aria-expanded:text-warning focus-visible:ring-warning/25',
        danger:
          'text-destructive hover:bg-destructive/10 hover:text-destructive aria-expanded:bg-destructive/10 aria-expanded:text-destructive focus-visible:ring-destructive/25',
        violet:
          'text-creative hover:bg-creative/10 hover:text-creative aria-expanded:bg-creative/10 aria-expanded:text-creative focus-visible:ring-creative/25',
      },
      size: {
        default:
          'h-8 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2',
        xs: "h-6 gap-1 rounded-md px-2 text-xs in-data-[slot=button-group]:rounded-md has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-7 gap-1 rounded-md px-2.5 text-[0.8rem] in-data-[slot=button-group]:rounded-md has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: 'h-9 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2',
        icon: 'size-8',
        'icon-xs':
          "size-6 rounded-md in-data-[slot=button-group]:rounded-md [&_svg:not([class*='size-'])]:size-3",
        'icon-sm': 'size-7 rounded-md in-data-[slot=button-group]:rounded-md',
        'icon-lg': 'size-9',
      },
    },
    compoundVariants: [
      {
        variant: 'outline',
        tone: ['info', 'success', 'warning', 'danger', 'violet'],
        className: 'border-current/25 hover:border-current/45',
      },
    ],
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
)

function isNativeButtonRender(render: ButtonPrimitive.Props['render']) {
  if (!render || !isValidElement(render)) {
    return true
  }

  return render.type === 'button'
}

function Button({
  className,
  children,
  variant = 'default',
  size = 'default',
  nativeButton,
  tone,
  render,
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot='button'
      data-variant={variant}
      data-tone={tone}
      className={cn(buttonVariants({ variant, size, tone, className }))}
      nativeButton={nativeButton ?? isNativeButtonRender(render)}
      render={render}
      {...props}
    >
      {stableControlLabels(children)}
    </ButtonPrimitive>
  )
}

export { Button, buttonVariants }
