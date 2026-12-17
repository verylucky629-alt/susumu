/**
 * 스스무의 구글 캘린더 양방향 동기화 스크립트예요.
 *
 * 1) 아래 CALENDAR_NAME에 적은 이름의 캘린더로 기록을 넣고, 같은 캘린더의 기록을 읽어 와요.
 *    그 이름의 캘린더가 없으면 기본 캘린더를 써요.
 *    이름 대신 캘린더 ID로 지정하려면 CALENDAR_ID에 넣어 주세요.
 * 2) 배포에서 새 배포를 누르고, 유형은 웹 앱, 실행은 나, 액세스는 모든 사용자로 배포해요.
 * 3) 나온 웹 앱 URL을 스스무 설정에 붙여 넣어요.
 *
 * 휴대폰 알림(ntfy)도 이 웹 앱을 거쳐 보내요. ntfy.sh는 2026년 12월 16일부터
 * 다른 웹사이트 페이지에서 곧바로 보내는 알림을 막아서(HTTP 403), 여기서 대신 보내 줘요.
 */

var CALENDAR_NAME = '로또: system';   // 이 이름의 캘린더를 써요. 비워 두면 기본 캘린더.
var CALENDAR_ID = '';                 // 이름 대신 ID로 지정하고 싶을 때 여기에.
var CALENDAR_TIMEZONE = 'Asia/Seoul';

/* ---------- 읽기: 지정한 날짜(없으면 오늘)의 일정을 JSON으로 돌려줘요 ---------- */
function doGet(e) {
  try {
    var p = (e && e.parameter) || {};

    if (p.action === 'ping') {
      var pingCal = resolveCalendar_(p.calendarId);
      return json({
        ok: true,
        service: 'susumu',
        calendar: pingCal ? pingCal.getName() : '',
        message: '스스무 캘린더 연결이 살아 있어요.'
      });
    }

    var date = normalizeDate_(p.date) || today_();
    var calendar = resolveCalendar_(p.calendarId);
    var items = eventsOn_(calendar, date);

    return json({
      ok: true,
      service: 'susumu',
      date: date,
      calendar: calendar.getName(),
      count: items.length,
      items: items,
      syncedAt: new Date().toISOString()
    });
  } catch (err) {
    return json({ ok: false, error: errorText_(err) });
  }
}

/* ---------- 쓰기: 스스무 기록을 캘린더 일정으로 넣어요 ---------- */
function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      throw new Error('전달된 내용이 없어요.');
    }
    var body = JSON.parse(e.postData.contents);

    // 휴대폰 알림(ntfy.sh) 중계. 브라우저 대신 이 서버 쪽에서 ntfy.sh로 보내요.
    if (body.action === 'ntfy') return json(ntfyPublish_(body));
    if (body.action === 'ntfyCancel') return json(ntfyCancel_(body));

    if (body.test) {
      var testCal = resolveCalendar_(body.calendarId);
      return json({
        ok: true,
        service: 'susumu',
        test: true,
        calendar: testCal.getName(),
        message: '연결 확인 완료'
      });
    }

    // 읽기도 POST로 받아 둬요. 브라우저에서 GET이 막히는 경우를 위한 길이에요.
    if (body.action === 'list' || body.fetch) {
      var readDate = normalizeDate_(body.date) || today_();
      var readCal = resolveCalendar_(body.calendarId);
      var readItems = eventsOn_(readCal, readDate);
      return json({
        ok: true,
        service: 'susumu',
        date: readDate,
        calendar: readCal.getName(),
        count: readItems.length,
        items: readItems
      });
    }

    var calendar = resolveCalendar_(body.calendarId);
    var start = new Date(body.start);
    var end = new Date(body.end);
    if (isNaN(start.getTime()) || isNaN(end.getTime()) || end <= start) {
      throw new Error('시간 형식이 올바르지 않아요.');
    }

    var tag = String(body.tag || '기록').slice(0, 20);
    var memo = String(body.memo || '').slice(0, 80);
    var minutes = body.minutes || Math.round((end - start) / 60000);
    var title = '[' + tag + '] ' + (memo || minutes + '분 기록');
    var description = [
      '스스무에서 보냈어요.',
      '태그: ' + tag,
      memo ? '메모: ' + memo : '',
      '길이: ' + minutes + '분'
    ].filter(String).join('\n');

    // 같은 기록이 이미 있으면 또 만들지 않아요. (전송 응답을 못 받고 다시 보낸 경우)
    var near = calendar.getEvents(
      new Date(start.getTime() - 60 * 1000),
      new Date(end.getTime() + 60 * 1000)
    );
    for (var i = 0; i < near.length; i++) {
      var ev = near[i];
      if (ev.getTitle() !== title) continue;
      if (Math.abs(ev.getStartTime().getTime() - start.getTime()) > 60 * 1000) continue;
      if (Math.abs(ev.getEndTime().getTime() - end.getTime()) > 60 * 1000) continue;
      return json({ ok: true, duplicate: true, eventId: ev.getId(), title: title });
    }

    var event = calendar.createEvent(title, start, end, { description: description });
    return json({ ok: true, eventId: event.getId(), title: title, calendar: calendar.getName() });
  } catch (err) {
    return json({ ok: false, error: errorText_(err) });
  }
}

