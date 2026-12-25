import { useCallback, useState, type ReactNode } from 'react'
import { router, useNavigation } from 'expo-router'
import { useAuth } from '../context/AuthContext'
import { ApiError } from '../services/api'
import { Button, Feedback, LoadState, Page } from './ui'

export type BookingRequest = <T>(call: (token: string) => Promise<T>) => Promise<T>

export function BookingAccess({ returnTo, children }: {
  returnTo: string
  children: (request: BookingRequest, userId: string) => ReactNode
}) {
  const auth = useAuth()
  const { token } = auth
  const navigation = useNavigation()
  const [expiredToken, setExpiredToken] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const request: BookingRequest = useCallback(async call => {
    if (!token) throw new Error('Vui lòng đăng nhập để tiếp tục.')
    try {
      return await call(token)
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) setExpiredToken(token)
      throw cause
    }
  }, [token])

  async function login() {
    setBusy(true)
    setError('')
    try {
      if (token) await auth.logout()
      if (navigation.isFocused()) router.push({ pathname: '/login', params: { returnTo } })
    } catch {
      setError('Không thể xóa phiên đã hết hạn. Vui lòng thử lại.')
    } finally {
      setBusy(false)
    }
  }

  if (auth.loading || auth.error) return <Page><LoadState {...auth} /></Page>
  if (auth.user && token && expiredToken !== token) return children(request, auth.user.id)
  return (
    <Page>
      <Feedback message={token ? 'Phiên đã hết hạn. Vui lòng đăng nhập lại.' : 'Đăng nhập để đặt vé và xem vé của bạn.'} />
      {error ? <Feedback message={error} kind="error" /> : null}
      <Button title={token ? 'Đăng nhập lại' : 'Đăng nhập'} busy={busy} onPress={login} />
    </Page>
  )
}
