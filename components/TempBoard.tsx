'use client'

import { Fragment, useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { Button, Card, Chip, Input, Label, Spinner, Switch, TextField, toast } from '@heroui/react'
import { ArrowClockwise, Minus, Plus, Thermometer, Trash } from '@phosphor-icons/react'
import { useConfirm } from '@/components/ax'
import { AcShape } from '@/components/AcShape'
import {
  ACS, DEFAULT_SEATS, FEELS, MAX_SEATS, MODES, SIDES, WINDOW_MINUTES, WISH_DEFAULT, WISH_MAX, WISH_MIN, WISH_STEP, ZONES,
  feelWord, fmtShift, fmtTemp, group, histogram, isSplit, recommend, zoneLabel, zoneOf,
  type AcMode, type Group, type RowSeats, type Vote,
} from '@/lib/temp'

type State = {
  now: string
  since: string
  acs: { setpoint: number | null; setpointAt: string | null; mode: AcMode | null }[]
  seats: RowSeats[]
  votes: Vote[]
  mine: (Vote & { row: number; side: string; updatedAt: string }) | null
}

type Seat = { row: number; side: 'L' | 'R'; num: number }
const isSeat = (x: unknown): x is Seat =>
  !!x && typeof x === 'object' && zoneOf(Number((x as Seat).row), String((x as Seat).side)) !== null && Number((x as Seat).num) >= 1
const toSeat = (x: { row: number; side: string; num?: number | null }): Seat => ({ row: Number(x.row), side: x.side as Seat['side'], num: Number(x.num) })
const seatName = (s: { row: number; side: string; num?: number | null }) =>
  `${s.row}줄 ${SIDES.find((x) => x.id === s.side)?.label}${s.num ? ` ${s.num}번` : ''}`

const POLL_MS = 5000
const DEVICE_KEY = 'classroom-temp:device'
const DRAFT_KEY = 'classroom-temp:draft'

function deviceId(): string {
  try {
    let id = localStorage.getItem(DEVICE_KEY)
    if (!id) {
      id = typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
      localStorage.setItem(DEVICE_KEY, id)
    }
    return id
  } catch {
    return 'session-' + Math.random().toString(36).slice(2).padEnd(16, '0')
  }
}

/** 냉방 = 파랑, 난방 = 빨강. */
const modeColor = (mode: AcMode) => (mode === 'cool' ? '--info' : '--danger')
const modeStyle = (mode: AcMode | null) =>
  mode ? { borderColor: `var(${modeColor(mode)})`, background: `color-mix(in oklab, var(${modeColor(mode)}) 18%, var(--surface))` } : undefined

/** 평균 체감 → 칸 배경. 추우면 파랑(info), 더우면 빨강(danger), 진하기 = 쏠림 정도. */
function tileBg(meanFeel: number | null): string | undefined {
  if (meanFeel === null) return undefined
  const p = Math.round(Math.min(Math.abs(meanFeel) / 2, 1) * 45)
  if (p < 4) return undefined
  return `color-mix(in oklab, var(${meanFeel > 0 ? '--danger' : '--info'}) ${p}%, var(--surface))`
}

const minutesAgo = (iso: string, nowMs: number) => {
  const m = Math.floor((nowMs - new Date(iso).getTime()) / 60000)
  return m <= 0 ? '방금' : `${m}분 전`
}

export function TempBoard({ isOwner }: { isOwner: boolean }) {
  const [device, setDevice] = useState('')
  const [state, setState] = useState<State | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [fetchedAt, setFetchedAt] = useState(0)
  const [tick, setTick] = useState(0)

  const [seat, setSeat] = useState<Seat | null>(null)
  const zone = seat ? zoneOf(seat.row, seat.side) : null
  const [feel, setFeel] = useState<number | null>(null)
  const [wish, setWish] = useState(WISH_DEFAULT)
  const [sending, setSending] = useState(false)
  const [filter, setFilter] = useState<string>('all')

  // 기기 id · 지난번 입력값 불러오기
  useEffect(() => {
    setDevice(deviceId())
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null')
      if (d && typeof d === 'object') {
        if (isSeat(d.seat)) setSeat(toSeat(d.seat))
        if (typeof d.wish === 'number' && d.wish >= WISH_MIN && d.wish <= WISH_MAX) setWish(d.wish)
      }
    } catch {}
  }, [])

  const load = useCallback(async () => {
    if (!device) return
    try {
      const res = await fetch(`/api/state?d=${encodeURIComponent(device)}`, { cache: 'no-store' })
      if (!res.ok) throw new Error(String(res.status))
      setState(await res.json())
      setLoadError(false)
      setFetchedAt(Date.now())
    } catch {
      setLoadError(true)
    }
  }, [device])

  // 5초마다 새로 읽어요 (화면이 보일 때만).
  useEffect(() => {
    if (!device) return
    load()
    const poll = setInterval(() => document.visibilityState === 'visible' && load(), POLL_MS)
    const onVis = () => document.visibilityState === 'visible' && load()
    document.addEventListener('visibilitychange', onVis)
    return () => {
      clearInterval(poll)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [device, load])

  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), 15000)
    return () => clearInterval(t)
  }, [])

  // 내 의견이 서버에 있으면 그 값으로 입력칸을 맞춰요 (처음 한 번).
  const [synced, setSynced] = useState(false)
  useEffect(() => {
    if (synced || !state) return
    setSynced(true)
    if (state.mine) {
      if (isSeat(state.mine)) setSeat(toSeat(state.mine))
      setFeel(state.mine.feel)
      setWish(state.mine.wish)
    }
  }, [state, synced])

  const votes = useMemo(() => state?.votes ?? [], [state])
  const seats = state?.seats ?? DEFAULT_SEATS
  // 고른 자리가 줄어든 자리 수 밖이면 다시 골라야 해요.
  const seatOk = !!seat && seat.num <= seats[seat.row - 1][seat.side]
  const all = useMemo(() => group(votes), [votes])
  // 에어컨별: 담당 줄의 의견만으로 추천 온도를 계산해요.
  const perAc = useMemo(
    () => ACS.map((ac) => {
      const g = group(votes.filter((v) => (ac.rows as readonly number[]).includes(v.row ?? 0)))
      return { ac, g, rec: g ? recommend(g).value : null }
    }),
    [votes],
  )
  const filtered = filter === 'all' ? votes : votes.filter((v) => v.zone === filter)
  const fGroup = group(filtered)
  const hist = histogram(filtered)
  const histMax = Math.max(1, ...hist.map((h) => h.count))
  // 막대가 있는 구간만, 앞뒤로 한 칸 여유
  const used = hist.map((h, i) => (h.count ? i : -1)).filter((i) => i >= 0)
  const histShown = used.length ? hist.slice(Math.max(0, used[0] - 1), Math.min(hist.length, used[used.length - 1] + 2)) : []

  const nowMs = state ? new Date(state.now).getTime() + (Date.now() - fetchedAt) : Date.now()
  void tick

  async function send() {
    if (!seat || !seatOk || feel === null || !device) return
    setSending(true)
    try {
      const res = await fetch('/api/vote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ device, row: seat.row, side: seat.side, num: seat.num, feel, wish }),
      })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(j.error || '저장하지 못했어요.')
      try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ seat, wish })) } catch {}
      toast.success('의견을 보냈어요')
      await load()
    } catch (e) {
      toast.danger(e instanceof Error ? e.message : '저장하지 못했어요.')
    } finally {
      setSending(false)
    }
  }

  async function removeMine() {
    if (!device) return
    const res = await fetch(`/api/vote?d=${encodeURIComponent(device)}`, { method: 'DELETE' })
    if (res.ok) {
      toast.success('내 의견을 지웠어요')
      setFeel(null)
      await load()
    } else toast.danger('지우지 못했어요.')
  }

  const mine = state?.mine ?? null
  const mineLeft = mine ? Math.max(0, WINDOW_MINUTES - Math.floor((nowMs - new Date(mine.updatedAt).getTime()) / 60000)) : 0
  const changed = !mine || mine.row !== seat?.row || mine.side !== seat?.side || mine.num !== seat?.num || mine.feel !== feel || mine.wish !== wish

  return (
    <div className="flex flex-col gap-6">
      {/* ① 결과 — 추천 온도 */}
      <Card>
        <Card.Content className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <p className="t-small flex items-center gap-1.5 text-secondary">
              <Thermometer size={18} /> 에어컨별 온도
            </p>
            <p className="t-caption flex items-center gap-1.5">
              {loadError ? (
                <span className="text-danger">연결이 끊겼어요 · 다시 시도 중</span>
              ) : state ? (
                <>
                  <span className="relative flex size-2">
                    <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-60 motion-reduce:hidden" />
                    <span className="relative inline-flex size-2 rounded-full bg-success" />
                  </span>
                  5초마다 갱신
                </>
              ) : (
                <Spinner size="sm" />
              )}
            </p>
          </div>

          {!state ? (
            <p className="t-body text-muted">불러오는 중…</p>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {perAc.map(({ ac, g, rec }, i) => {
                  const sp = state.acs[i]
                  return (
                    <section key={ac.id} className="flex flex-col gap-2 rounded-card border-2 border-default bg-muted p-4" style={modeStyle(sp.mode)}>
                      <div className="flex items-center gap-1.5">
                        <AcShape size={40} />
                        <p className="t-small min-w-0 font-semibold">
                          {ac.label}
                          <span className="t-caption block font-normal">{ac.where}</span>
                        </p>
                        <div className="ml-auto shrink-0">
                          <ModeSwitch ac={ac} mode={sp.mode} canEdit={isOwner} onSaved={load} />
                        </div>
                      </div>
                      <p className="t-caption">추천 온도</p>
                      <p className={`text-display-02 font-bold leading-none ${rec === null ? 'text-muted' : ''}`}>{rec === null ? '—' : fmtTemp(rec)}</p>
                      <p className="t-small">
                        현재 설정 <b>{sp.setpoint === null ? '기록 없음' : fmtTemp(sp.setpoint)}</b>
                        {sp.setpoint !== null && sp.setpointAt && <span className="t-caption"> ({minutesAgo(sp.setpointAt, nowMs)})</span>}
                      </p>
                      {sp.setpoint !== null && rec !== null && <SetpointAdvice setpoint={sp.setpoint} rec={rec} />}
                      <p className="t-caption">{ac.rows.join('·')}줄 {g ? `${g.n}명 참여` : '의견 없음'}</p>
                    </section>
                  )
                })}
              </div>
              {!isOwner && <p className="t-caption">냉방·난방 스위치는 아래에서 리모콘소유자로 들어가면 바꿀 수 있어요.</p>}
              {all && (
                <>
                  <FeelBar g={all} />
                  <p className="t-caption">
                    전체 {all.n}명 · {all.hot}명 더움 · {all.n - all.hot - all.cold}명 적당 · {all.cold}명 추움 · 최근 {WINDOW_MINUTES}분 의견
                  </p>
                </>
              )}
              {all && isSplit(all) && (
                <p className="t-small rounded-card bg-warning-soft p-3 text-warning-soft-foreground">
                  덥다는 사람과 춥다는 사람이 함께 많아요. 아래 배치도를 보고 풍향을 바꾸거나 자리를 옮겨 보세요.
                </p>
              )}
            </div>
          )}
        </Card.Content>
      </Card>

      {/* ② 내 의견 */}
      <Card>
        <Card.Header>
          <Card.Title>내 의견 보내기</Card.Title>
          <Card.Description>이름 없이 저장되고, 고른 자리에 표시돼요. 한 기기에 의견 하나 — 다시 보내면 바뀌어요.</Card.Description>
        </Card.Header>
        <Card.Content className="flex flex-col gap-6">
          <Field label="1. 내 자리" hint="칠판을 바라볼 때 왼쪽 · 오른쪽">
            <SeatMap
              seats={seats}
              renderSeat={(row, side, num) => {
                const on = seat?.row === row && seat.side === side && seat.num === num
                return (
                  <Button variant={on ? 'primary' : 'outline'} onPress={() => setSeat({ row, side, num })} aria-pressed={on} aria-label={seatName({ row, side, num })} className={`h-11 w-full min-w-0 px-0 ${on ? '' : 'choice'}`}>
                    {num}
                  </Button>
                )
              }}
            />
            {seat && seatOk && <p className="t-caption">→ 내 자리: {seatName(seat)}</p>}
          </Field>

          <Field label="2. 지금 체감">
            <div className="grid grid-cols-5 gap-1.5">
              {FEELS.map((f) => (
                <Button
                  key={f.value}
                  size="lg"
                  variant={feel === f.value ? 'primary' : 'outline'}
                  onPress={() => setFeel(f.value)}
                  aria-pressed={feel === f.value}
                  className={`h-14 w-full min-w-0 whitespace-nowrap px-0 text-caption-01 sm:text-body-02 ${feel === f.value ? '' : 'choice'}`}
                >
                  {f.short}
                </Button>
              ))}
            </div>
          </Field>

          <Field label="3. 희망 온도">
            <div className="flex items-center gap-3">
              <Button isIconOnly size="lg" variant="outline" className="choice" aria-label="0.5도 내리기" isDisabled={wish <= WISH_MIN} onPress={() => setWish((w) => Math.max(WISH_MIN, w - WISH_STEP))}>
                <Minus size={20} weight="bold" />
              </Button>
              <output className="min-w-28 text-center text-heading-02 font-bold" aria-live="polite">{fmtTemp(wish)}</output>
              <Button isIconOnly size="lg" variant="outline" className="choice" aria-label="0.5도 올리기" isDisabled={wish >= WISH_MAX} onPress={() => setWish((w) => Math.min(WISH_MAX, w + WISH_STEP))}>
                <Plus size={20} weight="bold" />
              </Button>
            </div>
          </Field>

          <div className="flex flex-col gap-2">
            <Button size="lg" fullWidth isDisabled={!seatOk || feel === null || sending || !device || (!!mine && !changed && mineLeft > 5)} onPress={send}>
              {sending ? <Spinner size="sm" /> : null}
              {mine ? (changed ? '의견 바꾸기' : '같은 의견 다시 보내기') : '의견 보내기'}
            </Button>
            {(!seatOk || feel === null) && <p className="t-caption text-center">자리와 체감을 고르면 보낼 수 있어요.</p>}
            {mine && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-card bg-muted p-3">
                <p className="t-small">
                  보낸 의견: {seatName(mine)} · {FEELS.find((f) => f.value === mine.feel)?.label} · {fmtTemp(mine.wish)}
                  <span className="t-caption block">{minutesAgo(mine.updatedAt, nowMs)} 보냄 · 약 {mineLeft}분 뒤 집계에서 빠져요</span>
                </p>
                <Button size="sm" variant="ghost" onPress={removeMine}>
                  <Trash /> 지우기
                </Button>
              </div>
            )}
          </div>
        </Card.Content>
      </Card>

      {/* ③ 배치도 */}
      <Card>
        <Card.Header>
          <Card.Title>자리별 현황</Card.Title>
          <Card.Description>칸 색 = 체감 (파랑 추움 · 빨강 더움), 숫자 = 희망 온도. 같은 자리에 여럿이면 평균 색과 중앙값이에요.</Card.Description>
        </Card.Header>
        <Card.Content className="flex flex-col gap-3">
          <SeatMap
            seats={seats}
            renderSeat={(row, side, num) => {
              const g = group(votes.filter((v) => v.row === row && v.side === side && v.num === num))
              const text = g ? `${seatName({ row, side, num })}: ${feelWord(g.meanFeel)}, 희망 ${fmtTemp(g.medianWish)}, ${g.n}명` : `${seatName({ row, side, num })}: 의견 없음`
              return (
                <div role="img" aria-label={text} title={text} className="flex h-11 items-center justify-center rounded-md border border-default" style={{ background: tileBg(g ? g.meanFeel : null) }}>
                  <span className={`t-caption tabular-nums ${g ? 'font-semibold text-default' : 'text-muted'}`}>{g ? `${g.medianWish}°` : '·'}</span>
                </div>
              )
            }}
          />
          <div className="flex items-center gap-2" aria-hidden>
            <span className="t-caption">추움</span>
            <span
              className="h-2 flex-1 rounded-full"
              style={{ background: 'linear-gradient(90deg, color-mix(in oklab, var(--info) 45%, var(--surface)), var(--surface), color-mix(in oklab, var(--danger) 45%, var(--surface)))' }}
            />
            <span className="t-caption">더움</span>
          </div>
        </Card.Content>
      </Card>

      {/* ④ 희망 온도 분포 */}
      <Card>
        <Card.Header>
          <Card.Title>희망 온도 분포 · {filter === 'all' ? '전체' : zoneLabel(filter)}</Card.Title>
          <Card.Description>
            {fGroup
              ? `${fGroup.n}명 · 중앙값 ${fmtTemp(fGroup.medianWish)} · 범위 ${fmtTemp(fGroup.minWish)}~${fmtTemp(fGroup.maxWish)}`
              : '이 구역에는 아직 의견이 없어요.'}
          </Card.Description>
        </Card.Header>
        <Card.Content className="flex flex-col gap-4">
          <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
            {[{ id: 'all', label: '전체' }, ...ZONES].map((z) => (
              <Button key={z.id} size="sm" className={`shrink-0 ${filter === z.id ? '' : 'choice'}`} variant={filter === z.id ? 'primary' : 'outline'}  onPress={() => setFilter(z.id)}>
                {z.label}
              </Button>
            ))}
          </div>
          {histShown.length > 0 && (
            <ul className="flex list-none flex-col gap-1.5 p-0">
              {histShown.map((h) => {
                const isMedian = fGroup && Math.floor(fGroup.medianWish) === h.t
                return (
                  <li key={h.t} className="grid grid-cols-[3.5rem_1fr_3rem] items-center gap-2">
                    <span className="t-small text-right tabular-nums">{h.t}°C</span>
                    <span className="h-6 rounded-md bg-muted">
                      <span
                        className={`block h-full rounded-md ${isMedian ? 'bg-accent' : 'bg-accent-soft'}`}
                        style={{ width: `${(h.count / histMax) * 100}%` }}
                      />
                    </span>
                    <span className="t-small tabular-nums">{h.count ? `${h.count}명` : ''}</span>
                  </li>
                )
              })}
            </ul>
          )}
          {fGroup && <p className="t-caption">진한 막대 = 중앙값이 있는 구간. 24°C 칸에는 24.0°C와 24.5°C가 함께 들어가요.</p>}
        </Card.Content>
      </Card>

      {/* ⑤ 리모콘소유자 영역 */}
      {isOwner ? <OwnerPanel state={state} seats={seats} recs={perAc.map((p) => p.rec)} onChanged={load} /> : <OwnerLogin />}

      <p className="t-caption px-1">
        계산 방법: 최근 {WINDOW_MINUTES}분 안에 보낸 의견만 셉니다. 앞 에어컨은 1·2줄, 뒤 에어컨은 3·4·5줄 의견으로 계산해요. 추천 온도 = 희망 온도 중앙값 + 체감 쏠림 보정(평균 체감 × −0.5°C, 최대
        ±1°C), 0.5°C 단위. 기기마다 의견 하나만 반영돼요.
      </p>
    </div>
  )
}

