# 스스무 Google 로그인 준비 (약 2분, 3단계)

스스무는 서버 없이 브라우저에서만 돌아가는 앱이라, Google 로그인도 **OAuth 클라이언트 ID 하나**만 있으면 켜져요.
클라이언트 시크릿은 쓰지 않아요. (config.js는 누구나 볼 수 있는 파일이니 시크릿은 절대 넣지 마세요.)

준비가 끝나면 `config.js`의 `GOOGLE_CLIENT_ID`에 값을 넣고 저장(push)하면, 스스무 설정 화면의 Google 로그인 카드가 바로 살아나요.

---

## 1단계: Google Cloud 프로젝트와 OAuth 동의 화면

1. <https://console.cloud.google.com/> 에 접속해 새 프로젝트를 만들어요. (예: `susumu-app`)
2. 왼쪽 메뉴 **API 및 서비스 → 라이브러리**에서 **Google Calendar API**를 검색해 **사용**을 눌러요.
3. **API 및 서비스 → OAuth 동의 화면**에서:
   - User Type: **External(외부)** → 만들기
   - 앱 이름: `스스무`, 사용자 지원 이메일: 내 Gmail, 개발자 연락처: 내 Gmail
   - **범위(Scopes)**에 아래 6개를 추가해요.
     - `openid`
     - `email`
     - `profile`
     - `https://www.googleapis.com/auth/calendar.app.created`
     - `https://www.googleapis.com/auth/calendar.calendarlist.readonly`
     - `https://www.googleapis.com/auth/calendar.events`
   - **테스트 사용자(Test users)**에 로그인할 Gmail 주소들을 넣어요. (앱을 공개 검토받기 전에는 여기 없는 계정은 로그인할 수 없어요.)
   - 처음에는 게시 상태가 **Testing(테스트)**이면 돼요. 나중에 아무나 로그인하게 하려면 **프로덕션으로 게시**해요. (민감한 권한은 Google 검토가 필요할 수 있어요.)

## 2단계: OAuth 클라이언트 ID 만들기

1. **API 및 서비스 → 사용자 인증 정보 → 사용자 인증 정보 만들기 → OAuth 클라이언트 ID**를 눌러요.
2. 애플리케이션 유형: **웹 애플리케이션**.
3. **승인된 JavaScript 출처(Authorized JavaScript origins)** 에 아래를 넣어요. (경로 없이 주소만 넣어요.)
   - `https://verylucky629-alt.github.io`  ← 실제 배포 주소의 도메인
   - `http://localhost:8765`  ← (선택) 내 컴퓨터에서 테스트할 때
   - 다른 곳에 포크해서 배포했다면 그 도메인도 함께 넣어요.
4. **승인된 리디렉션 URI** 는 비워 둬도 돼요. (스스무는 팝업 방식 토큰 로그인이라 리디렉션이 필요 없어요.)
5. 만들기를 누르면 나오는 **클라이언트 ID**(`...apps.googleusercontent.com`)를 복사해요.

## 3단계: config.js에 붙여 넣고 저장

`susumu` 저장소의 `config.js`를 열어 아래처럼 클라이언트 ID를 넣어요.

```js
window.SUSUMU_CONFIG = {
  APP_VERSION: 'v32',
  GOOGLE_CLIENT_ID: '1234567890-abcdefg.apps.googleusercontent.com',
  ...
};
```

커밋하고 `main`(과 `gh-pages` 브랜치)에 push하면 끝이에요.
스스무를 새로고침하고 **설정 → Google 로그인 → Google로 로그인**을 누르면:

1. Google 계정 선택과 권한 동의 창이 한 번 떠요.
2. 내 Google 계정 안에 **`스스무 집중 기록`** 캘린더가 자동으로 만들어져요. (이미 있으면 그 캘린더를 다시 써요.)
3. 그 캘린더에 오늘 기록이 양방향으로 오가요. 저장한 기록은 일정 제목 `[태그] 메모`로 들어가고, 0분 팝업 알림이 함께 붙어요.
4. 설정에서 내 다른 캘린더를 고를 수도 있어요.

---

## 잘 안 될 때

| 증상 | 확인할 것 |
| --- | --- |
| `redirect_uri_mismatch` / `origin_mismatch` | 승인된 JavaScript 출처에 지금 열고 있는 주소의 도메인이 정확히 들어갔는지 확인해요. `https://도메인`만, 끝에 `/` 없이. |
| `access_blocked` / `403` | OAuth 동의 화면의 테스트 사용자에 로그인할 Gmail이 들어갔는지 확인해요. Testing 상태면 테스트 사용자만 로그인돼요. |
| 설정에 `Google 로그인은 아직 준비 중이에요`만 보여요 | `config.js`의 `GOOGLE_CLIENT_ID`가 비어 있거나 아직 배포에 반영되지 않았어요. 저장 후 브라우저를 새로고침해요. |
| 로그인 뒤 `로그인이 만료됐어요` | 액세스 토큰은 약 1시간이면 만료돼요. 설정의 **다시 로그인**을 누르면 돼요. |
| 캘린더에 일정이 안 보여요 | 설정에서 고른 캘린더가 내 계정 안의 `스스무 집중 기록`인지, 인터넷이 연결돼 있는지 확인해요. |
| 다른 사람도 로그인하게 하려면 | 동의 화면을 **프로덕션으로 게시**하고, Google 검증이 필요하면 검토를 요청해요. 테스트 단계에서는 테스트 사용자만 로그인할 수 있어요. |

## 왜 이 권한인가요

- `calendar.app.created`: 이 앱이 새로 만든 캘린더만 만들고 고칠 수 있어요.
- `calendar.calendarlist.readonly`: 내 캘린더 목록을 읽어서 기록을 넣을 캘린더를 고를 수 있어요.
- `calendar.events`: 고른 캘린더의 일정을 읽고 써요.
- `openid`, `email`, `profile`: 어느 Google 계정으로 로그인했는지 보여 주려고 써요.

스스무는 이 권한으로 **내가 고른 캘린더**만 읽고 써요. 앱을 만든 사람의 캘린더나 다른 사용자의 캘린더에는 접근하지 않아요.