/* ---------- 안쪽 도구들 ---------- */
function resolveCalendar_(idOrName) {
  var wanted = String(idOrName || '').trim();

  if (wanted) {
    if (wanted === 'primary') return CalendarApp.getDefaultCalendar();
    var byId = CalendarApp.getCalendarById(wanted);
    if (byId) return byId;
    var byName = findCalendarByName_(wanted);
    if (byName) return byName;
    throw new Error('캘린더를 찾지 못했어요: ' + wanted);
  }

  if (CALENDAR_ID) {
    var fixed = CalendarApp.getCalendarById(CALENDAR_ID);
    if (fixed) return fixed;
  }
  if (CALENDAR_NAME) {
    var named = findCalendarByName_(CALENDAR_NAME);
    if (named) return named;
  }
  return CalendarApp.getDefaultCalendar();
}

function findCalendarByName_(name) {
  var target = String(name || '').trim();
  if (!target) return null;
  var calendars = CalendarApp.getAllCalendars();
  for (var i = 0; i < calendars.length; i++) {
    if (String(calendars[i].getName()).trim() === target) return calendars[i];
  }
  return null;
}

function eventsOn_(calendar, date) {
  if (!calendar) throw new Error('캘린더를 찾지 못했어요.');
  var start = Utilities.parseDate(date + ' 00:00:00', CALENDAR_TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
  var end = new Date(start.getTime() + 24 * 60 * 60 * 1000 - 1000);
  var events = calendar.getEvents(start, end);
  var items = [];

  for (var i = 0; i < events.length; i++) {
    var ev = events[i];
    if (ev.isAllDayEvent && ev.isAllDayEvent()) continue;
    var s = ev.getStartTime();
    var en = ev.getEndTime();
    var title = String(ev.getTitle() || '');
    var parsed = parseTitle_(title, String(ev.getDescription() || ''));
    items.push({
      id: ev.getId(),
      title: title,
      tag: parsed.tag,
      note: parsed.note,
      start: s.toISOString(),
      end: en.toISOString(),
      minutes: Math.max(0, Math.round((en.getTime() - s.getTime()) / 60000))
    });
  }

  items.sort(function (a, b) {
    return a.start < b.start ? -1 : a.start > b.start ? 1 : 0;
  });
  return items;
}

function parseTitle_(title, description) {
  var tag = '';
  var note = title;

  var bracket = title.match(/^\s*\[([^\]]{1,20})\]\s*([\s\S]*)$/);
  if (bracket) {
    tag = bracket[1].trim();
    note = bracket[2];
  }
  if (!tag && description) {
    var tagLine = description.match(/태그\s*[:：]\s*([^\n]{1,20})/);
    if (tagLine) tag = tagLine[1].trim();
  }
  note = note.replace(/\s*\(\s*\d+\s*분\s*\)\s*$/, '').trim();
  if (!tag) tag = '일정';

  return { tag: tag, note: note };
}

