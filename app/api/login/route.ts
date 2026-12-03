// POST   /api/login  { password } — 리모콘소유자 로그인
// DELETE /api/login              — 로그아웃
import { cookies } from 'next/headers'
import { OWNER_COOKIE, ownerToken } from '@/lib/auth'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { password?: unknown } | null
  const token = ownerToken(typeof body?.password === 'string' ? body.password : '')
  if (!token) return Response.json({ error: '비밀번호가 맞지 않아요.' }, { status: 401 })
  ;(await cookies()).set(OWNER_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 12,
  })
  return Response.json({ ok: true })
}

export async function DELETE() {
  ;(await cookies()).delete(OWNER_COOKIE)
  return Response.json({ ok: true })
}
