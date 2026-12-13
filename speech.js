(function () {
  'use strict';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var pad2 = function (n) { return (n < 10 ? '0' : '') + n; };

  function todayKey() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function clockText(sec) {
    sec = Math.max(0, Math.ceil(sec));
    return pad2(Math.floor(sec / 60)) + ':' + pad2(sec % 60);
  }
  function toast(text) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove('show'); }, 2400);
  }

  var K = { REC: 'susumu.speech.rec.v1' };
  var store = {
    get: function (k, fb) { try { var r = localStorage.getItem(k); return r ? JSON.parse(r) : fb; } catch (e) { return fb; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };

  /* ------------------------------------------------------ 60초 분석 */
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  var spClock = $('#spClock');
  var spState = $('#spState');
  var spBars = $('#spBars');
  var spLive = $('#spLive');
  var spHint = $('#spHint');
  var spRecBtn = $('#spRecBtn');
  var spStopBtn = $('#spStopBtn');
  var spAnalyzeBtn = $('#spAnalyzeBtn');
  var spResult = $('#spResult');
  var spHistory = $('#spHistory');
  var spEmpty = $('#spEmpty');
  var spHistoryCount = $('#spHistoryCount');

  var sp = { rec: null, on: false, want: false, finalText: '', interim: '', startAt: 0, endAt: 0, timer: null, marks: [], lastAnalyzed: null };

  var FILLERS = ['음', '어', '아', '그', '저', '뭐', '약간', '진짜', '막', '이제', '되게', '좀', '인 것 같'];
  var MARK_ORDER = /(첫째|둘째|셋째|먼저|다음으로|마지막으로)/;
  var MARK_REASON = /(왜냐하면|때문에|이라서|라서|므로|거든요)/;
  var MARK_EXAMPLE = /(예를 들어|예컨대|사례|경우를)/;
  var MARK_SUM = /(결론|정리하면|요약하면|이상으로|마무리하면)/;
  var OPEN_CONC = /(생각합|봅니다|좋겠|해야|입니다|이에요|예요|라고 봐|결론|핵심)/;

  function setSpUI(state) {
    var on = state === 'rec';
    spRecBtn.hidden = on;
    spStopBtn.hidden = !on;
    spBars.classList.toggle('on', on);
    spClock.classList.toggle('rec', on);
    spState.textContent = state === 'rec' ? '녹음 중' : state === 'done' ? '분석 대기' : '대기';
  }
  function countSyllables(t) {
    var m = String(t || '').match(/[가-힣0-9a-zA-Z]/g);
    return m ? m.length : 0;
  }
  function countWords(t) {
    var m = String(t || '').trim().split(/\s+/).filter(Boolean);
    return m.length;
  }
  function countFillers(t) {
    var hits = {};
    var total = 0;
    var text = String(t || '');
    FILLERS.forEach(function (f) {
      var re = new RegExp('(^|[\\s,.!?])' + f + '(?=$|[\\s,.!?])', 'g');
      var n = (text.match(re) || []).length;
      if (n) { hits[f] = n; total += n; }
    });
    return { total: total, detail: hits };
  }
  function silenceRatio(marks, duration) {
    if (!duration) return 0;
    if (marks.length < 2) return 1;
    var silent = 0;
    var first = marks[0] - sp.startAt;
    if (first > 900) silent += first;
    for (var i = 1; i < marks.length; i++) {
      var gap = marks[i] - marks[i - 1];
      if (gap > 900) silent += gap;
    }
    var tail = (sp.endAt || (sp.startAt + duration * 1000)) - marks[marks.length - 1];
    if (tail > 1500) silent += tail;
    return Math.min(1, silent / (duration * 1000));
  }

  function analyze() {
    var duration = Math.max(5, Math.round(((sp.endAt || Date.now()) - sp.startAt) / 1000));
    var text = (sp.finalText + ' ' + sp.interim).replace(/\s+/g, ' ').trim();
    var syll = countSyllables(text);
    var words = countWords(text);
    var syllPerMin = Math.round(syll / duration * 60);
    var eojeolPerMin = Math.round(words / duration * 60);
    var fill = countFillers(text);
    var silence = silenceRatio(sp.marks, duration);

    var sentences = text.split(/[.?!。\n]+/).map(function (s) { return s.trim(); }).filter(Boolean);
    var opening = sentences[0] || '';
    var closing = sentences[sentences.length - 1] || '';
    var openOk = !!opening && opening.replace(/\s/g, '').length <= 70 && OPEN_CONC.test(opening) && !/^(음|어|저기|그러니까)\b/.test(opening);
    var order = MARK_ORDER.test(text);
    var reason = MARK_REASON.test(text);
    var example = MARK_EXAMPLE.test(text);
    var summary = MARK_SUM.test(text) || MARK_SUM.test(closing);
    var closeOk = summary || /(습니다|입니다|해요|예요|이에요|거예요)[.!?]?$/.test(closing);

    var speedScore;
    if (syllPerMin >= 230 && syllPerMin <= 370) speedScore = 30;
    else if (syllPerMin < 230) speedScore = Math.max(0, Math.round(30 * (1 - (230 - syllPerMin) / 190)));
    else speedScore = Math.max(0, Math.round(30 * (1 - (syllPerMin - 370) / 260)));

    var f = fill.total;
    var fillerScore = f <= 1 ? 20 : f <= 3 ? 15 : f <= 6 ? 10 : f <= 9 ? 6 : 3;
    var silenceScore = silence <= 0.12 ? 20 : silence <= 0.2 ? 16 : silence <= 0.3 ? 11 : silence <= 0.42 ? 6 : 3;

    var structPoints = (openOk ? 12 : 0) + (order ? 3.5 : 0) + (reason ? 3.5 : 0) + (example ? 2 : 0) + (summary ? 1 : 0) + (closeOk ? 8 : 0);
    structPoints = Math.round(structPoints * 10) / 10;

    var total = Math.round(Math.min(100, speedScore + fillerScore + silenceScore + structPoints));
    var grade = total >= 85 ? '좋아요' : total >= 70 ? '괜찮아요' : total >= 55 ? '조금 더' : '다시';

    var marks = {
      speed: { name: '말 속도', got: speedScore, max: 30,
        value: syllPerMin + '음절/분 · ' + eojeolPerMin + '어절/분',
        comment: speedScore >= 24 ? '속도가 안정적이에요. 문장 끝만 조금 더 또렷하게.' :
          syllPerMin < 230 ? '조금 느려요. 한 문장을 짧게 끊으면 분당 음절이 올라가요.' :
            '조금 빨라요. 쉼표 자리에서 한 박자 멈춰 보세요.' },
      filler: { name: '추임새', got: fillerScore, max: 20,
        value: f + '회' + (f ? ' (' + Object.keys(fill.detail).map(function (k) { return k + ' ' + fill.detail[k]; }).join(', ') + ')' : ''),
        comment: f <= 1 ? '거의 없어요. 이 정도면 깔끔합니다.' : f <= 3 ? '몇 번 나왔어요. 그 자리를 0.5초 쉼으로 바꿔 보세요.' : '추임새가 잦아요. 문장을 시작하기 전에 숨 한 번을 넣어 보세요.' },
      silence: { name: '쉼 비율', got: silenceScore, max: 20,
        value: Math.round(silence * 100) + '%',
        comment: silence <= 0.12 ? '쉼이 적당해요. 듣는 사람이 따라오기 좋아요.' :
          silence <= 0.3 ? '쉼이 조금 많아요. 다음 문장을 미리 정해 두면 줄어요.' : '멈춤이 길어요. 30초 두괄식으로 먼저 연습해 보세요.' },
      structure: { name: '두괄식·구조', got: structPoints, max: 30,
        value: (openOk ? '결론 먼저' : '결론이 뒤로') + (summary ? ' · 정리 있음' : ''),
        comment: openOk ? '첫 문장에서 결론을 말했어요. 좋은 시작이에요.' : '첫 문장을 결론으로 바꿔 보세요. "저는 ~라고 봅니다"로 시작하면 쉬워요.' }
    };

    var weakest = Object.keys(marks).sort(function (a, b) {
      return (marks[a].got / marks[a].max) - (marks[b].got / marks[b].max);
    })[0];
    var drills = {
      speed: '내일은 30초 두괄식으로 한 문장을 세 번 말해 보세요. 같은 문장을 세 번 말하면 속도가 저절로 잡혀요.',
      filler: '녹음 시작 전에 "음" 대신 숨을 한 번 쉬는 연습을 해 보세요. 3회만 줄여도 점수가 달라져요.',
      silence: '말하기 전에 세 문장을 머릿속으로 정해 두고 바로 시작해 보세요. 첫 문장이 빨라지면 쉼이 줄어요.',
      structure: '오늘 주제 하나를 골라 "결론 한 문장, 이유 한 문장, 예시 한 문장"으로 30초만 말해 보세요.'
    };

    return {
      duration: duration, text: text, syll: syll, words: words,
      syllPerMin: syllPerMin, eojeolPerMin: eojeolPerMin,
      fillers: f, fillerDetail: fill.detail, silence: silence,
      openOk: openOk, order: order, reason: reason, example: example, summary: summary, closeOk: closeOk,
      score: total, grade: grade, marks: marks, weakest: weakest,
      drill: drills[weakest]
    };
  }

  function renderResult(r) {
    spResult.hidden = false;
    $('#scoreValue').textContent = r.score;
    $('#scoreGrade').textContent = r.grade;
    var circ = 2 * Math.PI * 52;
    var prog = $('#scoreProg');
    prog.style.strokeDasharray = circ.toFixed(1);
    prog.style.strokeDashoffset = (circ * (1 - r.score / 100)).toFixed(1);

    var list = $('#metricList');
    list.innerHTML = '';
    ['speed', 'filler', 'silence', 'structure'].forEach(function (key) {
      var m = r.marks[key];
      var li = document.createElement('li');
      var top = document.createElement('div');
      top.className = 'metricTop';
      var b = document.createElement('b');
      b.textContent = m.name;
      var em = document.createElement('em');
      em.textContent = Math.round(m.got) + ' / ' + m.max;
      if (m.got / m.max < 0.5) em.className = 'warn';
      top.appendChild(b);
      top.appendChild(em);
      var vals = document.createElement('div');
      vals.className = 'metricVals';
      vals.textContent = m.value;
      var cm = document.createElement('div');
      cm.className = 'metricComment';
      cm.textContent = m.comment;
      li.appendChild(top);
      li.appendChild(vals);
      li.appendChild(cm);
      list.appendChild(li);
    });

    $('#spCoachNote').textContent = r.drill;

    var checks = [
      { on: r.openOk, text: '첫 문장이 결론이었어요' },
      { on: r.order || r.reason, text: '이유나 순서를 붙였어요' },
      { on: r.summary || r.closeOk, text: '정리하거나 마무리했어요' }
    ];
    var cl = $('#structCheck');
    cl.innerHTML = '';
    checks.forEach(function (c) {
      var li = document.createElement('li');
      li.className = c.on ? 'on' : '';
      var t = document.createElement('span');
      t.className = 'tick';
      t.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
      var s = document.createElement('span');
      s.textContent = c.text;
      li.appendChild(t);
      li.appendChild(s);
      cl.appendChild(li);
    });
    spResult.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function saveAnalysis(r) {
    var list = store.get(K.REC, []);
    if (!Array.isArray(list)) list = [];
    list.unshift({
      id: 's' + Date.now().toString(36),
      at: Date.now(), date: todayKey(),
      score: r.score, grade: r.grade, duration: r.duration,
      syllPerMin: r.syllPerMin, fillers: r.fillers,
      silence: Math.round(r.silence * 100),
      text: r.text.slice(0, 600)
    });
    store.set(K.REC, list.slice(0, 60));
    renderSpHistory();
  }

  function renderSpHistory() {
    var list = store.get(K.REC, []);
    if (!Array.isArray(list)) list = [];
    spHistory.innerHTML = '';
    spEmpty.hidden = list.length > 0;
    if (spHistoryCount) spHistoryCount.textContent = list.length + '회';
    list.forEach(function (it) {
      var li = document.createElement('li');
      var score = document.createElement('span');
      score.className = 'spScore' + (it.score < 55 ? ' low' : it.score < 75 ? ' mid' : '');
      score.textContent = it.score + '점';
      var body = document.createElement('div');
      body.className = 'spBody';
      var b = document.createElement('b');
      b.textContent = it.text || '(내용 없음)';
      var sm = document.createElement('small');
      var d = new Date(it.at);
      sm.textContent = (d.getMonth() + 1) + '/' + d.getDate() + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) +
        ' · ' + it.duration + '초 · ' + it.syllPerMin + '음절/분';
      body.appendChild(b);
      body.appendChild(sm);
      var del = document.createElement('button');
      del.type = 'button';
      del.className = 'spDel';
      del.textContent = '삭제';
      del.addEventListener('click', function () {
        var next = store.get(K.REC, []).filter(function (x) { return x.id !== it.id; });
        store.set(K.REC, next);
        renderSpHistory();
      });
      li.appendChild(score);
      li.appendChild(body);
      li.appendChild(del);
      spHistory.appendChild(li);
    });
  }

  /* 음성 인식 */
  function setLive(text) {
    spLive.textContent = text || '';
  }
  function startRec() {
    if (!SR) {
      spHint.textContent = '이 브라우저에서는 음성 인식을 지원하지 않아요. 아이폰은 사파리에서 열면 마이크를 쓸 수 있어요.';
      return;
    }
    if (sp.want) return;
    if (window.SusumuTalk && window.SusumuTalk.stopListen) window.SusumuTalk.stopListen();
    sp.finalText = '';
    sp.interim = '';
    sp.marks = [];
    sp.startAt = Date.now();
    sp.endAt = 0;
    sp.want = true;
    setLive('');
    spHint.textContent = '듣고 있어요. 60초 동안 말해 주세요.';
    spResult.hidden = true;
    spAnalyzeBtn.disabled = true;
    setSpUI('rec');
    spClock.textContent = '01:00';

    var left = 60;
    var tick = function () {
      left = 60 - (Date.now() - sp.startAt) / 1000;
      spClock.textContent = clockText(Math.max(0, left));
      if (left <= 0) finishRec();
    };
    if (sp.timer) clearInterval(sp.timer);
    sp.timer = setInterval(tick, 200);

    if (!sp.rec) {
      var rec;
      try { rec = new SR(); } catch (e) { sp.want = false; setSpUI('idle'); return; }
      sp.rec = rec;
      rec.lang = 'ko-KR';
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      rec.onstart = function () { sp.on = true; };
      rec.onresult = function (ev) {
        var fin = '', mid = '';
        for (var i = ev.resultIndex; i < ev.results.length; i++) {
          var res = ev.results[i];
          var piece = res[0] ? String(res[0].transcript || '') : '';
          if (res.isFinal) fin += ' ' + piece;
          else mid += ' ' + piece;
        }
        if (fin.trim()) {
          sp.finalText = (sp.finalText + ' ' + fin).replace(/\s+/g, ' ').trim();
          sp.marks.push(Date.now());
        }
        var nextInterim = mid.replace(/\s+/g, ' ').trim();
        if (nextInterim && nextInterim !== sp.interim) {
          sp.marks.push(Date.now());
        }
        sp.interim = nextInterim;
        setLive((sp.finalText + ' ' + sp.interim).trim());
        spAnalyzeBtn.disabled = !(sp.finalText || sp.interim);
      };
      rec.onerror = function (ev) {
        var code = ev && ev.error ? ev.error : '';
        if (code === 'aborted') return;
        var msg = code === 'not-allowed' || code === 'service-not-allowed'
          ? '마이크를 쓸 수 없어요. 브라우저 설정에서 마이크를 허용해 주세요.'
          : code === 'audio-capture' ? '마이크를 찾지 못했어요. 기기 마이크를 확인해 주세요.'
            : code === 'network' ? '음성 인식은 인터넷이 필요해요. 연결을 확인해 주세요.'
              : code === 'no-speech' ? '아직 아무 말도 못 들었어요. 조금 가까이에서 다시 말해 주세요.'
                : '듣는 중에 문제가 생겼어요. 다시 시작해 주세요.';
        spHint.textContent = msg;
      };
      rec.onend = function () {
        sp.on = false;
        if (!sp.want) return;
        if (sp.endAt) return;
        setTimeout(function () {
          if (!sp.want || sp.on || sp.endAt) return;
          try { sp.rec.start(); } catch (e) {}
        }, 350);
      };
    }
    try { sp.rec.start(); } catch (e) {}
  }
  function finishRec() {
    sp.want = false;
    sp.endAt = Date.now();
    if (sp.timer) { clearInterval(sp.timer); sp.timer = null; }
    try { if (sp.rec && sp.on) sp.rec.stop(); } catch (e) {}
    sp.on = false;
    spClock.textContent = clockText(Math.max(0, 60 - (sp.endAt - sp.startAt) / 1000));
    setSpUI('done');
    spHint.textContent = '말이 끝났어요. 분석하기를 눌러 주세요.';
    spAnalyzeBtn.disabled = !(sp.finalText || sp.interim);
  }
  function stopEarly() {
    if (!sp.want) return;
    finishRec();
  }

  spRecBtn.addEventListener('click', startRec);
  spStopBtn.addEventListener('click', stopEarly);
  spAnalyzeBtn.addEventListener('click', function () {
    if (!sp.startAt) { toast('먼저 60초 말하기를 눌러 주세요'); return; }
    var r = analyze();
    if (r.syll < 8) { toast('들은 내용이 너무 적어요. 조금 더 길게 말해 주세요'); return; }
    sp.lastAnalyzed = r;
    renderResult(r);
    saveAnalysis(r);
    spHint.textContent = '분석을 마쳤어요. 기록에도 남겨 뒀어요.';
  });
  $('#spClearBtn').addEventListener('click', function () {
    sp.finalText = '';
    sp.interim = '';
    sp.marks = [];
    sp.startAt = 0;
    sp.endAt = 0;
    spClock.textContent = '01:00';
    setLive('');
    spResult.hidden = true;
    spAnalyzeBtn.disabled = true;
    setSpUI('idle');
    spHint.textContent = '';
  });

  /* ---------------------------------------------------------- 시작 */
  function init() {
    renderSpHistory();
    if (!SR) {
      spHint.textContent = '이 브라우저에서는 음성 인식을 지원하지 않아요. 아이폰은 사파리에서 열면 마이크를 쓸 수 있어요.';
    }
  }
  init();

  window.SusumuSpeech = {
    analyze: analyze,
    state: sp,
    stopListen: stopEarly,
    isListening: function () { return sp.want; },
    setTranscript: function (t) { sp.finalText = t; sp.interim = ''; sp.marks = [Date.now()]; },
    renderResult: renderResult,
    saveAnalysis: saveAnalysis
  };
})();
