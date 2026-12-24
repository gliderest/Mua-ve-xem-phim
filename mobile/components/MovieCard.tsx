import { useState } from 'react'
import { Image, Pressable, StyleSheet, Text, View } from 'react-native'
import { router } from 'expo-router'
import { colors, ui } from '../theme'
import type { MobileMovie, MovieStatus } from '../types'

export const movieStatus: Record<MovieStatus, string> = {
  NOW_SHOWING: 'Đang chiếu', COMING_SOON: 'Sắp chiếu', ENDED: 'Đã kết thúc',
}

export function Poster({ uri, wide = false }: { uri?: string; wide?: boolean }) {
  const [failed, setFailed] = useState<string>()
  return (
    <View style={[styles.poster, wide && styles.wide]}>
      {uri && failed !== uri
        ? <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" onError={() => setFailed(uri)} />
        : !wide && <Text style={ui.muted}>Chưa có poster</Text>}
    </View>
  )
}

export function MovieCard({ movie, horizontal = false }: { movie: MobileMovie; horizontal?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={`Xem phim ${movie.title}`}
      onPress={() => router.push({ pathname: '/movie/[id]', params: { id: movie.id } })}
      style={({ pressed }) => [styles.card, horizontal && styles.horizontal, pressed && styles.pressed]}
    >
      <View style={horizontal ? styles.thumb : undefined}><Poster uri={movie.posterUrl} /></View>
      <View style={styles.info}>
        <Text style={ui.label} numberOfLines={2}>{movie.title}</Text>
        <Text style={ui.muted} numberOfLines={2}>{movie.genre.join(' · ') || 'Chưa có thể loại'}</Text>
        <Text style={[ui.muted, ui.accent]}>{movie.rating ? `★ ${movie.rating.toFixed(1)}/10` : 'Chưa có đánh giá'}</Text>
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  poster: { aspectRatio: 2 / 3, backgroundColor: colors.surface, borderRadius: 8, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  wide: { aspectRatio: 16 / 9 },
  card: { gap: 8 },
  horizontal: { flexDirection: 'row', gap: 14, alignItems: 'center' },
  thumb: { width: 76 },
  info: { gap: 3, flexShrink: 1 },
  pressed: { opacity: 0.7 },
})