function normalizeDate_(value) {
  var text = String(value || '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : '';
}

function today_() {
  return Utilities.formatDate(new Date(), CALENDAR_TIMEZONE, 'yyyy-MM-dd');
}

/* ---------- 휴대폰 알림(ntfy.sh) 중계 ---------- */
var NTFY_HOST = 'https://ntfy.sh';
/* 스스무가 만드는 토픽 이름(susumu-...)만 받아요. 이 웹 앱 주소를 아는 사람이 다른 토픽으로 보내는 걸 줄이기 위해서예요. */
var NTFY_TOPIC_PATTERN = /^susumu-[A-Za-z0-9_-]{1,57}$/;

function ntfyPublish_(body) {
  var topic = String(body.topic || '').trim();
  if (!NTFY_TOPIC_PATTERN.test(topic)) {
    return { ok: false, error: '토픽은 susumu- 로 시작하는 영문, 숫자, - _ 만 쓸 수 있어요.' };
  }

  var payload = {
    topic: topic,
    title: String(body.title || '').slice(0, 200),
    message: String(body.message || '').slice(0, 4000),
    tags: Array.isArray(body.tags) ? body.tags.slice(0, 5) : [],
    priority: 3
  };
  var seq = String(body.sequence_id || '').trim();
  if (/^[A-Za-z0-9_-]{1,64}$/.test(seq)) payload.sequence_id = seq;
  var delay = String(body.delay || '').trim();
  if (/^\d{1,12}$/.test(delay)) payload.delay = delay;
  if (body.click) payload.click = String(body.click).slice(0, 500);

  /* ntfy.sh 무료 한도는 접속 IP마다 하루 250건이라, 구글 서버가 나가는 IP에서는 429가 잦아요.
     구글은 요청마다 여러 IP로 나가서 다시 해 보면 통과할 때가 있어 몇 번 다시 시도해요. */
  var res = null, code = 0, text = '';
  for (var attempt = 0; attempt < 8; attempt++) {
    if (attempt > 0) Utilities.sleep(500);
    res = UrlFetchApp.fetch(NTFY_HOST + '/', {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    });
    code = res.getResponseCode();
    text = res.getContentText() || '';
    if (code !== 429) break;
  }
  if (code < 200 || code >= 300) {
    return { ok: false, status: code, error: 'ntfy ' + code, detail: text.slice(0, 200) };
  }
  var out = { ok: true, status: code };
  try {
    var data = JSON.parse(text);
    if (data && data.id) out.id = data.id;
  } catch (e) {}
  return out;
}

function ntfyCancel_(body) {
  var topic = String(body.topic || '').trim();
  var seq = String(body.sequence_id || '').trim();
  if (!NTFY_TOPIC_PATTERN.test(topic) || !/^[A-Za-z0-9_-]{1,64}$/.test(seq)) {
    return { ok: false, error: '취소할 예약이 없어요.' };
  }
  var res = null, code = 0;
  for (var attempt = 0; attempt < 8; attempt++) {
    if (attempt > 0) Utilities.sleep(500);
    res = UrlFetchApp.fetch(
      NTFY_HOST + '/' + encodeURIComponent(topic) + '/' + encodeURIComponent(seq) + '/delete',
      { method: 'get', muteHttpExceptions: true }
    );
    code = res.getResponseCode();
    if (code !== 429) break;
  }
  if (code < 200 || code >= 300) {
    return { ok: false, status: code, error: 'ntfy ' + code, detail: String(res.getContentText() || '').slice(0, 200) };
  }
  return { ok: true, status: code };
}

function errorText_(err) {
  return String(err && err.message ? err.message : err);
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