/** 리모콘소유자용 냉방·난방 토글. 왼쪽 = 냉방(파랑), 오른쪽 = 난방(빨강). 기록 전에는 회색이에요. */
function ModeSwitch({ ac, mode, canEdit, onSaved }: { ac: (typeof ACS)[number]; mode: AcMode | null; canEdit: boolean; onSaved: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)

  async function save(value: AcMode) {
    setBusy(true)
    try {
      const res = await fetch('/api/admin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'mode', ac: ac.id, value }) })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(j.error || '저장하지 못했어요.')
      await onSaved()
    } catch (e) {
      toast.danger(e instanceof Error ? e.message : '저장하지 못했어요.')
    } finally {
      setBusy(false)
    }
  }

  // 글자를 눌러도 바뀌어요 (기록 전에 냉방을 고를 때 필요해요).
  const word = (id: AcMode, label: string) => (
    <button
      type="button"
      disabled={busy || !canEdit}
      onClick={() => save(id)}
      aria-label={`${ac.label} ${label}`}
      aria-pressed={mode === id}
      className={`t-caption enabled:cursor-pointer py-1 ${mode === id ? 'font-bold' : 'text-muted'}`}
      style={mode === id ? { color: `var(${modeColor(id)})` } : undefined}
    >
      {label}
    </button>
  )

  return (
    <div className="flex items-center gap-1.5">
      {word('cool', '냉방')}
      <Switch
        size="lg"
        aria-label={`${ac.label} 난방 켜기 (끄면 냉방)`}
        isSelected={mode === 'heat'}
        isDisabled={busy || !canEdit}
        onChange={(heat) => save(heat ? 'heat' : 'cool')}
        style={{
          '--switch-control-bg': mode ? 'var(--info)' : 'var(--text-muted, var(--muted))',
          '--switch-control-bg-hover': mode ? 'var(--info)' : 'var(--text-muted, var(--muted))',
          '--switch-control-bg-checked': 'var(--danger)',
          '--switch-control-bg-checked-hover': 'var(--danger)',
        } as CSSProperties}
      >
        <Switch.Content>
          <Switch.Control>
            <Switch.Thumb />
          </Switch.Control>
        </Switch.Content>
      </Switch>
      {word('heat', '난방')}
    </div>
  )
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <p className="t-small font-semibold">
        {label} {hint && <span className="t-caption font-normal">· {hint}</span>}
      </p>
      {children}
    </section>
  )
}

