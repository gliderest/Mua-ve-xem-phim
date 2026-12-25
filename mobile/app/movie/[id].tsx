import { useCallback, useState } from 'react'
import { router, useLocalSearchParams } from 'expo-router'
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { MessageForm } from '../../components/MessageForm'
import { Poster, movieStatus } from '../../components/MovieCard'
import { Feedback, LoadState, Page } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { api } from '../../services/api'
import { vnd } from '../../services/booking'
import { cinemaDate, cinemaTime, scheduleDays, scheduleLabel } from '../../../web/src/lib/time'
import type { MobileShowtime } from '../../types'
import { useResource } from '../../services/useResource'
import { colors, ui } from '../../theme'

const release = (date?: string) => date?.split('-').reverse().join('/') || 'Chưa cập nhật'

function MovieDetail({ id }: { id: string }) {
  const { user } = useAuth()
  const movie = useResource(useCallback(() => api.movie(id), [id]))
  const showtimes = useResource(useCallback(() => api.showtimes(id), [id]))
  const comments = useResource(useCallback(() => api.comments(id), [id]))
  const film = movie.data

  return (
    <Page>
      <LoadState {...movie} />
      {film && !movie.error && (
        <>
          <View style={styles.hero}>
            <View style={styles.poster}><Poster uri={film.posterUrl} /></View>
            <View style={styles.info}>
              <Text style={[ui.muted, ui.accent]}>{movieStatus[film.status]}</Text>
              <Text accessibilityRole="header" style={styles.movieTitle}>{film.title}</Text>
              <Text style={ui.muted}>{film.genre.join(' · ') || 'Chưa có thể loại'}</Text>
              <Text style={ui.muted}>{film.durationMinutes ? `${film.durationMinutes} phút` : 'Chưa cập nhật thời lượng'}</Text>
              <Text style={ui.muted}>Công chiếu · {release(film.releaseDate)}</Text>
              <Text style={[ui.label, ui.accent]}>{film.rating ? `★ ${film.rating.toFixed(1)}/10` : 'Chưa có đánh giá'}</Text>
            </View>
          </View>
          <View style={ui.stack}>
            <Text accessibilityRole="header" style={ui.heading}>Suất chiếu</Text>
            <LoadState {...showtimes} />
            {!showtimes.loading && !showtimes.error && showtimes.data && <ShowtimeList slots={showtimes.data} />}
          </View>
          <View style={ui.stack}>
            <Text accessibilityRole="header" style={ui.heading}>Nội dung</Text>
            <Text style={ui.body}>{film.description || 'Chưa có nội dung phim.'}</Text>
          </View>
          <View style={ui.stack}>
            <Text accessibilityRole="header" style={ui.heading}>Bình luận</Text>
            <LoadState {...comments} />
            {!comments.loading && !comments.error && !comments.data?.length && <Feedback message="Chưa có bình luận." />}
            {!comments.error && comments.data?.map(item => (
              <View style={ui.panel} key={item.id}>
                <Text style={ui.label}>{item.name} <Text style={ui.accent}>· ★ {item.rating}/5</Text></Text>
                <Text style={ui.body}>{item.content}</Text>
              </View>
            ))}
          </View>
          {comments.data && !comments.loading && !comments.error && (
            <View style={ui.stack}>
              <Text accessibilityRole="header" style={ui.heading}>Viết bình luận</Text>
              <MessageForm key={user?.id ?? 'guest'} comment user={user} onSend={async input => {
                const created = await api.addComment(id, input)
                comments.setData(list => [created, ...(list ?? []).filter(item => item.id !== created.id)])
              }} />
            </View>
          )}
        </>
      )}
    </Page>
  )
}

