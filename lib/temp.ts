// 강의실 온도 의견 — 구역·체감 정의와 집계 계산.
// 서버(API)와 브라우저(화면) 양쪽에서 같이 써요. DB 나 next/headers 를 import 하지 않아요.

/** 의견이 집계에 반영되는 시간(분). 이보다 오래된 의견은 자동으로 빠져요. */
export const WINDOW_MINUTES = 30

export const WISH_MIN = 18
export const WISH_MAX = 30
export const WISH_STEP = 0.5
export const WISH_DEFAULT = 24

/** 강의실 2×3 구역. row 0 = 앞(칠판 쪽), col 0 = 왼쪽(칠판을 바라볼 때). */
export const ZONES = [
  { id: 'FL', row: 0, col: 0, label: '앞 왼쪽' },
  { id: 'FC', row: 0, col: 1, label: '앞 가운데' },
  { id: 'FR', row: 0, col: 2, label: '앞 오른쪽' },
  { id: 'BL', row: 1, col: 0, label: '뒤 왼쪽' },
  { id: 'BC', row: 1, col: 1, label: '뒤 가운데' },
  { id: 'BR', row: 1, col: 2, label: '뒤 오른쪽' },
] as const

export type ZoneId = (typeof ZONES)[number]['id']
export const ZONE_IDS: readonly string[] = ZONES.map((z) => z.id)
export const zoneLabel = (id: string) => ZONES.find((z) => z.id === id)?.label ?? id

/** 체감 5단계. 음수 = 추움, 양수 = 더움. */
export const FEELS = [
  { value: -2, label: '많이 추워요', short: '많이 추움', lines: ['많이', '추워요'] },
  { value: -1, label: '조금 추워요', short: '조금 추움', lines: ['조금', '추워요'] },
  { value: 0, label: '적당해요', short: '적당', lines: ['적당', '해요'] },
  { value: 1, label: '조금 더워요', short: '조금 더움', lines: ['조금', '더워요'] },
  { value: 2, label: '많이 더워요', short: '많이 더움', lines: ['많이', '더워요'] },
] as const

export type Vote = { zone: string; feel: number; wish: number }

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
export function parseVote(body: unknown): (Vote & { device: string }) | null {
  if (!body || typeof body !== 'object') return null
  const b = body as Record<string, unknown>
  const device = typeof b.device === 'string' ? b.device : ''
  const zone = typeof b.zone === 'string' ? b.zone : ''
  const feel = Number(b.feel)
  const wish = Number(b.wish)
  if (!/^[A-Za-z0-9-]{16,64}$/.test(device)) return null
  if (!ZONE_IDS.includes(zone)) return null
  if (!Number.isInteger(feel) || feel < -2 || feel > 2) return null
  if (!Number.isFinite(wish) || wish < WISH_MIN || wish > WISH_MAX) return null
  return { device, zone, feel, wish: roundHalf(wish) }
}
