import { useState } from 'react'
import { FlatList, View } from 'react-native'
import { MovieCard, movieStatus } from '../../components/MovieCard'
import { Button, Feedback, Field, LoadState } from '../../components/ui'
import { api } from '../../services/api'
import { useResource } from '../../services/useResource'
import { ui } from '../../theme'

const filters = ['ALL', 'NOW_SHOWING', 'COMING_SOON'] as const
const normalize = (value: string) => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd')

export default function Movies() {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<(typeof filters)[number]>('ALL')
  const movies = useResource(api.movies)
  const name = normalize(query.trim())
  const visible = (movies.data ?? []).filter(movie =>
    movie.status !== 'ENDED' && (filter === 'ALL' || movie.status === filter) &&
    [movie.title, movie.originalTitle ?? ''].some(title => normalize(title).includes(name)),
  )
  return (
    <FlatList
      style={ui.screen} contentContainerStyle={ui.page} keyboardShouldPersistTaps="handled"
      data={movies.error ? [] : visible} keyExtractor={movie => movie.id}
      renderItem={({ item }) => <MovieCard movie={item} horizontal />}
      ListHeaderComponent={(
        <View style={ui.stack}>
          <Field label="Tìm phim" placeholder="Nhập tên phim" value={query} onChangeText={setQuery} returnKeyType="search" />
          <View style={ui.row}>
            {filters.map(value => (
              <Button key={value} title={value === 'ALL' ? 'Tất cả' : movieStatus[value]}
                onPress={() => setFilter(value)} selected={filter === value} />
            ))}
          </View>
          <LoadState {...movies} />
        </View>
      )}
      ListEmptyComponent={!movies.loading && !movies.error ? <Feedback message="Không tìm thấy phim phù hợp." /> : undefined}
    />
  )
}
