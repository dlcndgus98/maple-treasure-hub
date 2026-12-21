# 메이플 트레져 트래커 (Maple Treasure Hub)

메이플스토리 **트레져 헌터 일일 출현 횟수·기록·자동 인식(OCR)** + **넥슨 Open API 캐릭터 연동** 웹사이트입니다.

## 주요 기능
- **넥슨 Open API 연동 + 데모 모드**: 닉네임 조회로 레벨·직업·서버·전투력·유니온·캐릭터 이미지 자동 로드 및 `Lv.230+` 다이아 상자 출현 조건 자동 판별
- **트레져 헌터 일일 카운터**: 기본 10회 / 썬데이 15회 토글, KST 자정(00:00) 자동 초기화 카운트다운, 사냥터 태그, 단축키(`G`/`D`/`Z`), 다캐릭별 개별 관리
- **브라우저 화면 자동 인식 (OCR)**: `getDisplayMedia` + `Tesseract.js` 한국어 OCR로 게임 메모리 접근 없이 채팅창 자동 감지 (드래그 영역 저장 + 중복 카운트 방지 쿨다운)
- **항상 위 미니 창 (Document PiP)**: 크롬/엣지에서 사냥 중 화면 구석에 미니 카운터 고정
- **출현 분석 & CSV 백업**: 평균 출현 간격, 누적 다이아 출현률, 일별 누적 그래프, 재획 타이머

## 1. 로컬에서 실행하기
```powershell
python dev_server.py
```
브라우저에서 `http://127.0.0.1:8765` 접속!

## 2. 0원으로 배포하기 (Cloudflare Pages 또는 Vercel)
1. 이 폴더를 GitHub 저장소에 올립니다.
2. **Cloudflare Pages** (https://pages.cloudflare.com) 또는 **Vercel** (https://vercel.com)에서 해당 저장소를 연결합니다. (빌드 명령어 비움, 출력 폴더 `/`)
3. 환경 변수(Environment Variables)에 `NEXON_API_KEY`를 추가하면 `functions/api/nexon.js`(Cloudflare) 또는 `api/nexon.js`(Vercel)가 API 키를 안전하게 숨긴 채 실시간으로 넥슨 API를 연동합니다.

## 3. 광고 수익화 (Google AdSense / 카카오 애드핏)
`index.html` 안의 `data-ad-slot="top-banner"`, `data-ad-slot="sidebar-rect"`, `data-ad-slot="bottom-banner"` 영역 안의 `.ad-placeholder`를 발급받은 애드센스 / 애드핏 광고 코드로 교체하면 됩니다.
