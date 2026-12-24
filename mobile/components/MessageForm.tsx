import { useState } from 'react'
import { Text, View } from 'react-native'
import { ui } from '../theme'
import type { CommentInput, MobileUser } from '../types'
import { Button, Feedback, Field } from './ui'

const ratings = [1, 2, 3, 4, 5]

export function MessageForm({ comment = false, user, onSend }: {
  comment?: boolean; user: MobileUser | null; onSend: (input: CommentInput) => Promise<unknown>
}) {
  const [name, setName] = useState<string>()
  const [email, setEmail] = useState<string>()
  const [content, setContent] = useState('')
  const [rating, setRating] = useState(5)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<{ message: string; kind: 'error' | 'success' } | null>(null)
  const nameValue = name ?? user?.fullName ?? user?.username ?? ''
  const emailValue = email ?? user?.email ?? ''

  async function submit() {
    if (busy) return
    const input = { name: nameValue.trim(), email: emailValue.trim(), content: content.trim(), rating }
    const min = comment ? 4 : 5
    let error = ''
    if (input.name.length < 2) error = 'Họ tên cần ít nhất 2 ký tự.'
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)) error = 'Email không hợp lệ.'
    else if (input.content.length < min) error = `Nội dung cần ít nhất ${min} ký tự.`
    if (error) return setFeedback({ message: error, kind: 'error' })
    setFeedback(null)
    setBusy(true)
    try {
      await onSend(input)
      setContent('')
      setFeedback({ message: comment ? 'Đã gửi bình luận.' : 'Đã gửi liên hệ.', kind: 'success' })
    } catch (cause) {
      setFeedback({ message: cause instanceof Error ? cause.message : 'Gửi thất bại. Vui lòng thử lại.', kind: 'error' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <View style={ui.stack}>
      <Field label="Họ tên" value={nameValue} onChangeText={setName} autoComplete="name" editable={!busy} />
      <Field label="Email" value={emailValue} onChangeText={setEmail} autoComplete="email"
        keyboardType="email-address" autoCapitalize="none" editable={!busy} />
      <Field label="Nội dung" value={content} onChangeText={setContent} multiline editable={!busy} />
      {comment && (
        <View style={ui.stack}>
          <Text style={ui.label}>Đánh giá · {rating}/5</Text>
          <View style={ui.row}>
            {ratings.map(value => (
              <Button key={value} title={String(value)} selected={rating === value}
                onPress={() => setRating(value)} disabled={busy} />
            ))}
          </View>
        </View>
      )}
      {feedback && <Feedback {...feedback} />}
      <Button title={comment ? 'Gửi bình luận' : 'Gửi liên hệ'} onPress={submit} busy={busy} />
    </View>
  )
}
