// GET /api/state?d=<기기id> — 지금 집계에 들어가는 의견 전체 + 설정 온도 + 내 의견.
import { readState } from '@/lib/room'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const d = new URL(req.url).searchParams.get('d')
  try {
    const state = await readState(d && /^[A-Za-z0-9-]{16,64}$/.test(d) ? d : null)
    return Response.json(state, { headers: { 'Cache-Control': 'no-store' } })
  } catch (e) {
    console.error('state failed', e)
    return Response.json({ error: '데이터를 읽지 못했어요.' }, { status: 500 })
  }
}
