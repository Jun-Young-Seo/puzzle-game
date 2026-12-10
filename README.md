# 걸쇠 — 손끝으로 푸는 기계식 나무 퍼즐

스마트폰·태블릿 터치용 웹 3D 퍼즐 게임 PoC.
맞물린 나무 조각을 밀고, 빼고, 기울여서 푸는 "수수께끼형" 기계식 퍼즐.

**플레이:** https://jun-young-seo.github.io/puzzle-game/
(iPhone Safari → 공유 → "홈 화면에 추가"하면 전체화면으로 실행)

## 퍼즐

| # | 이름 | 내용 |
|---|---|---|
| 1 | 빗장 | 튜토리얼. 멈춤쇠를 뽑고 빗장을 뺀다 |
| 2 | 엇갈린 막대 | 6조각 버 퍼즐, 레벨 5 (자동 생성) |
| 3 | 비밀 상자 | 숨은 핀 + 중력 기믹. 소리가 단서 |
| 4 | 열 번의 망설임 | 6조각 버 퍼즐, 레벨 10 (도전 과제) |

## 조작

- 조각을 끌기: 그 조각을 밀기 (가장 잘 맞는 축으로 자동 고정)
- 빈 곳을 끌기: 퍼즐 돌리기 (손에 들고 돌리는 느낌, 중력은 항상 화면 아래)
- 두 손가락: 확대/축소, 비틀어 돌리기
- 빈 곳 두 번 탭: 방향 초기화

## 개발

```bash
npm install
npm run dev        # 같은 와이파이의 iPhone에서 http://<Mac IP>:5173 으로 접속
npm test           # 로직 테스트 (충돌, 풀이 가능 여부, 숨은 장치)
npm run build      # dist/ 생성
npm run gen:burr -- <시드> <반복수>   # 버 퍼즐 자동 탐색
npm run gen:icons  # 앱 아이콘 다시 그리기
```

`main` 브랜치에 push 하면 GitHub Actions가 테스트 → 빌드 → GitHub Pages 배포까지 한다.

## 구조

```
src/
  core/      퍼즐 로직 (Three.js 무관, 순수 TS) — 상태, 충돌, 중력, 자동 풀이기, 버 생성기
  puzzles/   퍼즐 정의 (코드로 쓴 데이터)
  render/    Three.js — 복셀→둥근 메시, 나뭇결 셰이더, 조명/카메라/렌더 루프
  input/     터치 제스처 해석
  audio/     Web Audio 효과음 합성
  game.ts    로직 ↔ 화면 ↔ 입력 연결
  main.ts    화면 전환, HUD
```

동작 원리는 [docs/CONCEPTS.md](docs/CONCEPTS.md) 에 정리.
