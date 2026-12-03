# AI Agents Guide

강의실 온도 의견 앱 (Next.js 16 · React 19 · Tailwind 4 · HeroUI v3 · PostgreSQL, Vercel 배포).

- 사용자는 코딩이 처음인 학습자예요. 쉬운 말로 설명하면서 한 단계씩 진행해요.
- 온도를 바꾸는 담당자는 "리모콘소유자"라고 불러요.
- 비밀번호·DB 주소는 코드에 적지 않고 환경변수로만 써요.
- `lib/temp.ts` 구역·체감·추천 계산 / `lib/room.ts` DB 읽기 / `lib/auth.ts` 리모콘소유자 확인 / `components/TempBoard.tsx` 화면

## 디자인  (에이전트 필수)

화면을 만들 때 아래 규칙을 지켜요.

| 층 | 패키지 (이미 설치됨) | 규칙 |
|---|---|---|
| 컴포넌트 | `@heroui/react` **v3** | 버튼·입력·선택·표·모달은 전부 여기서. 직접 `<button className=…>` 을 꾸미지 않아요 |
| 모양·토큰 | `@jocoding-ax-partners/design-system` | CSS 만. 위 컴포넌트를 콘솔처럼 칠하고 의미 토큰을 줘요. import 할 JS 없음 |
| 콘솔 조각 | `@jocoding-ax-partners/react` | 확인창(`useConfirm`)·`PageHeader`·`StatusDot`·`CodeBlock` 등. **`@/components/ax` 에서** 가져와요 |
| 아이콘 | `@phosphor-icons/react` | `'use client'` 파일은 `@phosphor-icons/react`, 서버 파일은 `@phosphor-icons/react/ssr` |
| 배치 | Tailwind 4 | `flex` `grid` `gap-4` `mt-2` 같은 배치에만 |

### ⚠️ HeroUI 는 v3 — v2 문법을 쓰지 마세요

인터넷·학습 데이터의 HeroUI/NextUI 예제는 대부분 v2 라 **틀려요.**

- ❌ `<HeroUIProvider>` · `import { Button } from "@heroui/button"` · `<Card><CardBody>` · `color="primary"` · `onClick` · `<Input label="이름" />`
- ✅ Provider 없음(이미 `components/Providers.tsx` 에 필요한 것만 있음) · `import { Button } from "@heroui/react"` · `<Card><Card.Header><Card.Title>` · `variant="primary"` · **`onPress`** · `<TextField><Label/><Input/></TextField>`
- 모르는 컴포넌트는 순서대로 확인해요: ① heroui MCP 서버(있으면) ② https://v3.heroui.com/docs/react/components/<이름> ③ `node_modules/@heroui/react/dist/components/<이름>/<이름>.d.ts` (설치된 버전 — 셋이 다르면 ③ 이 맞아요)
- design-system 이 더하는 것(`data-color` 등)은 `node_modules/@jocoding-ax-partners/design-system/llms.txt` 에 있어요. 화면 코드를 쓰기 전에 한 번 읽어요.

### 무엇을 쓰나

| 하고 싶은 것 | 쓸 것 |
|---|---|
| 버튼 | `Button` (`variant`: `primary` 기본 · `secondary` · `outline` · `ghost` · `danger` · `danger-soft`, `size`: `sm`/`md`/`lg`, 아이콘만이면 `isIconOnly` + `aria-label`) |
| 버튼 모양의 링크 | `<Link className={buttonVariants({ variant: 'outline' })} href="/x">` (`next/link` + `@heroui/react` 의 `buttonVariants`) |
| 글자 입력 | `TextField` + `Label` + `Input` (여러 줄은 `TextArea`) + `Description` + `FieldError` |
| 고르기 | `Select` (+ `ListBox`), 몇 개뿐이면 `RadioGroup` |
| 체크 · 켜고 끄기 | `Checkbox` · `Switch` |
| 날짜 | `DatePicker` (기간은 `DateRangePicker`) |
| 내용 묶기 | `Card` (`Card.Header` · `Card.Title` · `Card.Description` · `Card.Content` · `Card.Footer`) |
| 목록 표 | `Table` (`Table.ScrollContainer` > `Table.Content` > `Table.Header`/`Table.Body`) |
| 상태 표시 | 배경 있는 알약 `Chip` (`color`: `success`/`warning`/`danger`/`accent`), 점+글자 `StatusDot` (`@/components/ax`) |
| 탭 | `Tabs` |
| 대화상자 · 옆 서랍 | `Modal` · `Drawer` |
| "정말 삭제할까요?" | `useConfirm()` (`@/components/ax`) — `window.confirm` 금지 |
| 저장됐어요 알림 | `toast.success('저장했어요')` / `toast.danger(...)` (`@heroui/react`) — `alert()` 금지 |
| 빈 화면 | `EmptyState` |
| 로딩 | `Spinner` · `Skeleton` |
| 페이지 제목 줄 | `PageHeader` (`@/components/ax`) — `title` · `description` · `actions` |
| 코드·설정 예시 | `CodeBlock` (`@/components/ax`) |
| 아이콘 | `@phosphor-icons/react` (예: `Plus`, `Trash`, `PencilSimple`) — https://phosphoricons.com |

### 색·글자는 의미 토큰으로

- 색: `bg-surface`(회색 바탕) `bg-content`(흰 면) `bg-muted` · `text-default` `text-secondary` `text-muted` `text-subtle` · `border-default` · `text-primary` `bg-primary-soft` · `text-danger` `text-success` `text-warning`
- 글자: `t-page-title` `t-section-title` `t-card-title` `t-body` `t-small` `t-caption` (크기+굵기+색이 한 번에), 크기만은 `text-heading-01~05` `text-body-01~03` `text-caption-01~02`
- 모서리·높이: `rounded-card` `rounded-input` `h-button-md` …
- ❌ `#2d64fa` · `bg-[#eee]` · `text-[15px]` · `text-gray-500` · `bg-white` · `style={{ color: … }}` — 다크 모드에서 그 부분만 색이 안 따라가요.
- ❌ 부탁받지 않은 테두리·그림자·구분선을 더하지 않아요. 컴포넌트 기본 모양을 믿어요.
- ❌ 다른 UI 라이브러리(MUI · antd · Chakra · Mantine · shadcn/ui · Radix · lucide-react · react-icons · HeroUI v2 패키지)를 설치·import 하지 않아요.
- 예외가 꼭 필요하면 같은 줄에 `design-token-allow` 주석. `bash scripts/check-design.sh` 가 위반을 잡고, (`npm run check:design`)

### 서버 파일 vs 브라우저 파일

- `@heroui/react` — 어디서나 import 돼요. 단 `onPress` 처럼 **함수를 넘기는 곳은 `'use client'` 파일**이어야 해요.
- `@jocoding-ax-partners/react` — **`@/components/ax`** 로 가져와요. 그 패키지는 서버 파일에서 직접 쓰면 빌드가 깨져요 — 직접 import 해도 되는 곳은 `'use client'` 파일뿐이에요(`Shell.tsx`·`Providers.tsx` 처럼). 필요한 이름이 없으면 `components/ax.ts` 에 한 줄 더해요.
- 서버 파일 아이콘은 `@phosphor-icons/react/ssr` 에서 가져오고 `size={16} weight="fill"` 을 직접 넘겨요(서버는 `IconContext` 기본값을 못 읽어요).
- 데이터 읽기는 서버(`page.tsx`), 누르기·입력 같은 상호작용은 작은 `'use client'` 컴포넌트로 나눠요. 
