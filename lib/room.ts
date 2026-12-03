// 서버 전용 — 온도 의견 읽기.
import { db, ensureSchema } from '@/lib/db'
import { WINDOW_MINUTES, ZONE_IDS, parseSeats, type AcMode, type RowSeats, type Vote } from '@/lib/temp'

export type Setpoint = { setpoint: number | null; setpointAt: string | null; mode: AcMode | null }

export type RoomState = {
  now: string
  since: string // 이 시각 이후의 의견만 집계
  windowMinutes: number
  acs: Setpoint[] // ACS 순서대로 (앞, 뒤)
  seats: RowSeats[] // 1줄부터
  votes: Vote[]
  mine: (Vote & { row: number; side: string; updatedAt: string }) | null
}

const toSetpoint = (value: string | null, at: Date | null, mode: string | null): Setpoint => ({
  mode: mode === 'cool' || mode === 'heat' ? mode : null,
  setpoint: value === null ? null : Number(value),
  setpointAt: at ? at.toISOString() : null,
})

export async function readState(device: string | null): Promise<RoomState> {
  await ensureSchema()
  const sql = db()
  const [room] = await sql<{ setpoint: string | null; setpoint_at: Date | null; setpoint2: string | null; setpoint2_at: Date | null; seats: string | null; mode: string | null; mode2: string | null; since: Date; now: Date }[]>`
    SELECT setpoint::text, setpoint_at, setpoint2::text, setpoint2_at, seats, mode, mode2,
           greatest(now() - make_interval(mins => ${WINDOW_MINUTES}::int), reset_at) AS since,
           now() AS now
    FROM room_state WHERE id = 1`
  const all = await sql<{ device_id: string; zone: string; seat_row: number; seat_side: string; seat_num: number | null; feel: number; wish: string; updated_at: Date }[]>`
    SELECT device_id, zone, seat_row, seat_side, seat_num, feel, wish::text, updated_at
    FROM temp_votes WHERE updated_at > ${room.since} AND seat_row IS NOT NULL
    ORDER BY updated_at DESC LIMIT 300`
  const rows = all.filter((r) => ZONE_IDS.includes(r.zone))
  const mineRow = device ? rows.find((r) => r.device_id === device) : undefined
  return {
    now: room.now.toISOString(),
    since: room.since.toISOString(),
    windowMinutes: WINDOW_MINUTES,
    acs: [
      toSetpoint(room.setpoint, room.setpoint_at, room.mode),
      toSetpoint(room.setpoint2, room.setpoint2_at, room.mode2),
    ],
    seats: parseSeats(room.seats),
    // 다른 사람에게는 기기 id 를 보내지 않아요 (익명).
    votes: rows.map((r) => ({ zone: r.zone, row: r.seat_row, side: r.seat_side, num: r.seat_num, feel: r.feel, wish: Number(r.wish) })),
    mine: mineRow
      ? {
          zone: mineRow.zone,
          row: mineRow.seat_row,
          side: mineRow.seat_side,
          num: mineRow.seat_num,
          feel: mineRow.feel,
          wish: Number(mineRow.wish),
          updatedAt: mineRow.updated_at.toISOString(),
        }
      : null,
  }
}
