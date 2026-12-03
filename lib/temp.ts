// 강의실 온도 의견 — 구역·체감 정의와 집계 계산.
// 서버(API)와 브라우저(화면) 양쪽에서 같이 써요. DB 나 next/headers 를 import 하지 않아요.

/** 의견이 집계에 반영되는 시간(분). 이보다 오래된 의견은 자동으로 빠져요. */
export const WINDOW_MINUTES = 30

export const WISH_MIN = 18
export const WISH_MAX = 30
export const WISH_STEP = 0.5
export const WISH_DEFAULT = 24

/** 책상 줄 수. 1줄 = 칠판(스크린) 바로 앞. */
export const DESK_ROWS = 5

/** 한 줄의 왼쪽·오른쪽 자리 수. 리모콘소유자가 화면에서 줄마다 바꿀 수 있어요. */
export type RowSeats = { L: number; R: number }
export const MAX_SEATS = 6
export const DEFAULT_SEATS: RowSeats[] = Array.from({ length: DESK_ROWS }, () => ({ L: 4, R: 3 }))

const isCount = (n: unknown) => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= MAX_SEATS

/** 저장된 JSON 글자를 자리 수로. 비었거나 이상하면 기본값. */
export function parseSeats(json: string | null): RowSeats[] {
  try {
    const x = JSON.parse(json ?? 'null')
    if (Array.isArray(x) && x.length === DESK_ROWS && x.every((r) => isCount(r?.L) && isCount(r?.R))) return x
  } catch {}
  return DEFAULT_SEATS
}

/**
 * 앞·중간·뒤 구간과 책상 줄의 대응. 줄 배정을 바꾸려면 rows 만 고치면 돼요.
 * (기본: 1~2줄 앞, 3줄 중간, 4~5줄 뒤)
 */
export const BANDS = [
  { id: 'F', label: '앞', rows: [1, 2] },
  { id: 'M', label: '중간', rows: [3] },
  { id: 'B', label: '뒤', rows: [4, 5] },
] as const

/**
 * 에어컨 2대. 1번은 1·2줄 사이, 2번은 4줄 위치예요. 각 줄은 더 가까운 에어컨에 배정해요.
 * 위치가 바뀌면 where 와 rows 를 고치면 돼요.
 */
export const ACS = [
  { id: 1, label: '앞 에어컨', where: '1·2줄 사이', rows: [1, 2] },
  { id: 2, label: '뒤 에어컨', where: '4줄', rows: [3, 4, 5] },
] as const

/** 에어컨 운전 방식. */
export type AcMode = 'cool' | 'heat'
export const MODES = [
  { id: 'cool', label: '냉방' },
  { id: 'heat', label: '난방' },
] as const

export const SIDES = [
  { id: 'L', label: '왼쪽' },
  { id: 'R', label: '오른쪽' },
] as const

/** 강의실 6구역 = 앞·중간·뒤 × 왼쪽·오른쪽 (왼쪽·오른쪽은 칠판을 바라볼 때 기준). */
export const ZONES = BANDS.flatMap((b) =>
  SIDES.map((s) => ({ id: `${b.id}${s.id}`, band: b.id, side: s.id, label: `${b.label} ${s.label}`, rows: b.rows as readonly number[] })),
)

export const ZONE_IDS: readonly string[] = ZONES.map((z) => z.id)
export const zoneLabel = (id: string) => ZONES.find((z) => z.id === id)?.label ?? id
export const rowsLabel = (rows: readonly number[]) =>
  rows.length > 1 ? `${rows[0]}~${rows[rows.length - 1]}줄` : `${rows[0]}줄`

/** 책상 줄(1~5) + 왼쪽/오른쪽 → 구역 id. 범위를 벗어나면 null. */
export function zoneOf(row: number, side: string): string | null {
  const band = BANDS.find((b) => (b.rows as readonly number[]).includes(row))
  if (!band || !SIDES.some((s) => s.id === side)) return null
  return `${band.id}${side}`
}

/** 체감 5단계. 음수 = 추움, 양수 = 더움. */
export const FEELS = [
  { value: -2, label: '많이 추워요', short: '많이 추움', lines: ['많이', '추워요'] },
  { value: -1, label: '조금 추워요', short: '조금 추움', lines: ['조금', '추워요'] },
  { value: 0, label: '적당해요', short: '적당', lines: ['적당', '해요'] },
  { value: 1, label: '조금 더워요', short: '조금 더움', lines: ['조금', '더워요'] },
  { value: 2, label: '많이 더워요', short: '많이 더움', lines: ['많이', '더워요'] },
] as const

