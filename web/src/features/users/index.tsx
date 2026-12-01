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
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { SectionPageLayout } from '@/components/layout/components/section-page-layout'
import { Card, CardContent } from '@/components/ui/card'

import { getUserStats } from './api'
import { UsersDeleteDialog } from './components/users-delete-dialog'
import { UsersMutateDrawer } from './components/users-mutate-drawer'
import { UsersPrimaryButtons } from './components/users-primary-buttons'
import { UsersProvider, useUsers } from './components/users-provider'
import { UsersTable } from './components/users-table'

function UsersContent() {
  const { t } = useTranslation()
  const { open, setOpen, currentRow } = useUsers()
  const [stats, setStats] = useState({
    total: 0,
    today_new: 0,
    yesterday_new: 0,
  })

  useEffect(() => {
    let cancelled = false
    getUserStats()
      .then((res) => {
        if (!cancelled && res.success && res.data) {
          setStats(res.data)
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <>
      <SectionPageLayout fixedContent>
        <SectionPageLayout.Title>{t('Users')}</SectionPageLayout.Title>
        <SectionPageLayout.Actions>
          <UsersPrimaryButtons />
        </SectionPageLayout.Actions>
        <SectionPageLayout.Content>
          <div className='flex h-full min-h-0 flex-col'>
            <div className='mb-4 grid shrink-0 gap-3 sm:grid-cols-3'>
              {[
                { label: t('Total users'), value: stats.total },
                { label: t('Today new users'), value: stats.today_new },
                { label: t('Yesterday new users'), value: stats.yesterday_new },
              ].map((item) => (
                <Card key={item.label} data-card-hover='false'>
                  <CardContent className='p-4'>
                    <div className='text-muted-foreground text-xs'>
                      {item.label}
                    </div>
                    <div className='mt-1 text-2xl font-semibold'>
                      {item.value}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
            <div className='min-h-0 flex-1'>
              <UsersTable />
            </div>
          </div>
        </SectionPageLayout.Content>
      </SectionPageLayout>

      <UsersMutateDrawer
        open={open === 'create' || open === 'update'}
        onOpenChange={(isOpen) => !isOpen && setOpen(null)}
        currentRow={open === 'update' ? currentRow || undefined : undefined}
      />
      <UsersDeleteDialog />
    </>
  )
}

export function Users() {
  return (
    <UsersProvider>
      <UsersContent />
    </UsersProvider>
  )
}
