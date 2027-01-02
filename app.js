(function () {
  'use strict';

  /* ---------- 바깥에서 바꾸는 값 ---------- */
  var CONFIG = {
    // 후원 링크. 비워 두면 준비 중 안내가 보여요. 예: https://ko-fi.com/...
    donateUrl: '',
    // 구글 애드센스. 둘 다 채우면 광고 자리에 광고가 붙어요.
    adsenseClient: '',
    adsenseSlot: '',
    // 공유할 주소. 비워 두면 지금 열린 주소를 써요.
    shareUrl: '',
    shareText: '스스무로 30분 집중하고 한 줄 기록 남기기'
  };

  /* ---------- 작은 도구들 ---------- */
  var APP_VERSION = (window.SUSUMU_CONFIG && window.SUSUMU_CONFIG.APP_VERSION) || 'v29';
  var G = window.SusumuGoogle || null;
  var UA = navigator.userAgent || '';
  var isAndroid = /Android/i.test(UA);
  var isSamsungBrowser = /SamsungBrowser/i.test(UA);
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var pad2 = function (n) { return (n < 10 ? '0' : '') + n; };
  var CIRC = 2 * Math.PI * 132;
  var DAYS = ['일', '월', '화', '수', '목', '금', '토'];
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var store = {
    get: function (key, fallback) {
      try { var raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; }
      catch (e) { return fallback; }
    },
    set: function (key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
    }
  };

  function todayKey(d) {
    var t = d || new Date();
    return t.getFullYear() + '-' + pad2(t.getMonth() + 1) + '-' + pad2(t.getDate());
  }
  function dayName(dateStr) {
    var p = dateStr.split('-').map(Number);
    return DAYS[new Date(p[0], p[1] - 1, p[2]).getDay()];
  }
  function hhmm(ms) {
    var d = new Date(ms);
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function hhmmToMin(s) {
    var p = String(s || '').split(':').map(Number);
    return (p[0] || 0) * 60 + (p[1] || 0);
  }
  function minutesBetween(start, end) {
    var s = hhmmToMin(start), e = hhmmToMin(end);
    if (e > s) return e - s;
    if (e < s) return 1440 - s + e;
    return 0;
  }
  function isoFromLocal(dateStr, timeStr, nextDay) {
    var d = dateStr.split('-').map(Number);
    var t = timeStr.split(':').map(Number);
    var dt = new Date(d[0], d[1] - 1, d[2] + (nextDay ? 1 : 0), t[0] || 0, t[1] || 0, 0);
    return dt.toISOString();
  }

  /* ---------- 저장 키 ---------- */
  var K_SETTINGS = 'susumu.settings.v1';
  var K_RECORDS = 'susumu.records.v1';
  var K_TIMER = 'susumu.timer.v1';
  var K_SLUMP = 'susumu.slump.v1';
  var K_PENDING = 'susumu.pending.v1';
  var K_LEARNED = 'susumu.learned.v1';
  var K_LEARN_AI = 'susumu.learnai.v1';

  var settings = Object.assign({ sound: true, url: '', calendarId: '', nickname: '', ntfy: '', googlePopup: true }, store.get(K_SETTINGS, {}));
  var records = [];
  var savedRecords = store.get(K_RECORDS, []);
  if (Array.isArray(savedRecords)) {
    records = savedRecords.filter(function (r) {
      return r && r.id && r.date && r.start && r.end;
    });
  }

  /* 휴식(10분 쉼) 블록은 기록할 일이 아니에요. 집중 블록만 물어봐요. */
  function isBreakBlock(block) {
    if (!block) return true;
    var mode = String(block.mode || '');
    if (mode === 'break') return true;
    var mark = [mode, block.label, block.title, block.name, block.text].filter(Boolean).join(' ');
    return /쉬는\s*\d*\s*분|휴식|break|rest/i.test(mark);
  }

  /* 아직 기록하지 않은 타이머 블록. 창을 닫아도 남아서 나중에 다시 물어봐요. */
  var pending = [];
  var savedPending = store.get(K_PENDING, []);
  if (Array.isArray(savedPending)) {
    var nowMs = Date.now();
    pending = savedPending.filter(function (p) {
      return p && !isBreakBlock(p) && Number(p.startMs) > 0 && Number(p.endMs) > Number(p.startMs) &&
        p.endMs <= nowMs + 60000 && p.endMs > nowMs - 20 * 3600 * 1000;
    }).slice(-12);
    /* 예전에 쌓인 휴식 블록은 대기 줄에서 지워요. 기록(records)은 건드리지 않아요. */
    if (pending.length !== savedPending.length) store.set(K_PENDING, pending);
  }

  /* 30분 공부 뒤에 남기는 "배운 것" 한 줄. 기록(records)과 따로 쌓아서 합계에 섞이지 않게 해요. */
  var learned = [];
  var savedLearned = store.get(K_LEARNED, []);
  if (Array.isArray(savedLearned)) {
    learned = savedLearned.filter(function (x) {
      return x && x.id && x.date && x.text && x.start && x.end;
    });
  }

  var TAGS = ['공부', '도안', '집안일', '휴식', '식사/간식'];
  var TAG_CLASS = { '휴식': 't-rest', '집안일': 't-house', '식사/간식': 't-meal' };

  /* ---------- 마스코트의 말 ---------- */
  var MSG = {
    hello: [
      '{name}, 오늘도 여기 앉아 주셨네요. {n}분만 같이 해 볼까요?',
      '타이머는 제가 셀게요. {name}은 하던 것만 이어 가면 돼요.',
      '숨 한 번 크게 쉬고, 자, 시작해 볼까요?',
      '오늘 몇 개를 하느냐보다, 하나를 시작하는 게 더 어려운 거 알아요.',
      '여기 있는 것만으로도 준비는 끝났어요. 시작 버튼만 눌러 주세요.',
      '지금 이 순간부터 {n}분은 {name} 거예요. 아무도 못 가져가요.',
      '잘하고 싶은 마음은 알겠는데, 일단 손부터 움직여 봐요. 머리는 따라올 거예요.',
      '오늘 컨디션이 어떻든, 여기 와서 한 번 눌러 보는 것부터가 시작이에요.'
    ],
    startFocus: [
      '좋아요, 시작! 이 {n}분 동안 알림은 제가 조용히 막아 둘게요.',
      '출발이에요. 끝나면 제일 먼저 박수 쳐 줄게요.',
      '지금부터 딱 {n}분. 끝나고 마실 것 하나 생각해 두세요.',
      '시작했어요. 잘하려고 하지 말고, 그냥 계속하기만 하면 돼요.',
      '타이머 돌아가고 있어요. {name} 속도로 가면 됩니다.',
      '{n}분이 짧아 보여도 쌓이면 진짜 커져요. 저는 그거 봤어요.',
      '지금부터 {name} 시간이에요. 저는 옆에서 조용히 응원할게요.'
    ],
    startBreak: [
      '쉬는 시간 시작이에요. 이 10분은 아무것도 안 해도 됩니다.',
      '일어나서 어깨 한 번 돌리고, 물 한 모금 마셔요.',
      '폰은 잠깐 내려놓고 창밖이라도 봐요. 그게 제일 빠른 충전이에요.'
    ],
    startSlump: [
      '하고 싶은 만큼만 해요. 5분만 하고 멈춰도 돼요.',
      '오늘은 양보다 마음이 먼저예요. 편하게 시작해요.',
      '억지로 채우지 않아도 돼요. 지금 누르신 것만으로 충분해요.'
    ],
    during: [
      '어깨에 힘 빠졌어요. 한 번 내리고 계속해요.',
      '물 한 모금 마시고 다시 가요. 제가 보고 있을게요.',
      '집중이 흐트러졌으면 다시 시작하면 돼요. 몇 번이든 괜찮아요.',
      '지금 잘 안 잡혀도 괜찮아요. 화면 한 번 멀리 두고 다시 봐요.'
    ],
    during10: [
      '10분 남았어요. 지금 속도 그대로 좋아요.',
      '10분 남았어요. 마무리할 것 하나만 골라 볼까요?'
    ],
    during5: [
      '5분 남았어요. 지금 하는 것까지만 하고 손 떼도 충분해요.',
      '5분 남았어요. 마지막 스퍼트 말고, 마지막 정리예요.'
    ],
    during3: [
      '3분 남았어요. 여기까지 온 것만으로 잘하고 계세요.',
      '3분 남았어요. 남은 건 조금 있다 해도 돼요.'
    ],
    during1: [
      '1분 남았어요. 마지막 숨 한 번 쉬어요.',
      '1분 남았어요. 끝나면 제가 박수 칠게요.'
    ],
    duringBreak: [
      '쉬는 중이에요. 화면에서 눈 떼고 창밖 한 번 봐요.',
      '물 한 모금, 어깨 한 번. 그거면 충분해요.',
      '지금은 아무 생각 안 해도 돼요. 그게 쉬는 거예요.'
    ],
    completeFocus: [
      '{n}분 완료! {name}, 짝짝짝. 오늘 이 {n}분은 확실히 남았어요.',
      '끝났어요! 해낸 걸 바로 적어 두면 나중에 힘이 돼요.',
      '완주했어요. 이제 물 한 잔 마시고 10분 쉬어요.',
      '{n}분 채웠어요. 잘한 일은 잊어버리니까 제가 기록해 둘게요.',
      '수고했어요! 방금 하신 일, 한 줄로 남겨 둘까요?',
      '방금 {n}분, 뭐 하셨어요? 마이크에 대고 말하면 제가 적어서 캘린더에 넣을게요.',
      '끝났어요. 방금 한 일만 말해 주세요. 나머지는 제가 할게요.'
    ],
    completeBreak: [
      '10분 쉬었어요. 이제 다시 할 수 있는 만큼만 해 봐요.',
      '충전 끝! 다음 집중도 {name} 속도로 가요.'
    ],
    completeSlump: [
      '여기까지 해도 충분해요. 안 한 것보다 한 게 훨씬 커요.',
      '끝까지 안 채워도 괜찮아요. 시작한 것만으로 오늘은 이긴 거예요.',
      '여기서 멈춰도 돼요. 오늘의 {name}은 이미 잘하고 있어요.'
    ],
    slump: [
      '아무것도 안 하고 숨만 쉬어도 오늘 몫은 충분해요.',
      '생각이 많을 땐 10분만 눈 감고 있어도 뇌가 정리돼요.',
      '지금 잘 안 풀리는 거, {name} 잘못이 아니에요. 오늘 컨디션이 그런 거예요.',
      '억지로 시작하지 않아도 돼요. 물 한 잔 마시고 다시 불러 주세요.',
      '마음이 무거운 날은 시간을 채우는 게 목표가 아니에요. 버티는 게 목표예요.',
      '저는 여기 있을게요. 하고 싶은 말 있으면 편하게 던져 주세요.',
      '잘하고 있어요. 지금 이 순간에도 충분히.',
      '숨만 쉬어도 되는 시간이 있어요. 지금이 그 시간이에요.',
      '답답할 땐 손에 물건 하나만 잡아도 조금 풀려요. 컵이라도 들어 봐요.',
      '오늘 하루가 마음대로 안 되는 것과 {name}이 못하는 건 다른 얘기예요.',
      '울고 싶으면 울어도 돼요. 저는 안 가고 기다릴게요.',
      '지금은 아무 결론 안 내도 돼요. 결론은 마음이 좀 올라온 뒤에 내요.',
      '{name}은 생각보다 훨씬 잘 버티고 있어요. 제가 옆에서 봤어요.',
      '아무것도 못 한 날처럼 느껴져도, 오늘 여기까지 온 거 다 한 거예요.',
      '지금은 쉬는 게 제일 생산적인 일이에요. 진짜로요.'
    ],
    slumpOn: [
      '그럴 땐 안 해도 돼요. 오늘은 {name} 편하게 모셔 둘게요.',
      '그 말 해 주셔서 고마워요. 지금부터는 다그치지 않을게요.',
      '알려 주셔서 고마워요. 오늘은 마음 쪽을 먼저 볼게요.'
    ],
    slumpOff: [
      '조금 나아지셨다니 다행이에요. 언제든 다시 말해 주세요.',
      '좋아요, 그럼 다시 가볍게 가 볼까요?'
    ],
    cheer: [
      '잠깐 허리 펴고, 어깨 뒤로. 네, 그 자세예요.',
      '지금 이 시간이 쌓이면 나중에 {name}이 제일 무서운 사람이 돼요.',
      '잘 안 되는 날도 기록하면 자산이 돼요. 저는 그렇게 봐요.',
      '오늘 한 것 중에 제일 잘한 건, 여기 앉아서 시작한 거예요.',
      '{name}은 한 번 붙으면 은근히 오래 가는 사람이에요. 제가 알아요.',
      '저 커피 한 잔 옆에 두고 계속 응원하고 있을게요.',
      '잠깐 웃고 가요. 잘 웃는 사람이 더 잘 버텨요.',
      '오늘 하루도 {name} 편이에요. 저도 {name} 편이고요.',
      '물 마시고, 어깨 내리고, 다시 해요. 그거면 충분해요.',
      '{name} 손끝에 있는 것들이 결국 다 남을 거예요.'
    ],
    paused: [
      '잠깐 멈췄어요. 다시 누르면 이어서 셀게요.',
      '쉬어 가도 돼요. 남은 시간은 그대로 두었어요.'
    ],
    resume: [
      '다시 시작! 이어서 갑니다.',
      '좋아요, 남은 시간부터 다시 셀게요.'
    ],
    reset: [
      '타이머를 새로 맞췄어요. 준비되면 말해 주세요.',
      '처음부터 다시 맞췄어요. 언제든 시작하세요.'
    ],
    preset: [
      '시간을 바꿨어요. 준비되면 눌러 주세요.',
      '좋아요, 이 시간으로 맞춰 뒀어요.'
    ],
    back: [
      '다녀오셨어요? 남은 시간은 정확하게 세어 뒀어요.',
      '돌아오셨네요. 타이머는 안 도망갔어요.'
    ],
    recordAsk: [
      '방금 그 시간, 뭐 하셨어요? 짧게 한 줄만 남겨 둬요.',
      '기록은 나중에 {name}을 위한 거예요. 지금 한 줄만 적어 둘까요?'
    ],
    recordSaved: [
      '기록 완료! 이렇게 남겨 두면 나중에 {name}이 훨씬 편해요.',
      '적어 뒀어요. 오늘 하루가 조금 더 단단해졌네요.',
      '오늘 기록이 하나 더 쌓였어요. 조용히 잘 가고 있어요.'
    ],
    copied: [
      '복사됐어요. 채팅에 붙여 주시면 제가 바로 캘린더에 넣을게요.'
    ],
    syncOk: [
      '캘린더에도 넣어 뒀어요. 따로 적을 필요 없어요.',
      '캘린더에 조용히 올려 뒀어요.'
    ],
    syncFail: [
      '캘린더 전송이 안 됐어요. 기록은 여기 저장해 뒀으니 설정에서 주소를 한 번 봐 주세요.'
    ],
    nameSaved: [
      '좋아요, 이제 {name}이라고 부를게요.',
      '호칭을 저장했어요. 마음에 안 들면 언제든 바꿔요.'
    ]
  };

  function displayName() {
    var n = (settings.nickname || '').trim();
    return n || '메이트님';
  }
  function hasBatchim(word) {
    if (!word) return false;
    var c = word.charCodeAt(word.length - 1);
    if (c < 0xAC00 || c > 0xD7A3) return false;
    return (c - 0xAC00) % 28 !== 0;
  }
  function applyName(text) {
    var name = displayName();
    var bit = hasBatchim(name);
    return text
      .replace(/\{name\}(이라고|라고)/g, name + (bit ? '이라고' : '라고'))
      .replace(/\{name\}(으로|로)/g, name + (bit ? '으로' : '로'))
      .replace(/\{name\}(은|는)/g, name + (bit ? '은' : '는'))
      .replace(/\{name\}(이|가)/g, name + (bit ? '이' : '가'))
      .replace(/\{name\}(을|를)/g, name + (bit ? '을' : '를'))
      .replace(/\{name\}(과|와)/g, name + (bit ? '과' : '와'))
      .replace(/\{name\}/g, name);
  }

  var lastPick = new WeakMap();
  function pick(list) {
    if (!list || !list.length) return '';
    if (list.length === 1) return list[0];
    var i = Math.floor(Math.random() * list.length);
    var prev = lastPick.get(list);
    if (i === prev) i = (i + 1) % list.length;
    lastPick.set(list, i);
    return list[i];
  }

  /* ---------- 요소 ---------- */
  var msgEl = $('#msg');
  var bubble = $('#bubble');
  var coach = $('#coach');
  var live = $('#live');
  var timeEl = $('#time');
  var hintEl = $('#hint');
  var prog = $('#prog');
  var modeChip = $('#modeChip');
  var cycleInfo = $('#cycleInfo');
  var startBtn = $('#startBtn');
  var resetBtn = $('#resetBtn');
  var presets = $('#presets');
  var slumpBtn = $('#slumpBtn');
  var slumpNote = $('#slumpNote');
  var cheerBtn = $('#cheerBtn');
  var soundBtn = $('#soundBtn');
  var settingsBtn = $('#settingsBtn');
  var toastEl = $('#toast');
  var recList = $('#recordList');
  var emptyEl = $('#emptyRecords');
  var todayTotal = $('#todayTotal');
  var addRecordBtn = $('#addRecordBtn');
  var logDoneBtn = $('#logDoneBtn');
  var doneSavedEl = $('#doneSaved');
  var bubbleLogBtn = $('#bubbleLogBtn');
  var copyBtn = $('#copyBtn');
  var syncNote = $('#syncNote');
  var syncRow = $('#syncRow');
  var syncState = $('#syncState');
  var syncNowBtn = $('#syncNowBtn');

  var sheet = $('#sheet');
  var sheetTitle = $('#sheetTitle');
  var micBtn = $('#micBtn');
  var voiceLead = $('#voiceLead');
  var voiceState = $('#voiceState');
  var voiceStateText = $('#voiceStateText');
  var voiceHint = $('#voiceHint');
  var calNote = $('#calNote');
  var calConnectBtn = $('#calConnectBtn');
  var pendingCard = $('#pendingCard');
  var pendingTitle = $('#pendingTitle');
  var pendingWhen = $('#pendingWhen');
  var pendingList = $('#pendingList');
  var pendingMore = $('#pendingMore');
  var recStart = $('#recStart');
  var recEnd = $('#recEnd');
  var recMins = $('#recMins');
  var recMemo = $('#recMemo');
  var tagRow = $('#tagRow');
  var saveRecBtn = $('#saveRecBtn');
  var recTimeRow = $('.timeRow', sheet);
  var skipRecBtn = $('#skipRecBtn');
  var learnAiRow = $('#learnAiRow');
  var learnAiToggle = $('#learnAiToggle');
  var learnAiNote = $('#learnAiNote');
  var learnStatus = $('#learnStatus');
  var learnList = $('#learnList');
  var learnEmpty = $('#learnEmpty');
  var learnAddBtn = $('#learnAddBtn');

  var settingsSheet = $('#settings');
  var setName = $('#setName');
  var setSound = $('#setSound');
  var notiBtn = $('#notiBtn');
  var notiState = $('#notiState');
  var setUrl = $('#setUrl');
  var setCal = $('#setCal');
  var setNtfy = $('#setNtfy');
  var testNtfyBtn = $('#testNtfyBtn');
  var makeNtfyBtn = $('#makeNtfyBtn');
  var ntfyStateEl = $('#ntfyState');
  var testUrlBtn = $('#testUrlBtn');
  var saveSetBtn = $('#saveSetBtn');
  var gsCode = $('#gsCode');
  var copyCode = $('#copyCode');
  var setSyncLink = $('#setSyncLink');
  var copySyncLink = $('#copySyncLink');
  var syncLinkBox = $('#syncLinkBox');

  /* Google 로그인 카드 */
  var gCard = $('#gCard');
  var gState = $('#gState');
  var gPill = $('#gPill');
  var gDesc = $('#gDesc');
  var gUnconfigured = $('#gUnconfigured');
  var gSignedOut = $('#gSignedOut');
  var gSignedIn = $('#gSignedIn');
  var gSignIn = $('#gSignIn');
  var gWhoEmail = $('#gWhoEmail');
  var gWhoNote = $('#gWhoNote');
  var gCalSelect = $('#gCalSelect');
  var gPopupSet = $('#gPopupSet');
  var gSyncNow = $('#gSyncNow');
  var gNewCal = $('#gNewCal');
  var gSignOut = $('#gSignOut');
  var gReSignIn = $('#gReSignIn');
  var gStatus = $('#gStatus');
  var gCopyGuide = $('#gCopyGuide');
  /* 삼성 갤럭시 체크리스트 */
  var galaxyCard = $('#galaxyCard');
  var installBtn = $('#installBtn');
  var installNote = $('#installNote');
  /* 새 버전 배너 */
  var updateBanner = $('#updateBanner');
  var updateText = $('#updateText');
  var updateApply = $('#updateApply');
  var updateClose = $('#updateClose');

  /* ---------- 말하기 ---------- */
  var typeTimer = null;
  function say(list, vars) {
    var text = typeof list === 'string' ? list : pick(list);
    if (!text) return text;
    if (vars) {
      text = text.replace(/\{(\w+)\}/g, function (m, key) {
        return vars[key] != null ? String(vars[key]) : m;
      });
    }
    text = applyName(text);
    bubble.classList.remove('pop');
    void bubble.offsetWidth;
    bubble.classList.add('pop');
    if (typeTimer) { clearInterval(typeTimer); typeTimer = null; }
    if (reduced || text.length > 110) {
      msgEl.textContent = text;
      live.textContent = text;
      return text;
    }
    msgEl.textContent = '';
    var i = 0;
    typeTimer = setInterval(function () {
      i += 2;
      msgEl.textContent = text.slice(0, i);
      if (i >= text.length) {
        clearInterval(typeTimer);
        typeTimer = null;
        msgEl.textContent = text;
      }
    }, 20);
    live.textContent = text;
    return text;
  }

  var toastTimer = null;
  function showToast(text, action) {
    toastEl.textContent = '';
    toastEl.appendChild(document.createTextNode(String(text || '')));
    if (action) {
      var act = document.createElement('button');
      act.type = 'button';
      act.className = 'toastAct';
      act.textContent = action.label;
      act.addEventListener('click', function () {
        if (toastTimer) clearTimeout(toastTimer);
        action.fn();
      });
      toastEl.appendChild(act);
    }
    toastEl.classList.toggle('hasAct', !!action);
    toastEl.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, action ? 4500 : 2600);
  }
  function toast(text) {
    showToast(text, null);
  }
  function toastUndo(text, label, fn) {
    showToast(text, { label: label, fn: fn });
  }

  /* ---------- 소리 ---------- */
  var actx = null;
  function audioCtx() {
    if (!actx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      actx = new AC();
    }
    if (actx.state === 'suspended') actx.resume().catch(function () {});
    return actx;
  }
  function chime() {
    if (!settings.sound) return;
    var ctx = audioCtx();
    if (!ctx) return;
    var now = ctx.currentTime;
    var notes = [[784, 0], [988, 0.16], [1319, 0.32], [1568, 0.5]];
    notes.forEach(function (pair) {
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = pair[0];
      var t = now + pair[1];
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.14, t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.15);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 1.2);
    });
  }
  document.addEventListener('pointerdown', function once() {
    audioCtx();
    document.removeEventListener('pointerdown', once);
  }, { passive: true });

  /* ---------- 알림 ---------- */
  function notiSupported() { return typeof window.Notification !== 'undefined'; }
  function updateNoti() {
    if (!notiSupported()) {
      notiState.textContent = isIOS ? '아이폰은 홈 화면에 추가한 뒤 알림을 켤 수 있어요' : '이 브라우저는 알림을 지원하지 않아요';
      notiBtn.disabled = true;
      notiBtn.textContent = '지원 안 함';
      notiBtn.style.opacity = '.5';
      return;
    }
    var p = Notification.permission;
    if (p === 'granted') {
      notiState.textContent = '화면을 보고 있지 않을 때 알려드려요';
      notiBtn.textContent = '켜짐';
      notiBtn.disabled = true;
      notiBtn.style.opacity = '.6';
    } else if (p === 'denied') {
      notiState.textContent = '브라우저 설정에서 알림을 허용해 주세요';
      notiBtn.textContent = '막힘';
      notiBtn.disabled = true;
      notiBtn.style.opacity = '.5';
    } else {
      notiState.textContent = '화면을 보고 있지 않을 때 알려드려요';
      notiBtn.textContent = '허용';
      notiBtn.disabled = false;
      notiBtn.style.opacity = '';
    }
  }
  notiBtn.addEventListener('click', function () {
    if (!notiSupported()) { toast('이 브라우저는 알림을 지원하지 않아요'); return; }
    Notification.requestPermission().then(function () {
      updateNoti();
      if (Notification.permission === 'granted') toast('알림을 허용했어요');
    }).catch(function () {});
  });
  function legacyNotify(text) {
    try {
      new Notification('스스무', {
        body: text,
        icon: './icons/icon-192.png?v=29',
        tag: 'susumu-complete',
        silent: true
      });
    } catch (e) {}
  }
  /* 안드로이드 크롬·갤럭시는 new Notification 생성자를 막아 둬서, 서비스 워커의 showNotification으로 띄워요. */
  function notifyComplete(text) {
    if (!notiSupported() || Notification.permission !== 'granted' || !document.hidden) return;
    var opts = {
      body: text,
      icon: './icons/icon-192.png?v=29',
      badge: './icons/icon-192.png?v=29',
      tag: 'susumu-complete',
      silent: true
    };
    if (navigator.serviceWorker && navigator.serviceWorker.getRegistration) {
      navigator.serviceWorker.getRegistration().then(function (reg) {
        if (reg && reg.showNotification) {
          try {
            reg.showNotification('스스무', opts).catch(function () { legacyNotify(text); });
            return;
          } catch (e) {}
        }
        legacyNotify(text);
      }).catch(function () { legacyNotify(text); });
      return;
    }
    legacyNotify(text);
  }

  /* ---------- 타이머 ---------- */
  var T = {
    mode: 'focus',
    duration: 30 * 60 * 1000,
    remaining: 30 * 60 * 1000,
    endAt: 0,
    running: false,
    done: false,
    sessionStart: 0,
    lastMode: 'focus',
    fired: {},
    lastNudgeAt: 0
  };

  var savedT = store.get(K_TIMER, null);
  if (savedT && typeof savedT.duration === 'number') {
    T.duration = savedT.duration;
    T.mode = savedT.mode === 'break' ? 'break' : 'focus';
    T.lastMode = savedT.lastMode === 'break' ? 'break' : 'focus';
    T.sessionStart = savedT.sessionStart || 0;
    T.done = !!savedT.done;
    if (savedT.running && savedT.endAt) {
      var left = savedT.endAt - Date.now();
      if (left > 0) {
        T.running = true;
        T.endAt = savedT.endAt;
        T.remaining = left;
        T.done = false;
        T.lastNudgeAt = Date.now();
      } else {
        T.running = false;
        T.done = true;
        T.remaining = 0;
        T.lastMode = T.mode;
        T.completedAt = savedT.endAt;
        if (!hasPendingEndingAt(savedT.endAt)) addPending({
          startMs: T.sessionStart || savedT.endAt - T.duration,
          endMs: savedT.endAt,
          mode: T.mode
        });
        T.sessionStart = 0;
      }
    } else {
      /* 0(완료)도 그대로 남은 시간으로 살려요. 예전에는 0을 빈값으로 보고 세션 길이로 되돌려
         완료 뒤 다시 열면 00:00이 아니라 20:00처럼 보였어요. */
      var savedRem = Number(savedT.remaining);
      if (savedT.remaining == null || !isFinite(savedRem)) savedRem = T.duration;
      T.remaining = Math.max(0, Math.min(savedRem, T.duration));
      if (T.done) T.remaining = 0;
      if (T.done && savedT.completedAt) {
        T.completedAt = savedT.completedAt;
        /* 이미 적거나 지운 완료 블록은 다시 대기 줄에 넣지 않아요. */
        if (savedT.doneHandledAt !== savedT.completedAt && !hasPendingEndingAt(savedT.completedAt)) {
          addPending({
            startMs: savedT.completedAt - T.duration,
            endMs: savedT.completedAt,
            mode: T.mode
          });
        }
      }
    }
  }

  function hasPendingEndingAt(endMs) {
    for (var i = 0; i < pending.length; i++) {
      if (Math.abs(pending[i].endMs - endMs) <= 60000) return true;
    }
    return false;
  }

  function persistTimer() {
    store.set(K_TIMER, {
      duration: T.duration,
      remaining: T.remaining,
      endAt: T.endAt,
      running: T.running,
      done: T.done,
      mode: T.mode,
      sessionStart: T.sessionStart,
      lastMode: T.lastMode,
      completedAt: T.completedAt || 0,
      doneHandledAt: T.doneHandledAt || 0
    });
  }

  function remainMs() {
    return T.running ? Math.max(0, T.endAt - Date.now()) : T.remaining;
  }

  function render() {
    var remain = remainMs();
    var sec = Math.ceil(remain / 1000);
    var mm = Math.floor(sec / 60);
    var ss = sec % 60;
    var text = pad2(mm) + ':' + pad2(ss);
    if (timeEl.textContent !== text) timeEl.textContent = text;

    var ratio = T.duration > 0 ? Math.min(1, Math.max(0, remain / T.duration)) : 0;
    prog.style.strokeDashoffset = (CIRC * (1 - ratio)).toFixed(1);

    modeChip.textContent = T.mode === 'break' ? '휴식' : '집중';
    modeChip.className = 'modeChip' + (T.mode === 'break' ? ' break' : ' focus');
    cycleInfo.textContent = (T.duration / 60000) + '분 세션';
    $('#timerCard').classList.toggle('break', T.mode === 'break');

    var hint = '시작 버튼을 눌러 주세요';
    if (T.running) hint = T.mode === 'break' ? '쉬는 중' : '집중하는 중';
    else if (T.done) hint = T.mode === 'break' ? '잘 쉬었어요' : '완료';
    else if (remain < T.duration) hint = '잠깐 멈춤';
    else if (T.mode === 'break') hint = '10분 쉬어 볼까요?';
    if (hintEl.textContent !== hint) hintEl.textContent = hint;

    var label = '시작';
    var isBreakNext = false;
    if (T.running) label = '일시정지';
    else if (T.done && T.lastMode === 'focus') { label = '10분 쉬기'; isBreakNext = true; }
    else if (T.done) label = '다시 시작';
    if (startBtn.textContent !== label) startBtn.textContent = label;
    startBtn.classList.toggle('breakBtn', isBreakNext);

    resetBtn.disabled = !T.running && !T.done && remain === T.duration;

    var mins = T.duration / 60000;
    Array.prototype.forEach.call(presets.querySelectorAll('button'), function (b) {
      var on = Number(b.dataset.min) === mins && b.dataset.mode === T.mode;
      b.classList.toggle('on', on);
    });

    document.title = T.running ? text + ' 스스무' : '스스무';
    renderDoneCta();
  }

  function startTimer() {
    if (T.remaining <= 0) T.remaining = T.duration;
    var fresh = !T.sessionStart;
    if (fresh) T.sessionStart = Date.now();
    T.running = true;
    T.done = false;
    T.endAt = Date.now() + T.remaining;
    T.fired = {};
    T.lastNudgeAt = Date.now();
    persistTimer();
    render();
    ntfySchedule();
    say(T.mode === 'break' ? MSG.startBreak : (isSlump() ? MSG.startSlump : MSG.startFocus), { n: Math.round(T.duration / 60000) });
  }

  function pauseTimer() {
    T.remaining = Math.max(0, T.endAt - Date.now());
    T.running = false;
    T.endAt = 0;
    persistTimer();
    render();
    ntfyCancelPending();
    say(MSG.paused);
  }

  function resetTimer() {
    T.running = false;
    T.done = false;
    T.endAt = 0;
    T.remaining = T.duration;
    T.sessionStart = 0;
    T.fired = {};
    persistTimer();
    render();
    ntfyCancelPending();
    say(MSG.reset);
  }

  function setPreset(minutes, mode, quiet) {
    T.duration = minutes * 60 * 1000;
    T.remaining = T.duration;
    T.mode = mode;
    T.running = false;
    T.done = false;
    T.endAt = 0;
    T.sessionStart = 0;
    T.fired = {};
    persistTimer();
    render();
    ntfyCancelPending();
    if (!quiet) say(MSG.preset);
  }

  function complete(restored) {
    var endMs = Date.now();
    var startMs = T.sessionStart || (endMs - T.duration);
    var wasMode = T.mode;
    doneRecordedAt = 0;
    T.running = false;
    T.done = true;
    T.remaining = 0;
    T.endAt = 0;
    T.lastMode = wasMode;
    T.completedAt = endMs;
    T.doneHandledAt = 0;
    /* 10분 쉼은 기록 질문을 남기지 않아요. 집중 세션만 대기 줄에 넣어요. */
    if (wasMode !== 'break') addPending({ startMs: startMs, endMs: endMs, mode: 'focus' });
    T.sessionStart = 0;
    persistTimer();
    render();
    ntfyForgetPending();

    var text = say(wasMode === 'break' ? MSG.completeBreak : (isSlump() ? MSG.completeSlump : MSG.completeFocus), { n: Math.round(T.duration / 60000) });
    if (!restored) {
      chime();
      notifyComplete(text);
    }
    if (!restored && !document.hidden && wasMode !== 'break') {
      setTimeout(function () {
        if (!T.done || !sheet.hidden) return;
        /* 대기 블록이 여러 개여도 방금 끝난 이 블록을 먼저 물어봐요. */
        openRecord({ startMs: startMs, endMs: endMs, mode: 'focus' });
      }, 1100);
    }
  }

  function tick() {
    if (!T.running) return;
    var left = T.endAt - Date.now();
    if (left <= 0) {
      T.remaining = 0;
      complete(false);
      return;
    }
    T.remaining = left;

    var sec = Math.ceil(left / 1000);
    var slump = isSlump();
    if (T.mode === 'focus') {
      if (sec <= 600 && !T.fired.m600) { T.fired.m600 = 1; say(slump ? MSG.slump : MSG.during10); }
      else if (sec <= 300 && !T.fired.m300) { T.fired.m300 = 1; say(slump ? MSG.slump : MSG.during5); }
      else if (sec <= 180 && !T.fired.m180) { T.fired.m180 = 1; say(slump ? MSG.slump : MSG.during3); }
      else if (sec <= 60 && !T.fired.m60) { T.fired.m60 = 1; say(slump ? MSG.slump : MSG.during1); }
      else if (Date.now() - T.lastNudgeAt > 5 * 60 * 1000) {
        T.lastNudgeAt = Date.now();
        say(slump ? MSG.slump : MSG.during);
      }
    } else {
      if (sec <= 300 && !T.fired.b300) { T.fired.b300 = 1; say(slump ? MSG.slump : MSG.duringBreak); }
      else if (sec <= 60 && !T.fired.b60) { T.fired.b60 = 1; say(slump ? MSG.slump : MSG.duringBreak); }
      else if (Date.now() - T.lastNudgeAt > 4 * 60 * 1000) {
        T.lastNudgeAt = Date.now();
        say(slump ? MSG.slump : MSG.duringBreak);
      }
    }
    render();
  }

  startBtn.addEventListener('click', function () {
    if (T.running) { pauseTimer(); return; }
    if (T.done) {
      if (T.lastMode === 'focus') { setPreset(10, 'break', true); startTimer(); }
      else { setPreset(30, 'focus', true); startTimer(); }
      return;
    }
    startTimer();
  });
  resetBtn.addEventListener('click', resetTimer);

  presets.addEventListener('click', function (e) {
    var btn = e.target.closest('button');
    if (!btn) return;
    setPreset(Number(btn.dataset.min), btn.dataset.mode);
  });

  /* ---------- 쳐짐 모드 ---------- */
  function isSlump() {
    var s = store.get(K_SLUMP, null);
    return !!(s && s.date === todayKey());
  }
  function applySlump() {
    var on = isSlump();
    coach.classList.toggle('slump', on);
    slumpBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    slumpBtn.textContent = on ? '조금 나아졌어요' : '지금 좀 쳐져요';
    slumpNote.hidden = !on;
  }
  slumpBtn.addEventListener('click', function () {
    var on = !isSlump();
    store.set(K_SLUMP, on ? { date: todayKey() } : null);
    applySlump();
    say(on ? MSG.slumpOn : MSG.slumpOff);
  });
  cheerBtn.addEventListener('click', function () {
    say(isSlump() ? MSG.slump : MSG.cheer);
  });

  /* ---------- 상단 탭 바에 말풍선이 잘리지 않게 ---------- */
  (function setupCoachTuck() {
    var tabbar = $('.tabbar');
    if (!coach || !bubble || !tabbar) return;
    var tucked = false;
    var queued = false;
    function check() {
      queued = false;
      if (coach.offsetParent === null) {
        /* 다른 탭을 보는 중에는 숨김 표시를 풀어 둬요. */
        if (tucked) { tucked = false; coach.classList.remove('tucked'); }
        return;
      }
      var barBottom = tabbar.getBoundingClientRect().bottom;
      var bubbleTop = bubble.getBoundingClientRect().top;
      /* 탭 바 아래로 조금이라도 들어가면 통째로 숨겨요. 다시 내려오면 온전히 보여 줘요. */
      var next = tucked ? bubbleTop < barBottom + 1 : bubbleTop < barBottom - 1;
      if (next === tucked) return;
      tucked = next;
      coach.classList.toggle('tucked', tucked);
    }
    function schedule() {
      if (queued) return;
      queued = true;
      (window.requestAnimationFrame ? window.requestAnimationFrame(check) : setTimeout(check, 16));
    }
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    window.addEventListener('orientationchange', schedule);
    window.addEventListener('load', schedule);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(schedule).catch(function () {});
    if (typeof ResizeObserver !== 'undefined') {
      try { new ResizeObserver(schedule).observe(bubble); } catch (e) {}
    }
    schedule();
  })();

  /* ---------- 아직 안 적은 블록 ---------- */
  function blockId(p) {
    return Math.round(p.startMs / 60000) + ':' + Math.round(p.endMs / 60000);
  }
  function persistPending() {
    store.set(K_PENDING, pending);
  }
  function focusPending() {
    var list = pending.filter(function (p) { return !isBreakBlock(p); });
    if (list.length !== pending.length) { pending = list; persistPending(); }
    return list;
  }
  function firstPending() {
    var list = focusPending();
    return list.length ? list[0] : null;
  }
  function addPending(block) {
    if (!block || !block.startMs || !block.endMs || block.endMs <= block.startMs) return;
    if (isBreakBlock(block)) return;
    var id = blockId(block);
    for (var i = 0; i < pending.length; i++) {
      if (blockId(pending[i]) === id) { renderPending(); return; }
    }
    pending.push({ startMs: block.startMs, endMs: block.endMs, mode: 'focus' });
    if (pending.length > 12) pending = pending.slice(-12);
    persistPending();
    renderPending();
  }
  function findPendingId(startMs, endMs) {
    var id = Math.round(startMs / 60000) + ':' + Math.round(endMs / 60000);
    for (var i = 0; i < pending.length; i++) {
      if (blockId(pending[i]) === id) return id;
    }
    return '';
  }
  /* 방금 끝낸 집중 세션이 아직 기록되지 않았으면 그 대기 블록을 돌려줘요. */
  var doneRecordedAt = 0;
  function doneFocusBlock() {
    if (!T.done || T.lastMode !== 'focus' || T.mode === 'break') return null;
    var end = T.completedAt || 0;
    if (!end) return null;
    for (var i = pending.length - 1; i >= 0; i--) {
      var p = pending[i];
      if (isBreakBlock(p)) continue;
      if (Math.abs(p.endMs - end) <= 60000) return p;
    }
    return null;
  }
  function renderDoneCta() {
    var block = doneFocusBlock();
    var show = !!block;
    if (logDoneBtn) logDoneBtn.hidden = !show;
    if (bubbleLogBtn) bubbleLogBtn.hidden = !show;
    var justSaved = !!(T.done && T.lastMode === 'focus' && T.mode !== 'break' && !show &&
      doneRecordedAt && T.completedAt === doneRecordedAt);
    if (doneSavedEl) doneSavedEl.hidden = !justSaved;
    var card = $('#timerCard');
    if (card) card.classList.toggle('doneFocus', show);
  }
  function openDoneFocus() {
    var p = doneFocusBlock();
    if (!p) { renderDoneCta(); return; }
    var id = blockId(p);
    openRecord({ startMs: p.startMs, endMs: p.endMs, mode: 'focus', pendingId: id, voice: true });
  }
  if (logDoneBtn) logDoneBtn.addEventListener('click', openDoneFocus);
  if (bubbleLogBtn) bubbleLogBtn.addEventListener('click', openDoneFocus);
  function pendingMins(p) {
    return Math.max(1, Math.round((p.endMs - p.startMs) / 60000));
  }
  /* 오늘이면 빈 글자, 어제면 '어제', 그 앞이면 '1/1' 꼴로 보여 줘요. */
  function dayTag(ms) {
    var d = new Date(ms);
    var key = todayKey(d);
    if (key === todayKey()) return '';
    var y = new Date();
    y.setDate(y.getDate() - 1);
    if (key === todayKey(y)) return '어제';
    return (d.getMonth() + 1) + '/' + d.getDate();
  }
  function dropPendingFor(rec, pendingId) {
    /* 목록에서 고른 블록은 그 블록 하나만 대기 줄에서 빼요. */
    if (pendingId) {
      var beforeId = pending.length;
      pending = pending.filter(function (p) { return blockId(p) !== pendingId; });
      if (pending.length !== beforeId) { persistPending(); renderPending(); return; }
    }
    if (!rec || !rec.start || !rec.end) return;
    var s = hhmmToMin(rec.start);
    var e = hhmmToMin(rec.end);
    var before = pending.length;
    pending = pending.filter(function (p) {
      var a = new Date(p.startMs), b = new Date(p.endMs);
      if (rec.date && todayKey(a) !== rec.date) return true;
      var ps = a.getHours() * 60 + a.getMinutes();
      var pe = b.getHours() * 60 + b.getMinutes();
      return Math.abs(ps - s) > 3 || Math.abs(pe - e) > 3;
    });
    if (pending.length !== before) { persistPending(); renderPending(); }
  }
  function dismissPending(id) {
    var idx = -1;
    for (var i = 0; i < pending.length; i++) {
      if (blockId(pending[i]) === id) { idx = i; break; }
    }
    if (idx < 0) return;
    var item = pending[idx];
    pending.splice(idx, 1);
    persistPending();
    renderPending();
    var wasDoneBlock = !!(T.done && T.completedAt && Math.abs(item.endMs - T.completedAt) <= 60000);
    if (wasDoneBlock) { T.doneHandledAt = T.completedAt; persistTimer(); }
    toastUndo('이 블록을 지웠어요', '되돌리기', function () {
      for (var j = 0; j < pending.length; j++) {
        if (blockId(pending[j]) === blockId(item)) return;
      }
      pending.push(item);
      pending.sort(function (a, b) { return a.startMs - b.startMs; });
      persistPending();
      if (wasDoneBlock && T.doneHandledAt === T.completedAt) { T.doneHandledAt = 0; persistTimer(); }
      renderPending();
      toast('되돌렸어요');
    });
  }
  function sweepPending() {
    // 캘린더에서 가져온 기록이 이미 그 시간을 덮고 있으면 다시 물어보지 않아요.
    var today = todayKey();
    var before = pending.length;
    pending = pending.filter(function (p) {
      var a = new Date(p.startMs);
      if (todayKey(a) !== today) return true;
      var ps = a.getHours() * 60 + a.getMinutes();
      var pe = ps + Math.round((p.endMs - p.startMs) / 60000);
      for (var i = 0; i < records.length; i++) {
        var r = records[i];
        if (r.date !== today) continue;
        var rs = hhmmToMin(r.start);
        if (Math.abs(rs - ps) <= 3 && Math.abs(rs + r.minutes - pe) <= 3) return false;
      }
      return true;
    });
    if (pending.length !== before) { persistPending(); renderPending(); }
  }
  var pendingExpanded = false;
  function renderPending() {
    if (!pendingCard || !pendingList) return;
    var list = focusPending();
    pendingList.innerHTML = '';
    if (!list.length) {
      pendingCard.hidden = true;
      if (pendingMore) pendingMore.hidden = true;
      if (pendingWhen) pendingWhen.hidden = true;
      pendingExpanded = false;
      renderDoneCta();
      return;
    }
    pendingCard.hidden = false;
    /* 새 블록이 위로 오게 최신순으로 보여 줘요. */
    var sorted = list.slice().sort(function (a, b) { return b.startMs - a.startMs; });
    if (sorted.length <= 3) pendingExpanded = false;
    var shown = pendingExpanded ? sorted : sorted.slice(0, 3);

    if (sorted.length === 1) {
      var only = sorted[0];
      var onlyTag = dayTag(only.startMs);
      pendingTitle.textContent = (onlyTag ? onlyTag + ' ' : '방금 ') + pendingMins(only) + '분, 아직 안 적었어요';
    } else {
      pendingTitle.textContent = '아직 안 적은 집중 블록 ' + sorted.length + '개';
    }
    if (pendingWhen) {
      var sub = sorted.length > 1 ? '적을 것만 눌러서 적어 주세요' : '';
      pendingWhen.textContent = sub;
      pendingWhen.hidden = !sub;
    }

    shown.forEach(function (p) {
      var id = blockId(p);
      var tag = dayTag(p.startMs);
      var range = hhmm(p.startMs) + ' ~ ' + hhmm(p.endMs);
      var who = (tag ? tag + ' ' : '') + range;
      var li = document.createElement('li');
      li.className = 'pendingRow';
      li.setAttribute('data-pid', id);

      if (tag) {
        var dEl = document.createElement('span');
        dEl.className = 'pDate';
        dEl.textContent = tag;
        li.appendChild(dEl);
      }

      var when = document.createElement('span');
      when.className = 'pWhen';
      var tEl = document.createElement('span');
      tEl.className = 'pTime';
      tEl.textContent = range;
      when.appendChild(tEl);
      var mEl = document.createElement('span');
      mEl.className = 'pDur';
      mEl.textContent = pendingMins(p) + '분';
      when.appendChild(mEl);
      li.appendChild(when);

      var go = document.createElement('button');
      go.type = 'button';
      go.className = 'pGo';
      go.setAttribute('data-act', 'log');
      go.setAttribute('aria-label', who + ' 블록 적기');
      go.textContent = '적기';
      li.appendChild(go);

      var drop = document.createElement('button');
      drop.type = 'button';
      drop.className = 'pDrop';
      drop.setAttribute('data-act', 'drop');
      drop.setAttribute('aria-label', who + ' 블록 지우기');
      drop.textContent = '×';
      li.appendChild(drop);

      pendingList.appendChild(li);
    });

    if (pendingMore) {
      if (sorted.length > 3) {
        var rest = sorted.length - shown.length;
        pendingMore.hidden = false;
        pendingMore.textContent = pendingExpanded ? '접기' : '나머지 ' + rest + '개 더 보기';
        pendingMore.setAttribute('aria-expanded', pendingExpanded ? 'true' : 'false');
      } else {
        pendingMore.hidden = true;
        pendingMore.textContent = '';
      }
    }
    renderDoneCta();
  }
  var askedBlocks = {};
  function askPendingOnce() {
    // 화면을 보고 있지 않을 때 끝난 블록은, 돌아왔을 때 한 번만 다시 물어봐요.
    if (!sheet.hidden) return;
    var list = focusPending();
    var p = null;
    /* 대기 목록은 오래된 순이라, 뒤에서부터 방금 끝난 블록을 찾아요. */
    for (var i = list.length - 1; i >= 0; i--) {
      if (Date.now() - list[i].endMs <= 15 * 60 * 1000) { p = list[i]; break; }
    }
    if (!p) return;
    var id = blockId(p);
    if (askedBlocks[id]) return;
    askedBlocks[id] = 1;
    openRecord({ startMs: p.startMs, endMs: p.endMs, mode: 'focus', pendingId: id });
  }
  if (pendingList) {
    pendingList.addEventListener('click', function (ev) {
      var btn = ev.target.closest('button[data-act]');
      if (!btn) return;
      var row = btn.closest('.pendingRow');
      if (!row) return;
      var id = row.getAttribute('data-pid');
      var p = null;
      for (var i = 0; i < pending.length; i++) {
        if (blockId(pending[i]) === id) { p = pending[i]; break; }
      }
      if (!p) { renderPending(); return; }
      if (btn.getAttribute('data-act') === 'drop') { dismissPending(id); return; }
      /* 누른 그 블록의 시작·끝·id를 그대로 기록 시트로 넘겨요. */
      openRecord({ startMs: p.startMs, endMs: p.endMs, mode: 'focus', pendingId: id, voice: true });
    });
  }
  if (pendingMore) {
    pendingMore.addEventListener('click', function () {
      pendingExpanded = !pendingExpanded;
      renderPending();
    });
  }

  /* ---------- 말로 적기 (음성 인식) ---------- */
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  var isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
  var voice = { rec: null, on: false, want: false, base: '', final: '', interim: '', restarts: 0, hard: false };

  var TAG_WORDS = {
    '공부': ['공부', '책', '강의', '노트', '필기', '문제', '시험', '복습', '인강', '국시', '과제', '발표'],
    '도안': ['도안', '그림', '그렸', '드로잉', '타투', '스텐실', '편집'],
    '집안일': ['청소', '빨래', '설거지', '정리', '장보기', '요리', '분리수거', '이불'],
    '휴식': ['쉬', '휴식', '산책', '낮잠', '명상', '눕', '멍'],
    '식사/간식': ['밥', '식사', '먹', '커피', '간식', '점심', '저녁', '아침']
  };

  function idleVoiceLead() {
    if (learnMode) return LEARN_LEAD;
    return SR
      ? '마이크를 누르고 방금 한 일을 말해 주세요. 들은 대로 적어 둘게요.'
      : '방금 한 일을 한 줄로 적어 주세요.';
  }

  function setVoiceUI(on) {
    if (!micBtn) return;
    micBtn.classList.toggle('on', on);
    micBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    micBtn.setAttribute('aria-label', on ? '듣기 멈추기' : '마이크로 말해서 적기');
    if (voiceState) voiceState.hidden = !on;
    if (!voiceLead) return;
    if (on) {
      voiceLead.textContent = isIOS ? '듣고 있어요. 말을 마치면 알아서 멈춰요.' : '듣고 있어요. 다 말했으면 마이크를 한 번 더 눌러 주세요.';
    } else {
      voiceLead.textContent = idleVoiceLead();
    }
  }
  function setVoiceHint(text) {
    if (!voiceHint) return;
    voiceHint.textContent = text || '';
    voiceHint.hidden = !text;
  }
  function voiceText() {
    return [voice.base, voice.final, voice.interim].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim().slice(0, 160);
  }
  function suggestTag(text) {
    var t = String(text || '');
    if (!t) return '';
    var best = '', bestScore = 0;
    for (var tag in TAG_WORDS) {
      var words = TAG_WORDS[tag];
      var score = 0;
      for (var i = 0; i < words.length; i++) {
        if (words[i] && t.indexOf(words[i]) >= 0) score += words[i].length;
      }
      if (score > bestScore) { bestScore = score; best = tag; }
    }
    return best;
  }
  function applyVoiceText(text) {
    if (!text) return;
    recMemo.value = text;
    if (!learnMode && !tagTouched) {
      var tag = suggestTag(text);
      if (tag && tag !== selectedTag && TAGS.indexOf(tag) >= 0) {
        selectedTag = tag;
        renderTags();
      }
    }
  }
  function onSpeech(ev) {
    var fin = '', mid = '';
    for (var i = ev.resultIndex; i < ev.results.length; i++) {
      var res = ev.results[i];
      var piece = res[0] ? String(res[0].transcript || '') : '';
      if (res.isFinal) fin += ' ' + piece;
      else mid += ' ' + piece;
    }
    if (fin.trim()) voice.final = (voice.final + ' ' + fin).replace(/\s+/g, ' ').trim();
    voice.interim = mid.replace(/\s+/g, ' ').trim();
    setVoiceHint('');
    applyVoiceText(voiceText());
  }
  function onSpeechError(ev) {
    var code = ev && ev.error ? ev.error : '';
    if (code === 'aborted') return;
    if (code === 'not-allowed' || code === 'service-not-allowed') {
      voice.hard = true;
      voice.want = false;
      setVoiceHint('마이크를 쓸 수 없어요. 브라우저 설정에서 마이크를 허용해 주세요. 지금은 키보드로 적어도 돼요.');
      return;
    }
    if (code === 'audio-capture') {
      voice.hard = true;
      voice.want = false;
      setVoiceHint('마이크를 찾지 못했어요. 기기 마이크를 확인하거나 키보드로 적어 주세요.');
      return;
    }
    if (code === 'network') {
      voice.hard = true;
      voice.want = false;
      setVoiceHint('음성 인식은 인터넷이 필요해요. 연결을 확인하거나 키보드로 적어 주세요.');
      return;
    }
    if (code === 'no-speech') {
      setVoiceHint('아직 아무 말도 못 들었어요. 조금 가까이에서 다시 말해 주세요.');
      return;
    }
    setVoiceHint('듣는 중에 문제가 생겼어요. 마이크를 다시 눌러 주세요.');
  }
  function runVoice() {
    if (!SR) return;
    if (!voice.rec) {
      var rec;
      try { rec = new SR(); } catch (e) {
        voice.want = false;
        setVoiceHint('마이크를 켜지 못했어요. 키보드로 적어 주세요.');
        return;
      }
      voice.rec = rec;
      rec.lang = 'ko-KR';
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      rec.onstart = function () { voice.on = true; setVoiceUI(true); };
      rec.onresult = onSpeech;
      rec.onerror = onSpeechError;
      rec.onend = function () {
        voice.on = false;
        setVoiceUI(false);
        if (!voice.want || voice.hard) return;
        if (isIOS) {
          // 아이폰은 말이 끝나면 스스로 멈춰요. 다시 누르면 이어서 들을 수 있게 둬요.
          voice.want = false;
          if (voiceText()) setVoiceHint('말이 끝나서 멈췄어요. 저장하거나, 이어서 말하려면 마이크를 한 번 더 눌러 주세요.');
          return;
        }
        if (voice.restarts >= 40) {
          voice.want = false;
          setVoiceHint('오래 들었어요. 이어서 말하려면 마이크를 한 번 더 눌러 주세요.');
          return;
        }
        voice.restarts++;
        setTimeout(function () {
          if (!voice.want || voice.on || !voice.rec) return;
          try { voice.rec.start(); } catch (e) {
            voice.want = false;
            setVoiceUI(false);
            setVoiceHint('듣기를 이어 가지 못했어요. 마이크를 한 번 더 눌러 주세요.');
          }
        }, 400);
      };
    }
    try { voice.rec.start(); } catch (e) {}
  }
  function startVoice() {
    if (!SR) {
      setVoiceHint('이 브라우저에서는 마이크 인식을 지원하지 않아요. 아래 칸에 키보드로 적어 주세요.');
      return;
    }
    if (voice.want) return;
    voice.want = true;
    voice.hard = false;
    voice.restarts = 0;
    voice.base = (recMemo.value || '').trim();
    voice.final = '';
    voice.interim = '';
    setVoiceHint('');
    runVoice();
  }
  function stopVoice(byUser) {
    voice.want = false;
    if (voice.rec && voice.on) {
      try { voice.rec.stop(); } catch (e) {}
    }
    voice.on = false;
    setVoiceUI(false);
    if (byUser) {
      var text = voiceText();
      if (text) { recMemo.value = text; setVoiceHint(''); }
      else setVoiceHint('아직 아무 말도 못 들었어요. 마이크를 한 번 더 눌러 말해 주세요.');
    }
  }
  if (micBtn) {
    micBtn.addEventListener('click', function () {
      if (voice.want) stopVoice(true); else startVoice();
    });
  }
  if (recMemo) {
    // 말하는 중에 직접 타이핑하면 마이크를 잠깐 끄어요. 쓴 글을 덮어쓰지 않게.
    recMemo.addEventListener('input', function () {
      if (voice.want) stopVoice(false);
    });
  }
  function setupVoice() {
    if (!micBtn) return;
    if (!SR) {
      micBtn.hidden = true;
      setVoiceHint('이 브라우저는 마이크 인식을 지원하지 않아요. 아래 칸에 키보드로 적어 주세요. 아이폰은 홈 화면 앱 대신 사파리에서 열면 마이크를 쓸 수 있어요.');
    } else if (isIOS) {
      setVoiceHint('아이폰은 말을 마치면 자동으로 멈춰요. 이어서 말하려면 마이크를 한 번 더 눌러 주세요.');
    }
  }

  /* ---------- 기록 ---------- */
  var selectedTag = '공부';
  var lastTag = store.get('susumu.lastTag', '공부');
  if (TAGS.indexOf(lastTag) >= 0) selectedTag = lastTag;
  var tagTouched = false;
  var currentBlock = null;

  function renderTags() {
    tagRow.innerHTML = '';
    TAGS.forEach(function (tag) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = tag;
      b.className = tag === selectedTag ? 'on' : '';
      b.addEventListener('click', function () {
        selectedTag = tag;
        tagTouched = true;
        renderTags();
      });
      tagRow.appendChild(b);
    });
  }

  function updateMins() {
    var m = minutesBetween(recStart.value, recEnd.value);
    recMins.textContent = m > 0 ? m + '분' : '시간 확인';
  }
  recStart.addEventListener('change', updateMins);
  recEnd.addEventListener('change', updateMins);

  function blockTitle(block) {
    var n = Math.max(1, Math.round((block.endMs - block.startMs) / 60000));
    return block.mode === 'break' ? '쉬는 ' + n + '분, 어떻게 보냈어요?' : n + '분 동안 뭐 하셨어요?';
  }

  function updateCalNote() {
    if (!calNote) return;
    if (googleLinked()) {
      var gname = (G && G.calendarName && G.calendarName()) || '스스무 집중 기록';
      calNote.textContent = '저장하면 내 Google 캘린더의 ' + gname + '에 바로 일정으로 들어가요.';
      calNote.classList.add('on');
      if (calConnectBtn) calConnectBtn.hidden = true;
    } else if (settings.url) {
      var cal = (settings.calendarId || '').trim();
      calNote.textContent = '저장하면 ' + (cal || '연결한 캘린더') + '에 바로 일정으로 들어가요.';
      calNote.classList.add('on');
      if (calConnectBtn) calConnectBtn.hidden = true;
    } else {
      calNote.textContent = '아직 캘린더가 연결되지 않아 이 기기에만 저장돼요.';
      calNote.classList.remove('on');
      if (calConnectBtn) calConnectBtn.hidden = false;
    }
  }

  function prepareVoiceHint() {
    if (!micBtn || micBtn.hidden) {
      setVoiceHint('이 브라우저는 마이크 인식을 지원하지 않아요. 아래 칸에 키보드로 적어 주세요.');
    } else if (isIOS && !voice.want) {
      setVoiceHint('아이폰은 말을 마치면 자동으로 멈춰요. 이어서 말하려면 마이크를 한 번 더 눌러 주세요.');
    } else if (!voice.want) {
      setVoiceHint('');
    }
  }

  function openRecord(opts) {
    opts = opts || {};
    var block;
    if (opts.startMs && opts.endMs) {
      block = { startMs: opts.startMs, endMs: opts.endMs, mode: opts.mode || 'focus' };
      block.pendingId = opts.pendingId || findPendingId(block.startMs, block.endMs);
    } else if (opts.now) {
      block = { startMs: Date.now() - T.duration, endMs: Date.now(), mode: T.mode };
      block.pendingId = '';
    } else if (T.sessionStart) {
      block = { startMs: T.sessionStart, endMs: Date.now(), mode: T.mode };
      block.pendingId = '';
    } else if (firstPending()) {
      var fp = firstPending();
      block = { startMs: fp.startMs, endMs: fp.endMs, mode: fp.mode, pendingId: blockId(fp) };
    } else {
      block = { startMs: Date.now() - T.duration, endMs: Date.now(), mode: T.mode };
      block.pendingId = '';
    }
    currentBlock = block;
    currentBlock.mode = 'focus';
    voice.final = ''; voice.interim = ''; voice.base = '';
    setSheetMode('record');
    recStart.value = hhmm(block.startMs);
    recEnd.value = hhmm(block.endMs);
    recMemo.value = '';
    tagTouched = false;
    selectedTag = TAGS.indexOf(lastTag) >= 0 ? lastTag : '공부';
    renderTags();
    updateMins();
    if (sheetTitle) {
      var tagHead = dayTag(block.startMs);
      sheetTitle.textContent = (tagHead ? tagHead + ' ' : '') + blockTitle(block);
    }
    if (voiceLead) {
      voiceLead.textContent = SR
        ? '마이크를 누르고 방금 한 일을 말해 주세요. 들은 대로 적어 둘게요.'
        : '방금 한 일을 한 줄로 적어 주세요.';
    }
    prepareVoiceHint();
    updateCalNote();
    sheet.hidden = false;
    document.body.style.overflow = 'hidden';
    if (opts.voice && SR) {
      if (isIOS) startVoice();
      else setTimeout(function () { if (!sheet.hidden && !voice.want) startVoice(); }, 260);
    }
  }
  function closeRecord() {
    stopVoice(false);
    if (currentBlock) askedBlocks[blockId(currentBlock)] = 1;
    sheet.hidden = true;
    document.body.style.overflow = '';
    learnSlot = null;
    setSheetMode('record');
  }
  addRecordBtn.addEventListener('click', function () { openRecord({ now: true }); });
  if (learnAddBtn) {
    learnAddBtn.addEventListener('click', function () { openLearned({ auto: false }); });
  }
  saveRecBtn.addEventListener('click', function () {
    if (learnMode) saveLearned(); else saveRecord();
  });
  if (calConnectBtn) {
    calConnectBtn.addEventListener('click', function () {
      closeRecord();
      openSettings();
    });
  }

  function saveRecord() {
    var s = recStart.value, e = recEnd.value;
    if (!s || !e) { toast('시작과 끝 시간을 적어 주세요'); return; }
    var m = minutesBetween(s, e);
    if (!m) { toast('끝 시간이 시작보다 늦어야 해요'); return; }
    if (m > 24 * 60) { toast('시간을 한 번 더 확인해 주세요'); return; }
    var memoText = (recMemo.value || '').trim();
    if (voice.want) memoText = voiceText() || memoText;
    var usedVoice = !!voiceText();
    stopVoice(false);
    /* 어제 남은 블록을 적으면 그 블록이 있던 날짜로 저장해요. */
    var pid = currentBlock && currentBlock.pendingId ? currentBlock.pendingId : '';
    var recDate = currentBlock && currentBlock.startMs ? todayKey(new Date(currentBlock.startMs)) : todayKey();
    var recTag = currentBlock && currentBlock.startMs ? dayTag(currentBlock.startMs) : '';
    var rec = {
      id: 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      date: recDate,
      start: s,
      end: e,
      minutes: m,
      tag: selectedTag,
      memo: memoText,
      createdAt: Date.now(),
      sync: 'local'
    };
    lastTag = selectedTag;
    store.set('susumu.lastTag', lastTag);
    var doneWas = doneFocusBlock();
    var doneAt = T.completedAt;
    records.push(rec);
    sortRecords();
    saveRecords();
    dropPendingFor(rec, pid);
    if (doneWas && doneAt && !doneFocusBlock()) {
      doneRecordedAt = doneAt;
      T.doneHandledAt = doneAt;
      persistTimer();
      renderDoneCta();
    }
    renderRecords();
    say(MSG.recordSaved);
    toast((recTag ? recTag + ' 기록으로 적었어요' : '기록했어요') + (calConnected() ? '. 캘린더로 보내는 중' : ''));
    if (calConnected()) syncRecord(rec);
    if (rec.tag === '공부') {
      // 공부 기록을 저장하면 같은 시트를 "배운 것" 질문으로 한 번 더 열어요.
      openLearned({
        auto: true,
        voice: usedVoice,
        slot: { date: rec.date, start: rec.start, end: rec.end, minutes: rec.minutes, recordId: rec.id }
      });
    } else {
      closeRecord();
    }
  }

  function sortRecords() {
    records.sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      return a.start < b.start ? -1 : a.start > b.start ? 1 : 0;
    });
  }
  function saveRecords() {
    try { localStorage.setItem(K_RECORDS, JSON.stringify(records)); } catch (e) {}
  }

  function tagEl(tag) {
    var el = document.createElement('span');
    el.className = 'recTag' + (TAG_CLASS[tag] ? ' ' + TAG_CLASS[tag] : '');
    el.textContent = tag;
    return el;
  }

  function renderRecords() {
    var today = todayKey();
    var list = records.filter(function (r) { return r.date === today; });
    recList.innerHTML = '';
    emptyEl.hidden = list.length > 0;
    var total = 0;
    list.forEach(function (r) {
      total += r.minutes;
      var li = document.createElement('li');

      var t = document.createElement('div');
      t.className = 'recTime';
      var b1 = document.createElement('b'); b1.textContent = r.start;
      t.appendChild(b1);
      t.appendChild(document.createTextNode('~' + r.end));

      var main = document.createElement('div');
      main.className = 'recMain';
      main.appendChild(tagEl(r.tag));
      var memo = document.createElement('span');
      memo.className = 'recMemo';
      memo.textContent = r.memo || '메모 없음';
      main.appendChild(memo);

      var end = document.createElement('div');
      end.className = 'recEnd';
      var mm = document.createElement('span');
      mm.className = 'recMin';
      mm.textContent = r.minutes + '분';
      end.appendChild(mm);

      if (calConnected()) {
        var badge = document.createElement('span');
        badge.className = 'recBadge ' + (r.sync === 'synced' ? 'ok' : r.sync === 'failed' ? 'fail' : r.sync === 'sending' ? 'sending' : 'local');
        badge.textContent = r.sync === 'synced' ? '캘린더' : r.sync === 'failed' ? '전송 실패' : r.sync === 'sending' ? '보내는 중' : r.sync === 'sent' ? '전송함' : '이 기기';
        end.appendChild(badge);
        if (r.sync === 'failed') {
          var retry = document.createElement('button');
          retry.type = 'button';
          retry.className = 'retry';
          retry.textContent = '다시 보내기';
          retry.addEventListener('click', function () { syncRecord(r); });
          end.appendChild(retry);
        }
      }

      var del = document.createElement('button');
      del.type = 'button';
      del.className = 'del';
      del.textContent = '삭제';
      del.addEventListener('click', function () {
        var onCalendar = !!r.eventId || r.source === 'calendar';
        records = records.filter(function (x) { return x.id !== r.id; });
        saveRecords();
        renderRecords();
        toast(onCalendar ? '이 기기에서만 지웠어요. 캘린더 일정은 그대로예요' : '지웠어요');
      });
      end.appendChild(del);

      li.appendChild(t);
      li.appendChild(main);
      li.appendChild(end);
      recList.appendChild(li);
    });
    todayTotal.textContent = list.length ? list.length + '블록 ' + total + '분' : '0블록';
    syncNote.textContent = googleLinked()
      ? 'Google 캘린더와 연결돼 있어요. 저장하면 바로 보내고, 열 때 오늘 기록을 가져와요.'
      : (settings.url
        ? '캘린더와 연결돼 있어요. 저장하면 바로 보내고, 열 때 오늘 기록을 가져와요.'
        : '설정에서 Google 로그인을 하면 기록이 내 캘린더에 자동으로 들어가요.');
    syncNote.classList.toggle('on', calConnected());
    if (syncRow) syncRow.hidden = !calConnected();
  }

  /* ---------- 배운 것: 공부 기록 뒤 한 줄 질문 → 캘린더 [배운 것] ---------- */
  var LEARN_LEAD = '한 줄로 툭 말하거나 적어 주세요. (나중에 적을 수도 있어요)';
  var LEARN_PLACEHOLDER = '예: 심방세동 항응고 기준';
  var LEARN_AI_NOTE = '켜면 말한 내용에서 핵심 용어만 남겨 한 줄로 다듬어요.';
  var LEARN_NO_AI = '스피치 탭 설정에 AI 키를 넣으면 핵심만 자동으로 다듬어요. 지금은 말한 내용 그대로 저장돼요.';
  var LEARN_AI_SYSTEM = [
    '너는 의대생 공부 기록을 한 줄로 다듬는 도우미다.',
    '규칙:',
    '1. 사용자가 말하거나 적은 내용에서 의학·공부 핵심 용어와 개념만 남겨 한국어 한 줄로 다시 쓴다.',
    '2. 공백을 포함해 75자 이하로 짧게 쓴다.',
    '3. 인사, 감탄, 군더더기, 이모지, 가운뎃점(·), 볼드(**), 롱하이픈(—, –), 따옴표, 목록 표시는 쓰지 않는다.',
    '4. 내용을 보태거나 추측하지 않는다. 사용자가 말한 것만 요약·정리한다.',
    '5. 한 줄만 출력한다. 요약이라거나 정리했다는 말을 앞에 붙이지 않는다.'
  ].join('\n');

  var learnMode = false;
  var learnSlot = null;
  var learnBusy = false;
  var learnSeq = 0;

  function persistLearned() {
    store.set(K_LEARNED, learned);
  }
  function aiCfg() {
    var ai = window.SusumuAI;
    if (!ai || !ai.config) return null;
    var c = ai.config();
    return c && c.key ? c : null;
  }
  function learnAiPref() {
    return store.get(K_LEARN_AI, true) !== false;
  }
  function setLearnStatus(text) {
    if (!learnStatus) return;
    learnStatus.textContent = text || '';
    learnStatus.hidden = !text;
  }
  function paintLearnAI() {
    if (!learnAiRow || !learnAiToggle || !learnAiNote) return;
    var cfg = aiCfg();
    if (!cfg) {
      learnAiToggle.checked = false;
      learnAiToggle.disabled = true;
      learnAiNote.textContent = LEARN_NO_AI;
      return;
    }
    learnAiToggle.disabled = false;
    learnAiToggle.checked = learnAiPref();
    learnAiNote.textContent = LEARN_AI_NOTE;
  }
  if (learnAiToggle) {
    learnAiToggle.addEventListener('change', function () {
      store.set(K_LEARN_AI, !!learnAiToggle.checked);
    });
  }

  function setSheetMode(mode) {
    learnMode = mode === 'learned';
    learnSeq++;
    learnBusy = false;
    sheet.classList.toggle('learned', learnMode);
    if (recTimeRow) recTimeRow.hidden = learnMode;
    if (tagRow) tagRow.hidden = learnMode;
    if (learnAiRow) learnAiRow.hidden = !learnMode;
    setLearnStatus('');
    if (saveRecBtn) {
      saveRecBtn.disabled = false;
      saveRecBtn.textContent = learnMode ? '캘린더에 저장' : '저장';
    }
    if (skipRecBtn) skipRecBtn.textContent = learnMode ? '건너뛰기' : '나중에';
    if (recMemo) recMemo.placeholder = learnMode ? LEARN_PLACEHOLDER : '예: 외래 정리하고 문제 풀었어요';
    if (voiceLead) voiceLead.textContent = idleVoiceLead();
    if (learnMode) paintLearnAI();
  }

  function latestTodayRecord() {
    var today = todayKey();
    var best = null, study = null;
    for (var i = 0; i < records.length; i++) {
      var r = records[i];
      if (r.date !== today || !r.start || !r.end) continue;
      if (!best || r.start >= best.start) best = r;
      if (r.tag === '공부' && (!study || r.start >= study.start)) study = r;
    }
    return study || best;
  }
  function slotFromNow() {
    var now = new Date();
    var s = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes(), 0);
    var e = new Date(s.getTime() + 60000);
    return { date: todayKey(s), start: hhmm(s.getTime()), end: hhmm(e.getTime()), minutes: 1, recordId: '' };
  }

  function openLearned(opts) {
    opts = opts || {};
    var slot = opts.slot;
    if (!slot) {
      var last = latestTodayRecord();
      slot = last
        ? { date: last.date, start: last.start, end: last.end, minutes: last.minutes, recordId: last.id }
        : slotFromNow();
    }
    learnSlot = {
      date: slot.date || todayKey(),
      start: slot.start,
      end: slot.end,
      minutes: Math.max(1, Number(slot.minutes) || 30),
      recordId: slot.recordId || ''
    };
    setSheetMode('learned');
    var n = learnSlot.minutes;
    if (sheetTitle) sheetTitle.textContent = opts.auto ? ('방금 ' + n + '분에서 뭐 배웠어요?') : '오늘 뭐 배웠어요?';
    recMemo.value = '';
    setVoiceHint('');
    updateCalNote();
    sheet.hidden = false;
    document.body.style.overflow = 'hidden';
    if (opts.voice && SR) {
      if (isIOS) startVoice();
      else setTimeout(function () { if (!sheet.hidden && learnMode && !voice.want) startVoice(); }, 260);
    }
    try { recMemo.focus({ preventScroll: true }); } catch (e) {}
  }

  function stripEmoji(s) {
    return String(s || '')
      .replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, '')
      .replace(/[\u2600-\u27BF\uFE0F\u200D\u2B00-\u2BFF]/g, '');
  }
  function cutChars(s, max) {
    var t = String(s || '').trim();
    if (t.length <= max) return t;
    var cut = t.slice(0, max);
    var sp = cut.lastIndexOf(' ');
    if (sp >= Math.floor(max * 0.6)) cut = cut.slice(0, sp);
    return cut.replace(/[\s,]+$/g, '').trim();
  }
  /* 키가 없거나 AI가 실패했을 때: 앞뒤 공백·앞머리 군말(어/음/그)을 걷어내고 80자로 잘라요. */
  var LEARN_FILLER = /^(?:어+음*|음+어*|아+|그|어+)(?:\s*[,，]\s*|\s+)/;
  function cleanLearnedText(raw) {
    var s = String(raw || '').replace(/\s+/g, ' ').trim();
    var prev;
    do {
      prev = s;
      s = s.replace(LEARN_FILLER, '').trim();
    } while (s !== prev);
    return cutChars(s, 80);
  }
  /* AI가 준 한 줄에서 금지 기호·마크다운을 걷어내고 75자 이하로 맞춰요. */
  function sanitizeLearnedLine(raw, max) {
    var s = String(raw || '').replace(/```[a-zA-Z]*/g, ' ');
    var lines = s.split(/\r?\n/).map(function (x) { return x.trim(); }).filter(Boolean);
    s = lines.length ? lines[0] : '';
    s = stripEmoji(s);
    s = s.replace(/\*\*|__|`|~~/g, '');
    s = s.replace(/^\s*(?:[-*•>]+|\d+[.)])\s*/, '');
    s = s.replace(/^\s*["'“”‘’]+|["'“”‘’]+\s*$/g, '');
    s = s.replace(/^\s*(?:한\s*줄\s*)?(?:요약|정리|핵심)\s*[:：]\s*/, '');
    s = s.replace(/\s*[·ㆍ•｜|]\s*/g, ', ');
    s = s.replace(/\s*[—–]\s*/g, ', ');
    s = s.replace(/(?:,\s*){2,}/g, ', ');
    s = s.replace(/\s+/g, ' ').trim();
    s = s.replace(/^[\s,]+|[\s,]+$/g, '');
    return cutChars(s, max || 75);
  }
  function refineLearned(raw, cfg) {
    var ai = window.SusumuAI;
    if (!ai || !ai.chat) return Promise.reject(new Error('AI 없음'));
    return ai.chat(cfg, [
      { role: 'system', content: LEARN_AI_SYSTEM },
      { role: 'user', content: '원문: ' + raw }
    ], { temperature: 0.2, maxTokens: 120, timeout: 12000 });
  }

  function afterLearn(seq, text, raw, aiUsed, wait) {
    setTimeout(function () {
      if (seq !== learnSeq || !learnMode) return;
      learnBusy = false;
      if (saveRecBtn) saveRecBtn.disabled = false;
      commitLearned(text, raw, aiUsed);
    }, wait);
  }

  function saveLearned() {
    if (learnBusy) return;
    var raw = (recMemo.value || '').trim();
    if (voice.want) raw = voiceText() || raw;
    if (!raw) { toast('배운 것을 한 줄 적어 주세요'); return; }
    stopVoice(false);
    var cfg = aiCfg();
    var useAI = !!(cfg && learnAiPref());
    if (!useAI) {
      setLearnStatus('');
      commitLearned(cleanLearnedText(raw), raw, false);
      return;
    }
    var seq = ++learnSeq;
    learnBusy = true;
    if (saveRecBtn) { saveRecBtn.disabled = true; saveRecBtn.textContent = '다듬는 중…'; }
    setLearnStatus('AI가 핵심만 다듬는 중이에요');
    refineLearned(raw, cfg).then(function (line) {
      if (seq !== learnSeq || !learnMode) return;
      var picked = sanitizeLearnedLine(line, 75);
      if (!picked) throw new Error('빈 응답');
      recMemo.value = picked;
      if (saveRecBtn) saveRecBtn.textContent = '저장할게요';
      setLearnStatus('AI가 다듬은 한 줄이에요. 이대로 저장할게요');
      afterLearn(seq, picked, raw, true, 700);
    }).catch(function () {
      if (seq !== learnSeq || !learnMode) return;
      if (saveRecBtn) saveRecBtn.textContent = '캘린더에 저장';
      var fallback = cleanLearnedText(raw);
      recMemo.value = fallback;
      setLearnStatus('AI가 응답하지 않아 말한 내용 그대로 정리했어요');
      afterLearn(seq, fallback, raw, false, 700);
    });
  }

  function commitLearned(text, raw, aiUsed) {
    var slot = learnSlot || slotFromNow();
    var date = slot.date || todayKey();
    var line = cutChars(String(text || '').trim(), 80);
    if (!line) line = cutChars(cleanLearnedText(raw), 80);
    if (!line) { toast('배운 것을 한 줄 적어 주세요'); return; }
    var item = {
      id: 'l' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      date: date,
      start: slot.start,
      end: slot.end,
      minutes: Math.max(1, Number(slot.minutes) || 1),
      text: line,
      raw: String(raw || '').trim().slice(0, 160),
      ai: !!aiUsed,
      blockRecId: slot.recordId || '',
      createdAt: Date.now(),
      sync: calConnected() ? 'sending' : 'local'
    };
    learned.push(item);
    persistLearned();
    renderLearned();
    closeRecord();
    if (calConnected()) {
      toast('배운 것을 캘린더로 보내는 중');
      syncLearned(item);
    } else {
      toast('배운 것을 이 기기에 저장했어요');
    }
  }

  function learnedPayload(it) {
    var text = String(it.text || '').slice(0, 80);
    return {
      source: 'susumu',
      id: it.id,
      title: '[배운 것] ' + text,
      tag: '배운 것',
      memo: text,
      date: it.date,
      start: isoFromLocal(it.date, it.start, false),
      end: isoFromLocal(it.date, it.end, hhmmToMin(it.end) < hhmmToMin(it.start)),
      minutes: Math.max(1, Number(it.minutes) || 1),
      calendarId: settings.calendarId || '',
      eventId: it.eventId || ''
    };
  }
  function findLearned(id) {
    for (var i = 0; i < learned.length; i++) if (learned[i].id === id) return learned[i];
    return null;
  }
  function postLearned(it) {
    if (googleLinked()) {
      return G.pushPayload(learnedPayload(it), { popup: settings.googlePopup !== false });
    }
    if (!settings.url) return Promise.resolve({ status: 'local' });
    return sendPayload(settings.url, learnedPayload(it));
  }
  function syncLearned(it) {
    if (!calConnected()) return;
    it.sync = 'sending';
    persistLearned();
    renderLearned();
    postLearned(it).then(function (result) {
      var fresh = findLearned(it.id) || it;
      fresh.sync = result.status;
      if (result.eventId) fresh.eventId = result.eventId;
      persistLearned();
      renderLearned();
      if (result.status === 'synced') toast('배운 것을 캘린더에 넣었어요');
      else if (result.status === 'sent') toast('캘린더로 보냈어요. 결과는 확인하지 못했어요');
      else if (result.error === 'auth') { toast('Google 로그인이 만료됐어요. 설정에서 다시 로그인해 주세요'); paintGoogleCard(); }
      else toast('배운 것을 캘린더로 못 보냈어요');
    });
  }

  function renderLearned() {
    if (!learnList) return;
    var today = todayKey();
    var list = learned.filter(function (x) { return x.date === today; });
    list.sort(function (a, b) {
      if (a.start !== b.start) return a.start < b.start ? -1 : 1;
      return (a.createdAt || 0) - (b.createdAt || 0);
    });
    learnList.innerHTML = '';
    if (learnEmpty) learnEmpty.hidden = list.length > 0;
    list.forEach(function (x) {
      var li = document.createElement('li');

      var tm = document.createElement('span');
      tm.className = 'learnTime';
      tm.textContent = x.start || '';
      li.appendChild(tm);

      var main = document.createElement('span');
      main.className = 'learnMain';
      if (x.ai) {
        var mark = document.createElement('span');
        mark.className = 'learnAiMark';
        mark.textContent = 'AI';
        main.appendChild(mark);
      }
      var tx = document.createElement('span');
      tx.className = 'learnText';
      tx.textContent = x.text;
      main.appendChild(tx);
      li.appendChild(main);

      var end = document.createElement('span');
      end.className = 'learnEnd';
      if (calConnected()) {
        var badge = document.createElement('span');
        badge.className = 'recBadge ' + (x.sync === 'synced' ? 'ok' : x.sync === 'failed' ? 'fail' : x.sync === 'sending' ? 'sending' : 'local');
        badge.textContent = x.sync === 'synced' ? '캘린더' : x.sync === 'failed' ? '전송 실패' : x.sync === 'sending' ? '보내는 중' : x.sync === 'sent' ? '전송함' : '이 기기';
        end.appendChild(badge);
        if (x.sync === 'failed') {
          var retry = document.createElement('button');
          retry.type = 'button';
          retry.className = 'retry';
          retry.textContent = '다시 보내기';
          retry.addEventListener('click', function () { syncLearned(x); });
          end.appendChild(retry);
        }
      }
      var del = document.createElement('button');
      del.type = 'button';
      del.className = 'del';
      del.textContent = '삭제';
      del.addEventListener('click', function () {
        var onCalendar = !!x.eventId || x.source === 'calendar';
        learned = learned.filter(function (y) { return y.id !== x.id; });
        persistLearned();
        renderLearned();
        toast(onCalendar ? '이 기기에서만 지웠어요. 캘린더 일정은 그대로예요' : '지웠어요');
      });
      end.appendChild(del);
      li.appendChild(end);

      learnList.appendChild(li);
    });
  }

  /* 캘린더에서 읽어온 [배운 것] 일정은 기록 목록·합계가 아니라 이 목록으로 합쳐요. */
  function mergeLearnedItem(start, end, minutes, text, eventId) {
    var today = todayKey();
    var t = cutChars(String(text || '').replace(/^\s*\[배운 것\]\s*/, '').trim(), 80);
    if (!t) return 0;
    var same = null;
    for (var i = 0; i < learned.length; i++) {
      var x = learned[i];
      if (x.date !== today) continue;
      if (eventId && x.eventId && x.eventId === eventId) { same = x; break; }
      if (x.start === start && x.text === t) { same = x; break; }
    }
    if (same) {
      var dirty = false;
      if (same.sync !== 'synced') { same.sync = 'synced'; dirty = true; }
      if (eventId && same.eventId !== eventId) { same.eventId = eventId; dirty = true; }
      return dirty ? 1 : 0;
    }
    learned.push({
      id: 'gl' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      date: today,
      start: start,
      end: end,
      minutes: minutes,
      text: t,
      raw: t,
      ai: false,
      blockRecId: '',
      createdAt: Date.now(),
      sync: 'synced',
      source: 'calendar',
      eventId: eventId
    });
    return 1;
  }

  function copyText(text, done) {
    var fallback = function () {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) {}
      ta.remove();
      done(ok);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { done(true); }).catch(fallback);
    } else {
      fallback();
    }
  }

  copyBtn.addEventListener('click', function () {
    var today = todayKey();
    var list = records.filter(function (r) { return r.date === today; });
    if (!list.length) { toast('오늘 기록이 아직 없어요'); return; }
    var total = 0;
    var lines = [today + ' (' + dayName(today) + ') 스스무 기록'];
    list.forEach(function (r, i) {
      total += r.minutes;
      lines.push((i + 1) + '. ' + r.start + '~' + r.end + ' (' + r.minutes + '분) ' + r.tag + ' | ' + (r.memo || '메모 없음'));
    });
    lines.push('합계 ' + list.length + '블록, ' + total + '분');
    var text = lines.join('\n');

    copyText(text, function (ok) {
      if (ok) { toast('복사했어요'); say(MSG.copied); }
      else { toast('복사가 안 됐어요. 길게 눌러 복사해 주세요'); }
    });
  });

  /* ---------- 캘린더 전송 ---------- */
  function recordTitle(rec) {
    return '[' + rec.tag + '] ' + (rec.memo || rec.minutes + '분 기록');
  }

  function payloadFor(rec, extra) {
    var p = {
      source: 'susumu',
      id: rec.id,
      title: recordTitle(rec),
      tag: rec.tag,
      memo: rec.memo,
      date: rec.date,
      start: isoFromLocal(rec.date, rec.start, false),
      end: isoFromLocal(rec.date, rec.end, hhmmToMin(rec.end) < hhmmToMin(rec.start)),
      minutes: rec.minutes,
      calendarId: settings.calendarId || '',
      eventId: rec.eventId || ''
    };
    if (extra) Object.assign(p, extra);
    return p;
  }

  function postJson(url, body) {
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
      redirect: 'follow'
    });
  }

  function sendPayload(url, payload) {
    return postJson(url, payload).then(function (res) {
      return res.text().then(function (txt) {
        var data = null;
        try { data = JSON.parse(txt); } catch (e) {}
        if (data && data.ok) return { status: 'synced', eventId: data.eventId || '' };
        if (!data && res.ok) return { status: 'synced', eventId: '' };
        return { status: 'failed', error: (data && data.error) || '' };
      });
    }).catch(function () {
      return fetch(url, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload)
      }).then(function () { return { status: 'sent' }; }).catch(function () { return { status: 'failed' }; });
    });
  }

  function postRecord(rec) {
    if (googleLinked()) {
      return G.pushPayload(payloadFor(rec), { popup: settings.googlePopup !== false });
    }
    if (!settings.url) return Promise.resolve({ status: 'local' });
    return sendPayload(settings.url, payloadFor(rec));
  }

  function findRecord(id) {
    for (var i = 0; i < records.length; i++) if (records[i].id === id) return records[i];
    return null;
  }

  function syncRecord(rec) {
    if (!calConnected()) return;
    rec.sync = 'sending';
    saveRecords();
    renderRecords();
    postRecord(rec).then(function (result) {
      var fresh = findRecord(rec.id) || rec;
      fresh.sync = result.status;
      if (result.eventId) fresh.eventId = result.eventId;
      saveRecords();
      renderRecords();
      if (result.status === 'synced') { say(MSG.syncOk); toast('캘린더에 넣었어요'); }
      else if (result.status === 'sent') { toast('캘린더로 보냈어요. 결과는 확인하지 못했어요'); }
      else if (result.error === 'auth') { toast('Google 로그인이 만료됐어요. 설정에서 다시 로그인해 주세요'); paintGoogleCard(); }
      else { say(MSG.syncFail); toast('캘린더 전송이 안 됐어요'); }
    });
  }

  /* ---------- 캘린더에서 가져오기 ---------- */
  var pulling = false;
  var lastPullAt = 0;

  function setSyncState(text, tone) {
    if (!syncState) return;
    syncState.textContent = text;
    syncState.className = 'syncState' + (tone ? ' ' + tone : '');
  }

  function parseJsonSafe(text) {
    try {
      var data = JSON.parse(text);
      if (data && typeof data === 'object') return data;
    } catch (e) {}
    return { ok: false, error: '응답을 읽지 못했어요' };
  }

  function fetchTodayItems() {
    if (googleLinked()) {
      return G.pullToday().then(function (res) {
        if (res && res.ok) return { ok: true, items: res.items || [] };
        return { ok: false, error: (res && res.error) || 'failed' };
      }).catch(function (e) {
        return { ok: false, error: String((e && e.message) || e || 'failed') };
      });
    }
    var date = todayKey();
    var getUrl = settings.url + (settings.url.indexOf('?') >= 0 ? '&' : '?') +
      'date=' + encodeURIComponent(date) + '&t=' + Date.now();
    if (settings.calendarId) getUrl += '&calendarId=' + encodeURIComponent(settings.calendarId);

    return fetch(getUrl, { method: 'GET', redirect: 'follow', cache: 'no-store' })
      .then(function (res) {
        return res.text().then(function (t) { return parseJsonSafe(t); });
      })
      .catch(function () {
        // 브라우저에서 GET이 막힐 때를 위한 길이에요. 스크립트가 같은 내용을 POST로도 돌려줘요.
        return postJson(settings.url, {
          action: 'list',
          source: 'susumu',
          date: date,
          calendarId: settings.calendarId || ''
        }).then(function (res) {
          return res.text().then(function (t) { return parseJsonSafe(t); });
        });
      });
  }

  function mergeCalendarItems(items) {
    var today = todayKey();
    var added = 0, linked = 0, learnedTouched = 0;

    (items || []).forEach(function (it) {
      if (!it || !it.start) return;
      var s = new Date(it.start);
      var e = it.end ? new Date(it.end) : new Date(s.getTime());
      if (isNaN(s.getTime()) || isNaN(e.getTime())) return;

      var start = hhmm(s.getTime());
      var end = hhmm(e.getTime());
      var minutes = Number(it.minutes) || Math.round((e.getTime() - s.getTime()) / 60000);
      if (!minutes || minutes <= 0 || minutes > 24 * 60) return;

      var title = String(it.title || '').trim();
      var tag = String(it.tag || '').trim() || '일정';
      var memo = String(it.note != null ? it.note : title).trim();
      var eventId = String(it.id || '');

      // [배운 것] 일정은 오늘 기록 목록·합계에 넣지 않아요. (합계가 두 배로 늘던 문제 방지)
      if (tag === '배운 것' || /^\s*\[배운 것\]/.test(title)) {
        learnedTouched += mergeLearnedItem(start, end, minutes, memo || title, eventId);
        return;
      }

      var same = null;
      for (var i = 0; i < records.length; i++) {
        var r = records[i];
        if (r.date !== today) continue;
        if (eventId && r.eventId && r.eventId === eventId) { same = r; break; }
        if (r.start === start && r.end === end && recordTitle(r) === title) { same = r; break; }
      }

      if (same) {
        var dirty = false;
        if (same.sync !== 'synced') { same.sync = 'synced'; dirty = true; }
        if (eventId && same.eventId !== eventId) { same.eventId = eventId; dirty = true; }
        if (dirty) linked++;
        return;
      }

      records.push({
        id: 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        date: today,
        start: start,
        end: end,
        minutes: minutes,
        tag: tag,
        memo: memo,
        createdAt: Date.now(),
        sync: 'synced',
        source: 'calendar',
        eventId: eventId
      });
      added++;
    });

    if (learnedTouched) {
      persistLearned();
      renderLearned();
    }
    if (added || linked) {
      sortRecords();
      saveRecords();
      renderRecords();
    }
    return { added: added, linked: linked, learned: learnedTouched };
  }

  function pullFromCalendar(opts) {
    opts = opts || {};
    if (!calConnected()) {
      if (!opts.silent) toast('설정에서 Google 로그인을 하거나 캘린더를 연결해 주세요');
      return Promise.resolve(null);
    }
    if (pulling) return Promise.resolve(null);
    pulling = true;
    if (syncNowBtn) syncNowBtn.disabled = true;

    return fetchTodayItems().then(function (data) {
      if (!data || !data.ok) {
        var authFail = !!(data && data.error === 'auth');
        setSyncState(authFail ? 'Google 로그인이 만료됐어요. 설정에서 다시 로그인해 주세요' : '못 가져왔어요. 설정의 주소를 확인해 주세요', 'fail');
        if (authFail) paintGoogleCard();
        if (!opts.silent) toast(authFail ? 'Google 로그인이 만료됐어요' : '캘린더에서 못 가져왔어요');
        return null;
      }
      var result = mergeCalendarItems(data.items);
      sweepPending();
      lastPullAt = Date.now();
      var stamp = hhmm(lastPullAt);
      if (result.added) {
        setSyncState('오늘 ' + stamp + ' 기준, 캘린더에서 ' + result.added + '개 더 가져왔어요', 'ok');
        toast('캘린더에서 ' + result.added + '개 가져왔어요');
        if (opts.say) say('캘린더에 있던 오늘 기록도 같이 모아 봤어요.');
      } else {
        setSyncState('오늘 ' + stamp + ' 기준으로 캘린더와 맞췄어요', 'ok');
        if (!opts.silent) toast('캘린더와 맞췄어요');
      }
      return result;
    }).catch(function () {
      setSyncState('못 가져왔어요. 설정의 주소를 확인해 주세요', 'fail');
      if (!opts.silent) toast('캘린더에 연결하지 못했어요');
      return null;
    }).then(function (result) {
      pulling = false;
      if (syncNowBtn) syncNowBtn.disabled = false;
      return result;
    });
  }

  if (syncNowBtn) {
    syncNowBtn.addEventListener('click', function () {
      pullFromCalendar({ say: true });
    });
  }

  /* ---------- 기기 간 연결 링크 ---------- */
  function baseUrl() {
    return location.origin + location.pathname.replace(/index\.html$/, '');
  }

  function currentSyncLink() {
    if (!settings.url) return '';
    var link = baseUrl() + '?sync=' + encodeURIComponent(settings.url);
    if (settings.calendarId) link += '&cal=' + encodeURIComponent(settings.calendarId);
    return link;
  }

  function refreshSyncLink() {
    var link = currentSyncLink();
    if (syncLinkBox) syncLinkBox.hidden = !link;
    if (setSyncLink && setSyncLink.value !== link) setSyncLink.value = link;
  }

  function applySyncParam() {
    var search = window.location.search || '';
    if (search.indexOf('sync=') < 0) return false;
    var params = null;
    try { params = new URLSearchParams(search); } catch (e) { return false; }
    var url = (params.get('sync') || '').trim();
    if (!url) return false;
    if (!/^https:\/\//i.test(url)) {
      toast('동기화 링크의 주소를 확인해 주세요');
      return false;
    }
    settings.url = url;
    var cal = (params.get('cal') || '').trim();
    if (cal) settings.calendarId = cal;
    store.set(K_SETTINGS, settings);
    try { history.replaceState(null, '', baseUrl() + location.hash); } catch (e) {}
    renderRecords();
    refreshSyncLink();
    toast('이 기기를 캘린더와 연결했어요');
    return true;
  }

  if (copySyncLink) {
    copySyncLink.addEventListener('click', function () {
      var link = currentSyncLink();
      if (!link) { toast('먼저 웹 앱 URL을 저장해 주세요'); return; }
      copyText(link, function (ok) {
        toast(ok ? '동기화 링크를 복사했어요' : '복사가 안 됐어요. 칸을 길게 눌러 복사해 주세요');
      });
    });
  }

  /* ---------- 휴대폰 알림 (ntfy) ---------- */
  /* 앱을 닫아 둬도 오도록, 30분이 끝날 시각에 ntfy 서버가 보내 주도록 예약해요.
     ntfy.sh는 2026년 12월 16일부터 다른 웹사이트 페이지에서 보내는 알림을 막아서(403),
     설정에 연결해 둔 구글 웹 앱(Apps Script)을 거쳐 보내요. 웹 앱이 없을 때만 ntfy.sh로 바로 보내 봐요.
     공개 서버라 토픽 이름을 아는 사람은 보내고 지울 수 있어요. */
  var NTFY_HOST = 'https://ntfy.sh';
  var K_NTFY_PEND = 'susumu.ntfypend.v1';

  function ntfyTopic() {
    var t = (settings.ntfy || '').trim();
    return /^[A-Za-z0-9_-]{1,64}$/.test(t) ? t : '';
  }
  /* ntfy 앱이나 주소창에서 복사한 값을 그대로 붙여 넣어도 토픽만 남게 해요. */
  function ntfyCleanTopic(v) {
    var s = String(v || '')
      .replace(/^\s+|\s+$/g, '')
      .replace(/\s+/g, '')
      .replace(/^https?:\/\/[^\/]+\/?/i, '')
      .replace(/^[A-Za-z0-9.-]*ntfy\.sh\/?/i, '')
      .replace(/^\/+/, '');
    return s.replace(/\/.*$/, '');
  }
  function ntfyNewSeq() {
    return 'timer-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
  }
  function ntfyPending() {
    var p = store.get(K_NTFY_PEND, null);
    return p && p.seq && p.at ? p : null;
  }
  function ntfySetPending(p) { store.set(K_NTFY_PEND, p || null); }

  /* 설정에 연결해 둔 구글 웹 앱(Apps Script) 주소. 이 웹 앱이 서버 쪽에서 ntfy.sh로 대신 보내 줘요.
     설정 칸에 방금 붙여 넣은 주소(아직 저장 전)도 테스트에 쓸 수 있게 함께 봐요. */
  function ntfyRelayUrl() {
    var re = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec/i;
    var saved = (settings.url || '').trim();
    if (re.test(saved)) return saved;
    var typed = setUrl ? (setUrl.value || '').trim() : '';
    return re.test(typed) ? typed : '';
  }

  /* ntfy.sh는 IP마다 무료 한도가 있어서 구글 서버 IP로 보내면 429가 섞여요.
     웹 앱 안에서도 다시 시도하지만, 429면 웹 앱을 한 번 더 부르며 최대 3번까지 다시 보내요. */
  function ntfyRelay(action, body) {
    var url = ntfyRelayUrl();
    if (!url) return Promise.resolve(null);
    var payload = JSON.stringify(Object.assign({ action: action, source: 'susumu' }, body));
    return new Promise(function (resolve, reject) {
      var tries = 0;
      function once() {
        tries++;
        var init = {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: payload,
          redirect: 'follow'
        };
        var ctl = null, stop = 0;
        if (typeof AbortController !== 'undefined') {
          ctl = new AbortController();
          init.signal = ctl.signal;
          stop = setTimeout(function () { ctl.abort(); }, 30000);
        }
        fetch(url, init).then(function (res) {
          if (stop) clearTimeout(stop);
          return res.text().then(function (txt) {
            var data = null;
            try { data = JSON.parse(txt); } catch (e) {}
            if (data && data.ok) { resolve(data); return; }
            var err = new Error((data && data.error) || ('relay ' + res.status));
            err.status = (data && data.status) || res.status;
            err.detail = (data && data.detail) || '';
            if (err.status === 429 && tries < 3) { setTimeout(once, 800); return; }
            reject(err);
          });
        }, function (err) {
          if (stop) clearTimeout(stop);
          if (tries < 3) { setTimeout(once, 800); return; }
          reject(err);
        });
      }
      once();
    });
  }

  /* 실패 상태 문구 뒤에 붙일 짧은 기술 상세. 예: (ntfy 403 blocked), (Load failed) */
  function ntfyErrNote(err) {
    var s = '';
    if (err && err.name === 'AbortError') s = 'timeout';
    else if (err && err.status && err.status >= 400) s = 'ntfy ' + err.status;
    else if (err && err.message) s = String(err.message);
    if (err && err.detail) s += (s ? ' ' : '') + String(err.detail);
    s = s.replace(/\s+/g, ' ').trim().slice(0, 80);
    return s ? ' (' + s + ')' : '';
  }

  function ntfyCall(url, init) {
    var ctl = null;
    if (typeof AbortController !== 'undefined') {
      ctl = new AbortController();
      init.signal = ctl.signal;
    }
    var stop = ctl ? setTimeout(function () { ctl.abort(); }, 8000) : 0;
    return fetch(url, init).then(function (res) {
      if (stop) clearTimeout(stop);
      return res.text().then(function (txt) {
        if (!res.ok) {
          var err = new Error('ntfy ' + res.status);
          err.status = res.status;
          err.body = txt;
          throw err;
        }
        try { return JSON.parse(txt) || {}; } catch (e) { return {}; }
      });
    }, function (err) {
      if (stop) clearTimeout(stop);
      throw err;
    });
  }

  /* 제목에 한글과 이모지가 들어가서 헤더 대신 JSON으로 보내요.
     구글 웹 앱이 연결돼 있으면 그쪽(서버)에서 ntfy.sh로 보내고, 없으면 예전처럼 브라우저에서 바로 보내 봐요. */
  function ntfySend(msg) {
    var topic = ntfyTopic();
    if (!topic) return Promise.reject(new Error('notopic'));
    var payload = { topic: topic, message: msg.body, title: msg.title, tags: msg.tags || [], priority: 3 };
    if (msg.seq) payload.sequence_id = msg.seq;
    if (msg.at) payload.delay = String(msg.at);
    if (msg.click) payload.click = msg.click;
    if (ntfyRelayUrl()) return ntfyRelay('ntfy', payload);
    return ntfyCall(NTFY_HOST, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
  }

  /* 예약을 지울 때는 DELETE가 아니라 GET /<토픽>/<id>/delete 를 써야 해요.
     DELETE로 지우면 서버가 지운 것처럼 응답만 하고 예약은 그대로 와요(2026-12-15 확인). */
  function ntfyDrop(p) {
    if (!p || !p.seq) return Promise.resolve();
    var topic = p.topic || ntfyTopic();
    if (!topic) return Promise.resolve();
    if (ntfyRelayUrl()) {
      return ntfyRelay('ntfyCancel', { topic: topic, sequence_id: p.seq }).catch(function () {});
    }
    var base = NTFY_HOST + '/' + encodeURIComponent(topic) + '/' + encodeURIComponent(p.seq);
    return ntfyCall(base + '/delete', { method: 'GET' })
      .catch(function () {
        return ntfyCall(base, { method: 'DELETE' }).catch(function () {});
      });
  }

  /* 아직 안 간 예약만 지워요. 이미 간 알림을 지우면 폰에서도 사라져요. */
  function ntfyCancelPending() {
    var p = ntfyPending();
    if (!p) return Promise.resolve();
    ntfySetPending(null);
    if (p.at * 1000 <= Date.now() + 3000) return Promise.resolve();
    var done = ntfyDrop(p);
    ntfyIdle();
    return done;
  }

  function ntfyForgetPending() {
    var p = ntfyPending();
    if (p && p.at * 1000 <= Date.now() + 60000) ntfySetPending(null);
  }

  function ntfyState(text, cls) {
    if (!ntfyStateEl) return;
    ntfyStateEl.textContent = text || '';
    ntfyStateEl.className = 'ntfyState' + (cls ? ' ' + cls : '');
  }
  function ntfyIdle() {
    if (!ntfyTopic()) {
      ntfyState('');
      return;
    }
    if (!ntfyRelayUrl()) {
      ntfyState('휴대폰 알림은 아래 Google Apps Script 웹 앱 URL을 연결해야 보낼 수 있어요.', 'on');
      return;
    }
    var p = ntfyPending();
    if (p && p.at * 1000 > Date.now()) {
      ntfyState('다음 알림은 ' + hhmm(p.at * 1000) + '에 보낼게요.', 'on');
    } else {
      ntfyState('시작을 누르면 끝날 시각에 알림을 예약해요.', 'on');
    }
  }

  function ntfySchedule() {
    if (!ntfyTopic() || !T.running || !T.endAt) return;
    if (!ntfyRelayUrl()) {
      ntfyState('휴대폰 알림은 아래 Google Apps Script 웹 앱 URL을 연결해야 보낼 수 있어요.', 'fail');
      return;
    }
    var at = Math.floor(T.endAt / 1000);
    if (at - Math.floor(Date.now() / 1000) < 10) return; /* 서버가 받아 주는 최소 지연은 10초예요 */
    var mins = Math.round(T.duration / 60000);
    var focus = T.mode !== 'break';
    var seq = ntfyNewSeq();
    var before = ntfyPending();
    ntfySend({
      seq: seq,
      at: at,
      title: focus ? '스스무 ' + mins + '분 완료!' : '스스무 ' + mins + '분 쉼 끝!',
      body: focus ? '수고했어요! 오늘 한 일을 기록할 시간이에요.' : '다시 앉을 준비 됐어요? 시작 버튼만 누르면 돼요.',
      tags: ['turtle'],
      click: location.origin + location.pathname
    }).then(function () {
      ntfySetPending({ seq: seq, at: at, topic: ntfyTopic() });
      ntfyState('휴대폰 알림을 ' + hhmm(at * 1000) + '에 보낼게요.', 'on');
      if (before && before.seq !== seq && before.at * 1000 > Date.now() + 3000) ntfyDrop(before);
    }).catch(function (err) {
      if (err && err.message === 'notopic') return;
      ntfyState('휴대폰 알림을 예약하지 못했어요. 인터넷을 확인해 주세요.' + ntfyErrNote(err), 'fail');
      toast('휴대폰 알림을 예약하지 못했어요');
    });
  }

  function ntfySync() {
    if (T.running) { ntfySchedule(); return; }
    ntfyCancelPending();
    ntfyIdle();
  }

  if (makeNtfyBtn) {
    makeNtfyBtn.addEventListener('click', function () {
      var name = 'susumu-';
      var bytes = [];
      if (window.crypto && window.crypto.getRandomValues) {
        var buf = new Uint8Array(5);
        window.crypto.getRandomValues(buf);
        for (var i = 0; i < buf.length; i++) bytes.push(buf[i]);
      } else {
        for (var j = 0; j < 5; j++) bytes.push(Math.floor(Math.random() * 256));
      }
      for (var k = 0; k < bytes.length; k++) name += ('0' + bytes[k].toString(16)).slice(-2);
      setNtfy.value = name;
      /* 방금 만든 토픽은 바로 저장해요. 새로고침해도 사라지지 않게요. 다른 설정 칸은 저장 버튼을 눌러야 남아요. */
      settings.ntfy = name;
      var made = store.get(K_SETTINGS, {});
      made.ntfy = name;
      store.set(K_SETTINGS, made);
      copyText(name, function (ok) {
        var tail = ntfyRelayUrl() ? '' : ' 아래 Google Apps Script 웹 앱 URL을 연결하면 알림을 보낼 수 있어요.';
        ntfyState((ok ? '이름을 만들고 복사했어요. 아이폰 ntfy 앱에서 붙여 넣어 구독해 주세요.' : '이름을 만들었어요. 아이폰 ntfy 앱에서 이 이름을 구독해 주세요.') + tail, 'on');
      });
    });
  }

  if (testNtfyBtn) {
    testNtfyBtn.addEventListener('click', function () {
      var topic = ntfyCleanTopic(setNtfy.value);
      if (!topic) { toast('토픽을 먼저 넣어 주세요'); setNtfy.focus(); return; }
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(topic)) { toast('토픽은 영문, 숫자, - _ 만 쓸 수 있어요'); setNtfy.focus(); return; }
      if (!ntfyRelayUrl()) {
        ntfyState('휴대폰 알림은 아래 Google Apps Script 웹 앱 URL을 연결해야 보낼 수 있어요. 연결한 뒤 다시 눌러 주세요.', 'fail');
        toast('웹 앱 URL을 먼저 연결해 주세요');
        return;
      }
      var before = settings.ntfy;
      settings.ntfy = topic;
      testNtfyBtn.disabled = true;
      testNtfyBtn.textContent = '보내는 중';
      ntfySend({
        title: '스스무 테스트 알림',
        body: '알림이 잘 와요. 시간이 끝나면 이렇게 알려드릴게요.',
        tags: ['turtle'],
        click: location.origin + location.pathname
      }).then(function () {
        /* 테스트에 성공했으니 토픽만 저장해요. 시트에 새로 적은 다른 칸은 저장 버튼을 눌러야 남아요. */
        var saved = store.get(K_SETTINGS, {});
        saved.ntfy = topic;
        store.set(K_SETTINGS, saved);
        ntfyState('테스트 알림을 보냈어요. 이제 시간이 끝나면 이 토픽으로 알려드릴게요.', 'on');
        toast('테스트 알림을 보냈어요');
      }).catch(function (err) {
        settings.ntfy = before;
        ntfyState('테스트 알림을 보내지 못했어요. 토픽과 인터넷을 확인해 주세요.' + ntfyErrNote(err), 'fail');
        toast(err && err.status === 403 ? '이 토픽은 쓸 수 없어요. 다른 이름으로 해 보세요' : '테스트 알림을 보내지 못했어요');
      }).then(function () {
        testNtfyBtn.disabled = false;
        testNtfyBtn.textContent = '테스트 알림 보내기';
      });
    });
  }

  /* ---------- Google 로그인 카드 ---------- */
  function googleLinked() { return !!(G && G.isLinked && G.isLinked()); }
  function calConnected() { return googleLinked() || !!settings.url; }

  function gSetStatus(text, tone) {
    if (!gStatus) return;
    gStatus.textContent = text || '';
    gStatus.className = 'gStatus' + (tone ? ' ' + tone : '');
  }
  function googleErrText(err) {
    var m = String((err && err.message) || err || '');
    if (m === 'not-configured') return 'Google 로그인이 아직 준비되지 않았어요';
    if (m === 'popup_closed' || m === 'popup_closed_by_user' || m === 'access_denied' || m === 'user_cancel') return '로그인 창을 닫았어요. 다시 눌러 주세요';
    if (m === 'popup_failed_to_open' || m === 'popup_blocked') return '로그인 창이 막혔어요. 팝업을 허용하고 다시 눌러 주세요';
    if (m === 'gis-load-failed' || m === 'gis-timeout' || m === 'gis-unavailable') return 'Google 로그인 스크립트를 불러오지 못했어요. 인터넷을 확인해 주세요';
    if (m === 'auth') return 'Google 로그인이 만료됐어요. 다시 로그인을 눌러 주세요';
    if (m === 'network') return '인터넷에 연결하지 못했어요';
    return 'Google 로그인을 마치지 못했어요' + (m ? ' (' + m.slice(0, 40) + ')' : '');
  }

  var googleCalLoading = false;
  function loadGoogleCalendars() {
    if (!G || !G.listCalendars || googleCalLoading) return Promise.resolve();
    if (!G.tokenValid || !G.tokenValid()) return Promise.resolve();
    googleCalLoading = true;
    return G.listCalendars().then(function (res) {
      googleCalLoading = false;
      if (!gCalSelect) return;
      if (!res || !res.ok) { gSetStatus('캘린더 목록을 불러오지 못했어요. 잠시 뒤 설정을 다시 열어 보세요.', 'fail'); return; }
      var keep = G.calendarId ? G.calendarId() : '';
      var keepName = G.calendarName ? G.calendarName() : '';
      var items = res.items || [];
      var seen = false;
      gCalSelect.innerHTML = '';
      items.forEach(function (c) {
        var op = document.createElement('option');
        op.value = c.id;
        op.textContent = c.summary + (c.primary ? ' (기본 캘린더)' : '');
        if (c.id === keep) seen = true;
        gCalSelect.appendChild(op);
      });
      if (keep && !seen) {
        var op2 = document.createElement('option');
        op2.value = keep;
        op2.textContent = (keepName || '스스무 캘린더') + ' (지금 쓰는 캘린더)';
        gCalSelect.appendChild(op2);
      }
      if (keep) gCalSelect.value = keep;
      gSetStatus(items.length ? '내 캘린더 ' + items.length + '개 중에서 기록을 넣을 캘린더를 고를 수 있어요.' : '내 캘린더 목록을 불러왔어요.', 'on');
    }).catch(function () { googleCalLoading = false; });
  }

  function paintGoogleCard() {
    if (!gCard) return;
    var st;
    try { st = (G && G.status) ? G.status() : { configured: false }; } catch (e) { st = { configured: false }; }
    var configured = !!st.configured;
    if (gUnconfigured) gUnconfigured.hidden = configured;
    if (gSignedOut) gSignedOut.hidden = !configured || !!st.linked;
    if (gSignedIn) gSignedIn.hidden = !configured || !st.linked;
    if (gDesc) {
      gDesc.textContent = configured
        ? '내 Google 계정에 \'스스무 집중 기록\' 캘린더를 하나 만들어 오늘 기록을 양방향으로 맞춰요. 다른 사람의 캘린더는 건드리지 않아요.'
        : '이 앱을 배포한 사람이 Google OAuth 클라이언트 ID를 준비하면 이 자리에서 바로 Google 로그인을 할 수 있어요.';
    }
    if (!configured) {
      if (gState) gState.textContent = '클라이언트 ID 필요';
      if (gPill) { gPill.textContent = '준비 중'; gPill.className = 'gPill off'; }
      return;
    }
    if (!st.linked) {
      if (gState) gState.textContent = '로그인 전';
      if (gPill) { gPill.textContent = '로그인'; gPill.className = 'gPill'; }
      return;
    }
    var expired = !st.tokenValid;
    if (gWhoEmail) gWhoEmail.textContent = st.email || 'Google 계정';
    if (gWhoNote) gWhoNote.textContent = expired ? '로그인이 1시간쯤 지나 만료됐어요' : '내 Google 캘린더에만 저장해요';
    if (gState) gState.textContent = expired ? '다시 로그인 필요' : '연결됨';
    if (gPill) { gPill.textContent = expired ? '만료' : '연결됨'; gPill.className = 'gPill' + (expired ? ' warn' : ' on'); }
    if (gReSignIn) gReSignIn.hidden = !expired;
    if (gPopupSet) gPopupSet.checked = settings.googlePopup !== false;
    if (gSyncNow) gSyncNow.disabled = expired;
    if (gCalSelect && st.calendarId) {
      var found = false;
      for (var i = 0; i < gCalSelect.options.length; i++) if (gCalSelect.options[i].value === st.calendarId) { found = true; break; }
      if (!found) {
        var op = document.createElement('option');
        op.value = st.calendarId;
        op.textContent = (st.calendarName || '스스무 캘린더') + ' (지금 쓰는 캘린더)';
        gCalSelect.appendChild(op);
      }
      gCalSelect.value = st.calendarId;
    }
    if (st.tokenValid && !googleCalLoading && gCalSelect) {
      var hasList = false;
      for (var j = 0; j < gCalSelect.options.length; j++) { if (!/\(지금 쓰는 캘린더\)/.test(gCalSelect.options[j].textContent)) { hasList = true; break; } }
      if (!hasList) loadGoogleCalendars();
    }
  }

  function refreshGoogleUi() {
    paintGoogleCard();
    updateCalNote();
    renderRecords();
    renderLearned();
  }

  /* 연결 직후, 오늘 이 기기에만 있던 기록도 내 캘린더로 옮겨요. */
  function pushLocalToday() {
    if (!googleLinked()) return;
    var today = todayKey();
    var todo = records.filter(function (r) { return r.date === today && !r.eventId && r.sync !== 'synced' && r.sync !== 'sending'; });
    var learnTodo = learned.filter(function (x) { return x.date === today && !x.eventId && x.sync !== 'synced' && x.sync !== 'sending'; });
    if (!todo.length && !learnTodo.length) return;
    var chain = Promise.resolve();
    var done = 0;
    todo.forEach(function (r) {
      chain = chain.then(function () {
        if (!googleLinked()) return;
        r.sync = 'sending'; saveRecords(); renderRecords();
        return postRecord(r).then(function (result) {
          var fresh = findRecord(r.id) || r;
          fresh.sync = result.status;
          if (result.eventId) fresh.eventId = result.eventId;
          saveRecords(); renderRecords();
          if (result.status === 'synced') done++;
        });
      });
    });
    learnTodo.forEach(function (x) {
      chain = chain.then(function () {
        if (!googleLinked()) return;
        x.sync = 'sending'; persistLearned(); renderLearned();
        return postLearned(x).then(function (result) {
          var fresh = findLearned(x.id) || x;
          fresh.sync = result.status;
          if (result.eventId) fresh.eventId = result.eventId;
          persistLearned(); renderLearned();
          if (result.status === 'synced') done++;
        });
      });
    });
    chain.then(function () {
      if (done) toast('오늘 기록 ' + done + '개를 내 캘린더에도 넣었어요');
    }).catch(function () {});
  }

  function googleConnect(isRe) {
    if (!G) { toast('Google 로그인 모듈을 불러오지 못했어요'); return; }
    var btn = isRe && gReSignIn ? gReSignIn : gSignIn;
    if (btn) btn.disabled = true;
    gSetStatus('Google 로그인 창을 여는 중이에요…', '');
    G.signIn().then(function () {
      gSetStatus('내 캘린더에 연결했어요. 이제 오늘 기록을 맞춰요.', 'on');
      toast('Google 계정으로 연결했어요');
      refreshGoogleUi();
      return pullFromCalendar({ silent: true }).then(pushLocalToday);
    }).catch(function (err) {
      var msg = googleErrText(err);
      gSetStatus(msg, 'fail');
      toast(msg);
    }).then(function () {
      if (btn) btn.disabled = false;
      paintGoogleCard();
    });
  }

  if (gSignIn) gSignIn.addEventListener('click', function () { googleConnect(false); });
  if (gReSignIn) gReSignIn.addEventListener('click', function () { googleConnect(true); });
  if (gSignOut) gSignOut.addEventListener('click', function () {
    if (!G) return;
    G.signOut().then(function () {
      gSetStatus('로그아웃했어요. 이 기기의 기록은 그대로 남아 있어요.', '');
      toast('Google 로그아웃했어요');
      refreshGoogleUi();
    });
  });
  if (gSyncNow) gSyncNow.addEventListener('click', function () {
    if (!G || !G.isConfigured || !G.isConfigured()) return;
    gSetStatus('Google 캘린더와 맞추는 중이에요…', '');
    pullFromCalendar({ say: true }).then(function () {
      if (googleLinked()) gSetStatus('오늘 기록을 Google 캘린더와 맞췄어요.', 'on');
    });
  });
  if (gNewCal) gNewCal.addEventListener('click', function () {
    if (!G || !G.tokenValid || !G.tokenValid()) {
      gSetStatus('먼저 다시 로그인을 눌러 주세요', 'fail');
      paintGoogleCard();
      return;
    }
    var nm = (G.defaultCalendarName ? G.defaultCalendarName() : '스스무 집중 기록') + ' ' + todayKey();
    gNewCal.disabled = true;
    gSetStatus('내 Google 계정에 새 캘린더를 만드는 중이에요…', '');
    G.createCalendar(nm).then(function (cal) {
      gSetStatus('\'' + cal.name + '\' 캘린더를 만들어 연결했어요.', 'on');
      toast('새 캘린더를 만들었어요');
      refreshGoogleUi();
      loadGoogleCalendars();
    }).catch(function (err) {
      gSetStatus(googleErrText(err), 'fail');
    }).then(function () {
      if (gNewCal) gNewCal.disabled = false;
      paintGoogleCard();
    });
  });
  if (gCalSelect) gCalSelect.addEventListener('change', function () {
    if (!G) return;
    var opt = gCalSelect.options[gCalSelect.selectedIndex];
    var nm = opt ? String(opt.textContent || '').replace(/\s*\((기본 캘린더|지금 쓰는 캘린더)\)\s*$/, '') : '';
    G.selectCalendar(gCalSelect.value, nm);
    gSetStatus('\'' + nm + '\' 캘린더로 바꿨어요.', 'on');
    toast('캘린더를 바꿨어요');
    refreshGoogleUi();
    pullFromCalendar({ silent: true });
  });
  if (gPopupSet) gPopupSet.addEventListener('change', function () {
    settings.googlePopup = !!gPopupSet.checked;
    store.set(K_SETTINGS, settings);
    toast(settings.googlePopup ? '캘린더 팝업 알림을 켰어요' : '캘린더 팝업 알림을 껐어요');
  });
  if (gCopyGuide) gCopyGuide.addEventListener('click', function () {
    var guide = [
      '스스무 Google 로그인 준비 (3단계)',
      '1. console.cloud.google.com 에서 프로젝트를 만들고 OAuth 동의 화면을 External로 설정해요. 테스트 사용자에 내 Gmail을 넣어요.',
      '2. 사용자 인증 정보 > OAuth 클라이언트 ID > 웹 애플리케이션. 승인된 JavaScript 출처에 ' + location.origin + ' 를 넣어요.',
      '3. 나온 클라이언트 ID를 config.js 의 GOOGLE_CLIENT_ID 에 붙여 넣고 저장해요.',
      '자세한 안내: docs/SETUP-GOOGLE-OAUTH.md'
    ].join('\n');
    copyText(guide, function (ok) { toast(ok ? '설정 안내를 복사했어요' : '복사가 안 됐어요'); });
  });

  /* ---------- 삼성 갤럭시: 홈 화면에 앱 설치 ---------- */
  var deferredInstall = null;
  function androidHint() {
    if (isIOS) return '아이폰·아이패드는 Safari의 공유 버튼 > 홈 화면에 추가를 눌러 주세요.';
    if (isSamsungBrowser) return '삼성 인터넷을 쓰고 있다면 Chrome에서 여는 것을 권해요. Chrome 주소창 메뉴 > 앱 설치를 누르면 홈 화면에 앱으로 설치돼요.';
    if (isAndroid) return 'Chrome 주소창 오른쪽 메뉴(⋮) > 앱 설치를 누르면 홈 화면에 앱으로 설치돼요.';
    return '브라우저 주소창 옆 설치 아이콘이나 메뉴에서 이 사이트를 앱으로 설치할 수 있어요.';
  }
  function paintInstall() {
    if (installBtn) installBtn.hidden = !deferredInstall;
    if (installNote) installNote.textContent = deferredInstall ? '아래 버튼을 누르면 홈 화면에 앱으로 설치돼요.' : androidHint();
  }
  window.addEventListener('beforeinstallprompt', function (e) {
    if (e && e.preventDefault) e.preventDefault();
    deferredInstall = e;
    paintInstall();
  });
  window.addEventListener('appinstalled', function () {
    deferredInstall = null;
    paintInstall();
    toast('홈 화면에 설치했어요');
  });
  if (installBtn) installBtn.addEventListener('click', function () {
    if (!deferredInstall) { toast('Chrome 메뉴의 앱 설치를 눌러 주세요'); return; }
    var p = deferredInstall;
    deferredInstall = null;
    try {
      p.prompt();
      if (p.userChoice && p.userChoice.then) {
        p.userChoice.then(function (res) {
          toast(res && res.outcome === 'accepted' ? '설치를 시작했어요' : '나중에 설치할 수 있어요');
          paintInstall();
        }).catch(function () { paintInstall(); });
      } else {
        paintInstall();
      }
    } catch (e) { paintInstall(); }
  });

  /* ---------- 설정 ---------- */
  function openSettings() {
    setName.value = settings.nickname || '';
    setSound.checked = !!settings.sound;
    setUrl.value = settings.url || '';
    setCal.value = settings.calendarId || '';
    setNtfy.value = settings.ntfy || '';
    updateNoti();
    refreshSyncLink();
    ntfyIdle();
    paintGoogleCard();
    paintInstall();
    settingsSheet.hidden = false;
    document.body.style.overflow = 'hidden';
    loadGsCode();
  }
  function closeSettings() {
    settingsSheet.hidden = true;
    document.body.style.overflow = '';
  }
  settingsBtn.addEventListener('click', openSettings);
  $('#soundBtn').addEventListener('click', function () {
    settings.sound = !settings.sound;
    store.set(K_SETTINGS, settings);
    updateSoundBtn();
    if (settings.sound) chime();
    toast(settings.sound ? '알림음을 켰어요' : '알림음을 껐어요');
  });
  function updateSoundBtn() {
    soundBtn.classList.toggle('off', !settings.sound);
    var svg = soundBtn.querySelector('svg');
    if (svg) svg.classList.toggle('muted', !settings.sound);
    soundBtn.setAttribute('aria-label', settings.sound ? '알림음 끄기' : '알림음 켜기');
  }

  saveSetBtn.addEventListener('click', function () {
    var url = (setUrl.value || '').trim();
    if (url && !/^https:\/\//.test(url)) {
      toast('https로 시작하는 주소를 넣어 주세요');
      return;
    }
    settings.url = url;
    settings.calendarId = (setCal.value || '').trim();
    settings.sound = !!setSound.checked;
    settings.nickname = (setName.value || '').replace(/[{}]/g, '').trim().slice(0, 12);
    var ntfy = ntfyCleanTopic(setNtfy.value);
    if (ntfy && !/^[A-Za-z0-9_-]{1,64}$/.test(ntfy)) {
      toast('토픽은 영문, 숫자, - _ 만 쓸 수 있어요');
      setNtfy.focus();
      return;
    }
    var oldNtfy = settings.ntfy;
    settings.ntfy = ntfy;
    store.set(K_SETTINGS, settings);
    if (oldNtfy !== ntfy) ntfyCancelPending();
    updateSoundBtn();
    renderRecords();
    refreshSyncLink();
    ntfySync();
    closeSettings();
    toast(url ? '저장했어요. 이제 기록이 캘린더와 오가요' : (ntfy ? '저장했어요. 이제 휴대폰으로도 알려드려요' : '저장했어요'));
    if (settings.nickname) say(MSG.nameSaved, {});
    if (url) pullFromCalendar({ silent: true });
  });

  testUrlBtn.addEventListener('click', function () {
    var url = (setUrl.value || '').trim();
    if (!url) { toast('웹 앱 URL을 먼저 넣어 주세요'); return; }
    testUrlBtn.disabled = true;
    testUrlBtn.textContent = '확인 중';
    postJson(url, { test: true, source: 'susumu' }).then(function (res) {
      return res.text().then(function (txt) {
        var ok = false;
        try { ok = !!(JSON.parse(txt) || {}).ok; } catch (e) { ok = res.ok; }
        toast(ok ? '연결됐어요. 이제 기록이 들어가요' : '응답이 이상해요. 배포 설정을 확인해 주세요');
      });
    }).catch(function () {
      toast('연결하지 못했어요. 액세스를 모든 사용자로 배포했는지 확인해 주세요');
    }).then(function () {
      testUrlBtn.disabled = false;
      testUrlBtn.textContent = '연결 테스트';
    });
  });

  var gsLoaded = false;
  function loadGsCode() {
    if (gsLoaded) return;
    gsLoaded = true;
    fetch('./apps-script/Code.gs?v=6').then(function (r) {
      if (!r.ok) throw new Error('missing');
      return r.text();
    }).then(function (t) {
      gsCode.textContent = t;
    }).catch(function () {
      gsLoaded = false;
      gsCode.textContent = '코드는 이 앱 폴더의 apps-script/Code.gs 파일에 있어요.';
    });
  }
  copyCode.addEventListener('click', function () {
    var text = gsCode.textContent || '';
    if (!text || text.indexOf('function doPost') < 0) { toast('코드를 아직 못 불러왔어요'); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast('코드를 복사했어요'); }).catch(function () { toast('복사가 안 됐어요'); });
    }
  });

  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-close]');
    if (!t) return;
    if (!sheet.hidden) closeRecord();
    if (!settingsSheet.hidden) closeSettings();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if (!sheet.hidden) closeRecord();
    if (!settingsSheet.hidden) closeSettings();
  });

  /* ---------- 화면 전환 ---------- */
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      if (voice.want) stopVoice(false);
      persistTimer();
      return;
    }
    if (T.running) {
      var before = Math.ceil(T.remaining / 1000);
      tick();
      var after = Math.ceil(remainMs() / 1000);
      if (before - after > 120 && T.running) say(MSG.back);
    }
    if (calConnected() && Date.now() - lastPullAt > 5 * 60 * 1000) {
      pullFromCalendar({ silent: true });
    }
    setTimeout(askPendingOnce, 600);
  });
  window.addEventListener('pagehide', persistTimer);

  /* ---------- 응원, 공유, 광고 ---------- */
  function shareTarget() {
    var url = CONFIG.shareUrl || (location.origin + location.pathname.replace(/index\.html$/, ''));
    return {
      url: url,
      tweet: 'https://twitter.com/intent/tweet?text=' + encodeURIComponent(CONFIG.shareText) +
        '&url=' + encodeURIComponent(url)
    };
  }
  (function setupShare() {
    var donateBtn = $('#donateBtn');
    var donateNote = $('#donateNote');
    var shareBtn = $('#shareBtn');
    var copyLinkBtn = $('#copyLinkBtn');
    var openSettingsBtn = $('#openSettingsBtn');

    if (CONFIG.donateUrl) {
      donateBtn.href = CONFIG.donateUrl;
      donateBtn.target = '_blank';
      donateBtn.rel = 'noopener';
      donateNote.textContent = '응원해 주셔서 고마워요.';
    } else {
      donateBtn.addEventListener('click', function (e) {
        e.preventDefault();
        toast('후원 링크를 준비하고 있어요. 조금만 기다려 주세요.');
      });
      donateNote.textContent = '후원 링크를 준비하고 있어요.';
    }

    shareBtn.addEventListener('click', function () {
      window.open(shareTarget().tweet, '_blank', 'noopener');
    });

    copyLinkBtn.addEventListener('click', function () {
      var url = shareTarget().url;
      var done = function (ok) { toast(ok ? '주소를 복사했어요' : '복사가 안 됐어요'); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(function () { done(true); }).catch(function () { done(false); });
      } else {
        done(false);
      }
    });

    if (openSettingsBtn) openSettingsBtn.addEventListener('click', openSettings);
  })();

  function renderAds() {
    if (!CONFIG.adsenseClient || !CONFIG.adsenseSlot) return;
    var host = $('#adSlot1');
    if (!host) return;
    var ins = document.createElement('ins');
    ins.className = 'adsbygoogle';
    ins.style.display = 'block';
    ins.setAttribute('data-ad-client', CONFIG.adsenseClient);
    ins.setAttribute('data-ad-slot', CONFIG.adsenseSlot);
    ins.setAttribute('data-ad-format', 'auto');
    ins.setAttribute('data-full-width-responsive', 'true');
    host.appendChild(ins);
    var script = document.createElement('script');
    script.async = true;
    script.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + encodeURIComponent(CONFIG.adsenseClient);
    script.crossOrigin = 'anonymous';
    script.onload = function () {
      try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) {}
    };
    document.head.appendChild(script);
  }

  /* ---------- 시작 ---------- */
  applySlump();
  updateSoundBtn();
  var justLinked = applySyncParam();
  renderRecords();
  renderLearned();
  renderPending();
  setupVoice();
  render();
  updateNoti();
  paintInstall();
  paintGoogleCard();
  renderAds();
  refreshSyncLink();

  if (justLinked) {
    say('캘린더와 연결됐어요. 이제 기록이 양방향으로 오가요.');
  } else if (T.running) {
    say('돌아오셨네요. 타이머는 계속 돌고 있어요.');
  } else if (T.done && T.mode !== 'break') {
    /* 아직 안 적은 완료 블록이 있을 때만 묻고, 이미 적었거나 지웠으면 평소 인사로 돌아와요. */
    say(doneFocusBlock() ? '자리를 비운 사이 타이머가 끝나 있었어요. 그때 하던 일, 말로 남겨 둘까요?' : MSG.hello, { n: Math.round(T.duration / 60000) });
  } else {
    say(MSG.hello, { n: Math.round(T.duration / 60000) });
  }

  if (calConnected()) {
    setSyncState('캘린더에서 오늘 기록을 불러오는 중');
    pullFromCalendar({ silent: true });
  }

  setInterval(tick, 250);

  /* ---------- 새 버전 확인과 적용 배너 ---------- */
  var swReg = null;
  var applyingUpdate = false;
  var dismissedVer = '';
  try { dismissedVer = sessionStorage.getItem('susumu.updateDismissed.v1') || ''; } catch (e) {}

  function verNum(v) {
    var m = String(v || '').match(/(\d+)/);
    return m ? Number(m[1]) : 0;
  }
  function bannerAllowed(ver) {
    if (!ver) return true;
    if (!dismissedVer) return true;
    if (dismissedVer === ver) return false;
    return !(verNum(dismissedVer) && verNum(ver) <= verNum(dismissedVer));
  }
  function showUpdateBanner(ver) {
    if (!updateBanner) return;
    if (ver && !bannerAllowed(ver)) return;
    if (updateText) updateText.textContent = ver ? '새 버전이 있어요 (' + ver + ')' : '새 버전이 있어요';
    updateBanner.hidden = false;
    updateBanner.classList.remove('show');
    void updateBanner.offsetWidth;
    updateBanner.classList.add('show');
  }
  function hideUpdateBanner() { if (updateBanner) updateBanner.hidden = true; }
  function checkVersion() {
    if (typeof fetch !== 'function') return;
    fetch('./version.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) {
      if (!r.ok) return null;
      return r.text();
    }).then(function (txt) {
      if (!txt) return;
      var data = null;
      try { data = JSON.parse(txt); } catch (e) { return; }
      if (!data || !data.version) return;
      var remote = String(data.version).trim();
      if (remote && verNum(remote) > verNum(APP_VERSION)) showUpdateBanner(remote);
    }).catch(function () {});
  }
  /* 앱 껍데기 캐시만 지워요. localStorage의 기록·설정은 절대 건드리지 않아요. */
  function clearShellCaches() {
    if (!('caches' in window)) return Promise.resolve();
    return caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return /^susumu-/.test(k); }).map(function (k) { return caches.delete(k); }));
    }).catch(function () {});
  }
  function reloadForUpdate() {
    try { sessionStorage.setItem('susumu.justUpdated.v1', '1'); } catch (e) {}
    location.reload();
  }
  function applyUpdate() {
    if (applyingUpdate) return;
    applyingUpdate = true;
    if (updateApply) { updateApply.disabled = true; updateApply.textContent = '적용 중…'; }
    var finishHard = function () { clearShellCaches().then(reloadForUpdate); };
    if (!swReg) { finishHard(); return; }
    var waited = 0;
    var waitForWorker = function () {
      if (swReg.waiting) {
        var w = swReg.waiting;
        var done = false;
        navigator.serviceWorker.addEventListener('controllerchange', function () {
          if (done) return;
          done = true;
          reloadForUpdate();
        });
        try { w.postMessage({ type: 'SKIP_WAITING' }); } catch (e) {}
        setTimeout(function () { if (!done) { done = true; finishHard(); } }, 1800);
        return;
      }
      waited += 100;
      if (waited >= 1600) { finishHard(); return; }
      setTimeout(waitForWorker, 100);
    };
    try { swReg.update().catch(function () {}); } catch (e) {}
    waitForWorker();
  }
  if (updateApply) updateApply.addEventListener('click', applyUpdate);
  if (updateClose) updateClose.addEventListener('click', function () {
    var m = String((updateText && updateText.textContent) || '').match(/\((v\d+)\)/);
    if (m) {
      dismissedVer = m[1];
      try { sessionStorage.setItem('susumu.updateDismissed.v1', dismissedVer); } catch (e) {}
    }
    hideUpdateBanner();
  });

  var SW_READY = ('serviceWorker' in navigator) && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1');
  if (SW_READY) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(function (reg) {
        swReg = reg;
        /* 이미 기다리고 있는 새 일꾼이 있으면 바로 배너를 띄워요. */
        if (reg.waiting && navigator.serviceWorker.controller) { showUpdateBanner(''); checkVersion(); }
        reg.addEventListener('updatefound', function () {
          var nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', function () {
            if (nw.state === 'installed' && navigator.serviceWorker.controller) { showUpdateBanner(''); checkVersion(); }
          });
        });
        try { reg.update().catch(function () {}); } catch (e) {}
      }).catch(function () {});
    });
    setInterval(function () {
      if (document.visibilityState === 'visible') {
        checkVersion();
        if (swReg) { try { swReg.update().catch(function () {}); } catch (e) {} }
      }
    }, 30 * 60 * 1000);
  }
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) checkVersion();
  });
  checkVersion();
  try {
    if (sessionStorage.getItem('susumu.justUpdated.v1') === '1') {
      sessionStorage.removeItem('susumu.justUpdated.v1');
      setTimeout(function () { toast('새 버전으로 열었어요 (' + APP_VERSION + ')'); }, 700);
    }
  } catch (e) {}
})();