export type Vote = { zone: string; feel: number; wish: number; row?: number; side?: string; num?: number | null }

/** 평균 체감(−2~+2)을 말로. */
export function feelWord(mean: number): string {
  if (mean <= -1.25) return '많이 추움'
  if (mean <= -0.4) return '조금 추움'
  if (mean < 0.4) return '적당'
  if (mean < 1.25) return '조금 더움'
  return '많이 더움'
}

export const roundHalf = (x: number) => Math.round(x * 2) / 2
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))

export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

export type Group = {
  n: number
  meanFeel: number
  medianWish: number
  minWish: number
  maxWish: number
  hot: number // 더워요(+1, +2) 인원
  cold: number // 추워요(−1, −2) 인원
}

export function group(votes: Vote[]): Group | null {
  if (votes.length === 0) return null
  const wishes = votes.map((v) => v.wish)
  return {
    n: votes.length,
    meanFeel: votes.reduce((a, v) => a + v.feel, 0) / votes.length,
    medianWish: median(wishes),
    minWish: Math.min(...wishes),
    maxWish: Math.max(...wishes),
    hot: votes.filter((v) => v.feel > 0).length,
    cold: votes.filter((v) => v.feel < 0).length,
  }
}

/**
 * 추천 적정 온도.
 *   1) 희망 온도의 중앙값 — 한두 명의 극단적인 값에 끌려가지 않아요.
 *   2) 체감 쏠림 보정 — 평균 체감 × −0.5°C (최대 ±1°C).
 *      다들 덥다고 하면 조금 더 낮게, 춥다고 하면 조금 더 높게.
 *   3) 0.5°C 단위로 반올림, 18~30°C 안으로.
 */
export function recommend(g: Group): { value: number; base: number; shift: number } {
  const base = g.medianWish
  const shift = clamp(-0.5 * g.meanFeel, -1, 1)
  return { value: clamp(roundHalf(base + shift), WISH_MIN, WISH_MAX), base, shift }
}

/** 더위·추위가 둘 다 25% 이상이면 "의견이 갈림" — 온도보다 바람 방향·자리 문제일 수 있어요. */
export function isSplit(g: Group): boolean {
  return g.n >= 4 && g.hot / g.n >= 0.25 && g.cold / g.n >= 0.25
}

/** 희망 온도 1°C 구간별 인원 (24 구간 = 24.0, 24.5). */
export function histogram(votes: Vote[]): { t: number; count: number }[] {
  const out: { t: number; count: number }[] = []
  for (let t = WISH_MIN; t <= WISH_MAX; t++) out.push({ t, count: 0 })
  for (const v of votes) {
    const i = Math.floor(v.wish) - WISH_MIN
    if (out[i]) out[i].count++
  }
  return out
}

export const fmtTemp = (x: number) => `${x.toFixed(1)}°C`
export const fmtShift = (x: number) => (x === 0 ? '±0' : `${x > 0 ? '+' : '−'}${Math.abs(x).toFixed(1)}`)

/** 입력값 검사 (서버에서 씀). 통과하면 정리된 값, 아니면 null. */
// 구역은 서버가 줄·좌우로 다시 계산해요 (화면이 보낸 구역 값은 믿지 않아요).
export function parseVote(body: unknown): (Vote & { device: string; row: number; side: 'L' | 'R'; num: number }) | null {
  if (!body || typeof body !== 'object') return null
  const b = body as Record<string, unknown>
  const device = typeof b.device === 'string' ? b.device : ''
  const row = Number(b.row)
  const side = typeof b.side === 'string' ? b.side : ''
  const num = Number(b.num)
  const feel = Number(b.feel)
  const wish = Number(b.wish)
  if (!/^[A-Za-z0-9-]{16,64}$/.test(device)) return null
  if (!Number.isInteger(row) || row < 1 || row > DESK_ROWS) return null
  const zone = zoneOf(row, side)
  if (!zone) return null
  if (!Number.isInteger(num) || num < 1 || num > MAX_SEATS) return null
  if (!Number.isInteger(feel) || feel < -2 || feel > 2) return null
  if (!Number.isFinite(wish) || wish < WISH_MIN || wish > WISH_MAX) return null
  return { device, row, side: side as 'L' | 'R', num, zone, feel, wish: roundHalf(wish) }
}