/** 칠판 기준 자리표. 왼쪽 자리 | 통로 | 오른쪽 자리, 에어컨 위치 포함. */
function SeatMap({ seats, renderSeat }: { seats: RowSeats[]; renderSeat: (row: number, side: Seat['side'], num: number) => ReactNode }) {
  const maxL = Math.max(1, ...seats.map((r) => r.L))
  const maxR = Math.max(1, ...seats.map((r) => r.R))
  const side = (row: number, id: Seat['side'], count: number, max: number) => (
    <div className="grid gap-1" style={{ gridColumn: 'span 1', gridTemplateColumns: `repeat(${max}, minmax(0, 1fr))` }}>
      {Array.from({ length: count }, (_, i) => <Fragment key={i}>{renderSeat(row, id, i + 1)}</Fragment>)}
    </div>
  )
  const columns = { gridTemplateColumns: `1.75rem minmax(0, ${maxL}fr) var(--aisle) minmax(0, ${maxR}fr)` }
  return (
    <div className="flex flex-col gap-1.5 [--aisle:1.75rem] sm:[--aisle:4.5rem]">
      <FrontBar />
      <div className="grid gap-x-1.5" style={columns}>
        <span />
        <span className="t-caption text-center">왼쪽</span>
        <span className="t-caption whitespace-nowrap text-center text-muted">통로</span>
        <span className="t-caption text-center">오른쪽</span>
      </div>
      {seats.map((r, i) => (
        <Fragment key={i}>
          {/* 앞 에어컨: 1·2줄 사이 통로 */}
          {i === 1 && (
            <div className="grid gap-x-1.5" style={columns}>
              <div className="col-start-3 flex justify-center"><AcMarker ac={ACS[0]} /></div>
            </div>
          )}
          <div className="grid items-center gap-x-1.5" style={columns}>
            <span className="t-caption font-semibold">{i + 1}줄</span>
            {side(i + 1, 'L', r.L, maxL)}
            {/* 뒤 에어컨: 4줄 통로 */}
            <div className="flex justify-center">{i === 3 && <AcMarker ac={ACS[1]} />}</div>
            {side(i + 1, 'R', r.R, maxR)}
          </div>
        </Fragment>
      ))}
    </div>
  )
}

