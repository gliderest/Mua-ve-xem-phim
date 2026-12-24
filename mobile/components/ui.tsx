import type { PropsWithChildren } from 'react'
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native'
import { colors, ui } from '../theme'

export function Page({ children }: PropsWithChildren) {
  return (
    <KeyboardAvoidingView style={ui.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 64 : 0}>
      <ScrollView contentContainerStyle={ui.page} keyboardShouldPersistTaps="handled">{children}</ScrollView>
    </KeyboardAvoidingView>
  )
}

export function Button({ title, onPress, busy, disabled, selected, secondary = selected === false }: {
  title: string; onPress: () => void; busy?: boolean; disabled?: boolean; secondary?: boolean; selected?: boolean
}) {
  const unavailable = disabled || busy
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={title}
      accessibilityState={{ busy, disabled: unavailable, selected }}
      disabled={unavailable} onPress={onPress}
      style={({ pressed }) => [styles.button, secondary && styles.secondary, (pressed || unavailable) && styles.dimmed]}
    >
      {busy ? <ActivityIndicator color={secondary ? colors.gold : colors.bg} /> :
        <Text style={[styles.buttonText, secondary && ui.accent]}>{title}</Text>}
    </Pressable>
  )
}

export function Field({ label, multiline, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={styles.field}>
      <Text style={ui.label}>{label}</Text>
      <TextInput
        {...props} multiline={multiline} accessibilityLabel={label}
        selectionColor={colors.gold} placeholderTextColor={colors.muted}
        style={[styles.input, multiline && styles.multiline]}
      />
    </View>
  )
}

export function Feedback({ message, kind = 'neutral' }: { message: string; kind?: 'error' | 'success' | 'neutral' }) {
  return <Text accessibilityLiveRegion="polite" style={[ui.muted, kind === 'error' && styles.error, kind === 'success' && styles.success]}>{message}</Text>
}

export function LoadState({ loading, error, retry }: { loading: boolean; error: string; retry: () => void }) {
  if (loading) return <ActivityIndicator color={colors.gold} accessibilityLabel="Đang tải" />
  if (!error) return null
  return <View style={ui.stack}><Feedback message={error} kind="error" /><Button title="Thử lại" onPress={retry} secondary /></View>
}

const styles = StyleSheet.create({
  button: { minHeight: 48, paddingHorizontal: 14, paddingVertical: 10, justifyContent: 'center', alignItems: 'center', borderRadius: 8, backgroundColor: colors.gold, borderWidth: 1, borderColor: colors.gold },
  secondary: { borderColor: colors.border, backgroundColor: colors.surface },
  buttonText: { color: colors.bg, fontSize: 15, fontWeight: '700', textAlign: 'center' },
  dimmed: { opacity: 0.65 },
  field: { gap: 6 },
  input: { minHeight: 48, borderWidth: 1, borderColor: colors.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, color: colors.text, backgroundColor: colors.surface, fontSize: 16 },
  multiline: { minHeight: 112, textAlignVertical: 'top' },
  error: { color: colors.error },
  success: { color: colors.success },
})
