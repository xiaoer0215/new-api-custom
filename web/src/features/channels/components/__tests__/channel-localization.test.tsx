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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, render, screen, within } from '@testing-library/react'
import { createInstance } from 'i18next'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import { afterEach, expect, test, vi } from 'vitest'

import en from '@/i18n/locales/en.json'
import fr from '@/i18n/locales/fr.json'
import ja from '@/i18n/locales/ja.json'
import ru from '@/i18n/locales/ru.json'
import viLocale from '@/i18n/locales/vi.json'
import zhTW from '@/i18n/locales/zh-TW.json'
import zh from '@/i18n/locales/zh.json'
import { api } from '@/lib/api'

import { ModelPublishPresetDialog } from '../dialogs/model-publish-preset-dialog'
import { UpstreamModelSelection } from '../upstream-model-selection'

const resources = { en, zh, 'zh-TW': zhTW, fr, ru, ja, vi: viLocale }
const languages = [
  {
    language: 'en',
    title: 'Model publishing preset',
    probe: 'Test model availability',
    pending: 'Testing model availability...',
  },
  {
    language: 'zh',
    title: '模型上架预设',
    probe: '测试模型可用性',
    pending: '正在测试模型可用性…',
  },
  {
    language: 'zh-TW',
    title: '模型上架預設',
    probe: '測試模型可用性',
    pending: '正在測試模型可用性…',
  },
  {
    language: 'fr',
    title: 'Préréglage de publication de modèle',
    probe: 'Tester la disponibilité des modèles',
    pending: 'Test de disponibilité des modèles en cours…',
  },
  {
    language: 'ru',
    title: 'Шаблон публикации модели',
    probe: 'Проверить доступность моделей',
    pending: 'Проверка доступности моделей…',
  },
  {
    language: 'ja',
    title: 'モデル公開プリセット',
    probe: 'モデルの利用可否をテスト',
    pending: 'モデルの利用可否をテスト中…',
  },
  {
    language: 'vi',
    title: 'Thiết lập sẵn để đăng mô hình',
    probe: 'Kiểm tra tính khả dụng của mô hình',
    pending: 'Đang kiểm tra tính khả dụng của mô hình…',
  },
]

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

test.each(languages)(
  'switching to $language translates model test controls including the pending state',
  async ({ language, probe, pending }) => {
    const i18n = createInstance()
    await i18n
      .use(initReactI18next)
      .init({ lng: 'en', fallbackLng: 'en', resources })
    const props = {
      models: ['gpt-new'],
      selected: [],
      existingModels: [],
      onChange: vi.fn(),
      onProbeModels: vi.fn(),
      showChanges: false,
    }
    const view = render(
      <I18nextProvider i18n={i18n}>
        <UpstreamModelSelection {...props} />
      </I18nextProvider>
    )
    await act(async () => {
      await i18n.changeLanguage(language)
    })
    expect(screen.getByRole('button', { name: probe })).toBeEnabled()
    view.rerender(
      <I18nextProvider i18n={i18n}>
        <UpstreamModelSelection {...props} isProbing />
      </I18nextProvider>
    )
    expect(screen.getByRole('button', { name: pending })).toBeDisabled()
  }
)

test.each(languages)(
  'switching to $language translates the publishing preset dialog and interpolates channel counts',
  async ({ language, title }) => {
    vi.spyOn(api, 'get').mockImplementation(async (url) => ({
      data: {
        success: true,
        data:
          url === '/api/channel/groups'
            ? []
            : { revision: 'test', channels: [] },
      },
    }))
    const i18n = createInstance()
    await i18n
      .use(initReactI18next)
      .init({ lng: 'en', fallbackLng: 'en', resources })
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    })
    render(
      <QueryClientProvider client={client}>
        <I18nextProvider i18n={i18n}>
          <ModelPublishPresetDialog onClose={vi.fn()} onOpenBatch={vi.fn()} />
        </I18nextProvider>
      </QueryClientProvider>
    )
    await act(async () => {
      await i18n.changeLanguage(language)
    })
    const dialog = await screen.findByRole('dialog', { name: title })
    expect(
      within(dialog).getByRole('button', {
        name: i18n.t('Fetch and test upstream'),
      })
    ).toBeDisabled()
    expect(
      within(dialog).getByRole('button', {
        name: i18n.t('Publish available models ({{count}} channels)', {
          count: 0,
        }),
      })
    ).toHaveTextContent('0')
    expect(
      within(dialog).getByText(
        i18n.t('{{count}} matching channels', { count: 0 })
      )
    ).toHaveTextContent('0')
    if (language !== 'en') {
      for (const key of [
        'Target groups',
        'Fetch and test upstream',
        'Publish available models ({{count}} channels)',
        'Testing model availability...',
      ]) {
        expect(i18n.t(key)).not.toBe(
          en.translation[key as keyof typeof en.translation]
        )
      }
    }
    client.clear()
  }
)
