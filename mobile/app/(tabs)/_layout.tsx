import { Tabs } from 'expo-router'
import { Text, StyleSheet, type ColorValue } from 'react-native'
import { colors } from '../../theme'

function tabIcon(glyph: string) {
  return ({ color }: { color: ColorValue }) => <Text style={[styles.icon, { color }]}>{glyph}</Text>
}

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{
      headerStyle: { backgroundColor: colors.bg },
      headerTintColor: colors.text,
      headerShadowVisible: false,
      tabBarStyle: { backgroundColor: colors.bg, borderTopColor: colors.border },
      tabBarActiveTintColor: colors.gold,
      tabBarInactiveTintColor: colors.muted,
    }}>
      <Tabs.Screen name="index" options={{ title: 'Trang chủ', headerTitle: 'CINEGA.', headerTintColor: colors.gold, tabBarIcon: tabIcon('⌂') }} />
      <Tabs.Screen name="movies" options={{ title: 'Phim', tabBarIcon: tabIcon('▤') }} />
      <Tabs.Screen name="contact" options={{ title: 'Liên hệ', tabBarIcon: tabIcon('✉') }} />
      <Tabs.Screen name="profile" options={{ title: 'Tài khoản', tabBarIcon: tabIcon('◎') }} />
    </Tabs>
  )
}

const styles = StyleSheet.create({ icon: { fontSize: 22, lineHeight: 25 } })
