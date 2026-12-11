/**
 * 스스무 기록을 구글 캘린더에 넣는 스크립트예요.
 *
 * 1) 아래 CALENDAR_ID를 그대로 두면 기본 캘린더로 들어가요.
 *    다른 캘린더에 넣고 싶으면 구글 캘린더 설정에서 그 캘린더의 ID를 복사해 넣어 주세요.
 * 2) 배포에서 새 배포를 누르고, 유형은 웹 앱, 실행은 나, 액세스는 모든 사용자로 배포해요.
 * 3) 나온 웹 앱 URL을 타이머 설정에 붙여 넣어요.
 */
var CALENDAR_ID = 'primary';

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      throw new Error('전달된 내용이 없어요.');
    }
    var body = JSON.parse(e.postData.contents);

    if (body.test) {
      return json({ ok: true, test: true, message: '연결 확인 완료' });
    }

    var calendarId = body.calendarId || CALENDAR_ID;
    var calendar = calendarId && calendarId !== 'primary'
      ? CalendarApp.getCalendarById(calendarId)
      : CalendarApp.getDefaultCalendar();
    if (!calendar) {
      throw new Error('캘린더를 찾지 못했어요. 캘린더 ID를 확인해 주세요.');
    }

    var start = new Date(body.start);
    var end = new Date(body.end);
    if (isNaN(start.getTime()) || isNaN(end.getTime()) || end <= start) {
      throw new Error('시간 형식이 올바르지 않아요.');
    }

    var tag = body.tag || '기록';
    var memo = (body.memo || '').toString().slice(0, 80);
    var title = '[' + tag + '] ' + (memo || (body.minutes || '') + '분 기록');
    var description = [
      '스스무에서 보냈어요.',
      '태그: ' + tag,
      memo ? '메모: ' + memo : '',
      '길이: ' + (body.minutes || Math.round((end - start) / 60000)) + '분'
    ].filter(String).join('\n');

    var event = calendar.createEvent(title, start, end, { description: description });

    return json({ ok: true, eventId: event.getId(), title: title });
  } catch (err) {
    return json({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function doGet() {
  return json({ ok: true, message: '스스무 캘린더 연결이 살아 있어요.' });
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
