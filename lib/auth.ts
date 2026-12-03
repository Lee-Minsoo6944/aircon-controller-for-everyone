// 서버 전용 — 리모콘소유자 확인. 비밀번호는 코드가 아니라 환경변수 REMOTE_OWNER_PASSWORD 에 둬요.
// 로그인에 성공하면 비밀번호 대신 비밀번호로 만든 서명값을 httpOnly 쿠키에 담아요.
import { createHmac, timingSafeEqual } from 'node:crypto'
import { cookies } from 'next/headers'

export const OWNER_COOKIE = 'remote-owner'

const password = () => process.env.REMOTE_OWNER_PASSWORD ?? ''
const sign = (key: string) => createHmac('sha256', key).update('remote-owner').digest('hex')

function same(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

/** 비밀번호가 맞으면 쿠키에 담을 값, 틀리거나 환경변수가 없으면 null. */
export function ownerToken(input: string): string | null {
  const pw = password()
  return pw && same(input, pw) ? sign(pw) : null
}

export async function isRemoteOwner(): Promise<boolean> {
  const pw = password()
  if (!pw) return false
  return same((await cookies()).get(OWNER_COOKIE)?.value ?? '', sign(pw))
}
