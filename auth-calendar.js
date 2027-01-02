/* 스스무 v27: Google 로그인(Google Identity Services)과 Google Calendar 양방향 동기화
 *
 * - 정적 파일만으로 돌아가요. 서버도, 클라이언트 시크릿도 필요 없어요.
 * - 로그인하면 각자의 Google 계정 안에 '스스무 집중 기록' 캘린더를 하나 만들어 그 캘린더에만 기록을 넣어요.
 *   앱을 만든 사람의 캘린더나 다른 사용자의 캘린더는 건드리지 않아요.
 * - config.js의 GOOGLE_CLIENT_ID가 비어 있으면 아무것도 하지 않고 '준비 중' 상태만 돌려줘요. (오류 없음)
 * - 오프라인이거나 스크립트를 못 불러와도 모든 함수가 Promise로 실패를 돌려줄 뿐 던지지 않아요.
 */
(function () {
  'use strict';

  var CFG = window.SUSUMU_CONFIG || {};
  var CLIENT_ID = String(CFG.GOOGLE_CLIENT_ID || '').trim();
  var CAL_NAME = String(CFG.GOOGLE_CALENDAR_NAME || '스스무 집중 기록').trim() || '스스무 집중 기록';
  var SCOPES = (CFG.GOOGLE_SCOPES && CFG.GOOGLE_SCOPES.length) ? CFG.GOOGLE_SCOPES.slice() : [
    'openid', 'email', 'profile',
    'https://www.googleapis.com/auth/calendar.app.created',
    'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
    'https://www.googleapis.com/auth/calendar.events'
  ];

  var K_GOOGLE = 'susumu.google.v1';          /* localStorage: 계정별 캘린더 기억 */
  var K_TOKEN = 'susumu.google.token.v1';     /* sessionStorage: 이 탭 세션의 액세스 토큰 */
  var API_BASE = 'https://www.googleapis.com/calendar/v3';
  var USERINFO = 'https://www.googleapis.com/oauth2/v3/userinfo';
  var GIS_SRC = 'https://accounts.google.com/gsi/client';

  var token = '';
  var expiresAt = 0;

  /* ---------- 저장 ---------- */
  function loadState() {
    try {
      var raw = localStorage.getItem(K_GOOGLE);
      var s = raw ? JSON.parse(raw) : null;
      if (!s || typeof s !== 'object') s = {};
      if (!s.accounts || typeof s.accounts !== 'object') s.accounts = {};
      return s;
    } catch (e) { return { accounts: {} }; }
  }
  function saveState() {
    try { localStorage.setItem(K_GOOGLE, JSON.stringify(state)); } catch (e) {}
  }
  function loadToken() {
    try {
      var raw = sessionStorage.getItem(K_TOKEN);
      var t = raw ? JSON.parse(raw) : null;
      if (t && t.token && Number(t.expiresAt) > Date.now() + 10000) {
        token = String(t.token);
        expiresAt = Number(t.expiresAt);
      }
    } catch (e) {}
  }
  function saveToken() {
    try { sessionStorage.setItem(K_TOKEN, JSON.stringify({ token: token, expiresAt: expiresAt })); } catch (e) {}
  }
  function clearToken() {
    token = '';
    expiresAt = 0;
    try { sessionStorage.removeItem(K_TOKEN); } catch (e) {}
  }

  var state = loadState();
  loadToken();

  function accountKey() { return state.email || 'me'; }

  /* ---------- 상태 ---------- */
  function isConfigured() {
    return !!CLIENT_ID && !/^YOUR_|^<|여기에/.test(CLIENT_ID);
  }
  function tokenValid() { return !!token && Date.now() < expiresAt - 15000; }
  function isLinked() { return isConfigured() && !!state.calendarId; }
  function isConnected() { return isLinked() && tokenValid(); }
  function status() {
    return {
      configured: isConfigured(),
      linked: isLinked(),
      connected: isConnected(),
      tokenValid: tokenValid(),
      email: state.email || '',
      calendarId: state.calendarId || '',
      calendarName: state.calendarName || '',
      defaultCalendarName: CAL_NAME
    };
  }
  function calendarName() { return state.calendarName || ''; }
  function calendarId() { return state.calendarId || ''; }

  /* ---------- Google Identity Services ---------- */
  var gisLoading = null;
  function loadGis() {
    if (window.google && window.google.accounts && window.google.accounts.oauth2) return Promise.resolve();
    if (gisLoading) return gisLoading;
    gisLoading = new Promise(function (resolve, reject) {
      try {
        var s = document.createElement('script');
        s.src = GIS_SRC;
        s.async = true;
        s.defer = true;
        var done = false;
        var timer = setTimeout(function () {
          if (done) return;
          done = true;
          gisLoading = null;
          reject(new Error('gis-timeout'));
        }, 9000);
        s.onload = function () {
          if (done) return;
          done = true;
          clearTimeout(timer);
          if (window.google && window.google.accounts && window.google.accounts.oauth2) resolve();
          else { gisLoading = null; reject(new Error('gis-unavailable')); }
        };
        s.onerror = function () {
          if (done) return;
          done = true;
          clearTimeout(timer);
          gisLoading = null;
          reject(new Error('gis-load-failed'));
        };
        document.head.appendChild(s);
      } catch (e) {
        gisLoading = null;
        reject(e);
      }
    });
    return gisLoading;
  }

  function requestToken(prompt) {
    return loadGis().then(function () {
      return new Promise(function (resolve, reject) {
        var client;
        try {
          client = window.google.accounts.oauth2.initTokenClient({
            client_id: CLIENT_ID,
            scope: SCOPES.join(' '),
            callback: function (resp) {
              if (!resp) { reject(new Error('no-response')); return; }
              if (resp.error) { reject(new Error(String(resp.error))); return; }
              if (!resp.access_token) { reject(new Error('no-token')); return; }
              token = String(resp.access_token);
              expiresAt = Date.now() + Math.max(60, Number(resp.expires_in) || 3600) * 1000;
              saveToken();
              resolve(resp);
            },
            error_callback: function (err) {
              reject(new Error(String((err && (err.type || err.message)) || 'popup')));
            }
          });
          client.requestAccessToken({ prompt: prompt == null ? '' : prompt });
        } catch (e) { reject(e); }
      });
    });
  }

  /* ---------- REST 호출 ---------- */
  function api(method, path, params, body) {
    if (!tokenValid()) {
      clearToken();
      return Promise.resolve({ ok: false, status: 401, error: 'auth' });
    }
    var url = /^https:\/\//i.test(path) ? path : (API_BASE + path);
    if (params) {
      var q = [];
      Object.keys(params).forEach(function (k) {
        var v = params[k];
        if (v !== undefined && v !== null && v !== '') q.push(encodeURIComponent(k) + '=' + encodeURIComponent(v));
      });
      if (q.length) url += (url.indexOf('?') >= 0 ? '&' : '?') + q.join('&');
    }
    var init = { method: method, headers: { Authorization: 'Bearer ' + token } };
    if (body !== undefined && body !== null) {
      init.headers['Content-Type'] = 'application/json; charset=utf-8';
      init.body = JSON.stringify(body);
    }
    return fetch(url, init).then(function (res) {
      return res.text().then(function (txt) {
        var data = null;
        try { data = txt ? JSON.parse(txt) : null; } catch (e) {}
        if (res.status === 401) clearToken();
        if (!res.ok) {
          var msg = '';
          if (data && data.error) msg = String(data.error.message || data.error.status || data.error);
          return { ok: false, status: res.status, error: res.status === 401 ? 'auth' : (msg || ('http-' + res.status)) };
        }
        return { ok: true, status: res.status, data: data || {} };
      });
    }).catch(function (err) {
      return { ok: false, status: 0, error: 'network', detail: String((err && err.message) || err || '') };
    });
  }

  /* ---------- 계정과 캘린더 ---------- */
  function switchAccount(email) {
    var prevKey = accountKey();
    if (state.calendarId) {
      state.accounts[prevKey] = { calendarId: state.calendarId, calendarName: state.calendarName || '' };
    }
    if (email) state.email = email;
    var key = accountKey();
    var rec = state.accounts[key];
    if (rec && rec.calendarId) {
      state.calendarId = rec.calendarId;
      state.calendarName = rec.calendarName || '';
    } else {
      state.calendarId = '';
      state.calendarName = '';
    }
    saveState();
  }

  function listCalendars() {
    return api('GET', '/users/me/calendarList', { minAccessRole: 'writer', maxResults: 250 }).then(function (r) {
      if (!r.ok) return { ok: false, error: r.error || 'failed' };
      var items = (r.data.items || []).map(function (it) {
        return {
          id: it.id,
          summary: it.summaryOverride || it.summary || it.id,
          primary: !!it.primary,
          accessRole: it.accessRole || ''
        };
      }).filter(function (c) {
        return !c.accessRole || c.accessRole === 'owner' || c.accessRole === 'writer';
      });
      return { ok: true, items: items };
    });
  }

  function createCalendar(name) {
    if (!isConfigured()) return Promise.reject(new Error('not-configured'));
    if (!tokenValid()) return Promise.reject(new Error('auth'));
    var wanted = String(name || CAL_NAME).trim() || CAL_NAME;
    var tz = '';
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) {}
    var body = { summary: wanted };
    if (tz) body.timeZone = tz;
    return api('POST', '/calendars', null, body).then(function (r) {
      if (!r.ok) throw new Error(r.error || 'create-failed');
      var id = r.data.id || '';
      var nm = r.data.summary || wanted;
      if (id) {
        state.calendarId = id;
        state.calendarName = nm;
        state.accounts[accountKey()] = { calendarId: id, calendarName: nm };
        saveState();
      }
      return { id: id, name: nm };
    });
  }

  /* 내 계정에서 '스스무 집중 기록' 캘린더를 찾고, 없으면 하나 만들어요. */
  function ensureCalendar(name) {
    if (!isConfigured()) return Promise.reject(new Error('not-configured'));
    if (!tokenValid()) return Promise.reject(new Error('auth'));
    if (!name && state.calendarId) {
      return Promise.resolve({ id: state.calendarId, name: state.calendarName || CAL_NAME });
    }
    var wanted = String(name || CAL_NAME).trim() || CAL_NAME;
    return listCalendars().then(function (res) {
      if (res && res.ok && res.items) {
        for (var i = 0; i < res.items.length; i++) {
          if (String(res.items[i].summary || '').trim() === wanted) {
            return { id: res.items[i].id, name: res.items[i].summary };
          }
        }
      }
      return createCalendar(wanted);
    }).then(function (cal) {
      if (!cal || !cal.id) throw new Error('calendar-missing');
      state.calendarId = cal.id;
      state.calendarName = cal.name || wanted;
      state.accounts[accountKey()] = { calendarId: cal.id, calendarName: state.calendarName };
      saveState();
      return cal;
    });
  }

  function selectCalendar(id, name) {
    if (!id) return status();
    state.calendarId = String(id);
    state.calendarName = String(name || '');
    state.accounts[accountKey()] = { calendarId: state.calendarId, calendarName: state.calendarName };
    saveState();
    return status();
  }

  /* ---------- 로그인 / 로그아웃 ---------- */
  function signIn() {
    if (!isConfigured()) return Promise.reject(new Error('not-configured'));
    /* 이미 한 번 로그인한 적이 있으면 팝업 없이 조용히 토큰을 다시 받아 봐요. (prompt: '') */
    var prompt = state.email ? '' : 'select_account';
    return requestToken(prompt).then(function () {
      return api('GET', USERINFO, null, undefined);
    }).then(function (r) {
      var email = (r && r.ok && r.data && r.data.email) ? String(r.data.email) : '';
      switchAccount(email);
      return ensureCalendar();
    }).then(function () {
      return status();
    });
  }

  function signOut() {
    var t = token;
    if (state.email && state.calendarId) {
      state.accounts[state.email] = { calendarId: state.calendarId, calendarName: state.calendarName || '' };
    }
    state.email = '';
    state.calendarId = '';
    state.calendarName = '';
    saveState();
    clearToken();
    try {
      if (t && window.google && window.google.accounts && window.google.accounts.oauth2 && window.google.accounts.oauth2.revoke) {
        window.google.accounts.oauth2.revoke(t, function () {});
      }
    } catch (e) {}
    return Promise.resolve(status());
  }

  /* ---------- 일정 만들기 (스스무 기록 → 구글 캘린더) ---------- */
  function isoOrNull(v) {
    var d = new Date(v);
    return isNaN(d.getTime()) ? '' : d.toISOString();
  }

  function eventBody(p, popup) {
    var tag = String(p.tag || '기록').slice(0, 20);
    var memo = String(p.memo || '').slice(0, 160);
    var startIso = isoOrNull(p.start);
    var endIso = isoOrNull(p.end);
    var minutes = Number(p.minutes) || Math.max(1, Math.round((new Date(endIso).getTime() - new Date(startIso).getTime()) / 60000)) || 1;
    var title = String(p.title || ('[' + tag + '] ' + (memo || minutes + '분 기록'))).slice(0, 200);
    var desc = [
      '스스무에서 보냈어요.',
      '태그: ' + tag,
      memo ? '메모: ' + memo : '',
      '길이: ' + minutes + '분'
    ].filter(String).join('\n');
    var body = {
      summary: title,
      description: desc,
      start: { dateTime: startIso },
      end: { dateTime: endIso },
      reminders: popup === false ? { useDefault: true } : { useDefault: false, overrides: [{ method: 'popup', minutes: 0 }] },
      extendedProperties: { private: { susumu: '1', susumuId: String(p.id || '').slice(0, 100) } }
    };
    return body;
  }

  function pushPayload(payload, opts) {
    opts = opts || {};
    payload = payload || {};
    if (!isConfigured()) return Promise.resolve({ status: 'local' });
    if (!tokenValid()) return Promise.resolve({ status: 'failed', error: 'auth' });
    var popup = opts.popup !== false;
    if (!state.calendarId) {
      return ensureCalendar().then(function () {
        return pushPayload(payload, opts);
      }).catch(function (e) {
        return { status: 'failed', error: String((e && e.message) || e || 'failed') };
      });
    }
    var base = '/calendars/' + encodeURIComponent(state.calendarId) + '/events';
    var body = eventBody(payload, popup);
    var startMs = new Date(payload.start).getTime();
    var endMs = new Date(payload.end).getTime();
    if (!isFinite(startMs) || !isFinite(endMs) || endMs <= startMs) {
      return Promise.resolve({ status: 'failed', error: 'bad-time' });
    }

    function resetCalendarAndRetry() {
      delete state.accounts[accountKey()];
      state.calendarId = '';
      state.calendarName = '';
      saveState();
      return ensureCalendar().then(function () {
        var again = {};
        Object.keys(payload).forEach(function (k) { again[k] = payload[k]; });
        again.eventId = '';
        return pushPayload(again, opts);
      }).catch(function (e) {
        return { status: 'failed', error: String((e && e.message) || e || 'failed') };
      });
    }

    function insert() {
      return api('POST', base, null, body).then(function (r) {
        if (r.ok) return { status: 'synced', eventId: r.data.id || '' };
        if (r.status === 404) return resetCalendarAndRetry();
        return { status: 'failed', error: r.error || 'failed' };
      });
    }

    function findOrInsert() {
      return api('GET', base, {
        timeMin: new Date(startMs - 60000).toISOString(),
        timeMax: new Date(endMs + 60000).toISOString(),
        singleEvents: true,
        maxResults: 20
      }).then(function (r) {
        if (r.ok && r.data && r.data.items) {
          for (var i = 0; i < r.data.items.length; i++) {
            var ev = r.data.items[i];
            if (!ev || ev.status === 'cancelled' || !ev.start || !ev.start.dateTime) continue;
            if (String(ev.summary || '') !== body.summary) continue;
            var es = new Date(ev.start.dateTime).getTime();
            if (Math.abs(es - startMs) > 60000) continue;
            return { status: 'synced', eventId: ev.id || '' };
          }
        }
        if (r.status === 404) return resetCalendarAndRetry();
        return insert();
      });
    }

    var existingId = String(payload.eventId || '');
    if (existingId) {
      return api('PATCH', base + '/' + encodeURIComponent(existingId), null, body).then(function (r) {
        if (r.ok) return { status: 'synced', eventId: r.data.id || existingId };
        if (r.status === 404 || r.status === 410) return findOrInsert();
        return { status: 'failed', error: r.error || 'failed' };
      });
    }
    return findOrInsert();
  }

  /* ---------- 일정 읽기 (구글 캘린더 → 스스무 오늘 기록) ---------- */
  function parseTitle(title, description) {
    var tag = '';
    var note = title;
    var bracket = String(title || '').match(/^\s*\[([^\]]{1,20})\]\s*([\s\S]*)$/);
    if (bracket) {
      tag = bracket[1].trim();
      note = bracket[2];
    }
    if (!tag && description) {
      var tagLine = String(description).match(/태그\s*[:：]\s*([^\n]{1,20})/);
      if (tagLine) tag = tagLine[1].trim();
    }
    note = String(note).replace(/\s*\(\s*\d+\s*분\s*\)\s*$/, '').trim();
    if (!tag) tag = '일정';
    return { tag: tag, note: note };
  }

  function pullToday() {
    if (!isConfigured()) return Promise.resolve({ ok: false, error: 'not-configured' });
    if (!tokenValid()) return Promise.resolve({ ok: false, error: 'auth' });
    if (!state.calendarId) {
      return ensureCalendar().then(function () {
        return pullToday();
      }).catch(function (e) {
        return { ok: false, error: String((e && e.message) || e || 'failed') };
      });
    }
    var now = new Date();
    var t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
    var t1 = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0);
    var base = '/calendars/' + encodeURIComponent(state.calendarId) + '/events';
    return api('GET', base, {
      timeMin: t0.toISOString(),
      timeMax: t1.toISOString(),
      singleEvents: true,
      orderBy: 'startTime',
      maxResults: 250
    }).then(function (r) {
      if (!r.ok) {
        if (r.status === 404) {
          delete state.accounts[accountKey()];
          state.calendarId = '';
          state.calendarName = '';
          saveState();
          return ensureCalendar().then(function () {
            return pullToday();
          }).catch(function (e) {
            return { ok: false, error: String((e && e.message) || e || 'failed') };
          });
        }
        return { ok: false, error: r.error || 'failed' };
      }
      var items = [];
      var list = (r.data && r.data.items) || [];
      for (var i = 0; i < list.length; i++) {
        var ev = list[i];
        if (!ev || ev.status === 'cancelled') continue;
        /* 종일 일정은 시간 기록이 아니라서 건너뛰어요. */
        if (!ev.start || !ev.start.dateTime || !ev.end || !ev.end.dateTime) continue;
        var s = new Date(ev.start.dateTime);
        var e = new Date(ev.end.dateTime);
        if (isNaN(s.getTime()) || isNaN(e.getTime())) continue;
        var title = String(ev.summary || '');
        var parsed = parseTitle(title, String(ev.description || ''));
        items.push({
          id: ev.id || '',
          title: title,
          tag: parsed.tag,
          note: parsed.note,
          start: s.toISOString(),
          end: e.toISOString(),
          minutes: Math.max(0, Math.round((e.getTime() - s.getTime()) / 60000))
        });
      }
      return { ok: true, items: items };
    });
  }

  window.SusumuGoogle = {
    isConfigured: isConfigured,
    isLinked: isLinked,
    isConnected: isConnected,
    tokenValid: tokenValid,
    status: status,
    calendarName: calendarName,
    calendarId: calendarId,
    defaultCalendarName: function () { return CAL_NAME; },
    signIn: signIn,
    signOut: signOut,
    ensureCalendar: ensureCalendar,
    listCalendars: listCalendars,
    createCalendar: createCalendar,
    selectCalendar: selectCalendar,
    pushPayload: pushPayload,
    pullToday: pullToday
  };
})();
