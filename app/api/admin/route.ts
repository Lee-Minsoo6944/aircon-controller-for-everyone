// POST /api/admin — 리모콘소유자만.
//   { action: 'setpoint', ac: 1, value: 24 }  1번(앞)·2번(뒤) 에어컨 설정 온도 기록 (value: null 이면 지움)
//   { action: 'seats', row: 1, side: 'L', count: 4 }  그 줄 한쪽의 자리 수
//   { action: 'mode', ac: 1, value: 'cool' }  냉방 'cool' · 난방 'heat' (null 이면 지움)
//   { action: 'reset' }                 지금까지의 의견을 집계에서 빼고 새로 시작
import { db, ensureSchema } from '@/lib/db'
import { isRemoteOwner } from '@/lib/auth'
import { DESK_ROWS, MAX_SEATS, WISH_MAX, WISH_MIN, parseSeats, roundHalf } from '@/lib/temp'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  if (!(await isRemoteOwner())) {
    return Response.json({ error: '리모콘소유자로 로그인해야 쓸 수 있어요.' }, { status: 403 })
  }
  const body = (await req.json().catch(() => null)) as { action?: string; ac?: unknown; value?: unknown; row?: unknown; side?: unknown; count?: unknown } | null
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
    if (body?.action === 'seats') {
      const row = Number(body.row)
      const count = Number(body.count)
      const side = body.side
      if (!Number.isInteger(row) || row < 1 || row > DESK_ROWS || (side !== 'L' && side !== 'R') || !Number.isInteger(count) || count < 0 || count > MAX_SEATS) {
        return Response.json({ error: `자리 수는 0~${MAX_SEATS} 사이예요.` }, { status: 400 })
      }
      const [room] = await sql<{ seats: string | null }[]>`SELECT seats FROM room_state WHERE id = 1`
      const seats = parseSeats(room.seats).map((r, i) => (i === row - 1 ? { ...r, [side]: count } : r))
      await sql`UPDATE room_state SET seats = ${JSON.stringify(seats)} WHERE id = 1`
      return Response.json({ ok: true })
    }
    if (body?.action === 'mode') {
      const value = body.value
      if ((body.ac !== 1 && body.ac !== 2) || (value !== 'cool' && value !== 'heat' && value !== null)) {
        return Response.json({ error: '입력값이 올바르지 않아요.' }, { status: 400 })
      }
      if (body.ac === 1) await sql`UPDATE room_state SET mode = ${value} WHERE id = 1`
      else await sql`UPDATE room_state SET mode2 = ${value} WHERE id = 1`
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
