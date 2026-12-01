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
import { Bold, Code2, Italic, Link, List, Quote } from 'lucide-react'
import { useId, useRef } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'

interface AnnouncementContentEditorProps {
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
}

export function AnnouncementContentEditor(
  props: AnnouncementContentEditorProps
) {
  const { t } = useTranslation()
  const id = useId()
  const input = useRef<HTMLTextAreaElement>(null)

  const insert = (prefix: string, suffix = '', fallback = t('Text')) => {
    const element = input.current
    if (!element) return
    const start = element.selectionStart
    const end = element.selectionEnd
    const text = props.value.slice(start, end) || fallback
    props.onChange(
      props.value.slice(0, start) +
        prefix +
        text +
        suffix +
        props.value.slice(end)
    )
    requestAnimationFrame(() => {
      element.focus()
      element.setSelectionRange(
        start + prefix.length,
        start + prefix.length + text.length
      )
    })
  }

  return (
    <div className='min-w-0 space-y-2'>
      <label htmlFor={id} className='text-sm font-medium'>
        {props.label}
      </label>
      <div className='bg-card overflow-hidden rounded-md border'>
        <div
          role='toolbar'
          aria-label={props.label}
          className='bg-muted/40 flex flex-wrap items-center gap-1 border-b p-2'
        >
          <NativeSelect
            size='sm'
            aria-label={t('Text style')}
            value=''
            onChange={(event) => {
              if (event.target.value) {
                insert(`\n\n${event.target.value} `, '\n\n')
              }
            }}
          >
            <option value=''>{t('Text style')}</option>
            <option value='#'>{t('Heading 1')}</option>
            <option value='##'>{t('Heading 2')}</option>
            <option value='###'>{t('Heading 3')}</option>
          </NativeSelect>
          <NativeSelect
            size='sm'
            aria-label={t('Font size')}
            value=''
            onChange={(event) => {
              if (event.target.value) {
                insert(
                  `<span style="font-size:${event.target.value}px">`,
                  '</span>'
                )
              }
            }}
          >
            <option value=''>{t('Font size')}</option>
            {[12, 14, 16, 18, 20, 24].map((size) => (
              <option key={size} value={size}>
                {size}px
              </option>
            ))}
          </NativeSelect>
          <Button
            type='button'
            variant='ghost'
            size='icon-sm'
            aria-label={t('Bold')}
            title={t('Bold')}
            onClick={() => insert('**', '**')}
          >
            <Bold aria-hidden='true' />
          </Button>
          <Button
            type='button'
            variant='ghost'
            size='icon-sm'
            aria-label={t('Italic')}
            title={t('Italic')}
            onClick={() => insert('*', '*')}
          >
            <Italic aria-hidden='true' />
          </Button>
          <Button
            type='button'
            variant='ghost'
            size='icon-sm'
            aria-label={t('Bullet list')}
            title={t('Bullet list')}
            onClick={() => insert('\n\n- ', '\n')}
          >
            <List aria-hidden='true' />
          </Button>
          <Button
            type='button'
            variant='ghost'
            size='icon-sm'
            aria-label={t('Quote')}
            title={t('Quote')}
            onClick={() => insert('\n\n> ', '\n\n')}
          >
            <Quote aria-hidden='true' />
          </Button>
          <Button
            type='button'
            variant='ghost'
            size='icon-sm'
            aria-label={t('Code block')}
            title={t('Code block')}
            onClick={() =>
              insert(
                '\n\n```json\n',
                '\n```\n\n',
                '{\n  "model": "your-model"\n}'
              )
            }
          >
            <Code2 aria-hidden='true' />
          </Button>
          <Button
            type='button'
            variant='ghost'
            size='icon-sm'
            aria-label={t('Link')}
            title={t('Link')}
            onClick={() => insert('[', '](https://example.com)')}
          >
            <Link aria-hidden='true' />
          </Button>
        </div>
        <Textarea
          ref={input}
          id={id}
          value={props.value}
          onChange={(event) => props.onChange(event.target.value)}
          placeholder={props.placeholder}
          className='min-h-40 resize-y rounded-none border-0 bg-transparent font-mono text-sm shadow-none focus-visible:ring-inset'
        />
      </div>
      <p className='text-muted-foreground text-xs leading-5'>
        {t(
          'Select text to format it, or use a toolbar button to insert content. Preview shows the announcement as readers will see it.'
        )}
      </p>
    </div>
  )
}
