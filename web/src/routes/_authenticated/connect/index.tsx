import { createFileRoute, redirect } from '@tanstack/react-router'

export const Route = createFileRoute('/_authenticated/connect/')({
  beforeLoad: () => {
    throw redirect({
      to: '/connect/$agent',
      params: { agent: 'magpie' },
      replace: true,
    })
  },
})
