import { AppShell } from '@/components/AppShell'
import { TempBoard } from '@/components/TempBoard'
import { isAxhubConfigured, loginUrl } from '@/lib/axhub-server'
import { isInstructor } from '@/lib/room'

export const dynamic = 'force-dynamic'

// 강의실 온도 의견 — 누구나 로그인 없이 의견을 내고, 같은 집계를 봐요.
// 강사(앱 소유자)가 로그인하면 아래에 설정 온도 기록·새로 시작 영역이 열려요.
export default async function Home() {
  const instructor = await isInstructor()
  const loginHref = isAxhubConfigured() ? await loginUrl('/') : ''
  return (
    <AppShell>
      <TempBoard isInstructor={instructor} loginHref={loginHref} />
    </AppShell>
  )
}

/* ─────────────────────────────────────────────────────────────────────────────
 * 🤖 Claude Code / AI 에이전트 — 이 앱 만드는 법 (지우지 말 것)
 *
 * 【디자인】 axhub 콘솔과 같은 스택 — 자세한 규칙·예시는 AGENTS.md 「디자인」.
 *   - 컴포넌트는 @heroui/react (v3) 에서: Card · Button · TextField · Select · Checkbox · Modal · Table · Chip · toast.
 *     v2 문법(<Card><CardBody>, color="primary", onClick) 은 틀린다 — v3 는 Card.Header/Card.Content, onPress.
 *   - 콘솔 공용 조각(PageHeader · StatusDot · CodeBlock · useConfirm …)은 '@/components/ax' 에서.
 *   - 아이콘은 @phosphor-icons/react ('use client' 파일) / @phosphor-icons/react/ssr (서버 파일).
 *   - 색은 의미 클래스(bg-content, text-muted, border-default, text-danger), 글자는 t-* (t-small, t-caption).
 *
 * 【이 앱의 구조】
 *   - lib/temp.ts   구역(앞·중간·뒤 × 좌·우, 책상 5줄)·체감 5단계 정의, 추천 온도 계산 (서버·브라우저 공용)
 *   - lib/room.ts   DB 읽기 + 강사(소유자) 판별 (서버 전용)
 *   - app/api/state 집계용 의견 목록 (최근 30분, "새로 시작" 이후)
 *   - app/api/vote  기기당 의견 하나 저장/삭제
 *   - app/api/admin 설정 온도 기록 · 새로 시작 (소유자만)
 *   - components/TempBoard.tsx  화면 전체 (5초마다 새로 읽음)
 * ───────────────────────────────────────────────────────────────────────────── */
