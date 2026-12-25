import { Text } from 'react-native'
import { MessageForm } from '../../components/MessageForm'
import { Page } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { api } from '../../services/api'
import { ui } from '../../theme'

export default function Contact() {
  const { user } = useAuth()
  return (
    <Page>
      <Text accessibilityRole="header" style={ui.heading}>Gửi lời nhắn đến CINEGA</Text>
      <MessageForm key={user?.id ?? 'guest'} user={user} onSend={api.contact} />
    </Page>
  )
}
