# 5번 밀고 당기는 자석 도시 — 좌측 상단 홈·되돌아가기·지도 버튼 (2026-12-11)

지침: `_shared/NAV-BUTTONS-20261211.md` §2 5번 줄.

- 바꾼 것: 집 아이콘은 어느 화면에서나 시작 화면으로(「시작 화면으로 가요」), 지도 아이콘(`icon('map')`, 「지도로 가요」)을 되돌아가기 뒤에 새로 넣음. 지도 화면에는 홈·되돌아가기만, 시작 화면에는 없음, 활동·핵심·엔딩·인증서에는 홈·되돌아가기·지도(`src/quest-ui.ts`, `src/main.ts`). 지도 버튼은 기존 `city` 동작(`flush` 후 `go('city')`)을 그대로 씀.
- 활동 화면의 미션 안내판이 1243px 아래 폭에서 새 지도 버튼 밑으로 들어가서, 안내판 왼쪽 끝만 버튼 뒤(`--nav-clear`)에서 시작하게 함. 오른쪽 끝과 오른쪽 도구 주머니 자리는 그대로(`src/polish.css`, `src/fit-activity.css`). 전후를 같이 잰 7개 크기(1280×720·1024×768·844×390·906×755·873×580·1280×800·1920×1080)의 활동 화면 전부에서 안내판 높이는 그대로이고 HUD와 겹침은 0.
- 검증: `tsc --noEmit`, vitest 21파일 331개 통과, `vite build` 통과. 음소거 헤드리스 크롬으로 1280×720·1024×768·844×390에서 지도·활동·인증서의 버튼 순서·이동 확인, `playful-regression` 21개 통과. `inquiry-evidence-regression`은 바꾸기 전 코드에서도 같은 곳에서 실패하는 예전 시험(`data-action="enter"` 없음 등)이라 이번 변경과 무관.
- 커밋 `38626c7`·`b0bcfea`, 배포 `USE_WT=1 deploy.sh 05nav 5magnet pages magnet-city` → `https://a16a8c5d.magnet-city.pages.dev`(sw 빌드 `eb2b44f6f19e`). `verify-release.mjs` 419/419 같음, 운영 https://magnet-city.pages.dev 에서 활동 화면 세 버튼과 지도·홈 이동 확인.
