// 표준 PostgreSQL 접근 (서버 전용). 이 앱의 데이터는 전부 여기로 read/write 해요.
//
// 연결 문자열은 환경변수에서 와요 (로컬: .env.local, 배포: Vercel 에 연결한 Neon DB 가 넣어 줘요).
//   - DATABASE_URL           런타임 쿼리용 (풀러 경유). prepared statement 미지원 풀러가 있어 prepare:false.
//   - DATABASE_URL_UNPOOLED  테이블 생성용 직결 연결. 없으면 DATABASE_URL 을 써요.
//
// 클라이언트 컴포넌트에서 import 금지 — 서버(Server Component / Route Handler / Server Action)에서만.
import postgres from 'postgres'

const RUNTIME_URL = process.env.DATABASE_URL ?? ''
const DIRECT_URL = process.env.DATABASE_URL_UNPOOLED || RUNTIME_URL

// DATABASE_URL 이 채워졌는지. 로컬에서 아직 Postgres 를 안 띄웠거나,
// 배포본에 DB 를 연결하지 않았으면 false.
export function isDbConfigured(): boolean {
  return Boolean(RUNTIME_URL)
}

// 런타임 쿼리 클라이언트 (지연 싱글톤 — 모듈 로드 시 연결하지 않음).
//
//   const rows = await db()`SELECT * FROM todos WHERE user_key = ${userKey}`
//
// 값은 tagged-template 으로 넘기면 자동으로 안전하게 바인딩돼요 (SQL 인젝션 방지).
//
// dev(`next dev`)의 핫리로드는 이 모듈을 다시 평가해요 — 모듈 레벨 변수만 쓰면 리로드마다
// 새 커넥션 풀이 생기고 이전 풀은 안 닫혀 로컬 Postgres 커넥션이 누적돼요(too many connections).
// 그래서 dev 에서만 globalThis 에 풀을 캐시해 핫리로드를 견뎌요. 프로덕션은 기존 경로 그대로.
const _global = globalThis as typeof globalThis & { __appSql?: ReturnType<typeof postgres> }
let _sql: ReturnType<typeof postgres> | null = null
export function db(): ReturnType<typeof postgres> {
  if (!RUNTIME_URL) {
    throw new Error(
      'DATABASE_URL 이 없어요. 로컬은 .env.local, 배포는 Vercel 의 환경변수를 확인해 주세요.',
    )
  }
  // prepare:false — 일부 연결 풀러(transaction pooling)는 prepared statement 를 지원하지 않아요.
  if (process.env.NODE_ENV !== 'production') {
    _global.__appSql ??= postgres(RUNTIME_URL, { prepare: false })
    return _global.__appSql
  }
  _sql ??= postgres(RUNTIME_URL, { prepare: false })
  return _sql
}

// 멱등 스키마 초기화. 프로세스당 한 번만 실행돼요. 데이터 read/write 전에 한 번 await 하세요.
// 테이블을 추가/변경하려면 아래 CREATE TABLE IF NOT EXISTS 블록을 늘리면 돼요 (평범한 SQL).
//
// 이 promise 는 일부러 globalThis 에 캐시하지 않아요 — dev 핫리로드 때 재실행돼야
// 여기 추가한 테이블이 서버 재시작 없이 반영돼요 (커넥션은 finally 로 닫혀 누수 없음).
let _schema: Promise<void> | null = null
export function ensureSchema(): Promise<void> {
  _schema ??= (async () => {
    // 마이그레이션은 직결 세션(DIRECT_URL)으로 — advisory lock 등 세션 기능이 필요할 수 있어요.
    const migrate = postgres(DIRECT_URL, { max: 1 })
    try {
      // 의견: 기기(브라우저)마다 한 줄. 다시 보내면 덮어써요 → 한 사람 = 최신 의견 하나.
      await migrate`
        CREATE TABLE IF NOT EXISTS temp_votes (
          device_id  text         PRIMARY KEY,
          zone       text         NOT NULL,
          feel       smallint     NOT NULL,
          wish       numeric(3,1) NOT NULL,
          updated_at timestamptz  NOT NULL DEFAULT now()
        )
      `
      await migrate`CREATE INDEX IF NOT EXISTS temp_votes_updated_idx ON temp_votes (updated_at)`
      // 6구역(앞·중간·뒤 × 좌·우) 전환: 책상 줄·좌우를 함께 저장해요.
      await migrate`ALTER TABLE temp_votes ADD COLUMN IF NOT EXISTS seat_row smallint`
      await migrate`ALTER TABLE temp_votes ADD COLUMN IF NOT EXISTS seat_side text`
      // 자리 번호(왼쪽·오른쪽 안에서 1번부터).
      await migrate`ALTER TABLE temp_votes ADD COLUMN IF NOT EXISTS seat_num smallint`
      // 옛 2×3 구역 의견(줄 정보 없음)은 새 구역과 맞지 않아 지워요. 새 의견은 항상 줄이 있어 영향 없어요.
      await migrate`DELETE FROM temp_votes WHERE seat_row IS NULL`
      // 강의실 상태: 한 줄(id=1). 현재 에어컨 설정 온도와 "새로 시작" 시각.
      await migrate`
        CREATE TABLE IF NOT EXISTS room_state (
          id          smallint     PRIMARY KEY DEFAULT 1,
          setpoint    numeric(3,1),
          setpoint_at timestamptz,
          reset_at    timestamptz  NOT NULL DEFAULT 'epoch'
        )
      `
      // 에어컨 2대: 기존 setpoint 는 1번, setpoint2 는 2번 에어컨이에요.
      await migrate`ALTER TABLE room_state ADD COLUMN IF NOT EXISTS setpoint2 numeric(3,1)`
      await migrate`ALTER TABLE room_state ADD COLUMN IF NOT EXISTS setpoint2_at timestamptz`
      // 줄마다 자리 수 (JSON 글자). 비어 있으면 기본값(왼쪽 4, 오른쪽 3).
      await migrate`ALTER TABLE room_state ADD COLUMN IF NOT EXISTS seats text`
      // 에어컨별 운전 방식: 'cool'(냉방) | 'heat'(난방) | NULL(기록 없음).
      await migrate`ALTER TABLE room_state ADD COLUMN IF NOT EXISTS mode text`
      await migrate`ALTER TABLE room_state ADD COLUMN IF NOT EXISTS mode2 text`
      await migrate`INSERT INTO room_state (id) VALUES (1) ON CONFLICT (id) DO NOTHING`
    } finally {
      await migrate.end()
    }
  })()
  return _schema
}
