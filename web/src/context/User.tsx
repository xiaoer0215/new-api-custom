/*
Copyright (C) 2023-2026 QuantumNous
*/
import { createContext } from 'react'

import { useAuthStore } from '@/stores/auth-store'

type UserContextValue = [
  {
    user: ReturnType<typeof useAuthStore.getState>['auth']['user']
  },
]

export const UserContext = createContext<UserContextValue>([
  {
    user: useAuthStore.getState().auth.user,
  },
])
