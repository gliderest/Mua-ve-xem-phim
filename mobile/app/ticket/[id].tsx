import { useCallback, useEffect, useRef, useState } from 'react'
import { router, useLocalSearchParams } from 'expo-router'
import { StyleSheet, Text, View } from 'react-native'
import { BookingAccess, type BookingRequest } from '../../components/BookingAccess'
import { MockQr } from '../../components/MockQr'
import { Button, Feedback, LoadState, Page } from '../../components/ui'
import { api } from '../../services/api'
import { bookingStatus, isUuid, showtimeFormat, vnd } from '../../services/booking'
import { useResource } from '../../services/useResource'
import { colors, ui } from '../../theme'

export default function TicketRoute() {
  const { id: param } = useLocalSearchParams<{ id: string }>()
  if (!isUuid(param)) return <Page><Feedback message="Mã đặt vé không hợp lệ." kind="error" /></Page>
  const id = param.toLowerCase()
  return (
    <BookingAccess returnTo={`/ticket/${id}`}>
      {(request, userId) => <Ticket key={`${id}/${userId}`} id={id} request={request} />}
    </BookingAccess>
  )
}

function Ticket({ id, request }: { id: string; request: BookingRequest }) {
  const resource = useResource(useCallback(() => request(token => api.booking(id, token)), [id, request]))
  const booking = resource.data
  const [now, setNow] = useState(Date.now)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submitting = useRef(false)
  const deadline = booking?.status === 'PENDING_PAYMENT' ? Date.parse(booking.expiresAt) : 0

  useEffect(() => {
    if (!deadline) return
    setNow(Date.now())
    const timer = setInterval(() => {
      const time = Date.now()
      setNow(time)
      if (time >= deadline) clearInterval(timer)
    }, 1000)
    return () => clearInterval(timer)
  }, [deadline])

  async function pay() {
    if (submitting.current || !deadline || Date.now() >= deadline) return
    submitting.current = true
    setBusy(true)
    setError('')
    try {
      await request(token => api.payDemo(id, token))
      resource.setData(current => current ? { ...current, status: 'PAID' } : current)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Chưa xác nhận được thanh toán.')
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  if (!booking || resource.loading || resource.error) return <Page><LoadState {...resource} /></Page>
  const remaining = Math.max(0, Math.ceil((deadline - now) / 1000))
  const paid = booking.status === 'PAID'
  const countdown = `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}`

  return (
    <Page>
      <View style={[ui.panel, styles.ticketCard]}>
        <Text accessibilityRole="header" style={ui.heading}>{paid ? 'Vé điện tử demo' : 'Đơn đặt vé'}</Text>
        <Text style={[ui.label, ui.accent, styles.code]}>{booking.bookingCode}</Text>
        <Text style={[ui.body, paid && styles.paidStatus]}>{bookingStatus(booking, now)}</Text>
        {booking.title ? <Text style={ui.label}>{booking.title}</Text> : null}
        {booking.cinema ? <Text style={ui.body}>{booking.cinema}{booking.room ? ` · ${booking.room}` : ''}</Text> : null}
        {booking.startTime && Number.isFinite(Date.parse(booking.startTime)) ? <Text style={ui.muted}>{showtimeFormat.format(new Date(booking.startTime))}</Text> : null}
        {booking.seatLabels.length ? <Text style={ui.body}>Ghế: {booking.seatLabels.join(', ')}</Text> : null}
        <Text style={ui.label}>{vnd.format(booking.totalPrice)}</Text>

        {paid ? (
          <View style={styles.qrSection}>
            <View style={styles.divider} />
            <MockQr seed={booking.bookingCode} size={175} />
            <Text style={styles.qrHint}>Quét mã QR demo tại cửa rạp để đổi soát vé</Text>
          </View>
        ) : null}
      </View>
      {booking.status === 'PENDING_PAYMENT' && (
        <>
          {remaining > 0 ? (
            <>
              <Text style={ui.body}>Thời gian giữ ghế: {countdown}</Text>
              <Feedback message="Thanh toán mô phỏng. Không chuyển tiền thật." />
              <Button title="Xác nhận thanh toán demo" busy={busy} onPress={pay} />
            </>
          ) : <Feedback message="Đơn đã hết thời gian giữ ghế. Vui lòng chọn suất và đặt lại." />}
          {error ? <Feedback message={error} kind="error" /> : null}
          <Button title="Tải lại trạng thái" disabled={busy} secondary onPress={() => { setError(''); resource.retry() }} />
        </>
      )}
      <Button title="Vé của tôi" secondary disabled={busy} onPress={() => router.dismissTo('/tickets')} />
    </Page>
  )
}

const styles = StyleSheet.create({
  ticketCard: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 18,
    gap: 8,
  },
  code: { letterSpacing: 2 },
  paidStatus: { color: colors.success, fontWeight: '700' },
  qrSection: { marginTop: 8, alignItems: 'center', gap: 12 },
  divider: { alignSelf: 'stretch', borderBottomWidth: 1, borderStyle: 'dashed', borderBottomColor: colors.border },
  qrHint: { fontSize: 12, color: colors.muted, textAlign: 'center' },
})