/** 자리표 통로의 에어컨 위치. */
function AcMarker({ ac }: { ac: (typeof ACS)[number] }) {
  const name = `${ac.label} (${ac.where})`
  return (
    <div role="img" aria-label={name} title={name} className="flex flex-col items-center text-primary">
      <AcShape size={28} />
      <span className="t-caption hidden whitespace-nowrap sm:block">{ac.label}</span>
    </div>
  )
}

function FrontBar() {
  return <div className="t-caption rounded-md bg-muted py-1.5 text-center">▲ 앞 · 칠판 / 스크린</div>
}

/** 더움·적당·추움 비율 막대. */
function FeelBar({ g }: { g: Group }) {
  const ok = g.n - g.hot - g.cold
  const seg = [
    { n: g.cold, cls: 'bg-info', label: '추움' },
    { n: ok, cls: 'bg-muted', label: '적당' },
    { n: g.hot, cls: 'bg-danger', label: '더움' },
  ]
  return (
    <div className="flex h-2.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={`추움 ${g.cold}명, 적당 ${ok}명, 더움 ${g.hot}명`}>
      {seg.map((s) => (s.n ? <span key={s.label} className={s.cls} style={{ width: `${(s.n / g.n) * 100}%` }} /> : null))}
    </div>
  )
}

