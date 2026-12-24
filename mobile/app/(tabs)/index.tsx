import { router } from 'expo-router'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { MovieCard, Poster, movieStatus } from '../../components/MovieCard'
import { Button, Feedback, LoadState, Page } from '../../components/ui'
import { api } from '../../services/api'
import { useResource } from '../../services/useResource'
import { ui } from '../../theme'

const categories = ['NOW_SHOWING', 'COMING_SOON'] as const

export default function Home() {
  const movies = useResource(api.movies)
  const { data, error } = movies
  const featured = data?.find(movie => movie.status === 'NOW_SHOWING' && movie.backdropUrl)
  return (
    <Page>
      <LoadState {...movies} />
      {data && !error && (
        <>
          {featured && (
            <Pressable accessibilityRole="button" accessibilityLabel={`Xem phim ${featured.title}`}
              onPress={() => router.push({ pathname: '/movie/[id]', params: { id: featured.id } })}>
              <Poster uri={featured.backdropUrl} wide />
              <View style={styles.featured}>
                <Text style={[ui.label, ui.accent]}>Đang chiếu</Text>
                <Text style={ui.title}>{featured.title}</Text>
              </View>
            </Pressable>
          )}
          {categories.map(status => {
            const list = data.filter(movie => movie.status === status)
            return (
              <View key={status} style={ui.stack}>
                <Text accessibilityRole="header" style={ui.heading}>{movieStatus[status]}</Text>
                {list.length ? (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rail}>
                    {list.map(movie => <View style={styles.tile} key={movie.id}><MovieCard movie={movie} /></View>)}
                  </ScrollView>
                ) : <Feedback message="Chưa có phim trong danh mục này." />}
              </View>
            )
          })}
          <Button secondary title="Xem danh sách phim" onPress={() => router.navigate('/movies')} />
        </>
      )}
    </Page>
  )
}

const styles = StyleSheet.create({
  featured: { gap: 4, paddingTop: 10 },
  rail: { gap: 12 },
  tile: { width: 128 },
})
