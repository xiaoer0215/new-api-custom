import { useQuery } from '@tanstack/react-query'
import { X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import { getUserAvatarFallback, getUserAvatarUrl } from '@/lib/avatar'

import { findRedPacketRecipient } from './api'
import type { RedPacketRecipient } from './types'

interface RedPacketUserSelectorProps {
  selected: RedPacketRecipient[]
  onChange: (users: RedPacketRecipient[]) => void
}

export function RedPacketUserSelector(props: RedPacketUserSelectorProps) {
  const { t } = useTranslation()
  const rootRef = useRef<HTMLDivElement>(null)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim())
    }, 250)
    return () => window.clearTimeout(timer)
  }, [search])

  useEffect(() => {
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutsidePointer)
    return () =>
      document.removeEventListener('pointerdown', closeOnOutsidePointer)
  }, [])

  const usersQuery = useQuery({
    queryKey: ['red-packets', 'recipient-search', debouncedSearch],
    queryFn: async () => {
      return findRedPacketRecipient(debouncedSearch)
    },
    enabled: debouncedSearch.length > 0,
    staleTime: 30_000,
  })

  const selectedIds = useMemo(
    () => new Set(props.selected.map((user) => user.id)),
    [props.selected]
  )
  const results = (usersQuery.data ?? []).filter(
    (user) => !selectedIds.has(user.id)
  )
  const showResults = open && search.trim().length > 0

  const selectUser = (user: RedPacketRecipient) => {
    props.onChange([
      ...props.selected,
      {
        id: user.id,
        username: user.username,
        display_name: user.display_name,
        email: user.email,
      },
    ])
    setSearch('')
    setDebouncedSearch('')
    setOpen(false)
  }

  return (
    <div ref={rootRef} className='space-y-2'>
      {props.selected.length > 0 && (
        <div className='flex flex-wrap gap-2'>
          {props.selected.map((user) => (
            <Badge
              key={user.id}
              variant='secondary'
              className='gap-1.5 rounded-md py-1 pr-1 pl-1.5'
            >
              <Avatar size='sm'>
                <AvatarImage src={getUserAvatarUrl(user.id)} alt='' />
                <AvatarFallback>
                  {getUserAvatarFallback(user.username)}
                </AvatarFallback>
              </Avatar>
              <span className='max-w-40 truncate'>{user.username}</span>
              <button
                type='button'
                className='hover:bg-muted-foreground/15 rounded-sm p-0.5'
                aria-label={`${t('Remove')} ${user.username}`}
                onClick={() =>
                  props.onChange(
                    props.selected.filter((selected) => selected.id !== user.id)
                  )
                }
              >
                <X className='size-3.5' />
              </button>
            </Badge>
          ))}
        </div>
      )}

      <Command
        shouldFilter={false}
        className='relative overflow-visible rounded-none bg-transparent p-0'
      >
        <CommandInput
          value={search}
          onValueChange={(value) => {
            setSearch(value)
            setOpen(value.trim().length > 0)
          }}
          onFocus={() => setOpen(search.trim().length > 0)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setOpen(false)
          }}
          placeholder={t('Enter the full username...')}
          aria-label={t('Enter the full username...')}
        />
        {showResults && (
          <div className='bg-popover ring-foreground/10 absolute top-full right-0 left-0 z-50 mt-1 overflow-hidden rounded-md shadow-md ring-1'>
            <CommandList>
              {usersQuery.isFetching && (
                <div className='text-muted-foreground px-3 py-5 text-center text-sm'>
                  {t('Loading...')}
                </div>
              )}
              {!usersQuery.isFetching && results.length === 0 && (
                <CommandEmpty>{t('No matching items')}</CommandEmpty>
              )}
              {!usersQuery.isFetching && results.length > 0 && (
                <CommandGroup>
                  {results.map((user) => (
                    <CommandItem
                      key={user.id}
                      value={user.username}
                      onSelect={() => selectUser(user)}
                    >
                      <Avatar size='sm'>
                        <AvatarImage src={getUserAvatarUrl(user.id)} alt='' />
                        <AvatarFallback>
                          {getUserAvatarFallback(user.username)}
                        </AvatarFallback>
                      </Avatar>
                      <div className='min-w-0 flex-1 truncate font-medium'>
                        {user.username}
                      </div>
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
            </CommandList>
          </div>
        )}
      </Command>
    </div>
  )
}
