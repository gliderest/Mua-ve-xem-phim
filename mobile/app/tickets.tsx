import { useCallback, useRef } from 'react'
import { router, useFocusEffect } from 'expo-router'
import { Text, View } from 'react-native'
import { BookingAccess, type BookingRequest } from '../components/BookingAccess'
import { Button, Feedback, LoadState, Page } from '../components/ui'
import { api } from '../services/api'
import { bookingStatus, showtimeFormat, vnd } from '../services/booking'
import { useResource } from '../services/useResource'
import { ui } from '../theme'

export default function TicketsRoute() {
  return <BookingAccess returnTo="/tickets">{(request, userId) => <Tickets key={userId} request={request} />}</BookingAccess>
}

function Tickets({ request }: { request: BookingRequest }) {
  const { data, loading, error, retry } = useResource(useCallback(() => request(api.bookings), [request]))
  const opened = useRef(false)
  useFocusEffect(useCallback(() => {
    if (opened.current) retry()
    opened.current = true
  }, [retry]))

  return (
    <Page>
      <LoadState loading={loading} error={error} retry={retry} />
      {!loading && !error && (data?.length ? data.map(ticket => (
        <View key={ticket.id} style={ui.panel}>
          <Text style={ui.label}>{ticket.bookingCode}</Text>
          <Text style={ui.body}>{bookingStatus(ticket)} · {vnd.format(ticket.totalPrice)}</Text>
          {ticket.startTime && Number.isFinite(Date.parse(ticket.startTime)) ? <Text style={ui.muted}>{showtimeFormat.format(new Date(ticket.startTime))}</Text> : null}
          <Button title={`Xem vé ${ticket.bookingCode}`} secondary onPress={() => router.push({ pathname: '/ticket/[id]', params: { id: ticket.id } })} />
        </View>
      )) : <Feedback message="Bạn chưa có vé." />)}
    </Page>
  )
}
