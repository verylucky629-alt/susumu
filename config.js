/* 스스무 v28 설정 파일
 * 여기 값 하나만 바꿔서 저장(push)하면 앱 전체에 반영돼요.
 * 비밀 키(클라이언트 시크릿)는 절대 여기에 넣지 마세요. 브라우저에 그대로 보이는 파일이에요.
 * Google 로그인은 OAuth 클라이언트 ID 하나만 있으면 되고, 시크릿은 필요 없어요.
 */
window.SUSUMU_CONFIG = {
  /* 앱 버전. 새 버전을 낼 때 버전.json의 version과 index.html·sw.js의 ?v= 값도 같이 올려요. */
  APP_VERSION: 'v28',

  /* Google Cloud Console > 사용자 인증 정보 > OAuth 클라이언트 ID(웹 애플리케이션)에서 복사한 값.
   * 예: '1234567890-abcdefg.apps.googleusercontent.com'
   * 비워 두면 설정 화면에 'Google 로그인 준비 중' 안내가 조용히 보여요. (오류 없음)
   * 준비 방법은 docs/SETUP-GOOGLE-OAUTH.md 를 봐요. */
  GOOGLE_CLIENT_ID: '230932275513-hgchd56lpipso43sg8nue60m9abdvtii.apps.googleusercontent.com',

  /* 로그인할 때 요청하는 권한.
   * calendar.app.created: 이 앱이 만든 캘린더만 만들고 고쳐요.
   * calendar.calendarlist.readonly: 내 캘린더 목록을 읽어 기록을 넣을 캘린더를 고를 수 있어요.
   * calendar.events: 고른 캘린더의 일정을 읽고 써요. */
  GOOGLE_SCOPES: [
    'openid',
    'email',
    'profile',
    'https://www.googleapis.com/auth/calendar.app.created',
    'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
    'https://www.googleapis.com/auth/calendar.events'
  ],

  /* 처음 로그인하면 내 Google 계정 안에 이 이름의 캘린더를 하나 만들어요. */
  GOOGLE_CALENDAR_NAME: '스스무 집중 기록'
};
