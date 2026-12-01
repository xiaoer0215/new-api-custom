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
import { ClipboardList, Layers3, ShieldAlert, Ticket } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { SectionPageLayout } from '@/components/layout/components/section-page-layout'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

import { RedemptionBatchManager } from './components/redemption-batch-manager'
import { RedemptionOperations } from './components/redemption-operations'
import { RedemptionsDialogs } from './components/redemptions-dialogs'
import { RedemptionsPrimaryButtons } from './components/redemptions-primary-buttons'
import { RedemptionsProvider } from './components/redemptions-provider'
import { RedemptionsTable } from './components/redemptions-table'

export function Redemptions() {
  const { t } = useTranslation()
  const [activeTab, setActiveTab] = useState('codes')
  return (
    <RedemptionsProvider>
      <SectionPageLayout>
        <SectionPageLayout.Title>
          {t('Redemption Codes')}
        </SectionPageLayout.Title>
        <SectionPageLayout.Actions>
          <RedemptionsPrimaryButtons />
        </SectionPageLayout.Actions>
        <SectionPageLayout.Content>
          <Tabs
            value={activeTab}
            onValueChange={setActiveTab}
            className='min-h-0 gap-4'
          >
            <TabsList
              variant='line'
              className='h-10 w-full justify-start gap-1 overflow-x-auto rounded-none border-b bg-transparent p-0'
            >
              <TabsTrigger value='codes' className='flex-none px-3'>
                <Ticket aria-hidden='true' />
                {t('Redemption codes list')}
              </TabsTrigger>
              <TabsTrigger value='batches' className='flex-none px-3'>
                <Layers3 aria-hidden='true' />
                {t('Batch management')}
              </TabsTrigger>
              <TabsTrigger value='risk' className='flex-none px-3'>
                <ShieldAlert aria-hidden='true' />
                {t('Redemption risk events')}
              </TabsTrigger>
              <TabsTrigger value='audit' className='flex-none px-3'>
                <ClipboardList aria-hidden='true' />
                {t('Redemption audit log')}
              </TabsTrigger>
            </TabsList>
            <TabsContent value='codes' className='min-h-0 pt-1'>
              <RedemptionsTable />
            </TabsContent>
            <TabsContent value='batches' className='pt-1'>
              <RedemptionBatchManager />
            </TabsContent>
            <TabsContent value='risk' className='pt-1'>
              <RedemptionOperations view='risk' />
            </TabsContent>
            <TabsContent value='audit' className='pt-1'>
              <RedemptionOperations view='audit' />
            </TabsContent>
          </Tabs>
        </SectionPageLayout.Content>
      </SectionPageLayout>

      <RedemptionsDialogs />
    </RedemptionsProvider>
  )
}
