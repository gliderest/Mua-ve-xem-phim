import { createContext, useContext, useEffect, useRef, useState, type PropsWithChildren } from 'react'
import * as SecureStore from 'expo-secure-store'
import { api, ApiError } from '../services/api'
import type { MobileUser } from '../types'

const tokenKey = 'cinega.accessToken'

type Auth = {
  user: MobileUser | null
  token: string | null
  loading: boolean
  error: string
  retry: () => void
  acceptSession: (user: MobileUser, token: string) => Promise<void>
  logout: () => Promise<void>
}

const AuthContext = createContext<Auth | null>(null)

export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<{ user: MobileUser; token: string } | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const version = useRef(0)
  const pending = useRef(Promise.resolve())

  useEffect(() => {
    const current = ++version.current
    const active = () => current === version.current

    async function restore() {
      try {
        const token = await SecureStore.getItemAsync(tokenKey)
        if (!token || !active()) return
        const restored = await api.me(token)
        if (active()) setSession({ user: restored, token })
      } catch (cause) {
        if (!active()) return
        if (cause instanceof ApiError && cause.status === 401) {
          try {
            await SecureStore.deleteItemAsync(tokenKey)
          } catch {
            if (active()) setError('Không thể xóa phiên đã hết hạn. Vui lòng thử lại.')
          }
        } else {
          setError(cause instanceof Error ? cause.message : 'Không thể khôi phục phiên đăng nhập.')
        }
      } finally {
        if (active()) setLoading(false)
      }
    }

    pending.current = pending.current.then(restore)
    return () => { version.current++ }
  }, [attempt])

  const retry = () => {
    setError('')
    setLoading(true)
    setAttempt(value => value + 1)
  }

  // Tuần tự hóa ghi/xóa để thao tác cũ không xóa token vừa lưu.
  async function changeSession(profile: MobileUser | null, token?: string) {
    const current = ++version.current
    const write = pending.current.then(() => token
      ? SecureStore.setItemAsync(tokenKey, token)
      : SecureStore.deleteItemAsync(tokenKey))
    pending.current = write.catch(() => undefined) // Cho phép lần kế tiếp thử lại, caller vẫn nhận lỗi.
    await write
    if (current !== version.current) return
    setLoading(false)
    setSession(profile && token ? { user: profile, token } : null)
    setError('')
  }

  return <AuthContext.Provider value={{ user: session?.user ?? null, token: session?.token ?? null, loading, error, retry, acceptSession: changeSession, logout: () => changeSession(null) }}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const auth = useContext(AuthContext)
  if (!auth) throw new Error('AuthProvider is missing')
  return auth
}
