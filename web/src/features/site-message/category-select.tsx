/*
Copyright (C) 2023-2026 QuantumNous
*/
import { useTranslation } from 'react-i18next'

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

import { MessageCategoryIcon } from './message-category'
import { categories, type MessageCategory } from './message-content'
import { useMessageLabels } from './use-message-labels'

export function MessageCategorySelect(props: {
  value: string
  onChange: (category: MessageCategory) => void
}) {
  const { t } = useTranslation()
  const labels = useMessageLabels()
  return (
    <div className='grid gap-2 text-sm'>
      <span>{t('Category')}</span>
      <Select
        value={props.value}
        onValueChange={(value) => {
          const category = categories.find((c) => c === value)
          if (category) props.onChange(category)
        }}
      >
        <SelectTrigger className='w-full' aria-label={t('Category')}>
          <SelectValue>{labels[props.value as MessageCategory]}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {categories.map((category) => (
            <SelectItem key={category} value={category}>
              <span className='inline-flex items-center gap-2'>
                <MessageCategoryIcon category={category} />
                {labels[category]}
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