function ShowtimeList({ slots }: { slots: MobileShowtime[] }) {
  const [day, setDay] = useState(cinemaDate)
  const { width, fontScale } = useWindowDimensions()
  const compact = width >= 320 && fontScale <= 1.3
  const days = [...new Set([...scheduleDays(), ...slots.map(slot => cinemaDate(new Date(slot.startTime)))])].sort()
  const cinemas = new Map<string, MobileShowtime[]>()
  for (const slot of slots) {
    if (cinemaDate(new Date(slot.startTime)) !== day) continue
    const list = cinemas.get(slot.cinema) ?? []
    list.push(slot)
    cinemas.set(slot.cinema, list)
  }
  if (!slots.length) return <Feedback message="Chưa có suất chiếu." />
  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.gap}>
        {days.map(date => (
          <Pressable key={date} accessibilityRole="button" accessibilityLabel={scheduleLabel(date)}
            accessibilityState={{ selected: date === day }} onPress={() => setDay(date)}
            style={[styles.day, date === day && styles.selectedDay]}>
            <Text style={[styles.dayText, date === day && styles.selectedDayText]}>{scheduleLabel(date)}</Text>
          </Pressable>
        ))}
      </ScrollView>
      {!cinemas.size && <Feedback message="Chưa có suất chiếu cho ngày này." />}
      {[...cinemas].map(([cinema, list]) => (
        <View key={cinema} style={styles.cinema}>
          <Text style={ui.label}>{cinema}</Text>
          <View style={styles.slots}>
            {list.map(slot => {
              const disabled = Date.parse(slot.startTime) <= Date.now()
              const room = slot.room && slot.room !== cinema ? slot.room : ''
              const detail = [slot.synthetic ? 'Demo' : '', room].filter(Boolean).join(' · ')
              const time = cinemaTime(slot.startTime)
              const price = vnd.format(slot.priceStandard)
              return (
                <Pressable key={slot.id} accessibilityRole="button" accessibilityState={{ disabled }}
                  accessibilityLabel={`${time}, ${price}, ${cinema}${detail ? ', ' + detail : ''}${disabled ? ', đã qua' : ''}`}
                  disabled={disabled} onPress={() => router.push({ pathname: '/booking/[id]', params: { id: slot.id } })}
                  style={({ pressed }) => [styles.slot, { width: compact ? '31.8%' : '48%' }, (disabled || pressed) && styles.dimmed]}>
                  <Text style={styles.time}>{time}</Text>
                  <Text style={styles.price}>{price}</Text>
                  {detail ? <Text style={styles.detail} numberOfLines={1}>{detail}</Text> : null}
                </Pressable>
              )
            })}
          </View>
        </View>
      ))}
    </>
  )
}

export default function MovieRoute() {
  const { id } = useLocalSearchParams<{ id: string }>()
  if (!id || Array.isArray(id)) return <Page><Feedback message="Không tìm thấy mã phim." kind="error" /></Page>
  return <MovieDetail key={id} id={id} />
}

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  poster: { width: '34%', maxWidth: 132 },
  info: { flex: 1, gap: 4 },
  movieTitle: { color: colors.text, fontSize: 23, fontWeight: '800' },
  gap: { gap: 6 },
  day: { borderWidth: 1, borderColor: colors.border, borderRadius: 8, backgroundColor: colors.surface, minHeight: 42, paddingHorizontal: 10, paddingVertical: 8, justifyContent: 'center' },
  dayText: { color: colors.muted, fontSize: 13, fontWeight: '600', textAlign: 'center' },
  selectedDay: { borderColor: colors.gold, backgroundColor: colors.gold },
  selectedDayText: { color: colors.bg },
  cinema: { ...ui.panel, gap: 10, padding: 12, borderWidth: 1, borderColor: colors.border },
  slots: { flexDirection: 'row', flexWrap: 'wrap', columnGap: '2%', rowGap: 7 },
  slot: { minHeight: 60, borderWidth: 1, borderColor: colors.border, borderRadius: 8, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', padding: 6, gap: 3 },
  time: { color: colors.gold, fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  price: { color: colors.text, fontSize: 12 },
  detail: { color: colors.muted, fontSize: 11, maxWidth: '100%' },
  dimmed: { opacity: 0.48 },
})
