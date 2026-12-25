import { useState } from 'react'
import { router, useLocalSearchParams, useNavigation } from 'expo-router'
import { Text } from 'react-native'
import { useAuth } from '../context/AuthContext'
import { api } from '../services/api'
import { bookingDestination } from '../services/booking'
import { ui } from '../theme'
import { Button, Feedback, Field, LoadState, Page } from './ui'

export function AuthForm({ register = false }: { register?: boolean }) {
  const auth = useAuth()
  const navigation = useNavigation()
  const { returnTo } = useLocalSearchParams<{ returnTo?: string }>()
  const destination = bookingDestination(returnTo)
  const backTo = () => router.dismissTo(destination ?? '/profile')
  const switchForm = (pathname: '/login' | '/register') => {
    router.replace({ pathname, params: destination ? { returnTo: destination } : {} })
  }
  const [username, setUsername] = useState('')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirmation, setConfirmation] = useState('')

  async function submit() {
    if (busy) return
    setError('')
    const address = email.trim()
    const name = username.trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return setError('Email không hợp lệ.')
    if (!password) return setError('Vui lòng nhập mật khẩu.')
    if (register && password.length < 6) return setError('Mật khẩu cần ít nhất 6 ký tự.')
    if (register && name.length < 3) return setError('Tên đăng nhập cần ít nhất 3 ký tự.')

    setBusy(true)
    try {
      const result = register
        ? await api.register({ username: name, fullName: fullName.trim() || undefined, email: address, password })
        : await api.login(address, password)
      if (!navigation.isFocused()) return
      if (result.accessToken) {
        await auth.acceptSession(result.user, result.accessToken)
        if (navigation.isFocused()) backTo()
      } else {
        setPassword('')
        setConfirmation(result.message ?? 'Vui lòng xác nhận email để đăng nhập.')
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể tiếp tục. Vui lòng thử lại.')
    } finally {
      setBusy(false)
    }
  }

  if (auth.loading) return <Page><LoadState {...auth} /></Page>
  if (auth.user) return <Page><Feedback message="Bạn đã đăng nhập." /><Button title={destination ? 'Tiếp tục đặt vé' : 'Về tài khoản'} onPress={backTo} /></Page>
  if (confirmation) return <Page><Feedback message={confirmation} kind="success" /><Button title="Đến đăng nhập" onPress={() => switchForm('/login')} /></Page>

  return (
    <Page>
      <Text accessibilityRole="header" style={ui.heading}>{register ? 'Tạo tài khoản' : 'Chào mừng trở lại'}</Text>
      {register && (
        <>
          <Field label="Tên đăng nhập" value={username} onChangeText={setUsername} autoCapitalize="none" autoComplete="username" maxLength={30} editable={!busy} />
          <Field label="Họ tên (không bắt buộc)" value={fullName} onChangeText={setFullName} autoComplete="name" maxLength={80} editable={!busy} />
        </>
      )}
      <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address"
        autoCapitalize="none" autoComplete="email" editable={!busy} />
      <Field label="Mật khẩu" value={password} onChangeText={setPassword} secureTextEntry
        autoCapitalize="none" autoComplete={register ? 'new-password' : 'current-password'} editable={!busy} />
      {error ? <Feedback message={error} kind="error" /> : null}
      <Button title={register ? 'Đăng ký' : 'Đăng nhập'} busy={busy} onPress={submit} />
      <Button title={register ? 'Đã có tài khoản' : 'Tạo tài khoản'} disabled={busy} secondary
        onPress={() => switchForm(register ? '/login' : '/register')} />
    </Page>
  )
}
