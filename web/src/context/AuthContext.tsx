import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { profile, type SessionRow } from '@/lib/contract'
import { Navigate } from 'react-router-dom'
import { setToken } from '@/services/http'
import { authService } from '@/services/api'
import type { User } from '@/types'
interface AuthState {
  user: User | null
  loading: boolean
  login: (email: string, password: string) => Promise<User>
  register: (username: string, email: string, password: string) => Promise<string | null>
  logout: () => void
  isAdmin: boolean
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)

  const version = useRef(0)
  const [error, setError] = useState('')

  const logout = () => {
    version.current++
    setToken(null)
    setUser(null)
    setLoading(false)
    setError('')
  }

  useEffect(() => {
    const current = ++version.current
    window.addEventListener('cinega-expired', logout)
    authService.me()
      .then(user => { if (current === version.current) setUser(user) })
      .catch(() => { if (current === version.current) setError('Chưa thể khôi phục phiên.') })
      .finally(() => { if (current === version.current) setLoading(false) })
    return () => {
      version.current++
      window.removeEventListener('cinega-expired', logout)
    }
  }, [])

  function accept(session: SessionRow, current: number) {
    if (current !== version.current || !session.accessToken) throw new Error('Phiên đăng nhập không hợp lệ.')
    const account = profile(session.user)
    setToken(session.accessToken)
    setUser(account)
    setError('')
    return account
  }

  const login = async (email: string, password: string) => {
    const current = ++version.current
    return accept(await authService.login(email, password), current)
  }

  const register = async (username: string, email: string, password: string) => {
    const current = ++version.current
    const session = await authService.register(username, email, password)
    if (session.accessToken === null) return session.message ?? 'Vui lòng xác nhận email rồi đăng nhập.'
    accept(session, current)
    return null
  }

  return (
    <AuthContext.Provider
      value={{ user, loading, login, register, logout, isAdmin: user?.role === 'ADMIN' }}
    >
      {error && <div role="alert" className="alert alert--error">
        {error} <button onClick={() => window.location.reload()}>Thử lại</button>
      </div>}
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth phải được dùng trong <AuthProvider>')
  return ctx
}

/** Guard route: cần đăng nhập */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth()
  if (loading) return <div className="skeleton" style={{ height: 200 }} />
  if (!user) {
    return <Navigate to="/login" replace />
  }
  return <>{children}</>
}

/** Guard route: cần ADMIN */
export function RequireAdmin({ children }: { children: ReactNode }) {
  const { user, isAdmin, loading } = useAuth()
  if (loading) return <div className="skeleton" style={{ height: 200 }} />
  if (!user) {
    return <Navigate to="/login" replace />
  }
  if (!isAdmin) {
    return <Navigate to="/" replace />
  }
  return <>{children}</>
}
