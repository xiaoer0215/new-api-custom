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
import { useMemo } from 'react'

type HomePartnerLinksProps = {
  content: string
}

/** Keep the configured partner backlink at the compact viewport badge position. */
export function HomePartnerLinks(props: HomePartnerLinksProps) {
  const links = useMemo(() => {
    const template = document.createElement('template')
    template.innerHTML = props.content
    const partners = new Set<string>()
    const anchors = template.content.querySelectorAll<HTMLAnchorElement>('a[href]')
    for (const anchor of anchors) {
      const href = anchor.getAttribute('href')?.trim()
      if (!href || !/^https?:\/\//i.test(href) || partners.has(href)) continue
      if (anchor.username || anchor.password) continue
      if (
        anchor.hostname === 'lmspeed.net' ||
        anchor.hostname === 'www.lmspeed.net'
      ) {
        partners.add(href)
      }
    }
    return [...partners]
  }, [props.content])

  if (!links.length) {
    return null
  }
  return (
    <span className='home-partner-links-brand'>
      {links.map((href) => (
        <a
          key={href}
          href={href}
          rel='noopener noreferrer'
          target='_blank'
        >
          LMSpeed
        </a>
      ))}
    </span>
  )
}
