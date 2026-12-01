import {
  BookOpenText,
  Boxes,
  ChartNoAxesCombined,
  House,
  Info,
  LayoutDashboard,
  Link2,
  Trophy,
} from 'lucide-react'

type NavigationIconProps = { href: string; className?: string }

/** Shared symbols for configured public links; custom destinations retain a link icon. */
export function NavigationIcon(props: NavigationIconProps) {
  let Icon = Link2
  if (props.href === '/') Icon = House
  else if (props.href.startsWith('/dashboard')) Icon = LayoutDashboard
  else if (props.href.startsWith('/pricing')) Icon = Boxes
  else if (props.href.startsWith('/rankings')) Icon = Trophy
  else if (props.href.startsWith('/about')) Icon = Info
  else if (props.href.startsWith('/status-board')) Icon = ChartNoAxesCombined
  else if (/docs|\/guide\//.test(props.href)) Icon = BookOpenText
  return (
    <Icon
      aria-hidden='true'
      className={props.className ?? 'size-4 shrink-0'}
      strokeWidth={1.8}
    />
  )
}
