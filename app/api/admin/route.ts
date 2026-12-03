// POST /api/admin — 리모콘소유자만.
//   { action: 'setpoint', ac: 1, value: 24 }  1번(앞)·2번(뒤) 에어컨 설정 온도 기록 (value: null 이면 지움)
//   { action: 'reset' }                 지금까지의 의견을 집계에서 빼고 새로 시작
import { db, ensureSchema } from '@/lib/db'
import { isRemoteOwner } from '@/lib/auth'
import { WISH_MAX, WISH_MIN, roundHalf } from '@/lib/temp'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  if (!(await isRemoteOwner())) {
    return Response.json({ error: '리모콘소유자로 로그인해야 쓸 수 있어요.' }, { status: 403 })
  }
  const body = (await req.json().catch(() => null)) as { action?: string; ac?: unknown; value?: unknown } | null
  try {
    await ensureSchema()
    const sql = db()
    if (body?.action === 'setpoint') {
      if (body.ac !== 1 && body.ac !== 2) {
        return Response.json({ error: '어느 에어컨인지 알 수 없어요.' }, { status: 400 })
      }
      const t = body.value === null ? null : Number(body.value)
      if (t !== null && (!Number.isFinite(t) || t < WISH_MIN || t > WISH_MAX)) {
        return Response.json({ error: `${WISH_MIN}~${WISH_MAX}°C 사이로 입력해 주세요.` }, { status: 400 })
      }
      const value = t === null ? null : roundHalf(t)
      const at = t === null ? null : new Date()
      if (body.ac === 1) await sql`UPDATE room_state SET setpoint = ${value}, setpoint_at = ${at} WHERE id = 1`
      else await sql`UPDATE room_state SET setpoint2 = ${value}, setpoint2_at = ${at} WHERE id = 1`
      return Response.json({ ok: true })
    }
    if (body?.action === 'reset') {
      await sql`UPDATE room_state SET reset_at = now() WHERE id = 1`
      return Response.json({ ok: true })
    }
    return Response.json({ error: '알 수 없는 요청이에요.' }, { status: 400 })
  } catch (e) {
    console.error('admin failed', e)
    return Response.json({ error: '저장하지 못했어요.' }, { status: 500 })
  }
}
