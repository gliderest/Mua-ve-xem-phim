import { useCallback, useEffect, useRef, useState } from 'react'
import { router, useLocalSearchParams, useNavigation } from 'expo-router'
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { BookingAccess, type BookingRequest } from '../../components/BookingAccess'
import { Button, Feedback, LoadState, Page } from '../../components/ui'
import { api, ApiError } from '../../services/api'
import { isShowtimeId, showtimeFormat, vnd } from '../../services/booking'
import { useResource } from '../../services/useResource'
import { colors, ui } from '../../theme'
import type { MobileSeat } from '../../types'

export default function BookingRoute() {
  const { id: param } = useLocalSearchParams<{ id: string }>()
  if (!isShowtimeId(param)) return <Page><Feedback message="Suất chiếu không hợp lệ." kind="error" /></Page>
  const id = param.toLowerCase()
  return (
    <BookingAccess returnTo={`/booking/${id}`}>
      {(request, userId) => <SeatSelection key={`${id}/${userId}`} id={id} request={request} />}
    </BookingAccess>
  )
}

function SeatSelection({ id, request }: { id: string; request: BookingRequest }) {
  const navigation = useNavigation()
  const { width } = useWindowDimensions()
  const { bottom } = useSafeAreaInsets()
  const resource = useResource(useCallback(async () => {
    const showtime = await api.bookingShowtime(id)
    const seats = Date.parse(showtime.startTime) > Date.now() ? await api.seats(showtime.id) : []
    return { showtime, seats }
  }, [id]))
  const [selected, setSelected] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [createdId, setCreatedId] = useState('')
  const [zoom, setZoom] = useState(false)
  const submitting = useRef(false)
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  if (!resource.data || resource.loading || resource.error) return <Page><LoadState {...resource} /></Page>
  const { showtime, seats } = resource.data
  const started = Date.parse(showtime.startTime) <= Date.now()
  const canPick = !started && seats.length > 0
  const chosen = seats.filter(seat => seat.status === 'AVAILABLE' && selected.includes(seat.id))
  const total = chosen.reduce((sum, seat) => sum + (seat.seatType === 'VIP' ? showtime.priceVip : showtime.priceStandard), 0)
  const columns = Math.max(1, ...seats.map(seat => seat.seatNumber))
  // Page có padding 20 mỗi bên; chừa 16 cho tên hàng và gap 2 giữa các cột.
  const compactSize = Math.max(18, Math.min(42, Math.floor((width - 40 - 16 - columns * 2) / columns)))
  const seatSize = zoom ? 44 : compactSize
  const labelFontSize = zoom ? 12 : compactSize >= 26 ? 9 : compactSize >= 22 ? 8 : 7
  const rows = new Map<string, MobileSeat[]>()
  for (const seat of seats) {
    const row = rows.get(seat.rowLabel) ?? []
    row.push(seat)
    rows.set(seat.rowLabel, row)
  }

  function openTicket(bookingId: string) {
    router.replace({ pathname: '/ticket/[id]', params: { id: bookingId } })
  }

  async function confirm() {
    if (submitting.current || createdId || !chosen.length) return
    if (Date.parse(showtime.startTime) <= Date.now()) {
      setError('Suất chiếu đã bắt đầu. Vui lòng chọn suất khác.')
      return
    }
    submitting.current = true
    setBusy(true)
    setError('')
    try {
      const bookingId = await request(token => api.createBooking(showtime.id, chosen.map(seat => seat.id), token))
      setCreatedId(bookingId)
      if (mounted.current && navigation.isFocused()) openTicket(bookingId)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Chưa xác nhận được yêu cầu đặt vé.')
      if (cause instanceof ApiError && cause.status === 409) {
        setSelected([])
        resource.retry()
      }
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  return (
    <View style={ui.screen}>
      <Page>
        <View style={styles.movie}>
          <Text style={styles.movieTitle}>{showtime.title}</Text>
          <Text style={ui.muted}>{showtime.cinema}{showtime.room && showtime.room !== showtime.cinema ? ` · ${showtime.room}` : ''}</Text>
          <Text style={[ui.muted, ui.accent]}>{showtimeFormat.format(new Date(showtime.startTime))}{showtime.synthetic ? ' · Demo' : ''}</Text>
        </View>
        {!canPick ? (
          <Feedback message={started ? 'Suất chiếu đã bắt đầu.' : 'Phòng chiếu chưa có sơ đồ ghế.'} />
        ) : (
          <View style={styles.seating}>
            {compactSize < 42 && (
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: zoom }} style={styles.zoom} onPress={() => setZoom(value => !value)}>
                <Text style={[styles.small, ui.accent]}>{zoom ? 'Thu gọn' : 'Phóng to ghế'}</Text>
              </Pressable>
            )}
            <Text accessibilityRole="header" style={styles.screenLabel}>MÀN HÌNH</Text>
            <ScrollView horizontal contentContainerStyle={styles.gridWrapper} accessibilityLabel="Sơ đồ ghế">
              <View style={styles.seatGrid}>
                {[...rows].map(([row, seats]) => (
                  <View key={row} style={styles.seatRow}>
                    <Text style={styles.rowLabel}>{row}</Text>
                    {seats.map(seat => {
                      const booked = seat.status === 'BOOKED'
                      const checked = !booked && selected.includes(seat.id)
                      const disabled = booked || busy || !!createdId
                      const vip = seat.seatType === 'VIP'
                      return (
                        <Pressable key={seat.id} accessibilityRole="button" accessibilityState={{ disabled, selected: checked }}
                          accessibilityLabel={`Ghế ${row}${seat.seatNumber}${vip ? ' VIP' : ''}${booked ? ', đã giữ' : ''}`}
                          disabled={disabled} style={[styles.seat, { width: seatSize, height: Math.max(seatSize, 32) }, vip && styles.vip, checked && styles.checked, booked && styles.booked]}
                          onPress={() => setSelected(previous => previous.includes(seat.id) ? previous.filter(value => value !== seat.id) : [...previous, seat.id])}>
                          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.55} maxFontSizeMultiplier={1.2} style={[styles.seatText, { fontSize: labelFontSize }, checked && styles.checkedText, booked && styles.bookedText]}>{`${row}${seat.seatNumber}`}</Text>
                        </Pressable>
                      )
                    })}
                  </View>
                ))}
              </View>
            </ScrollView>
            <View style={styles.legend}>
              {([
                ['Thường', undefined], ['VIP', styles.vip], ['Đang chọn', styles.checked], ['Đã giữ', styles.booked],
              ] as const).map(([label, style]) => (
                <View key={label} style={styles.legendItem}><View style={[styles.swatch, style]} /><Text style={styles.small}>{label}</Text></View>
              ))}
            </View>
          </View>
        )}
      </Page>
      {(canPick || !!createdId) && (
        <View style={[styles.footer, { paddingBottom: Math.max(bottom, 12) }]}>
          <View style={styles.summary}>
            <View style={styles.chosen}>
              <Text style={ui.label}>{chosen.length ? `${chosen.length} ghế đã chọn` : 'Chưa chọn ghế'}</Text>
              <Text numberOfLines={2} style={styles.small}>{chosen.map(seat => `${seat.rowLabel}${seat.seatNumber}`).join(', ') || 'Chạm vào sơ đồ ghế'}</Text>
            </View>
            <View style={styles.total}>
              <Text style={styles.small}>Tạm tính</Text>
              <Text style={[ui.label, ui.accent]}>{vnd.format(total)}</Text>
            </View>
          </View>
          {error ? <Feedback message={error} kind="error" /> : null}
          {createdId ? <Button title="Mở đơn đặt vé" onPress={() => openTicket(createdId)} /> : (
            <Button title="Xác nhận đặt vé" disabled={!chosen.length} busy={busy} onPress={confirm} />
          )}
          {error ? <Button title="Kiểm tra Vé của tôi" secondary onPress={() => router.push('/tickets')} /> : null}
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  movie: { ...ui.panel, gap: 4, padding: 12 },
  movieTitle: { color: colors.text, fontSize: 19, fontWeight: '700' },
  seating: { gap: 10 },
  zoom: { alignSelf: 'flex-end', padding: 6 },
  screenLabel: { textAlign: 'center', color: colors.muted, fontSize: 12, fontWeight: '600', letterSpacing: 2, borderBottomWidth: 3, borderBottomColor: colors.gold, paddingBottom: 8, marginHorizontal: 12, marginBottom: 6, borderRadius: 12 },
  gridWrapper: { flexGrow: 1, justifyContent: 'center' },
  seatGrid: { flexDirection: 'column', alignItems: 'flex-start', gap: 4 },
  seatRow: { flexDirection: 'row', gap: 2, alignItems: 'center' },
  rowLabel: { width: 16, textAlign: 'center', color: colors.muted, fontSize: 11 },
  seat: { alignItems: 'center', justifyContent: 'center', borderRadius: 5, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  seatText: { fontSize: 12, fontWeight: '600', color: colors.text },
  tiny: { fontSize: 10 },
  vip: { borderColor: colors.gold },
  checked: { backgroundColor: colors.gold, borderColor: colors.gold },
  checkedText: { color: colors.bg },
  booked: { backgroundColor: colors.border, borderColor: colors.border },
  bookedText: { color: colors.muted },
  legend: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10, marginTop: 4 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  swatch: { width: 12, height: 12, borderRadius: 3, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  small: { fontSize: 12, color: colors.muted },
  footer: { paddingHorizontal: 20, paddingTop: 12, gap: 10, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface },
  summary: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  chosen: { flex: 1, gap: 3 },
  total: { alignItems: 'flex-end', gap: 3 },
})
