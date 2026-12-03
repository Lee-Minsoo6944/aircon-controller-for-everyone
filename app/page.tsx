import { AppShell } from '@/components/AppShell'
import { TempBoard } from '@/components/TempBoard'
import { isRemoteOwner } from '@/lib/auth'

export const dynamic = 'force-dynamic'

// 강의실 온도 의견 — 누구나 로그인 없이 의견을 내고, 같은 집계를 봐요.
// 리모콘소유자가 비밀번호를 입력하면 설정 온도 기록·새로 시작 영역이 열려요.
export default async function Home() {
  return (
    <AppShell>
      <TempBoard isOwner={await isRemoteOwner()} />
    </AppShell>
  )
}
