// POST   /api/vote  { device, row, side, feel, wish } — 내 의견 저장(기기당 하나, 다시 보내면 덮어씀)
//                    row = 책상 줄 1~5, side = 'L' | 'R'. 구역은 서버가 계산해요.
// DELETE /api/vote?d=<기기id>                     — 내 의견 지우기
import { db, ensureSchema } from '@/lib/db'
import { parseVote } from '@/lib/temp'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  const v = parseVote(await req.json().catch(() => null))
  if (!v) return Response.json({ error: '입력값이 올바르지 않아요.' }, { status: 400 })
  try {
    await ensureSchema()
    const sql = db()
    await sql`
      INSERT INTO temp_votes (device_id, zone, seat_row, seat_side, feel, wish, updated_at)
      VALUES (${v.device}, ${v.zone}, ${v.row}, ${v.side}, ${v.feel}, ${v.wish}, now())
      ON CONFLICT (device_id) DO UPDATE
        SET zone = EXCLUDED.zone, seat_row = EXCLUDED.seat_row, seat_side = EXCLUDED.seat_side,
            feel = EXCLUDED.feel, wish = EXCLUDED.wish, updated_at = now()`
    // 하루 넘은 의견은 정리해요.
    await sql`DELETE FROM temp_votes WHERE updated_at < now() - interval '1 day'`
    return Response.json({ ok: true })
  } catch (e) {
    console.error('vote failed', e)
    return Response.json({ error: '저장하지 못했어요. 잠시 뒤 다시 보내 주세요.' }, { status: 500 })
  }
}

export async function DELETE(req: Request) {
  const d = new URL(req.url).searchParams.get('d') ?? ''
  if (!/^[A-Za-z0-9-]{16,64}$/.test(d)) return Response.json({ error: '잘못된 요청이에요.' }, { status: 400 })
  try {
    await ensureSchema()
    await db()`DELETE FROM temp_votes WHERE device_id = ${d}`
    return Response.json({ ok: true })
  } catch (e) {
    console.error('vote delete failed', e)
    return Response.json({ error: '지우지 못했어요.' }, { status: 500 })
  }
}
