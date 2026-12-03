import type { ReactNode } from 'react'
import Link from 'next/link'
import { Thermometer } from '@phosphor-icons/react/ssr'

/** 화면 뼈대 — 상단바 + 전체 너비 본문. 화면이 하나라 옆 메뉴는 두지 않아요. */
export function Shell({ appName, children }: { appName: string; children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-10 border-b border-default bg-content">
        <Link href="/" className="flex h-14 w-fit items-center gap-2.5 px-4 text-default lg:px-6">
          <span className="grid size-7 place-items-center rounded-lg bg-primary text-on-primary">
            <Thermometer size={16} weight="fill" />
          </span>
          <span className="text-body-03 font-semibold">{appName}</span>
        </Link>
      </header>
      <main className="w-full flex-1 p-4 lg:p-6">{children}</main>
    </div>
  )
}
