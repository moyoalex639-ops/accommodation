import { createContext, useContext } from 'react'
import type { Profile, Session } from '../shared/types'

export type ToastTone = 'success' | 'error' | 'info'

export type AppContextValue = {
  session: Session | null
  profile: Profile | null
  path: string
  navigate: (to: string, options?: { replace?: boolean }) => void
  refreshSession: () => Promise<Session | null>
  pendingSignupPhone: string
  setPendingSignupPhone: (phone: string) => void
  switchDemo: (identity: 'student' | 'agent') => Promise<void>
  toast: (message: string, tone?: ToastTone) => void
}

export const AppContext = createContext<AppContextValue | null>(null)

export function useApp(): AppContextValue {
  const value = useContext(AppContext)
  if (!value) throw new Error('CampusKey context is not available.')
  return value
}
