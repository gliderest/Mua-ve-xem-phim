import { useState } from 'react'
import { router } from 'expo-router'
import { Text, View } from 'react-native'
import { Button, Feedback, LoadState, Page } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { ui } from '../../theme'

export default function Profile() {
  const auth = useAuth()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function logout() {
    setBusy(true)
    setError('')
    try {
      await auth.logout()
    } catch {
      setError('Không thể xóa phiên trên thiết bị. Vui lòng thử lại.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Page>
      <LoadState {...auth} />
      {!auth.loading && (auth.user ? (
        <>
          <View style={ui.panel}>
            <Text accessibilityRole="header" style={ui.heading}>{auth.user.fullName || auth.user.username || 'Tài khoản CINEGA'}</Text>
            {auth.user.username ? <Text style={ui.muted}>@{auth.user.username}</Text> : null}
            {auth.user.email ? <Text style={ui.body}>{auth.user.email}</Text> : null}
          </View>
          {error ? <Feedback message={error} kind="error" /> : null}
          <Button title="Vé của tôi" onPress={() => router.push('/tickets')} disabled={busy} />
          <Button title="Đăng xuất" busy={busy} onPress={logout} secondary />
        </>
      ) : (
        <>
          {!auth.error && <Feedback message="Đăng nhập để xem thông tin tài khoản." />}
          <Button title="Đăng nhập" onPress={() => router.push('/login')} />
          <Button title="Đăng ký" onPress={() => router.push('/register')} secondary />
        </>
      ))}
    </Page>
  )
}