function SetpointAdvice({ setpoint, rec }: { setpoint: number; rec: number }) {
  const d = Math.round((rec - setpoint) * 10) / 10
  if (d === 0) return <Chip color="success" variant="soft"><Chip.Label>현재 설정 {fmtTemp(setpoint)} 그대로 유지</Chip.Label></Chip>
  return (
    <Chip color={d < 0 ? 'accent' : 'warning'} variant="soft">
      <Chip.Label>현재 {fmtTemp(setpoint)} → {Math.abs(d).toFixed(1)}°C {d < 0 ? '내리기' : '올리기'}</Chip.Label>
    </Chip>
  )
}

function OwnerLogin() {
  const router = useRouter()
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)

  async function login() {
    setBusy(true)
    try {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(j.error || '로그인하지 못했어요.')
      router.refresh()
    } catch (e) {
      toast.danger(e instanceof Error ? e.message : '로그인하지 못했어요.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <Card.Header>
        <Card.Title>리모콘소유자</Card.Title>
        <Card.Description>비밀번호를 입력하면 설정 온도를 기록하고 의견을 새로 시작할 수 있어요.</Card.Description>
      </Card.Header>
      <Card.Content>
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); login() }}>
          <TextField type="password" value={password} onChange={setPassword}>
            <Label>비밀번호</Label>
            <Input autoComplete="current-password" />
          </TextField>
          <Button type="submit" isDisabled={!password || busy}>들어가기</Button>
        </form>
      </Card.Content>
    </Card>
  )
}

