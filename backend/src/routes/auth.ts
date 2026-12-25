import { randomUUID } from 'node:crypto'
import type { User } from '@supabase/supabase-js'
import { Router } from 'express'
import { z } from 'zod'
import { checkAuthAvailability, createAuthClient, supabaseAdmin, type AuthedUser } from '../config/supabase.js'
import { requireAuth } from '../middleware/auth.js'
import { validate } from '../middleware/validate.js'
import { AppError } from '../middleware/error.js'
import { ok } from '../lib/api.js'
import type { Request } from 'express'

export const authRouter = Router()

const registerSchema = z.object({
  username: z.string().min(3, 'Tên đăng nhập ít nhất 3 ký tự.').max(30),
  email: z.string().email('Email không hợp lệ.'),
  password: z.string().min(6, 'Mật khẩu ít nhất 6 ký tự.'),
  fullName: z.string().max(80).optional(),
})

const loginSchema = z.object({
  email: z.string().email('Email không hợp lệ.'),
  password: z.string().min(1, 'Nhập mật khẩu.'),
})

function findProfile(id: string) {
  return supabaseAdmin.from('profiles').select('*').eq('id', id).maybeSingle()
}

// Chỉ gọi với user đã được Supabase xác thực.
async function ensureProfile(user: User) {
  const { data: existing, error: readError } = await findProfile(user.id)
  if (readError) throw readError
  if (existing) return existing

  const metadata = user.user_metadata
  const savedUsername = registerSchema.shape.username.safeParse(metadata?.username)
  const savedName = registerSchema.shape.fullName.safeParse(metadata?.full_name)
  const username = savedUsername.success ? savedUsername.data : user.email?.split('@')[0].slice(0, 30) || 'user'
  const row = {
    id: user.id,
    username,
    email: user.email ?? null,
    full_name: (savedName.success && savedName.data) || username,
    role: 'USER',
  }
  // Bỏ qua xung đột theo id để hai request cùng khôi phục không ghi đè profile.
  const insert = (name: string) => supabaseAdmin.from('profiles')
    .upsert({ ...row, username: name }, { onConflict: 'id', ignoreDuplicates: true })
    .select('*')
    .maybeSingle()
  let result = await insert(username)
  if (result.error?.code === '23505') {
    result = await insert(`${username.slice(0, 17)}_${randomUUID().replaceAll('-', '').slice(0, 12)}`)
  }
  if (result.error) throw result.error
  if (result.data) return result.data

  const { data: concurrent, error } = await findProfile(user.id)
  if (error) throw error
  if (!concurrent) throw new AppError('Không tạo được hồ sơ tài khoản.', 500, 'PROFILE_ERROR')
  return concurrent
}

authRouter.post('/register', validate(registerSchema), async (req: Request, res, next) => {
  try {
    const { username, email, password, fullName } = (req as Request & { validated: z.infer<typeof registerSchema> }).validated
    const { data, error } = await createAuthClient().auth.signUp({
      email, password, options: { data: { username, full_name: fullName || username } },
    })
    checkAuthAvailability(error)
    if (error) throw new AppError(error.message, 400, 'AUTH_ERROR')
    if (!data.user) throw new AppError('Không tạo được tài khoản.', 500, 'AUTH_ERROR')

    if (!data.session?.access_token) {
      ok(res, {
        user: null,
        accessToken: null,
        message: 'Nếu có email xác nhận, vui lòng mở liên kết trong email rồi đăng nhập.',
      }, 201)
      return
    }

    ok(res, {
      user: await ensureProfile(data.user),
      accessToken: data.session.access_token,
      message: 'Đăng ký thành công.',
    }, 201)
  } catch (e) { next(e) }
})

authRouter.post('/login', validate(loginSchema), async (req: Request, res, next) => {
  try {
    const { email, password } = (req as Request & { validated: z.infer<typeof loginSchema> }).validated
    const { data, error } = await createAuthClient().auth.signInWithPassword({ email, password })
    checkAuthAvailability(error)
    if (error || !data.user || !data.session?.access_token) {
      throw new AppError('Email hoặc mật khẩu không đúng.', 401, 'INVALID_CREDENTIALS')
    }
    ok(res, { user: await ensureProfile(data.user), accessToken: data.session.access_token })
  } catch (e) { next(e) }
})

authRouter.get('/me', requireAuth, async (req: Request, res, next) => {
  try {
    const user = (req as Request & { user: NonNullable<AuthedUser> }).user
    ok(res, { user: user.profile ?? await ensureProfile(user) })
  } catch (e) { next(e) }
})

authRouter.post('/logout', (_req, res) => {
  ok(res, { message: 'Đăng xuất.' })
})
