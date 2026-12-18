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
import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'

import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { AuthArtwork } from '@/features/auth/components/auth-artwork'
import {
  authArtworkSchema,
  parseAuthArtworkConfig,
  svgImageSource,
  type AuthArtworkConfig,
} from '@/features/auth/components/auth-artwork-config'
import { AUTH_ARTWORK_SVG_EXAMPLE } from '@/features/auth/components/auth-artwork-example'
import { INTERFACE_LANGUAGE_OPTIONS } from '@/i18n/languages'

import '@/styles/auth-concept.css'

import { FormNavigationGuard } from '../components/form-navigation-guard'
import { SettingsPageFormActions } from '../components/settings-page-context'
import { SettingsSection } from '../components/settings-section'
import { useSettingsForm } from '../hooks/use-settings-form'
import { useUpdateOption } from '../hooks/use-update-option'
import { AuthArtworkGuide } from './auth-artwork-guide'

const schema = z.object({ configuration: authArtworkSchema })

export function AuthArtworkSection(props: { defaultValue: string }) {
  const { t, i18n } = useTranslation()
  const id = useId()
  const update = useUpdateOption()
  const [language, setLanguage] =
    useState<AuthArtworkConfig['defaultLanguage']>('en')
  const [previewLanguage, setPreviewLanguage] = useState('en')
  useEffect(() => {
    let active = true
    void i18n.loadLanguages(language).then(() => {
      if (active) setPreviewLanguage(language)
    })
    return () => {
      active = false
    }
  }, [i18n, language])
  const { form, handleSubmit, handleReset, isDirty, isSubmitting } =
    useSettingsForm({
      resolver: zodResolver(schema),
      defaultValues: {
        configuration: parseAuthArtworkConfig(props.defaultValue),
      },
      onSubmit: async (values) => {
        await update.mutateAsync({
          key: 'AuthArtworkConfig',
          value: JSON.stringify(values.configuration),
        })
      },
    })
  const config = form.watch('configuration')
  const setConfig = (value: AuthArtworkConfig) =>
    form.setValue('configuration', value, {
      shouldDirty: true,
      shouldValidate: true,
    })
  const invalidSVG = [
    config.svg,
    ...Object.values(config.locales).map((item) => item?.svg || ''),
  ].some((source) => source.trim() && !svgImageSource(source))
  const submit = () => {
    void handleSubmit().catch(() => {
      form.setError('root', { message: t('Failed to update setting') })
    })
  }

  return (
    <SettingsSection title={t('Login page visual')}>
      <FormNavigationGuard when={isDirty} />
      <SettingsPageFormActions
        onSave={submit}
        onReset={handleReset}
        isSaving={isSubmitting}
        isResetDisabled={!isDirty}
      />
      <form
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
        className='space-y-6'
      >
        <p className='text-muted-foreground text-sm'>
          {t(
            'Customize the left visual panel shared by sign-in, registration and password recovery. Save once; no rebuild is required.'
          )}
        </p>
        <div className='flex flex-wrap gap-6'>
          <label className='flex items-center gap-2 text-sm'>
            <input
              type='checkbox'
              checked={config.enabled}
              onChange={(event) =>
                setConfig({ ...config, enabled: event.target.checked })
              }
            />
            {t('Enable custom artwork')}
          </label>
        </div>
        <div className='grid gap-4 md:grid-cols-2'>
          <label className='space-y-2 text-sm'>
            <span className='block font-medium'>
              {t('Fallback content language')}
            </span>
            <select
              className='border-input bg-background w-full rounded-md border p-2'
              value={config.defaultLanguage}
              onChange={(event) =>
                setConfig({
                  ...config,
                  defaultLanguage: event.target
                    .value as AuthArtworkConfig['defaultLanguage'],
                })
              }
            >
              {INTERFACE_LANGUAGE_OPTIONS.map((option) => (
                <option key={option.code} value={option.code}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className='space-y-2 text-sm'>
            <span className='block font-medium'>{t('Preview language')}</span>
            <select
              className='border-input bg-background w-full rounded-md border p-2'
              value={language}
              onChange={(event) =>
                setLanguage(
                  event.target.value as AuthArtworkConfig['defaultLanguage']
                )
              }
            >
              {INTERFACE_LANGUAGE_OPTIONS.map((option) => (
                <option key={option.code} value={option.code}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className='space-y-2'>
          <label htmlFor={`${id}-svg`} className='text-sm font-medium'>
            {t('Shared SVG source')}
          </label>
          <Textarea
            id={`${id}-svg`}
            rows={8}
            className='font-mono text-xs'
            value={config.svg}
            onChange={(event) =>
              setConfig({ ...config, svg: event.target.value })
            }
          />
        </div>
        <p className='text-muted-foreground text-sm'>
          {t(
            'Write all artwork text and translations inside the SVG. The system selects the matching systemLanguage when the interface language changes; no separate text fields are needed.'
          )}
        </p>
        <AuthArtworkGuide />
        <details className='bg-muted/40 rounded-lg border p-4 text-sm'>
          <summary className='cursor-pointer font-medium'>
            {t('SVG language integration guide')}
          </summary>
          <p className='mt-3'>
            {t(
              'Use switch with one g or text branch per language. Supported codes: en, zh-CN (zhCN), zh-TW (zhTW), fr, ru, ja, vi. Matching order: interface language, fallback language, then the branch without systemLanguage. Put the untagged branch last. Translations must be written in the SVG; they are not generated automatically.'
            )}
          </p>
          <p className='mt-3'>
            {t(
              'The SVG covers the entire left panel, aligned to the top. For a 740 × 960 canvas, keep y=0..144 solid background only for the system logo. Do not shift or shrink the whole artwork. Other aspect ratios may crop the edges. Shapes, gradients, filters and declarative SVG animations are supported. Scripts and external resources are blocked. Limit each SVG to 256 KiB and the total to 1 MiB.'
            )}
          </p>
          <label htmlFor={`${id}-example`} className='mt-4 block font-medium'>
            {t('Copyable multilingual SVG example')}
          </label>
          <Textarea
            id={`${id}-example`}
            className='mt-2 font-mono text-xs'
            rows={16}
            readOnly
            value={AUTH_ARTWORK_SVG_EXAMPLE}
            onFocus={(event) => event.currentTarget.select()}
          />
          <p className='text-muted-foreground mt-2'>
            {t(
              'Select the example to copy it, then paste it into Shared SVG source. Replace text inside each language branch and repeat switch for other text areas. Preview language changes do not modify the saved source.'
            )}
          </p>
        </details>
        {invalidSVG && (
          <p role='alert' className='text-destructive text-sm'>
            {t('Invalid artwork SVG')}
          </p>
        )}
        {Object.keys(form.formState.errors).length > 0 && (
          <p role='alert' className='text-destructive text-sm'>
            {form.formState.errors.root?.message ||
              t(
                'Please check the artwork fields and SVG limits before saving.'
              )}
          </p>
        )}
        <details className='bg-muted/40 rounded-lg border p-4 text-sm' open>
          <summary className='cursor-pointer font-medium'>
            {t('Maintenance and upgrade notes')}
          </summary>
          <p className='mt-3'>
            {t(
              'Stored in the database as AuthArtworkConfig (schema version 1). Back up this option before upgrades. Future developers must preserve language fallback, SVG isolation, reduced-motion support and the shared layout for all authentication pages. Do not replace saved content with hardcoded artwork. The visual panel stays hidden on mobile to prioritize the form.'
            )}
          </p>
        </details>
        <div className='space-y-2'>
          <h4 className='text-sm font-medium'>{t('Artwork preview')}</h4>
          {!config.enabled && (
            <p className='text-muted-foreground text-sm'>
              {t(
                'Custom artwork is disabled; the preview shows the original design.'
              )}
            </p>
          )}
          <div className='auth-concept auth-art-preview'>
            <AuthArtwork configuration={config} language={previewLanguage} />
          </div>
        </div>
        <Button
          type='submit'
          disabled={isSubmitting || invalidSVG}
        >
          {t('Save Changes')}
        </Button>
      </form>
    </SettingsSection>
  )
}
