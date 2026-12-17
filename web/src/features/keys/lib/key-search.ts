/*
Copyright (C) 2023-2026 QuantumNous
*/
import type { ApiKey } from '../types'

function words(value: string): string[] {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .split(/[\s_./·-]+/u)
    .filter(Boolean)
}

// Allow one typo or an adjacent transposition in a word. Never approximate IDs.
function closeWord(word: string, term: string): boolean {
  if (Math.abs(word.length - term.length) > 1 || !/^[a-z]+$/.test(word)) {
    return false
  }
  let at = 0
  while (at < term.length && word[at] === term[at]) at++
  if (word.length > term.length) return word.slice(at + 1) === term.slice(at)
  if (word.length < term.length) return word.slice(at) === term.slice(at + 1)
  if (word.slice(at + 1) === term.slice(at + 1)) return true
  return (
    word[at] === term[at + 1] &&
    word[at + 1] === term[at] &&
    word.slice(at + 2) === term.slice(at + 2)
  )
}

export function keySearchFilter(
  query: string,
  groupLabels: ReadonlyMap<string, string>
) {
  const terms = words(query)
  return (row: Pick<ApiKey, 'name' | 'group' | 'key'>): boolean => {
    if (!terms.length) return true
    const group = row.group || ''
    const fields = [row.name, group, groupLabels.get(group) || ''].map(words)
    const joined = fields.map((field) => field.join(''))
    const suffix = row.key?.length >= 8 ? row.key.slice(-4).toLowerCase() : ''
    return terms.every((term) => {
      if (
        suffix.includes(term) ||
        joined.some((value) => value.includes(term))
      ) {
        return true
      }
      if (!/^[a-z]{5,50}$/.test(term)) return false
      return fields.some((field) => field.some((word) => closeWord(word, term)))
    })
  }
}
