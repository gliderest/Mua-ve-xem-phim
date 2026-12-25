import { useCallback, useEffect, useRef, useState } from 'react'
import { router, useLocalSearchParams, useNavigation } from 'expo-router'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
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
  const resource = useResource(useCallback(async () => {
    const showtime = await api.bookingShowtime(id)
    const seats = Date.parse(showtime.startTime) > Date.now() ? await api.seats(showtime.id) : []
    return { showtime, seats }
  }, [id]))
  const [selected, setSelected] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [createdId, setCreatedId] = useState('')
  const submitting = useRef(false)
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  if (!resource.data || resource.loading || resource.error) return <Page><LoadState {...resource} /></Page>
  const { showtime, seats } = resource.data
  const chosen = seats.filter(seat => seat.status === 'AVAILABLE' && selected.includes(seat.id))
  const total = chosen.reduce((sum, seat) => sum + (seat.seatType === 'VIP' ? showtime.priceVip : showtime.priceStandard), 0)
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
    <Page>
      <View style={ui.panel}>
        <Text style={ui.heading}>{showtime.title}</Text>
        <Text style={ui.body}>{showtime.cinema}{showtime.room ? ` · ${showtime.room}` : ''}</Text>
        <Text style={ui.muted}>{showtimeFormat.format(new Date(showtime.startTime))}{showtime.synthetic ? ' · Demo' : ''}</Text>
      </View>
      {Date.parse(showtime.startTime) <= Date.now() ? <Feedback message="Suất chiếu đã bắt đầu." /> : !seats.length ? (
        <Feedback message="Phòng chiếu chưa có sơ đồ ghế." />
      ) : (
        <>
          <Text accessibilityRole="header" style={[ui.label, styles.screenLabel]}>Màn hình</Text>
          <ScrollView horizontal contentContainerStyle={styles.seatGrid} accessibilityLabel="Sơ đồ ghế">
            {[...rows].map(([row, seats]) => (
              <View key={row} style={styles.seatRow}>
                <Text style={ui.muted}>{row}</Text>
                {seats.map(seat => {
                  const checked = selected.includes(seat.id)
                  const booked = seat.status === 'BOOKED'
                  const disabled = booked || busy || !!createdId
                  const vip = seat.seatType === 'VIP'
                  return (
                    <Pressable key={seat.id} accessibilityRole="button" accessibilityState={{ disabled, selected: checked }}
                      accessibilityLabel={`Ghế ${row}${seat.seatNumber}${vip ? ' VIP' : ''}${booked ? ', đã giữ' : ''}`}
                      disabled={disabled} style={[styles.seat, vip && styles.vip, checked && styles.checked, booked && styles.booked]}
                      onPress={() => setSelected(previous => previous.includes(seat.id) ? previous.filter(value => value !== seat.id) : [...previous, seat.id])}>
                      <Text style={[ui.label, checked && styles.checkedText]}>{seat.seatNumber}</Text>
                    </Pressable>
                  )
                })}
              </View>
            ))}
          </ScrollView>
          <Text style={ui.muted}>Viền vàng: VIP · nền vàng: đang chọn · mờ: đã giữ / demo</Text>
          <View style={ui.panel}>
            <Text style={ui.body}>Ghế: {chosen.map(seat => `${seat.rowLabel}${seat.seatNumber}`).join(', ') || 'Chưa chọn'}</Text>
            <Text style={[ui.label, ui.accent]}>Tạm tính: {vnd.format(total)}</Text>
          </View>
          {error ? <Feedback message={error} kind="error" /> : null}
          {createdId ? <Button title="Mở đơn đặt vé" onPress={() => openTicket(createdId)} /> : (
            <Button title="Xác nhận đặt vé" disabled={!chosen.length} busy={busy} onPress={confirm} />
          )}
          {error ? <Button title="Kiểm tra Vé của tôi" secondary onPress={() => router.push('/tickets')} /> : null}
        </>
      )}
    </Page>
  )
}

const styles = StyleSheet.create({
  screenLabel: { textAlign: 'center', borderBottomWidth: 1, borderBottomColor: colors.gold, paddingBottom: 6 },
  seatGrid: { flexDirection: 'column', alignItems: 'flex-start', gap: 6 },
  seatRow: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  seat: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 7, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  vip: { borderColor: colors.gold },
  checked: { backgroundColor: colors.gold },
  checkedText: { color: colors.bg },
  booked: { opacity: 0.4 },
})
