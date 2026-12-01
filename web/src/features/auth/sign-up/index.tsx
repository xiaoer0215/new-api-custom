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
import { useTranslation } from 'react-i18next'

import { NotFoundError } from '@/features/errors/not-found-error'
import { useStatus } from '@/hooks/use-status'

import { AuthLayout } from '../auth-layout'
import { SignUpForm } from './components/sign-up-form'

export function SignUp() {
  const { t } = useTranslation()
  const { status } = useStatus()
  const aff =
    new URLSearchParams(window.location.search).get('aff')?.trim() ?? ''
  const registerPageDisabled = Boolean(status?.register_page_disabled)

  if (registerPageDisabled && !aff) {
    return <NotFoundError />
  }

  return (
    <AuthLayout
      title={t('Create an account')}
      description={t('Sign up')}
      activeTab='sign-up'
    >
      <div className='w-full'>
        <SignUpForm
          inviteLinkMode={Boolean(aff)}
          quickOnlyMode={Boolean(
            status?.invite_only_register_quick_only_enabled
          )}
        />
      </div>
    </AuthLayout>
  )
}
