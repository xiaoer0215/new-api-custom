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
import { useTranslation } from 'react-i18next'
import { Sankey } from 'recharts'

import { Button } from '@/components/ui/button'
import { ChartContainer } from '@/components/ui/chart'
import type { DashboardFlowGraph } from '@/features/dashboard/types'
import { formatCredits, formatNumber } from '@/lib/format'

export function FlowSankey(props: {
  graph: DashboardFlowGraph
  onSelect: (datum: unknown) => void
}) {
  const { t } = useTranslation()
  const graph = props.graph
  const data = useMemo(() => {
    const indexes = new Map(graph.nodes.map((node, index) => [node.id, index]))
    return {
      nodes: graph.nodes.map((node) => ({ ...node, name: node.label })),
      links: graph.links
        .filter((link) => link.value > 0)
        .flatMap((link) => {
          const source = indexes.get(link.source),
            target = indexes.get(link.target)
          if (source === undefined || target === undefined) return []
          return [
            {
              ...link,
              source,
              target,
              originalSource: link.source,
              originalTarget: link.target,
            },
          ]
        }),
    }
  }, [graph])
  const stages = new Set(graph.nodes.map((node) => node.kind))
  const maxRows = Math.max(
    1,
    ...[...stages].map(
      (stage) => graph.nodes.filter((node) => node.kind === stage).length
    )
  )
  const height = Math.max(480, maxRows * 32)
  const details = (item: { quota: number; tokens: number; requests: number }) =>
    'Credits: ' +
    formatCredits(item.quota) +
    ' · ' +
    t('Tokens') +
    ': ' +
    formatNumber(item.tokens) +
    ' · ' +
    t('Requests') +
    ': ' +
    formatNumber(item.requests)
  return (
    <div className='flex h-full min-w-0 flex-col'>
      <div className='flex justify-end pb-1'>
        <Button
          size='xs'
          variant='ghost'
          onClick={() => props.onSelect(undefined)}
        >
          {t('Clear selection')}
        </Button>
      </div>
      <div className='min-h-0 flex-1 [scrollbar-width:thin] overflow-auto'>
        <ChartContainer
          config={{ flow: { label: t('Flow'), color: '#629df0' } }}
          className='aspect-auto'
          style={{ height, minWidth: Math.max(680, stages.size * 190) }}
        >
          <Sankey
            data={data}
            nameKey='name'
            nodePadding={16}
            nodeWidth={12}
            margin={{ top: 12, bottom: 12, left: 12, right: 170 }}
            iterations={32}
            node={(node) => {
              const item = data.nodes[node.index]
              const select = () =>
                props.onSelect({ key: item.id, kind: item.kind })
              return (
                <g
                  role='button'
                  tabIndex={0}
                  aria-label={item.label + ' · ' + details(item)}
                  aria-pressed={Boolean(item.highlighted)}
                  className='cursor-pointer outline-none focus:opacity-100'
                  opacity={item.dimmed ? 0.25 : 1}
                  onClick={select}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      select()
                    }
                  }}
                >
                  <title>{item.label + '\n' + details(item)}</title>
                  <rect
                    x={node.x}
                    y={node.y}
                    width={node.width}
                    height={Math.max(2, node.height)}
                    rx={2}
                    fill={item.color}
                    stroke={item.highlighted ? 'var(--foreground)' : 'none'}
                    strokeWidth={1}
                  />
                  <text
                    x={node.x + node.width + 7}
                    y={node.y + node.height / 2}
                    dominantBaseline='middle'
                    fill='var(--foreground)'
                    fontSize={11}
                  >
                    {item.label.length > 23
                      ? item.label.slice(0, 21) + '…'
                      : item.label}
                  </text>
                </g>
              )
            }}
            link={(link) => {
              const item = data.links[link.index]
              const select = () =>
                props.onSelect({
                  source: item.originalSource,
                  target: item.originalTarget,
                })
              let opacity = item.highlighted ? 0.65 : 0.25
              if (item.dimmed) opacity = 0.07
              return (
                <path
                  role='button'
                  tabIndex={0}
                  aria-label={
                    item.sourceLabel +
                    ' → ' +
                    item.targetLabel +
                    ' · ' +
                    details(item)
                  }
                  aria-pressed={Boolean(item.highlighted)}
                  className='focus:stroke-opacity-80 hover:stroke-opacity-70 cursor-pointer outline-none'
                  d={
                    'M' +
                    link.sourceX +
                    ',' +
                    link.sourceY +
                    ' C' +
                    link.sourceControlX +
                    ',' +
                    link.sourceY +
                    ' ' +
                    link.targetControlX +
                    ',' +
                    link.targetY +
                    ' ' +
                    link.targetX +
                    ',' +
                    link.targetY
                  }
                  fill='none'
                  stroke={item.color}
                  strokeWidth={Math.max(1, link.linkWidth)}
                  strokeOpacity={opacity}
                  onClick={select}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      select()
                    }
                  }}
                >
                  <title>
                    {item.sourceLabel +
                      ' → ' +
                      item.targetLabel +
                      '\n' +
                      details(item) +
                      ' · ' +
                      t('Share') +
                      ': ' +
                      (item.share * 100).toFixed(1) +
                      '%'}
                  </title>
                </path>
              )
            }}
          />
        </ChartContainer>
      </div>
    </div>
  )
}
