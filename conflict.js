(function () {
  'use strict';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var pane = $('#paneConflict');
  if (!pane) return;

  var K_RECORDS = 'susumu.conflict.records.v1';
  var K_DRAFT = 'susumu.conflict.draft.v1';

  var TEXT_FIELDS = ['situation', 'other', 'otherSaid', 'meSaid', 'myFeel', 'myGood', 'theirIntent', 'theirFrame', 'theirBlank'];
  var TEXT_IDS = {
    situation: 'gdSituation',
    other: 'gdOther',
    otherSaid: 'gdOtherSaid',
    meSaid: 'gdMeSaid',
    myFeel: 'gdMyFeel',
    myGood: 'gdMyGood',
    theirIntent: 'gdTheirIntent',
    theirFrame: 'gdTheirFrame',
    theirBlank: 'gdTheirBlank'
  };
  var RADIO_FIELDS = [
    { key: 'inject', name: 'gdInject', values: ['yes', 'no'] },
    { key: 'fill', name: 'gdFill', values: ['yes', 'no'] },
    { key: 'distance', name: 'gdDistance', values: ['close', 'mid', 'stop'] },
    { key: 'narrow', name: 'gdNarrow', values: ['yes', 'no'] },
    { key: 'conclusion', name: 'gdConclusion', values: ['ask', 'accept', 'leave'] }
  ];
  var DISTANCE_LABELS = { close: '가까움', mid: '보통', stop: '멈' };
  var CONCLUSION_LABELS = { ask: '직접 의도 한 번 물어보기', accept: '빈칸으로 둔 채 거리 인정하기', leave: '거리 두기 또는 정리하기' };
  var YES_NO_LABELS = { yes: '예', no: '아니오' };

  function blankForm() {
    var f = {};
    TEXT_FIELDS.forEach(function (k) { f[k] = ''; });
    RADIO_FIELDS.forEach(function (r) { f[r.key] = ''; });
    return f;
  }

  function normalizeData(d) {
    var out = blankForm();
    if (!d || typeof d !== 'object') return out;
    TEXT_FIELDS.forEach(function (k) {
      out[k] = typeof d[k] === 'string' ? d[k].slice(0, 2000) : '';
    });
    RADIO_FIELDS.forEach(function (r) {
      out[r.key] = r.values.indexOf(d[r.key]) >= 0 ? d[r.key] : '';
    });
    return out;
  }

  function isEmpty(data) {
    for (var i = 0; i < TEXT_FIELDS.length; i++) {
      if (String(data[TEXT_FIELDS[i]] || '').trim()) return false;
    }
    for (var j = 0; j < RADIO_FIELDS.length; j++) {
      if (data[RADIO_FIELDS[j].key]) return false;
    }
    return true;
  }

  function readForm() {
    var data = blankForm();
    TEXT_FIELDS.forEach(function (k) {
      var el = document.getElementById(TEXT_IDS[k]);
      data[k] = el ? el.value : '';
    });
    RADIO_FIELDS.forEach(function (r) {
      var on = pane.querySelector('input[name="' + r.name + '"]:checked');
      data[r.key] = on ? on.value : '';
    });
    return data;
  }

  function fillForm(data) {
    var d = normalizeData(data);
    TEXT_FIELDS.forEach(function (k) {
      var el = document.getElementById(TEXT_IDS[k]);
      if (el) el.value = d[k];
    });
    RADIO_FIELDS.forEach(function (r) {
      Array.prototype.forEach.call(pane.querySelectorAll('input[name="' + r.name + '"]'), function (input) {
        input.checked = input.value === d[r.key];
      });
    });
  }

  function toast(text) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove('show'); }, 2400);
  }

  function copyText(text, done) {
    var fallback = function () {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '0';
      ta.style.left = '-9999px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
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

  function loadRecords() {
    var raw = null;
    try { raw = JSON.parse(localStorage.getItem(K_RECORDS) || '[]'); } catch (e) {}
    if (!Array.isArray(raw)) return [];
    var out = [];
    raw.forEach(function (r) {
      if (!r || typeof r !== 'object' || !r.data) return;
      var created = Number(r.createdAt) || Date.now();
      out.push({
        id: String(r.id || ('c' + created + out.length)),
        createdAt: created,
        updatedAt: Number(r.updatedAt) || created,
        data: normalizeData(r.data)
      });
    });
    return out;
  }

  function persistRecords(next) {
    try {
      localStorage.setItem(K_RECORDS, JSON.stringify(next));
      records = next;
      return true;
    } catch (e) {
      return false;
    }
  }

  function saveDraft() {
    var data = readForm();
    try {
      if (isEmpty(data) && !loadedId) {
        localStorage.removeItem(K_DRAFT);
      } else {
        localStorage.setItem(K_DRAFT, JSON.stringify({ data: data, loadedId: loadedId, at: Date.now() }));
      }
    } catch (e) {}
  }

  function loadDraft() {
    var raw = null;
    try { raw = JSON.parse(localStorage.getItem(K_DRAFT) || 'null'); } catch (e) {}
    if (!raw || typeof raw !== 'object' || !raw.data) return null;
    return raw;
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function dateText(ts) {
    var d = new Date(ts);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '. ' + (d.getMonth() + 1) + '. ' + d.getDate() + '. ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function summaryTitle(d) {
    var situation = String(d.situation || '').trim();
    if (situation) return situation;
    var other = String(d.other || '').trim();
    if (other) return other + ' 관련 시트';
    var raw = String(d.otherSaid || '').trim() || String(d.myFeel || '').trim();
    if (raw) {
      var one = raw.replace(/\s+/g, ' ');
      return one.length > 24 ? one.slice(0, 24) + '…' : one;
    }
    return '제목 없는 시트';
  }

  function lineFor(label, value, fallback) {
    var v = String(value || '').trim().replace(/\r\n/g, '\n');
    if (!v) return '- ' + label + ': ' + fallback;
    var rows = v.split('\n');
    if (rows.length === 1) return '- ' + label + ': ' + rows[0];
    return '- ' + label + ':\n' + rows.map(function (row) { return '  ' + row; }).join('\n');
  }

  function buildText(data) {
    var d = normalizeData(data);
    var lines = [];
    lines.push('[갈등 데이터 분리 시트]');
    lines.push('');
    lines.push('1. 팩트 로그 (관찰된 말과 행동만)');
    lines.push(lineFor('날짜 / 상황', d.situation, '아직 적지 않음'));
    lines.push(lineFor('상대 (이름이나 관계)', d.other, '아직 적지 않음'));
    lines.push(lineFor('상대가 한 말 또는 행동 (해석 빼고 원문 그대로)', d.otherSaid, '아직 적지 않음'));
    lines.push(lineFor('내가 한 말 또는 행동', d.meSaid, '아직 적지 않음'));
    lines.push('');
    lines.push('2. 내 시선 칸 (오염 없이 보존할 내 데이터)');
    lines.push(lineFor('그때 내가 느낀 감정/감각', d.myFeel, '아직 적지 않음'));
    lines.push(lineFor('이 사건과 별개로 상대에게 고맙거나 괜찮았던 점', d.myGood, '아직 적지 않음'));
    lines.push('');
    lines.push('3. 상대 시선 칸 (추측 금지, 확인된 것만)');
    lines.push(lineFor('상대가 직접 밝힌 의도나 입장', d.theirIntent, '아직 모름'));
    lines.push(lineFor('상대가 나를 향해 던진 프레임', d.theirFrame, '아직 모름'));
    lines.push(lineFor('아직 직접 묻지 않아 비워 둘 공백', d.theirBlank, '아직 모름'));
    lines.push('');
    lines.push('4. 통제 및 경계 체크');
    lines.push(lineFor('상대가 내 시선 칸에 자기 해석을 주입하려 하는가?', YES_NO_LABELS[d.inject] || '', '아직 확인하지 않음'));
    lines.push(lineFor('내가 상대 시선 칸을 내 추측으로 채우거나 억지로 바꾸려 하고 있는가?', YES_NO_LABELS[d.fill] || '', '아직 확인하지 않음'));
    lines.push('');
    lines.push('5. 거리 측정 및 다음 행동');
    lines.push(lineFor('내가 보는 나와 상대가 보는 나의 거리', DISTANCE_LABELS[d.distance] || '', '아직 정하지 않음'));
    lines.push(lineFor('내가 무리하지 않고 유지할 수 있는 선에서 이 거리를 좁힐 수 있는가?', YES_NO_LABELS[d.narrow] || '', '아직 확인하지 않음'));
    lines.push(lineFor('결론', CONCLUSION_LABELS[d.conclusion] || '', '아직 고르지 않음'));
    return lines.join('\n');
  }

  var records = loadRecords();
  var loadedId = null;
  var armedDeleteId = null;
  var armedNew = false;
  var armTimers = {};

  var histEl = $('#gdHist');
  var emptyEl = $('#gdEmpty');
  var countEl = $('#gdCount');
  var stateEl = $('#gdState');
  var saveBtn = $('#gdSave');
  var newBtn = $('#gdNew');

  function clearArmTimers() {
    Object.keys(armTimers).forEach(function (k) { clearTimeout(armTimers[k]); });
    armTimers = {};
  }

  function resetNewArm() {
    armedNew = false;
    if (newBtn) newBtn.textContent = '새로 쓰기';
    if (newBtn) newBtn.classList.remove('armed');
    if (armTimers.new) { clearTimeout(armTimers.new); delete armTimers.new; }
  }

  function updateState() {
    var data = readForm();
    if (loadedId) {
      stateEl.textContent = '불러온 시트를 고치는 중';
      saveBtn.textContent = '수정 저장';
    } else if (isEmpty(data)) {
      stateEl.textContent = '새 시트';
      saveBtn.textContent = '저장';
    } else {
      stateEl.textContent = '새 시트를 적는 중';
      saveBtn.textContent = '저장';
    }
  }

  function renderHistory() {
    histEl.innerHTML = '';
    countEl.textContent = String(records.length);
    emptyEl.hidden = records.length > 0;
    records.forEach(function (r) {
      var d = r.data;
      var li = document.createElement('li');
      if (r.id === loadedId) li.className = 'on';

      var main = document.createElement('div');
      main.className = 'gdHistMain';
      var title = document.createElement('b');
      title.textContent = summaryTitle(d);
      main.appendChild(title);

      var meta = document.createElement('div');
      meta.className = 'gdHistMeta';
      var when = document.createElement('span');
      when.textContent = dateText(r.updatedAt);
      meta.appendChild(when);
      var other = String(d.other || '').trim();
      if (other) {
        var who = document.createElement('span');
        who.textContent = '상대: ' + other;
        meta.appendChild(who);
      }
      if (r.id === loadedId) {
        var viewing = document.createElement('span');
        viewing.className = 'gdHistViewing';
        viewing.textContent = '보는 중';
        meta.appendChild(viewing);
      }
      main.appendChild(meta);
      li.appendChild(main);

      var acts = document.createElement('div');
      acts.className = 'gdHistActs';

      var loadBtn = document.createElement('button');
      loadBtn.type = 'button';
      loadBtn.className = 'gdHistLoad';
      loadBtn.textContent = '불러오기';
      loadBtn.addEventListener('click', function () { loadRecord(r.id); });
      acts.appendChild(loadBtn);

      var delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'gdHistDel' + (armedDeleteId === r.id ? ' armed' : '');
      delBtn.textContent = armedDeleteId === r.id ? '한 번 더 누르면 삭제' : '삭제';
      delBtn.addEventListener('click', function () { deleteRecord(r.id); });
      acts.appendChild(delBtn);

      li.appendChild(acts);
      histEl.appendChild(li);
    });
  }

  function loadRecord(id) {
    var rec = null;
    for (var i = 0; i < records.length; i++) {
      if (records[i].id === id) { rec = records[i]; break; }
    }
    if (!rec) return;
    loadedId = rec.id;
    armedDeleteId = null;
    clearArmTimers();
    resetNewArm();
    fillForm(rec.data);
    saveDraft();
    renderHistory();
    updateState();
    toast('불러왔어요');
    try { pane.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {}
  }

  function deleteRecord(id) {
    if (armedDeleteId !== id) {
      armedDeleteId = id;
      if (armTimers.del) clearTimeout(armTimers.del);
      armTimers.del = setTimeout(function () {
        armedDeleteId = null;
        renderHistory();
      }, 4500);
      renderHistory();
      return;
    }
    armedDeleteId = null;
    if (armTimers.del) { clearTimeout(armTimers.del); delete armTimers.del; }
    var next = records.filter(function (r) { return r.id !== id; });
    if (!persistRecords(next)) {
      toast('기록을 지우지 못했어요. 저장 공간을 확인해 주세요');
      return;
    }
    if (loadedId === id) loadedId = null;
    saveDraft();
    renderHistory();
    updateState();
    toast('기록을 지웠어요');
  }

  function focusFirstEmpty() {
    var first = document.getElementById('gdSituation');
    if (first) first.focus();
  }

  saveBtn.addEventListener('click', function () {
    var data = readForm();
    if (isEmpty(data)) {
      toast('먼저 적은 내용이 있어야 저장할 수 있어요');
      focusFirstEmpty();
      return;
    }
    var now = Date.now();
    var next = records.slice();
    var updated = false;
    var idx = -1;
    if (loadedId) {
      for (var i = 0; i < next.length; i++) {
        if (next[i].id === loadedId) { idx = i; break; }
      }
    }
    if (idx >= 0) {
      next[idx] = Object.assign({}, next[idx], { data: data, updatedAt: now });
      updated = true;
    } else {
      var id = 'c' + now + Math.random().toString(36).slice(2, 7);
      var rec = { id: id, createdAt: now, updatedAt: now, data: data };
      next.unshift(rec);
      loadedId = id;
    }
    if (!persistRecords(next)) {
      toast('이 기기에 저장하지 못했어요. 저장 공간을 확인해 주세요');
      return;
    }
    armedDeleteId = null;
    resetNewArm();
    saveDraft();
    renderHistory();
    updateState();
    toast(updated ? '고친 내용을 저장했어요' : '저장했어요');
  });

  $('#gdCopy').addEventListener('click', function () {
    var data = readForm();
    if (isEmpty(data)) {
      toast('먼저 적은 내용이 있어야 복사할 수 있어요');
      focusFirstEmpty();
      return;
    }
    copyText(buildText(data), function (ok) {
      toast(ok ? '현재 시트를 복사했어요' : '복사가 안 됐어요. 화면에서 길게 눌러 복사해 주세요');
    });
  });

  newBtn.addEventListener('click', function () {
    var data = readForm();
    if (!isEmpty(data) && !armedNew) {
      armedNew = true;
      newBtn.textContent = '한 번 더 누르면 새로 써요';
      newBtn.classList.add('armed');
      if (armTimers.new) clearTimeout(armTimers.new);
      armTimers.new = setTimeout(resetNewArm, 4500);
      return;
    }
    resetNewArm();
    armedDeleteId = null;
    clearArmTimers();
    loadedId = null;
    fillForm(blankForm());
    try { localStorage.removeItem(K_DRAFT); } catch (e) {}
    renderHistory();
    updateState();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    toast('새 시트를 준비했어요');
    var first = document.getElementById('gdSituation');
    if (first) first.focus();
  });

  function onFormChanged() {
    saveDraft();
    updateState();
  }

  TEXT_FIELDS.forEach(function (k) {
    var el = document.getElementById(TEXT_IDS[k]);
    if (el) el.addEventListener('input', onFormChanged);
  });
  RADIO_FIELDS.forEach(function (r) {
    Array.prototype.forEach.call(pane.querySelectorAll('input[name="' + r.name + '"]'), function (input) {
      input.addEventListener('change', onFormChanged);
    });
  });
  window.addEventListener('pagehide', saveDraft);

  var draft = loadDraft();
  if (draft) {
    fillForm(draft.data);
    if (draft.loadedId && records.some(function (r) { return r.id === draft.loadedId; })) {
      loadedId = draft.loadedId;
    }
  } else {
    fillForm(blankForm());
  }
  renderHistory();
  updateState();
})();
