import { StyleSheet } from 'react-native'

export const colors = {
  bg: '#101014', surface: '#1c1c22', border: '#39363c',
  text: '#f7f2e8', muted: '#b8afa0', gold: '#e9ba71', error: '#ff9d95', success: '#91dca8',
}

export const ui = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  page: { padding: 20, paddingBottom: 32, gap: 20 },
  stack: { gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  title: { fontSize: 32, fontWeight: '800', color: colors.text },
  heading: { fontSize: 23, fontWeight: '700', color: colors.text },
  label: { fontSize: 16, fontWeight: '700', color: colors.text },
  body: { fontSize: 16, lineHeight: 24, color: colors.text },
  muted: { fontSize: 14, lineHeight: 21, color: colors.muted },
  accent: { color: colors.gold },
  panel: { padding: 14, gap: 6, borderRadius: 10, backgroundColor: colors.surface },
})
