import type { ReactNode } from 'react'
import { Shell } from './Shell'

/** 앱 전체 뼈대 — 상단바 + 사이드바 + 본문. 화면 내용은 <AppShell> 안에 넣어요. */
export function AppShell({ children }: { children: ReactNode }) {
  return <Shell appName="강의실 온도">{children}</Shell>
}
