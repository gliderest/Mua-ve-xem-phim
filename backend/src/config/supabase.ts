import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { AppError } from '../middleware/error.js'
import { env } from './env.js'

// The accessToken callback disables the SDK's Auth client and uses the service key for data requests.
export const supabaseAdmin: SupabaseClient = createClient(
  env.SUPABASE_URL,
  env.SUPABASE_SERVICE_ROLE_KEY,
  { accessToken: async () => null },
)

export function createAuthClient() {
  return createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  })
}

export function checkAuthAvailability(error: { status?: number } | null) {
  const status = error?.status
  if (status === 0 || status === 408 || (status !== undefined && status >= 500)) {
    throw new AppError('Dịch vụ xác thực tạm thời gián đoạn. Vui lòng thử lại.', 503, 'AUTH_UNAVAILABLE')
  }
  if (status === 429) {
    throw new AppError('Quá nhiều yêu cầu xác thực. Vui lòng thử lại sau.', 429, 'AUTH_RATE_LIMIT')
  }
}

/**
 * Lấy user từ JWT (Bearer token) do Supabase Auth cấp.
 * Trả null nếu token không hợp lệ.
 */
export async function userFromRequest(authHeader?: string) {
  if (!authHeader?.startsWith('Bearer ')) return { user: null, error: null }
  const token = authHeader.slice(7)
  if (!token) return { user: null, error: null }
  const { data, error } = await createAuthClient().auth.getUser(token)
  checkAuthAvailability(error)
  if (error || !data.user) return { user: null, error }
  // Lấy profile (role)
  const { data: profile, error: profileError } = await supabaseAdmin
    .from('profiles')
    .select('*')
    .eq('id', data.user.id)
    .maybeSingle()
  if (profileError) throw profileError
  return { user: { ...data.user, profile: profile ?? null }, error: null }
}

export type AuthedUser = Awaited<ReturnType<typeof userFromRequest>>['user']
