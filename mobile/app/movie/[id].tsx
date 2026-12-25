import { useCallback, useState } from 'react'
import { router, useLocalSearchParams } from 'expo-router'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { MessageForm } from '../../components/MessageForm'
import { Poster, movieStatus } from '../../components/MovieCard'
import { Button, Feedback, LoadState, Page } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { api } from '../../services/api'
import { vnd } from '../../services/booking'
import { cinemaDate, cinemaTime, scheduleDays, scheduleLabel } from '../../../web/src/lib/time'
import type { MobileShowtime } from '../../types'
import { useResource } from '../../services/useResource'
import { ui } from '../../theme'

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
          <View style={styles.poster}><Poster uri={film.posterUrl} /></View>
          <View style={ui.stack}>
            <Text style={[ui.label, ui.accent]}>{movieStatus[film.status]}</Text>
            <Text accessibilityRole="header" style={ui.title}>{film.title}</Text>
            <Text style={ui.muted}>{film.genre.join(' · ') || 'Chưa có thể loại'}</Text>
            <Text style={ui.body}>Thời lượng · {film.durationMinutes ? `${film.durationMinutes} phút` : 'Chưa cập nhật'}</Text>
            <Text style={ui.body}>Công chiếu · {release(film.releaseDate)}</Text>
            <Text style={[ui.body, ui.accent]}>{film.rating ? `★ ${film.rating.toFixed(1)}/10` : 'Chưa có đánh giá'}</Text>
          </View>
          <View style={ui.stack}>
            <Text accessibilityRole="header" style={ui.heading}>Nội dung</Text>
            <Text style={ui.body}>{film.description || 'Chưa có nội dung phim.'}</Text>
          </View>
          <View style={ui.stack}>
            <Text accessibilityRole="header" style={ui.heading}>Suất chiếu</Text>
            <LoadState {...showtimes} />
            {!showtimes.loading && !showtimes.error && showtimes.data && <ShowtimeList slots={showtimes.data} />}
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
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {days.map(date => <Button key={date} title={scheduleLabel(date)} selected={date === day} onPress={() => setDay(date)} />)}
      </ScrollView>
      {!cinemas.size && <Feedback message="Chưa có suất chiếu cho ngày này." />}
      {[...cinemas].map(([cinema, list]) => (
        <View key={cinema} style={ui.panel}>
          <Text style={ui.label}>{cinema}</Text>
          <View style={ui.row}>
            {list.map(slot => <Button key={slot.id} title={`${cinemaTime(slot.startTime)}${slot.synthetic ? ' · Demo' : ''}\n${vnd.format(slot.priceStandard)}${slot.room ? '\n' + slot.room : ''}`}
              disabled={Date.parse(slot.startTime) <= Date.now()} secondary
              onPress={() => router.push({ pathname: '/booking/[id]', params: { id: slot.id } })} />)}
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

const styles = StyleSheet.create({ poster: { width: '64%', maxWidth: 250, alignSelf: 'center' } })
