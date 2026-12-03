/** 천장형(4방향) 에어컨을 아래에서 올려다본 모양. 색은 글자색을 따라가요. */
export function AcShape({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" className="shrink-0" aria-hidden>
      {/* 겉 패널 */}
      <rect x="2" y="2" width="44" height="44" rx="7" />
      {/* 바람이 나오는 네 방향 날개 */}
      <path d="M15 9h18M15 39h18M9 15v18M39 15v18" strokeWidth="4" />
      {/* 가운데 흡입 그릴 */}
      <rect x="15" y="15" width="18" height="18" rx="2" />
      <path d="M19 21h10M19 24h10M19 27h10" strokeWidth="1.5" />
    </svg>
  )
}