function OwnerPanel({ state, seats, recs, onChanged }: { state: State | null; seats: RowSeats[]; recs: (number | null)[]; onChanged: () => Promise<void> }) {
  const confirm = useConfirm()
  const router = useRouter()
  const [busy, setBusy] = useState(false)

  async function call(body: object, ok: string) {
    setBusy(true)
    try {
      const res = await fetch('/api/admin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(j.error || '저장하지 못했어요.')
      toast.success(ok)
      await onChanged()
    } catch (e) {
      toast.danger(e instanceof Error ? e.message : '저장하지 못했어요.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <Card.Header>
        <Card.Title>리모콘소유자</Card.Title>
        <Card.Description>리모콘소유자에게만 보여요. 실제 에어컨을 바꾼 뒤 그 온도를 기록하면 모두의 화면에 표시돼요.</Card.Description>
      </Card.Header>
      <Card.Content className="flex flex-col gap-4">
        {state && ACS.map((ac, i) => (
          <AcControl
            key={ac.id}
            ac={ac}
            current={state.acs[i].setpoint}
            rec={recs[i]}
            busy={busy}
            onSave={(value) => call({ action: 'setpoint', ac: ac.id, value }, value === null ? `${ac.label} 표시를 지웠어요` : `${ac.label}을 ${fmtTemp(value)}로 기록했어요`)}
          />
        ))}
        {state && (
          <section className="flex flex-col gap-2 rounded-card border border-default bg-muted p-3">
            <p className="t-small font-semibold">자리 수 <span className="t-caption font-normal">· 줄마다 최대 {MAX_SEATS}자리씩</span></p>
            <div className="grid max-w-sm grid-cols-[2rem_1fr_1fr] gap-2">
              <span />
              {SIDES.map((sd) => <span key={sd.id} className="t-caption text-center">{sd.label}</span>)}
            </div>
            {seats.map((r, i) => (
              <div key={i} className="grid max-w-sm grid-cols-[2rem_1fr_1fr] items-center gap-2">
                <span className="t-small font-semibold">{i + 1}줄</span>
                {SIDES.map((sd) => {
                  const n = r[sd.id]
                  const set = (count: number) => call({ action: 'seats', row: i + 1, side: sd.id, count }, `${i + 1}줄 ${sd.label}을 ${count}자리로 바꿨어요`)
                  return (
                    <div key={sd.id} className="flex items-center justify-center gap-1.5">
                      <Button isIconOnly size="sm" variant="outline" className="choice" aria-label={`${i + 1}줄 ${sd.label} 자리 빼기`} isDisabled={busy || n <= 0} onPress={() => set(n - 1)}>
                        <Minus weight="bold" />
                      </Button>
                      <output className="t-small min-w-5 text-center font-bold">{n}</output>
                      <Button isIconOnly size="sm" variant="outline" className="choice" aria-label={`${i + 1}줄 ${sd.label} 자리 더하기`} isDisabled={busy || n >= MAX_SEATS} onPress={() => set(n + 1)}>
                        <Plus weight="bold" />
                      </Button>
                    </div>
                  )
                })}
              </div>
            ))}
          </section>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            data-color="danger"
            isDisabled={busy}
            onPress={async () => {
              const ok = await confirm({
                title: '의견을 새로 시작할까요?',
                description: '지금까지 보낸 의견이 집계에서 빠져요. 에어컨 온도를 바꾼 뒤 다시 의견을 모을 때 쓰세요.',
                confirmLabel: '새로 시작',
                variant: 'danger',
              })
              if (ok) await call({ action: 'reset' }, '새로 시작했어요')
            }}
          >
            <ArrowClockwise /> 새로 시작
          </Button>
          <Button
            variant="ghost"
            onPress={async () => {
              await fetch('/api/login', { method: 'DELETE' })
              router.refresh()
            }}
          >
            로그아웃
          </Button>
        </div>
      </Card.Content>
    </Card>
  )
}

function AcControl({ ac, current, rec, busy, onSave }: {
  ac: (typeof ACS)[number]
  current: number | null
  rec: number | null
  busy: boolean
  onSave: (value: number | null) => void
}) {
  const [sp, setSp] = useState<number>(current ?? WISH_DEFAULT)
  return (
    <section className="flex flex-col gap-2 rounded-card border border-default bg-muted p-3">
      <p className="t-small font-semibold">{ac.label} <span className="t-caption font-normal">· {ac.where}</span></p>
      <div className="flex flex-wrap items-center gap-3">
        <Button isIconOnly variant="outline" className="choice" aria-label={`${ac.label} 0.5도 내리기`} isDisabled={sp <= WISH_MIN} onPress={() => setSp((v) => Math.max(WISH_MIN, v - WISH_STEP))}>
          <Minus weight="bold" />
        </Button>
        <output className="min-w-24 text-center text-heading-03 font-bold">{fmtTemp(sp)}</output>
        <Button isIconOnly variant="outline" className="choice" aria-label={`${ac.label} 0.5도 올리기`} isDisabled={sp >= WISH_MAX} onPress={() => setSp((v) => Math.min(WISH_MAX, v + WISH_STEP))}>
          <Plus weight="bold" />
        </Button>
        <Button isDisabled={busy} onPress={() => onSave(sp)}>설정 온도 기록</Button>
        {rec !== null && rec !== sp && (
          <Button variant="secondary" isDisabled={busy} onPress={() => setSp(rec)}>추천값({fmtTemp(rec)}) 넣기</Button>
        )}
        {current !== null && (
          <Button variant="ghost" isDisabled={busy} onPress={() => onSave(null)}>표시 지우기</Button>
        )}
      </div>
    </section>
  )
}
