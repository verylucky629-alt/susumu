(function () {
  'use strict';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var pad2 = function (n) { return (n < 10 ? '0' : '') + n; };
  var K = 'susumu.health.v1';

  function todayKey(d) {
    var t = d || new Date();
    return t.getFullYear() + '-' + pad2(t.getMonth() + 1) + '-' + pad2(t.getDate());
  }
  function parseDay(s) {
    var p = String(s).split('-').map(Number);
    return new Date(p[0], p[1] - 1, p[2]);
  }
  function dateLabel(s) {
    var d = parseDay(s);
    var dn = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()];
    return (d.getMonth() + 1) + '/' + d.getDate() + ' (' + dn + ')';
  }
  function daysBetween(a, b) {
    return Math.round((parseDay(b) - parseDay(a)) / 86400000);
  }

  var state = load();
  function load() {
    var base = {
      goal: { text: '', imagine: ['', '', ''] },
      wishes: [],
      move: { checks: {}, notes: {} },
      body: { weights: [], water: {}, supp: {} },
      cycle: { periods: [], periodNote: '', goldNote: '' }
    };
    var raw = null;
    try { raw = JSON.parse(localStorage.getItem(K) || 'null'); } catch (e) {}
    if (!raw || typeof raw !== 'object') return base;
    // 얕게 병합
    return {
      goal: Object.assign(base.goal, raw.goal || {}),
      wishes: Array.isArray(raw.wishes) ? raw.wishes : [],
      move: Object.assign(base.move, raw.move || {}),
      body: Object.assign(base.body, raw.body || {}),
      cycle: Object.assign(base.cycle, raw.cycle || {})
    };
  }
  function save() {
    try { localStorage.setItem(K, JSON.stringify(state)); } catch (e) {}
  }
  function toast(text) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove('show'); }, 2200);
  }

  /* ------------------------------------------------------------- 서브탭 */
  var subTabs = $$('.subTab');
  var subPanes = { goal: $('#hpGoal'), move: $('#hpMove'), body: $('#hpBody'), cycle: $('#hpCycle') };
  function showSub(name) {
    subTabs.forEach(function (t) {
      var on = t.dataset.sub === name;
      t.classList.toggle('on', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    Object.keys(subPanes).forEach(function (k) {
      if (subPanes[k]) subPanes[k].hidden = k !== name;
    });
    try { localStorage.setItem('susumu.health.tab', JSON.stringify(name)); } catch (e) {}
  }
  subTabs.forEach(function (t) {
    t.addEventListener('click', function () { showSub(t.dataset.sub); });
  });

  /* ------------------------------------------------------------ 나의 목표 */
  var goalText = $('#goalText');
  var goalSaved = $('#goalSaved');
  goalText.value = state.goal.text || '';
  $$('[data-imagine]').forEach(function (ta) {
    var i = Number(ta.dataset.imagine);
    ta.value = (state.goal.imagine && state.goal.imagine[i]) || '';
    ta.addEventListener('input', function () {
      state.goal.imagine[i] = ta.value;
      save();
    });
  });
  $('#goalSave').addEventListener('click', function () {
    state.goal.text = goalText.value;
    save();
    goalSaved.textContent = '저장했어요';
    setTimeout(function () { goalSaved.textContent = ''; }, 1800);
  });
  if (state.goal.text) goalSaved.textContent = '';

  /* ---------------------------------------------------------- 위시리스트 */
  var wishBody = $('#wishBody');
  function won(n) {
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function renderWishes() {
    wishBody.innerHTML = '';
    if (!state.wishes.length) {
      var tr = document.createElement('tr');
      var td = document.createElement('td');
      td.colSpan = 4;
      td.style.color = 'var(--ink3)';
      td.style.fontFamily = 'var(--pen)';
      td.textContent = '아래에 첫 번째 작은 성취를 적어 보세요.';
      tr.appendChild(td);
      wishBody.appendChild(tr);
    }
    state.wishes.forEach(function (w) {
      var tr = document.createElement('tr');
      if (w.doneAt) tr.className = 'done';

      var win = document.createElement('td');
      win.textContent = w.win;
      var reward = document.createElement('td');
      reward.textContent = w.reward || '';
      var price = document.createElement('td');
      price.textContent = w.price ? won(w.price) + '원' : '';

      var doneTd = document.createElement('td');
      var chk = document.createElement('button');
      chk.type = 'button';
      chk.className = 'cellCheck' + (w.doneAt ? ' on' : '');
      chk.setAttribute('aria-label', '완료');
      chk.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
      chk.addEventListener('click', function () {
        w.doneAt = w.doneAt ? '' : todayKey();
        save();
        renderWishes();
      });
      doneTd.appendChild(chk);

      var delTd = document.createElement('td');
      delTd.style.width = '26px';
      var del = document.createElement('button');
      del.type = 'button';
      del.className = 'wishDel';
      del.textContent = '×';
      del.setAttribute('aria-label', '지우기');
      del.addEventListener('click', function () {
        state.wishes = state.wishes.filter(function (x) { return x.id !== w.id; });
        save();
        renderWishes();
      });
      delTd.appendChild(del);

      tr.appendChild(win);
      tr.appendChild(reward);
      tr.appendChild(price);
      tr.appendChild(doneTd);
      tr.appendChild(delTd);
      wishBody.appendChild(tr);
    });
    var doneCount = state.wishes.filter(function (w) { return w.doneAt; }).length;
    var sum = state.wishes.reduce(function (a, w) { return a + (Number(w.price) || 0); }, 0);
    $('#wishSummary').textContent = state.wishes.length
      ? '완료 ' + doneCount + ' / ' + state.wishes.length + ' · 적어 둔 보상 합계 ' + won(sum) + '원'
      : '';
  }
  $('#wishAddBtn').addEventListener('click', function () {
    var win = ($('#wishWin').value || '').trim();
    if (!win) { toast('작은 성취를 적어 주세요'); return; }
    state.wishes.push({
      id: 'w' + Date.now().toString(36),
      win: win,
      reward: ($('#wishReward').value || '').trim(),
      price: String($('#wishPrice').value || '').replace(/[^\d]/g, ''),
      doneAt: ''
    });
    save();
    renderWishes();
    $('#wishWin').value = '';
    $('#wishReward').value = '';
    $('#wishPrice').value = '';
    $('#wishWin').focus();
  });

  /* -------------------------------------------------------- 운동 & 스트레칭 */
  var MOVE_ITEMS = [
    { id: 'stretch', label: '스트레칭 5~10분' },
    { id: 'hike', label: '등산' },
    { id: 'pt', label: '화요일 PT' },
    { id: 'trap', label: '승모근 풀기' },
    { id: 'lat', label: '광배근 운동' }
  ];
  function weekDates() {
    var now = new Date();
    var day = now.getDay(); // 0=일
    var monday = new Date(now);
    monday.setDate(now.getDate() - ((day + 6) % 7));
    var out = [];
    for (var i = 0; i < 7; i++) {
      var d = new Date(monday);
      d.setDate(monday.getDate() + i);
      out.push(todayKey(d));
    }
    return out;
  }
  var weekBody = $('#weekBody');
  function renderWeek() {
    var days = weekDates();
    var today = todayKey();
    weekBody.innerHTML = '';
    MOVE_ITEMS.forEach(function (it) {
      var tr = document.createElement('tr');
      if (days.indexOf(today) >= 0) tr.className = 'today';
      var th = document.createElement('th');
      th.scope = 'row';
      th.textContent = it.label;
      tr.appendChild(th);
      days.forEach(function (day) {
        var td = document.createElement('td');
        var box = document.createElement('button');
        box.type = 'button';
        var on = !!(state.move.checks[day] && state.move.checks[day][it.id]);
        box.className = 'cellCheck' + (on ? ' on' : '');
        box.setAttribute('aria-label', it.label + ' ' + day);
        box.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
        box.addEventListener('click', function () {
          if (!state.move.checks[day]) state.move.checks[day] = {};
          if (state.move.checks[day][it.id]) delete state.move.checks[day][it.id];
          else state.move.checks[day][it.id] = true;
          save();
          renderWeek();
        });
        td.appendChild(box);
        tr.appendChild(td);
      });
      weekBody.appendChild(tr);
    });
    var doneToday = 0;
    var all = 0;
    MOVE_ITEMS.forEach(function (it) {
      days.forEach(function (day) {
        if (day > today) return;
        all += 1;
        if (state.move.checks[day] && state.move.checks[day][it.id]) doneToday += 1;
      });
    });
    var todayCount = MOVE_ITEMS.filter(function (it) {
      return state.move.checks[today] && state.move.checks[today][it.id];
    }).length;
    $('#weekSummary').textContent = '오늘 ' + todayCount + ' / ' + MOVE_ITEMS.length + ' · 이번 주 지난 날까지 ' + doneToday + ' / ' + all;
  }

  var moveNote = $('#moveNote');
  moveNote.value = state.move.notes[todayKey()] || '';
  $('#moveNoteSave').addEventListener('click', function () {
    state.move.notes[todayKey()] = moveNote.value;
    save();
    $('#moveNoteSaved').textContent = '저장했어요';
    setTimeout(function () { $('#moveNoteSaved').textContent = ''; }, 1800);
  });

  /* ------------------------------------------------------------ 몸 & 체중 */
  var weightList = $('#weightList');
  function renderWeight() {
    weightList.innerHTML = '';
    var list = (state.body.weights || []).slice().sort(function (a, b) { return a.d < b.d ? 1 : -1; });
    $('#weightEmpty').hidden = list.length > 0;
    var last = list[0];
    var first = list[list.length - 1];
    if (last) {
      var total = (last.kg - first.kg);
      var sign = total > 0 ? '+' : '';
      $('#weightNow').innerHTML = '최근 <b>' + last.kg.toFixed(1) + 'kg</b> · ' + dateLabel(last.d) +
        (list.length > 1 ? ' <span style="color:' + (total <= 0 ? 'var(--green)' : '#b3644a') + '">(' + sign + total.toFixed(1) + 'kg)</span>' : '');
    } else {
      $('#weightNow').textContent = '기록을 넣으면 변화를 같이 보여 줄게요.';
    }
    list.slice(0, 12).forEach(function (w, i) {
      var li = document.createElement('li');
      var left = document.createElement('span');
      left.textContent = dateLabel(w.d);
      var right = document.createElement('span');
      var b = document.createElement('b');
      b.textContent = w.kg.toFixed(1) + 'kg';
      right.appendChild(b);
      var prev = list[i + 1];
      if (prev) {
        var d = w.kg - prev.kg;
        var sp = document.createElement('span');
        sp.className = 'delta' + (d > 0 ? ' up' : d < 0 ? ' down' : '');
        sp.textContent = (d > 0 ? '+' : '') + d.toFixed(1);
        right.appendChild(sp);
      }
      li.appendChild(left);
      li.appendChild(right);
      weightList.appendChild(li);
    });
  }
  $('#weightAdd').addEventListener('click', function () {
    var v = parseFloat($('#weightInput').value);
    if (!v || v < 25 || v > 150) { toast('체중을 확인해 주세요'); return; }
    var d = todayKey();
    state.body.weights = (state.body.weights || []).filter(function (w) { return w.d !== d; });
    state.body.weights.push({ d: d, kg: Math.round(v * 10) / 10 });
    save();
    renderWeight();
    $('#weightInput').value = '';
    toast('오늘 체중을 기록했어요');
  });

  var CUPS = 8;
  function renderWater() {
    var row = $('#waterRow');
    row.innerHTML = '';
    var d = todayKey();
    var n = state.body.water[d] || 0;
    for (var i = 0; i < CUPS; i++) {
      (function (idx) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'cupBtn' + (idx < n ? ' on' : '');
        b.setAttribute('aria-label', (idx + 1) + '잔');
        b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4h10l-1.2 15.2a2 2 0 0 1-2 1.8h-3.6a2 2 0 0 1-2-1.8L7 4z"/><path d="M7.6 9h8.8"/></svg>';
        b.addEventListener('click', function () {
          var cur = state.body.water[d] || 0;
          state.body.water[d] = cur === idx + 1 ? idx : idx + 1;
          save();
          renderWater();
        });
        row.appendChild(b);
      })(i);
    }
    $('#waterState').textContent = n ? n + '잔 · ' + (n * 200) + 'ml 마셨어요' : '아직 없어요. 한 잔부터.';
  }

  var SUPPS = [
    { id: 'omega', label: '오메가3' },
    { id: 'vitd', label: '비타민D' },
    { id: 'mag', label: '마그네슘' },
    { id: 'collagen', label: '콜라겐' },
    { id: 'probio', label: '유산균' }
  ];
  function renderSupp() {
    var ul = $('#suppList');
    ul.innerHTML = '';
    var d = todayKey();
    if (!state.body.supp[d]) state.body.supp[d] = {};
    SUPPS.forEach(function (s) {
      var li = document.createElement('li');
      var on = !!state.body.supp[d][s.id];
      if (on) li.className = 'on';
      var box = document.createElement('button');
      box.type = 'button';
      box.className = 'cellCheck' + (on ? ' on' : '');
      box.setAttribute('aria-label', s.label);
      box.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
      box.addEventListener('click', function () {
        var day = state.body.supp[d] || {};
        if (day[s.id]) delete day[s.id];
        else day[s.id] = true;
        state.body.supp[d] = day;
        save();
        renderSupp();
      });
      var sp = document.createElement('span');
      sp.textContent = s.label;
      li.appendChild(box);
      li.appendChild(sp);
      ul.appendChild(li);
    });
  }

  /* ------------------------------------------------------------ 생리주기 */
  function renderCycle() {
    var periods = (state.cycle.periods || []).slice().sort(function (a, b) { return a < b ? 1 : -1; });
    var list = $('#cycleList');
    list.innerHTML = '';
    $('#cycleEmpty').hidden = periods.length > 0;

    var gaps = [];
    for (var i = 0; i < periods.length - 1; i++) {
      var g = daysBetween(periods[i + 1], periods[i]);
      if (g > 10 && g < 90) gaps.push(g);
    }
    var avg = gaps.length ? Math.round(gaps.reduce(function (a, b) { return a + b; }, 0) / gaps.length) : 0;

    if (periods.length) {
      var lastD = parseDay(periods[0]);
      var since = daysBetween(periods[0], todayKey());
      var msg = '마지막 시작 ' + dateLabel(periods[0]) + ' · ' + since + '일 전';
      if (avg) {
        var next = new Date(lastD);
        next.setDate(lastD.getDate() + avg);
        var left = daysBetween(todayKey(), todayKey(next));
        msg += '<br>평균 주기 ' + avg + '일 · 다음 예상 ' + (next.getMonth() + 1) + '/' + next.getDate() +
          (left >= 0 ? ' (' + left + '일 뒤)' : ' (' + (-left) + '일 지남)');
      } else {
        msg += '<br>3회가 쌓이면 평균 주기를 계산해요.';
      }
      $('#cycleStat').innerHTML = msg;
    } else {
      $('#cycleStat').textContent = '시작일을 하나만 넣어도 다음 예상일을 잡아 둘게요.';
    }

    periods.forEach(function (p, idx) {
      var li = document.createElement('li');
      var b = document.createElement('b');
      b.textContent = dateLabel(p);
      var small = document.createElement('small');
      var nextP = periods[idx - 1];
      small.textContent = nextP ? '주기 ' + daysBetween(p, nextP) + '일' : '첫 기록';
      var del = document.createElement('button');
      del.type = 'button';
      del.className = 'spDel';
      del.textContent = '삭제';
      del.addEventListener('click', function () {
        state.cycle.periods = state.cycle.periods.filter(function (x) { return x !== p; });
        save();
        renderCycle();
      });
      li.appendChild(b);
      li.appendChild(small);
      li.appendChild(del);
      list.appendChild(li);
    });

    $('#cycleDate').max = todayKey();
  }
  $('#cycleAddBtn').addEventListener('click', function () {
    var v = $('#cycleDate').value;
    if (!v) { toast('시작일을 골라 주세요'); return; }
    state.cycle.periods = state.cycle.periods || [];
    if (state.cycle.periods.indexOf(v) < 0) state.cycle.periods.push(v);
    save();
    renderCycle();
    $('#cycleDate').value = '';
  });
  var periodNote = $('#cyclePeriodNote');
  var goldNote = $('#cycleGoldNote');
  periodNote.value = state.cycle.periodNote || '';
  goldNote.value = state.cycle.goldNote || '';
  $('#cycleNoteSave').addEventListener('click', function () {
    state.cycle.periodNote = periodNote.value;
    state.cycle.goldNote = goldNote.value;
    save();
    $('#cycleNoteSaved').textContent = '저장했어요';
    setTimeout(function () { $('#cycleNoteSaved').textContent = ''; }, 1800);
  });

  /* --------------------------------------------------------------- 시작 */
  function init() {
    var saved = 'goal';
    try { saved = JSON.parse(localStorage.getItem('susumu.health.tab') || '"goal"'); } catch (e) {}
    if (!subPanes[saved]) saved = 'goal';
    showSub(saved);
    renderWishes();
    renderWeek();
    renderWeight();
    renderWater();
    renderSupp();
    renderCycle();
    var d = new Date();
    $('#cycleDate').max = todayKey();
    $('#cycleDate').value = '';
    // 주 단위가 바뀌면 다시 그려요
    setInterval(function () {
      var key = weekDates().join(',');
      if (init._week !== key) { init._week = key; renderWeek(); }
    }, 60000);
  }
  init();

  window.SusumuHealth = { state: state, save: save, render: function () { renderWishes(); renderWeek(); renderWeight(); renderWater(); renderSupp(); renderCycle(); } };
})();
