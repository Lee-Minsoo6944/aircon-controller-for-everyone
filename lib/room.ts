// 서버 전용 — 온도 의견 읽기/쓰기와 강사(에어컨 담당) 판별.
import { db, ensureSchema } from '@/lib/db'
import { me } from '@/lib/axhub-server'
import { WINDOW_MINUTES, ZONE_IDS, type Vote } from '@/lib/temp'

/** 강사 영역을 쓸 수 있는 사람: 이 앱의 소유자(로그인 상태). */
export async function isInstructor(): Promise<boolean> {
  const v = await me()
  return v.authenticated && (v.app_role === 'owner' || v.app_role === 'platform_admin')
}

export type RoomState = {
  now: string
  since: string // 이 시각 이후의 의견만 집계
  windowMinutes: number
  setpoint: number | null
  setpointAt: string | null
  votes: Vote[]
  mine: (Vote & { row: number; side: string; updatedAt: string }) | null
}

export async function readState(device: string | null): Promise<RoomState> {
  await ensureSchema()
  const sql = db()
  const [room] = await sql<{ setpoint: string | null; setpoint_at: Date | null; since: Date; now: Date }[]>`
    SELECT setpoint::text, setpoint_at,
           greatest(now() - make_interval(mins => ${WINDOW_MINUTES}::int), reset_at) AS since,
           now() AS now
    FROM room_state WHERE id = 1`
  const all = await sql<{ device_id: string; zone: string; seat_row: number; seat_side: string; feel: number; wish: string; updated_at: Date }[]>`
    SELECT device_id, zone, seat_row, seat_side, feel, wish::text, updated_at
    FROM temp_votes WHERE updated_at > ${room.since} AND seat_row IS NOT NULL
    ORDER BY updated_at DESC LIMIT 300`
  const rows = all.filter((r) => ZONE_IDS.includes(r.zone))
  const mineRow = device ? rows.find((r) => r.device_id === device) : undefined
  return {
    now: room.now.toISOString(),
    since: room.since.toISOString(),
    windowMinutes: WINDOW_MINUTES,
    setpoint: room.setpoint === null ? null : Number(room.setpoint),
    setpointAt: room.setpoint_at ? room.setpoint_at.toISOString() : null,
    // 다른 사람에게는 기기 id 를 보내지 않아요 (익명).
    votes: rows.map((r) => ({ zone: r.zone, row: r.seat_row, feel: r.feel, wish: Number(r.wish) })),
    mine: mineRow
      ? {
          zone: mineRow.zone,
          row: mineRow.seat_row,
          side: mineRow.seat_side,
          feel: mineRow.feel,
          wish: Number(mineRow.wish),
          updatedAt: mineRow.updated_at.toISOString(),
        }
      : null,
  }
}
