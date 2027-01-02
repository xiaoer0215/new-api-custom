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
/* eslint-disable react-refresh/only-export-components */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useRouterState } from '@tanstack/react-router'
import type { OnChangeFn, SortingState } from '@tanstack/react-table'
import React, {
  createContext,
  useContext,
  useState,
  useCallback,
  useMemo,
  useEffect,
} from 'react'

import { getChannelMonitorStatus } from '../../channel-monitor/api'
import { monitorRefresh } from '../../channel-monitor/refresh'
import type { ChannelMonitorChannelStats } from '../../channel-monitor/types'
import { useChannelUpstreamUpdates } from '../hooks/use-channel-upstream-updates'
import { channelsQueryKeys } from '../lib'
import type { Channel } from '../types'

// ============================================================================
// Types
// ============================================================================

type DialogType =
  | 'create-channel'
  | 'update-channel'
  | 'test-channel'
  | 'balance-query'
  | 'fetch-models'
  | 'ollama-models'
  | 'inference-status'
  | 'multi-key-manage'
  | 'tag-batch-edit'
  | 'edit-tag'
  | 'copy-channel'
  | 'unified-model-sync'
  | 'model-offline'
  | 'model-maintenance'
  | null

type UpstreamUpdateState = ReturnType<typeof useChannelUpstreamUpdates>
type ChannelGrouping = 'all' | 'tag' | 'upstream'

type ChannelsContextType = {
  open: DialogType
  setOpen: (open: DialogType) => void
  currentRow: Channel | null
  setCurrentRow: (row: Channel | null) => void
  currentTag: string | null
  setCurrentTag: (tag: string | null) => void
  grouping: ChannelGrouping
  setGrouping: (grouping: ChannelGrouping) => void
  idSort: boolean
  setIdSort: (enabled: boolean) => void
  sorting: SortingState
  setSorting: OnChangeFn<SortingState>
  priorityActionContainer: HTMLDivElement | null
  setPriorityActionContainer: (container: HTMLDivElement | null) => void
  batchMode: boolean
  setBatchMode: (enabled: boolean) => void
  sensitiveVisible: boolean
  setSensitiveVisible: (visible: boolean) => void
  upstream: UpstreamUpdateState
  channelMonitorById: Map<number, ChannelMonitorChannelStats>
}

// ============================================================================
// Context
// ============================================================================

const ChannelsContext = createContext<ChannelsContextType | undefined>(
  undefined
)

// ============================================================================
// Provider
// ============================================================================

function readGrouping(): ChannelGrouping {
  if (localStorage.getItem('enable-tag-mode') === 'true') return 'tag'
  if (localStorage.getItem('enable-upstream-mode') === 'true') return 'upstream'
  return 'all'
}

// Keep route dependencies out of dialogs which also use ChannelsProvider.
export function ChannelsPageProvider(props: { children: React.ReactNode }) {
  const groupBy = useRouterState({
    select: (state) => state.location.search.groupBy,
  })
  const navigate = useNavigate({ from: '/channels/' })
  const changeGrouping = useCallback(
    (next: ChannelGrouping) => {
      void navigate({
        search: (prev) => ({
          ...prev,
          groupBy: next,
          page: undefined,
          pageSize: next === 'upstream' ? 100 : undefined,
        }),
      })
    },
    [navigate]
  )

  return (
    <ChannelsProvider grouping={groupBy} onGroupingChange={changeGrouping}>
      {props.children}
    </ChannelsProvider>
  )
}

export function ChannelsProvider({
  children,
  grouping: routeGrouping,
  onGroupingChange,
}: {
  children: React.ReactNode
  grouping?: ChannelGrouping
  onGroupingChange?: (grouping: ChannelGrouping) => void
}) {
  const [open, setOpen] = useState<DialogType>(null)
  const [currentRow, setCurrentRow] = useState<Channel | null>(null)
  const [currentTag, setCurrentTag] = useState<string | null>(null)
  const [initialGrouping, setLocalGrouping] = useState(readGrouping)
  const grouping = routeGrouping ?? initialGrouping
  const setGrouping = useCallback(
    (next: ChannelGrouping) => {
      if (onGroupingChange) onGroupingChange(next)
      else setLocalGrouping(next)
      localStorage.setItem('enable-tag-mode', String(next === 'tag'))
      localStorage.setItem('enable-upstream-mode', String(next === 'upstream'))
    },
    [onGroupingChange]
  )
  const [sorting, setSorting] = useState<SortingState>(() => [
    {
      id:
        localStorage.getItem('channels-id-sort') === 'true' ? 'id' : 'priority',
      desc: true,
    },
  ])
  const idSort = sorting[0]?.id === 'id'
  const setIdSort = useCallback((enabled: boolean) => {
    setSorting([{ id: enabled ? 'id' : 'priority', desc: true }])
  }, [])
  useEffect(() => {
    localStorage.setItem('channels-id-sort', String(idSort))
  }, [idSort])
  const [priorityActionContainer, setPriorityActionContainer] =
    useState<HTMLDivElement | null>(null)
  const [batchMode, setBatchMode] = useState(false)
  const [sensitiveVisible, setSensitiveVisible] = useState(true)

  const queryClient = useQueryClient()
  const channelMonitorQuery = useQuery({
    queryKey: ['channel-monitor', 'channels-page'],
    queryFn: () => getChannelMonitorStatus({ window: '24h' }),
    ...monitorRefresh,
  })
  const channelMonitorById = useMemo(() => {
    const map = new Map<number, ChannelMonitorChannelStats>()
    for (const item of channelMonitorQuery.data?.data?.channels || []) {
      map.set(item.channel_id, item)
    }
    return map
  }, [channelMonitorQuery.data])
  const refreshChannels = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: channelsQueryKeys.all })
  }, [queryClient])
  const upstream = useChannelUpstreamUpdates(refreshChannels)

  // useState setters are stable, so the context value only needs to change when
  // an actual state value changes. Memoizing avoids handing every consumer
  // (including all channel cards/cells) a brand-new object on each render.
  const value = useMemo<ChannelsContextType>(
    () => ({
      open,
      setOpen,
      currentRow,
      setCurrentRow,
      currentTag,
      setCurrentTag,
      grouping,
      setGrouping,
      idSort,
      setIdSort,
      sorting,
      setSorting,
      priorityActionContainer,
      setPriorityActionContainer,
      batchMode,
      setBatchMode,
      sensitiveVisible,
      setSensitiveVisible,
      upstream,
      channelMonitorById,
    }),
    [
      open,
      currentRow,
      currentTag,
      grouping,
      setGrouping,
      idSort,
      setIdSort,
      sorting,
      priorityActionContainer,
      batchMode,
      sensitiveVisible,
      upstream,
      channelMonitorById,
    ]
  )

  return (
    <ChannelsContext.Provider value={value}>
      {children}
    </ChannelsContext.Provider>
  )
}

// ============================================================================
// Hook
// ============================================================================

export function useChannels() {
  const context = useContext(ChannelsContext)
  if (!context) {
    throw new Error('useChannels must be used within ChannelsProvider')
  }
  return context
}
