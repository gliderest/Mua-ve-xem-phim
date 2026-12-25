import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { AuthProvider } from '../context/AuthContext'
import { colors } from '../theme'

export default function Layout() {
  return (
    <AuthProvider>
      <StatusBar style="light" />
      <Stack screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.gold,
        contentStyle: { backgroundColor: colors.bg },
      }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="movie/[id]" options={{ title: 'Chi tiết phim' }} />
        <Stack.Screen name="booking/[id]" options={{ title: 'Chọn ghế' }} />
        <Stack.Screen name="ticket/[id]" options={{ title: 'Chi tiết vé' }} />
        <Stack.Screen name="tickets" options={{ title: 'Vé của tôi' }} />
        <Stack.Screen name="login" options={{ title: 'Đăng nhập' }} />
        <Stack.Screen name="register" options={{ title: 'Đăng ký' }} />
      </Stack>
    </AuthProvider>
  )
}
