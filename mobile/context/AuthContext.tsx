import { createContext, useContext, useEffect, useRef, useState, type PropsWithChildren } from 'react'
import * as SecureStore from 'expo-secure-store'
import { api, ApiError } from '../services/api'
import type { MobileUser } from '../types'

const tokenKey = 'cinega.accessToken'

type Auth = {
  user: MobileUser | null
  loading: boolean
  error: string
  retry: () => void
  acceptSession: (user: MobileUser, token: string) => Promise<void>
  logout: () => Promise<void>
}

const AuthContext = createContext<Auth | null>(null)

export function AuthProvider({ children }: PropsWithChildren) {
  const [user, setUser] = useState<MobileUser | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const restoring = useRef<Promise<void> | undefined>(undefined)

  useEffect(() => {
    let active = true

    async function restore() {
      try {
        const token = await SecureStore.getItemAsync(tokenKey)
        if (!token || !active) return
        const restored = await api.me(token)
        if (active) setUser(restored)
      } catch (cause) {
        if (!active) return
        if (cause instanceof ApiError && cause.status === 401) {
          try {
            await SecureStore.deleteItemAsync(tokenKey)
          } catch {
            if (active) setError('Không thể xóa phiên đã hết hạn. Vui lòng thử lại.')
          }
        } else {
          setError(cause instanceof Error ? cause.message : 'Không thể khôi phục phiên đăng nhập.')
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    restoring.current = restore()
    return () => { active = false }
  }, [attempt])

  const retry = () => {
    setError('')
    setLoading(true)
    setAttempt(value => value + 1)
  }

  async function acceptSession(profile: MobileUser, token: string) {
    // Chờ thao tác dọn token cũ kết thúc trước khi lưu phiên mới.
    await restoring.current
    await SecureStore.setItemAsync(tokenKey, token)
    setUser(profile)
    setError('')
  }

  async function logout() {
    await SecureStore.deleteItemAsync(tokenKey)
    setUser(null)
    setError('')
  }

  return <AuthContext.Provider value={{ user, loading, error, retry, acceptSession, logout }}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const auth = useContext(AuthContext)
  if (!auth) throw new Error('AuthProvider is missing')
  return auth
}
