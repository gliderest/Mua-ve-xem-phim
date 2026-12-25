import { useCallback } from 'react'
import { router, useLocalSearchParams } from 'expo-router'
import { StyleSheet, Text, View } from 'react-native'
import { MessageForm } from '../../components/MessageForm'
import { Poster, movieStatus } from '../../components/MovieCard'
import { Button, Feedback, LoadState, Page } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { api } from '../../services/api'
import { isUuid, showtimeFormat } from '../../services/booking'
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
            {!showtimes.loading && !showtimes.error && !showtimes.data?.length && <Feedback message="Chưa có suất chiếu đã lưu." />}
            {!showtimes.error && showtimes.data?.map(slot => (
              <View style={ui.panel} key={slot.id}>
                <Text style={ui.label}>{slot.cinema}{slot.room ? ` · ${slot.room}` : ''}</Text>
                <Text style={ui.muted}>{showtimeFormat.format(new Date(slot.startTime))}</Text>
                {isUuid(slot.id) && Date.parse(slot.startTime) > Date.now() && (
                  <Button title="Chọn ghế" onPress={() => router.push({ pathname: '/booking/[id]', params: { id: slot.id } })} secondary />
                )}
              </View>
            ))}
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

export default function MovieRoute() {
  const { id } = useLocalSearchParams<{ id: string }>()
  if (!id || Array.isArray(id)) return <Page><Feedback message="Không tìm thấy mã phim." kind="error" /></Page>
  return <MovieDetail key={id} id={id} />
}

const styles = StyleSheet.create({ poster: { width: '64%', maxWidth: 250, alignSelf: 'center' } })
