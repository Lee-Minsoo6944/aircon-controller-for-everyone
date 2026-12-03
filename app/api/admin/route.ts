// POST /api/admin — 강사(앱 소유자)만.
//   { action: 'setpoint', value: 24 }  현재 에어컨 설정 온도 기록 (value: null 이면 지움)
//   { action: 'reset' }                 지금까지의 의견을 집계에서 빼고 새로 시작
import { db, ensureSchema } from '@/lib/db'
import { isInstructor } from '@/lib/room'
import { WISH_MAX, WISH_MIN, roundHalf } from '@/lib/temp'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  if (!(await isInstructor())) {
    return Response.json({ error: '강사(앱 소유자)로 로그인해야 쓸 수 있어요.' }, { status: 403 })
  }
  const body = (await req.json().catch(() => null)) as { action?: string; value?: unknown } | null
  try {
    await ensureSchema()
    const sql = db()
    if (body?.action === 'setpoint') {
      if (body.value === null) {
        await sql`UPDATE room_state SET setpoint = NULL, setpoint_at = NULL WHERE id = 1`
        return Response.json({ ok: true })
      }
      const t = Number(body.value)
      if (!Number.isFinite(t) || t < WISH_MIN || t > WISH_MAX) {
        return Response.json({ error: `${WISH_MIN}~${WISH_MAX}°C 사이로 입력해 주세요.` }, { status: 400 })
      }
      await sql`UPDATE room_state SET setpoint = ${roundHalf(t)}, setpoint_at = now() WHERE id = 1`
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
