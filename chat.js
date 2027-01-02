(function () {
  'use strict';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var pad2 = function (n) { return (n < 10 ? '0' : '') + n; };

  var K = {
    TALK: 'susumu.talk.v2',
    HIST: 'susumu.talk.hist.v1',
    AI: 'susumu.talk.ai.v1'
  };
  var store = {
    get: function (k, fb) { try { var r = localStorage.getItem(k); return r ? JSON.parse(r) : fb; } catch (e) { return fb; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };
  function toast(text) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove('show'); }, 2400);
  }
  function dateLabel(ts) {
    var d = new Date(ts);
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  /* ------------------------------------------------------------- 주제 */
  var TOPICS = [
    {
      id: 'interview', label: '압박 면접', persona: '면접관',
      open: '성적은 좋다면서요. 그런데 실습 평가는 왜 이렇게 애매합니까? 변명 말고 핵심만 말해 보세요.',
      follow: [
        '그 말은 미리 준비한 답 같습니다. 그 상황에서 당신이 직접 바꾼 것은 뭐였죠?',
        '그렇게 하면 우리가 왜 당신을 뽑아야 합니까? 다른 지원자와 비교해서 한 가지만 말해 보세요.',
        '방금 말한 장점은 누구나 합니다. 실패한 경험 하나를 구체적으로 말해 보세요.',
        '그 실패에서 배운 걸 이 자리에서 어떻게 쓰겠습니까? 방금 말한 것과 연결해서요.',
        '만약 우리가 당신을 뽑지 않는다면, 이유가 뭐라고 생각합니까?',
        '마지막으로 저에게 질문할 게 있습니까? 없다면 준비가 부족했다는 뜻입니다.'
      ]
    },
    {
      id: 'ethics', label: '의학 윤리', persona: '윤리 위원',
      open: '75세 환자의 검사 결과가 나쁩니다. 보호자가 "어머니에게는 말하지 마세요"라고 합니다. 당신은 환자에게 말하겠습니까?',
      follow: [
        '보호자 말을 따르면 환자는 자기 몸에 대한 결정을 빼앗깁니다. 그 책임은 누가 집니까?',
        '환자가 직접 물어보면 어떻게 답하겠습니까? 거짓말을 하겠다는 겁니까?',
        '가족이 "의사가 말해서 망쳤다"고 하면 어떻게 대응하죠?',
        '당신 판단이 틀렸을 가능성은 얼마나 됩니까? 그때 누가 책임집니까?',
        '같은 상황에서 선배 의사가 반대 의견을 내면 어떻게 하겠습니까?',
        '지금 말한 원칙을, 환자가 혼자 살고 있다면 똑같이 적용하겠습니까?'
      ]
    },
    {
      id: 'refuse', label: '껄끄러운 거절', persona: '조원',
      open: '시험 일주일 전인데 발표 자료를 아직 못 만들었어. 네가 대신 발표해 줄 수 있지? 나 진짜 사정이 있어서.',
      follow: [
        '그렇게 말하면 나는 어떻게 하라는 거야? 다음 말을 해 봐.',
        '거절은 했는데 미안함이 더 크게 들려. 내가 계속 매달리면 뭐라고 할 거야?',
        '대안을 하나 같이 줘야지. 지금 바로 말해 봐.',
        '그 대안이 나한테 부담인데. 왜 그게 공평한지 설명해 봐.',
        '관계 나빠질 걸 알면서도 같은 말 할 거야?',
        '나 지금 화났어. "너만 힘들어?"라고 하면 어떻게 답할 거야?'
      ]
    },
    {
      id: 'nego', label: '협상', persona: '상사',
      open: '또 야근이야? 그건 그렇고, 근무 조건을 바꿔 달라고 했다면서. 첫 문장부터 말해 봐.',
      follow: [
        '그 요구가 나한테 이득이 뭐야? 이득부터 말해 봐.',
        '"예산이 없다"고 하면 어떻게 반박할 거야? 근거 하나 대 봐.',
        '그 대신 뭘 포기할 수 있어? 조건을 하나만 정해 봐.',
        '그럼 다른 사람을 쓰겠다고 하면, 물러설 거야?',
        '지금 말한 조건을 서면으로 남기면 어떤 문장이 돼?',
        '합의가 안 되면 다음 수는 뭐야? 감정 말고 행동으로 말해 봐.'
      ]
    },
    {
      id: 'values', label: '가치관 논쟁', persona: '토론 상대',
      open: '"AI가 1차 진료를 대신해도 된다"는 주장에 반대한다면서요. 근거부터 말해 보세요.',
      follow: [
        '그 근거는 AI에도 적용되는 말입니까? 아니면 사람에게만 적용됩니까?',
        '환자가 AI 진단을 더 믿는다고 하면, 그래도 반대하겠습니까?',
        '당신이 말한 위험은 실제로 얼마나 자주 일어납니까? 숫자로 말해 보세요.',
        '반대만 하지 말고, 어떤 조건이면 찬성할 수 있는지 말해 보세요.',
        '규제가 완벽하지 않은데도 지금 멈춰야 한다고 봅니까?',
        '이 주제에서 당신이 틀렸음을 인정하게 만드는 증거는 뭐가 있습니까?'
      ]
    },
    {
      id: 'career', label: '진로 캐묻기', persona: '선배',
      open: '의대 나왔는데 왜 인턴을 안 하려는 겁니까? 다들 가는 길을 포기할 만큼 확실한 이유가 있습니까?',
      follow: [
        '그건 아직 결정을 미룬 것과 어떻게 다릅니까?',
        '돈 이야기를 했는데, 그 계획으로 3년 뒤에 얼마를 법니까? 숫자로 말해 보세요.',
        '부모님이 반대하면 어떻게 설득하겠습니까?',
        '지금 하는 공부가 그 계획에 어떻게 쓰입니까? 구체적으로 말해 보세요.',
        '남들이 "현실 없다"고 하면 뭐라고 답하겠습니까?',
        '그 선택이 틀렸다는 걸 5년 뒤에 알게 되면, 어떤 신호로 먼저 알게 됩니까?'
      ]
    }
  ];
  var GENERIC = [
    '그렇게 말하면 상대는 어디서 반박할까요? 그 지점을 먼저 막아 보세요.',
    '결론이 뒤에 있습니다. 한 문장으로 먼저 말해 보세요.',
    '지금 말한 건 상황 설명입니다. 당신 판단은 뭡니까?',
    '반대편에서 가장 강한 반론을 하나 말해 보세요.',
    '그 판단의 책임은 누가 집니까?',
    '같은 말을 더 짧게, 20초 안에 다시 해 보세요.'
  ];
  function topicById(id) {
    for (var i = 0; i < TOPICS.length; i++) if (TOPICS[i].id === id) return TOPICS[i];
    return null;
  }

  /* ------------------------------------------------------------- 상태 */
  var state = loadTalk();
  function loadTalk() {
    var raw = store.get(K.TALK, null);
    if (raw && typeof raw === 'object' && Array.isArray(raw.messages) && raw.messages.length) {
      return {
        topicId: raw.topicId || 'custom',
        topicLabel: raw.topicLabel || '자유 주제',
        persona: raw.persona || '상대',
        open: raw.open || '',
        messages: raw.messages.filter(function (m) { return m && m.t && (m.r === 'me' || m.r === 'bot' || m.r === 'sys'); }),
        startedAt: raw.startedAt || Date.now()
      };
    }
    return { topicId: '', topicLabel: '', persona: '', open: '', messages: [], startedAt: 0 };
  }
  function saveTalk() { store.set(K.TALK, state); }

  var el = {
    chips: $('#topicChips'),
    custom: $('#customTopic'),
    customStart: $('#customStart'),
    pick: $('#topicPick'),
    wrap: $('#talkWrap'),
    log: $('#chatLog'),
    topic: $('#talkTopic'),
    state: $('#talkState'),
    hint: $('#talkHint'),
    input: $('#talkInput'),
    send: $('#talkSend'),
    mic: $('#talkMic'),
    auto: $('#autoSend'),
    count: $('#talkCount'),
    hist: $('#talkHist'),
    histEmpty: $('#talkHistEmpty'),
    histCount: $('#talkHistCount'),
    newBtn: $('#talkNew')
  };

  /* ------------------------------------------------------------- 그리기 */
  function renderChips() {
    el.chips.innerHTML = '';
    TOPICS.forEach(function (t) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'topicChip';
      b.textContent = t.label;
      b.addEventListener('click', function () { startTopic(t.id); });
      el.chips.appendChild(b);
    });
  }

  function bubbleOf(m) {
    var row = document.createElement('div');
    row.className = 'talkMsg ' + m.r;
    if (m.r === 'sys') {
      var s = document.createElement('p');
      s.className = 'talkSys';
      s.textContent = m.t;
      row.appendChild(s);
      return row;
    }
    if (m.r === 'bot') {
      var ava = document.createElement('img');
      ava.className = 'talkAva';
      ava.src = './icons/turtle.png?v=24';
      ava.alt = '';
      ava.width = 30;
      ava.height = 30;
      ava.decoding = 'async';
      row.appendChild(ava);
    }
    var body = document.createElement('div');
    body.className = 'talkBody';
    if (m.r === 'bot') {
      var who = document.createElement('span');
      who.className = 'talkWho';
      who.textContent = state.persona || '상대';
      body.appendChild(who);
    }
    var p = document.createElement('p');
    p.className = 'talkText';
    p.textContent = m.t;
    body.appendChild(p);
    row.appendChild(body);
    return row;
  }

  function renderChat() {
    el.log.innerHTML = '';
    state.messages.forEach(function (m) { el.log.appendChild(bubbleOf(m)); });
    var turns = state.messages.filter(function (m) { return m.r === 'me'; }).length;
    el.count.textContent = turns + '턴';
    el.log.scrollTop = el.log.scrollHeight;
  }

  function renderSession() {
    var has = state.messages.length > 0;
    el.pick.hidden = has;
    el.wrap.hidden = !has;
    if (has) {
      el.topic.textContent = state.topicLabel;
      renderChat();
      setChip('대화 중');
    } else {
      setChip('준비');
    }
  }

  var chipTimer = null;
  function setChip(text, hold) {
    if (!el.state) return;
    el.state.textContent = text;
    clearTimeout(chipTimer);
    if (hold) {
      chipTimer = setTimeout(function () {
        el.state.textContent = state.messages.length ? '대화 중' : '준비';
      }, hold);
    }
  }

  function addMsg(role, text) {
    state.messages.push({ r: role, t: text, at: Date.now() });
    saveTalk();
    el.log.appendChild(bubbleOf(state.messages[state.messages.length - 1]));
    var turns = state.messages.filter(function (m) { return m.r === 'me'; }).length;
    el.count.textContent = turns + '턴';
    el.log.scrollTop = el.log.scrollHeight;
  }

  function showHint(text) {
    if (!el.hint) return;
    if (text) { el.hint.textContent = text; el.hint.hidden = false; }
    else { el.hint.textContent = ''; el.hint.hidden = true; }
  }

  /* ------------------------------------------------------------- 시작 */
  function startTopic(id, customLabel) {
    var t = topicById(id);
    var label, persona, open;
    if (t) {
      label = t.label;
      persona = t.persona;
      open = t.open;
    } else {
      label = customLabel;
      persona = '상대';
      open = '"' + customLabel + '" 상황입니다. 지금 가장 먼저 무슨 말을 하겠습니까?';
    }
    state = {
      topicId: t ? t.id : 'custom',
      topicLabel: label,
      persona: persona,
      open: open,
      messages: [],
      startedAt: Date.now()
    };
    saveTalk();
    el.pick.hidden = true;
    el.wrap.hidden = false;
    el.topic.textContent = label;
    el.log.innerHTML = '';
    addMsg('bot', open);
    setChip('대화 중');
    el.input.value = '';
    autoGrow();
    renderSession();
    el.input.focus();
  }

  function archiveCurrent() {
    if (state.messages.filter(function (m) { return m.r === 'me'; }).length < 1) return;
    var list = store.get(K.HIST, []);
    if (!Array.isArray(list)) list = [];
    list.unshift({
      id: 't' + Date.now().toString(36),
      topicId: state.topicId,
      topicLabel: state.topicLabel,
      persona: state.persona,
      open: state.open,
      messages: state.messages.slice(0, 80),
      startedAt: state.startedAt,
      endedAt: Date.now()
    });
    store.set(K.HIST, list.slice(0, 12));
    renderHistory();
  }

  function newTopic() {
    stopListen(true);
    archiveCurrent();
    state = { topicId: '', topicLabel: '', persona: '', open: '', messages: [], startedAt: 0 };
    saveTalk();
    renderSession();
    renderHistory();
    el.custom.value = '';
    showHint('');
  }

  /* ------------------------------------------------------------- 보내기 */
  var busy = false;

  function sendUser(text) {
    text = String(text || '').replace(/\s+/g, ' ').trim();
    if (!text) { toast('할 말을 적어 주세요'); return; }
    if (busy) { toast('아직 AI가 답하는 중이에요'); return; }
    if (!state.messages.length) return;
    addMsg('me', text);
    el.input.value = '';
    autoGrow();
    botRespond(text);
  }

  function typing() {
    var row = document.createElement('div');
    row.className = 'talkMsg bot typingRow';
    var ava = document.createElement('img');
    ava.className = 'talkAva';
    ava.src = './icons/turtle.png?v=24';
    ava.alt = '';
    ava.width = 30;
    ava.height = 30;
    row.appendChild(ava);
    var dots = document.createElement('div');
    dots.className = 'talkTyping';
    dots.innerHTML = '<i></i><i></i><i></i>';
    row.appendChild(dots);
    el.log.appendChild(row);
    el.log.scrollTop = el.log.scrollHeight;
    return row;
  }

  function botRespond(userText) {
    var sessionAt = state.startedAt;
    busy = true;
    setChip('생각 중', 6000);
    var row = typing();
    var cfg = aiConfig();
    var done = function (text, note) {
      busy = false;
      if (row.parentNode) row.parentNode.removeChild(row);
      if (state.startedAt !== sessionAt) return;
      if (note) addMsg('sys', note);
      addMsg('bot', text);
      setChip('대화 중');
    };

    if (!cfg.key) {
      setTimeout(function () { done(demoReply(userText)); }, 620);
      return;
    }
    askAI(cfg, userText).then(function (text) {
      done(text);
    }).catch(function (err) {
      var why = err && err.message ? err.message : '연결 실패';
      done(demoReply(userText), 'AI 응답을 받지 못했어요 (' + why + '). 이번 턴은 연습 봇이 이어갑니다.');
    });
  }

  /* -------------------------------------------------------- 체험 모드 봇 */
  function demoReply(text) {
    var t = String(text || '');
    var bare = t.replace(/\s/g, '');
    var reacts = [];
    if (bare.length < 14) reacts.push('너무 짧아요. 그 한 문장으로는 상대가 바로 파고듭니다.');
    if (/잘 모르겠|모르겠|아마|어쩌면|그냥/.test(t)) reacts.push('확신이 안 읽혀요. "그냥"과 "잘 모르겠다"를 빼고 지금 아는 것만 다시 말해 보세요.');
    if ((t.match(/음|어 |약간/g) || []).length >= 3) reacts.push('추임새가 세 번 넘게 나왔어요. 문장을 끊고 숨을 한 번 쉬세요.');
    if (t.length > 130) reacts.push('말이 길어요. 핵심 한 문장으로 줄여서 다시 말해 보세요.');
    if (/왜냐하면|때문|거든요|라서|므로|근거|자료|사례|통계/.test(t)) reacts.push('근거를 붙인 건 좋아요. 그런데 그 근거가 이 사람에게도 통합니까?');
    var pool = (topicById(state.topicId) || {}).follow || GENERIC;
    var turn = state.messages.filter(function (m) { return m.r === 'me'; }).length;
    if (reacts.length === 0) {
      var soft = [
        '어디에나 쓸 수 있는 말입니다. 이 상황에만 맞는 말로 바꿔 보세요.',
        '좋게 들리지만 아무것도 약속하지 않은 답입니다.',
        '설명은 충분합니다. 그런데 당신이 실제로 할 행동은 아직 안 나왔습니다.'
      ];
      reacts.push(soft[(turn - 1) % soft.length]);
    }
    var idx = Math.min(pool.length - 1, Math.max(0, turn - 1));
    return reacts[0] + ' ' + pool[idx];
  }

  /* --------------------------------------------------------------- AI */
  function aiConfig() {
    var c = store.get(K.AI, null);
    if (!c || typeof c !== 'object') return { provider: 'openrouter', model: '', key: '' };
    return {
      provider: c.provider === 'openai' ? 'openai' : 'openrouter',
      model: c.model || '',
      key: c.key || ''
    };
  }
  function aiModelOf(cfg) {
    return cfg.model || (cfg.provider === 'openai' ? 'gpt-4o-mini' : 'openai/gpt-4o-mini');
  }
  function systemPrompt() {
    return [
      '너는 사용자의 말하기 연습 상대다. 역할: ' + (state.persona || '상대') + '. 주제: ' + (state.topicLabel || '자유 주제') + '.',
      '규칙:',
      '1. 한국어로 두 문장, 110자 안쪽으로 짧게 말한다.',
      '2. 칭찬, 인사, 요약, 위로는 하지 않는다. 바로 반론이나 꼬리질문으로 시작한다.',
      '3. 사용자가 말한 것에서 가장 약한 고리 하나를 정확히 찌른다.',
      '4. 추상적으로 말하면 구체적인 상황을 하나 던져 압박한다.',
      '5. 마지막은 대답하기 어려운 질문 하나로 끝낸다.',
      '6. 이모지, 번호 목록, 굵은 글씨, 따옴표 강조는 쓰지 않는다.',
      '첫 질문은 이미 이렇게 던졌다: ' + (state.open || '')
    ].join('\n');
  }
  function askAI(cfg, userText) {
    var msgs = [{ role: 'system', content: systemPrompt() }];
    state.messages.slice(1).forEach(function (m) {
      if (m.r === 'me') msgs.push({ role: 'user', content: m.t });
      else if (m.r === 'bot') msgs.push({ role: 'assistant', content: m.t });
    });
    if (!msgs.length || msgs[msgs.length - 1].role !== 'user') msgs.push({ role: 'user', content: userText });

    var url = cfg.provider === 'openai'
      ? 'https://api.openai.com/v1/chat/completions'
      : 'https://openrouter.ai/api/v1/chat/completions';
    var headers = { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.key };
    if (cfg.provider === 'openrouter') {
      headers['HTTP-Referer'] = location.origin;
      headers['X-Title'] = 'susumu';
    }
    var ctl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 30000);

    return fetch(url, {
      method: 'POST',
      headers: headers,
      signal: ctl ? ctl.signal : undefined,
      body: JSON.stringify({
        model: aiModelOf(cfg),
        messages: msgs,
        temperature: 0.85,
        max_tokens: 260
      })
    }).then(function (res) {
      clearTimeout(timer);
      return res.text().then(function (raw) {
        var data = null;
        try { data = JSON.parse(raw); } catch (e) {}
        if (!res.ok) {
          var reason = 'HTTP ' + res.status;
          if (data && data.error && data.error.message) reason += ' · ' + String(data.error.message).slice(0, 90);
          throw new Error(reason);
        }
        var text = data && data.choices && data.choices[0] && data.choices[0].message
          ? String(data.choices[0].message.content || '').trim()
          : '';
        if (!text) throw new Error('빈 응답');
        return text.replace(/^["'“”]+|["'“”]+$/g, '').slice(0, 420);
      });
    }).catch(function (err) {
      clearTimeout(timer);
      if (err && err.name === 'AbortError') throw new Error('시간 초과');
      throw err;
    });
  }

  /* 스피치 대화 밖에서도 같은 키·모델로 짧은 요청을 보낼 때 써요. (배운 것 한 줄 다듬기) */
  function aiChat(cfg, messages, opts) {
    opts = opts || {};
    var url = cfg.provider === 'openai'
      ? 'https://api.openai.com/v1/chat/completions'
      : 'https://openrouter.ai/api/v1/chat/completions';
    var headers = { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.key };
    if (cfg.provider === 'openrouter') {
      headers['HTTP-Referer'] = location.origin;
      headers['X-Title'] = 'susumu';
    }
    var ctl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, opts.timeout || 12000);

    return fetch(url, {
      method: 'POST',
      headers: headers,
      signal: ctl ? ctl.signal : undefined,
      body: JSON.stringify({
        model: aiModelOf(cfg),
        messages: messages,
        temperature: opts.temperature != null ? opts.temperature : 0.2,
        max_tokens: opts.maxTokens || 160
      })
    }).then(function (res) {
      clearTimeout(timer);
      return res.text().then(function (raw) {
        var data = null;
        try { data = JSON.parse(raw); } catch (e) {}
        if (!res.ok) {
          var reason = 'HTTP ' + res.status;
          if (data && data.error && data.error.message) reason += ' · ' + String(data.error.message).slice(0, 90);
          throw new Error(reason);
        }
        var text = data && data.choices && data.choices[0] && data.choices[0].message
          ? String(data.choices[0].message.content || '').trim()
          : '';
        if (!text) throw new Error('번 응답');
        return text;
      });
    }).catch(function (err) {
      clearTimeout(timer);
      if (err && err.name === 'AbortError') throw new Error('시간 초과');
      throw err;
    });
  }

  /* ---------------------------------------------------------- AI 설정 */
  var selProvider = $('#aiProvider');
  var inpModel = $('#aiModel');
  var inpKey = $('#aiKey');
  var aiState = $('#aiState');
  var aiNote = $('#aiNote');

  function modelHint() {
    if (selProvider.value === 'openai') inpModel.placeholder = 'gpt-4o-mini';
    else inpModel.placeholder = 'openai/gpt-4o-mini';
  }
  function paintAi() {
    var c = aiConfig();
    selProvider.value = c.provider;
    inpModel.value = c.model || '';
    inpKey.value = c.key || '';
    modelHint();
    if (c.key) {
      aiState.textContent = 'AI 연결';
      aiNote.textContent = '연결됨 · ' + aiModelOf(c) + '. 키는 이 기기 브라우저에만 저장돼요. 대화는 이 서비스로 바로 보내고, 스스무를 거치지 않아요.';
    } else {
      aiState.textContent = '체험 모드';
      aiNote.textContent = '키 없이도 연습용 봇과 대화할 수 있어요. 키는 이 기기 브라우저에만 저장되고, 스스무를 거치지 않아요.';
    }
  }
  selProvider.addEventListener('change', modelHint);
  $('#aiSave').addEventListener('click', function () {
    var key = inpKey.value.trim();
    var model = inpModel.value.trim();
    store.set(K.AI, { provider: selProvider.value, model: model, key: key });
    paintAi();
    toast(key ? 'AI를 연결했어요' : '키가 비어 있어 체험 모드로 둘게요');
  });
  $('#aiForget').addEventListener('click', function () {
    store.set(K.AI, { provider: selProvider.value, model: inpModel.value.trim(), key: '' });
    paintAi();
    toast('저장한 키를 지웠어요');
  });

  /* ---------------------------------------------------------- 지난 대화 */
  function renderHistory() {
    var list = store.get(K.HIST, []);
    if (!Array.isArray(list)) list = [];
    el.hist.innerHTML = '';
    el.histEmpty.hidden = list.length > 0;
    el.histCount.textContent = list.length ? list.length + '개' : '0';
    list.forEach(function (h) {
      var li = document.createElement('li');
      var body = document.createElement('div');
      body.className = 'talkHistBody';
      var b = document.createElement('b');
      b.textContent = h.topicLabel || '자유 주제';
      var sm = document.createElement('small');
      var turns = (h.messages || []).filter(function (m) { return m.r === 'me'; }).length;
      sm.textContent = dateLabel(h.endedAt || h.startedAt || Date.now()) + ' · ' + turns + '턴';
      body.appendChild(b);
      body.appendChild(sm);
      var open = document.createElement('button');
      open.type = 'button';
      open.className = 'talkHistBtn';
      open.textContent = '이어서';
      open.addEventListener('click', function () {
        if (state.messages.filter(function (m) { return m.r === 'me'; }).length) archiveCurrent();
        state = {
          topicId: h.topicId,
          topicLabel: h.topicLabel,
          persona: h.persona,
          open: h.open,
          messages: (h.messages || []).slice(),
          startedAt: h.startedAt || Date.now()
        };
        saveTalk();
        store.set(K.HIST, list.filter(function (x) { return x.id !== h.id; }));
        renderSession();
        renderHistory();
        window.scrollTo({ top: el.wrap.getBoundingClientRect().top + window.scrollY - 70, behavior: 'smooth' });
      });
      var del = document.createElement('button');
      del.type = 'button';
      del.className = 'talkHistDel';
      del.textContent = '삭제';
      del.addEventListener('click', function () {
        store.set(K.HIST, list.filter(function (x) { return x.id !== h.id; }));
        renderHistory();
      });
      li.appendChild(body);
      li.appendChild(open);
      li.appendChild(del);
      el.hist.appendChild(li);
    });
  }

  /* ------------------------------------------------------------ 음성 인식 */
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  var listen = { rec: null, on: false, want: false, final: '', interim: '', prefix: '', silence: null, heard: false, stopAt: 0 };

  function setListening(on) {
    el.mic.classList.toggle('on', on);
    el.mic.setAttribute('aria-pressed', on ? 'true' : 'false');
    el.input.parentNode.classList.toggle('listening', on);
  }
  function autoGrow() {
    el.input.style.height = 'auto';
    el.input.style.height = Math.min(92, Math.max(44, el.input.scrollHeight)) + 'px';
  }
  function clearSilence() {
    if (listen.silence) { clearTimeout(listen.silence); listen.silence = null; }
  }
  function armSilence(ms) {
    clearSilence();
    listen.silence = setTimeout(function () { stopListen(); }, ms);
  }
  function joinText() {
    return [listen.prefix, listen.final, listen.interim].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  }

  function startListen() {
    if (!SR) {
      showHint('이 브라우저에서는 음성 인식을 지원하지 않아요. 아이폰은 사파리에서 열면 마이크를 쓸 수 있어요.');
      return;
    }
    if (listen.want) { stopListen(); return; }
    if (window.SusumuSpeech && window.SusumuSpeech.isListening && window.SusumuSpeech.isListening()) {
      window.SusumuSpeech.stopListen();
    }
    listen.want = true;
    listen.final = '';
    listen.interim = '';
    listen.prefix = el.input.value.trim();
    listen.heard = false;
    setListening(true);
    setChip('듣는 중');
    showHint('듣고 있어요. 말이 끝나면 알아서 멈춰요. 다시 누르면 바로 멈춰요.');

    if (!listen.rec) {
      var rec;
      try { rec = new SR(); } catch (e) { listen.want = false; setListening(false); return; }
      listen.rec = rec;
      rec.lang = 'ko-KR';
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      rec.onstart = function () { listen.on = true; };
      rec.onresult = function (ev) {
        var fin = '', mid = '';
        for (var i = ev.resultIndex; i < ev.results.length; i++) {
          var res = ev.results[i];
          var piece = res[0] ? String(res[0].transcript || '') : '';
          if (res.isFinal) fin += ' ' + piece;
          else mid += ' ' + piece;
        }
        if (fin.trim()) {
          listen.final = (listen.final + ' ' + fin).replace(/\s+/g, ' ').trim();
          listen.heard = true;
        }
        listen.interim = mid.replace(/\s+/g, ' ').trim();
        el.input.value = joinText();
        autoGrow();
        if (listen.final || listen.interim) armSilence(2600);
      };
      rec.onerror = function (ev) {
        var code = ev && ev.error ? ev.error : '';
        if (code === 'aborted') return;
        var msg = code === 'not-allowed' || code === 'service-not-allowed'
          ? '마이크를 쓸 수 없어요. 브라우저 설정에서 마이크를 허용해 주세요.'
          : code === 'audio-capture' ? '마이크를 찾지 못했어요. 기기 마이크를 확인해 주세요.'
            : code === 'network' ? '음성 인식은 인터넷이 필요해요. 연결을 확인해 주세요.'
              : '듣는 중에 문제가 생겼어요. 다시 눌러 주세요.';
        showHint(msg);
        if (code === 'not-allowed' || code === 'service-not-allowed' || code === 'audio-capture' || code === 'network') {
          listen.want = false;
          clearSilence();
          setListening(false);
          setChip(state.messages.length ? '대화 중' : '준비', 1500);
          try { if (listen.rec) listen.rec.stop(); } catch (e) {}
        }
      };
      rec.onend = function () {
        listen.on = false;
        if (!listen.want) return;
        setTimeout(function () {
          if (!listen.want || listen.on) return;
          try { listen.rec.start(); } catch (e) {}
        }, 250);
      };
    }
    try { listen.rec.start(); } catch (e) {}
    armSilence(9000);
  }

  function stopListen(quiet) {
    if (!listen.want) { setListening(false); return; }
    listen.want = false;
    listen.stopAt = Date.now();
    clearSilence();
    try { if (listen.rec && listen.on) listen.rec.stop(); } catch (e) {}
    listen.on = false;
    setListening(false);

    var text = el.input.value.replace(/\s+/g, ' ').trim();
    var spoke = !!listen.final || (!!text && text !== listen.prefix);
    listen.interim = '';
    if (!text || !spoke) {
      if (!quiet) showHint('아무 말도 못 들었어요. 마이크를 다시 눌러 주세요.');
      setChip('대화 중', 1500);
      return;
    }
    if (el.auto.checked) {
      showHint('');
      setChip('대화 중');
      el.input.value = text;
      sendUser(text);
    } else {
      showHint('들은 대로 적었어요. 고칠 부분이 있으면 고치고 보내기를 눌러 주세요.');
      setChip('대화 중', 2000);
      el.input.focus();
      autoGrow();
    }
  }

  /* ------------------------------------------------------------- 이벤트 */
  el.mic.addEventListener('click', startListen);
  el.send.addEventListener('click', function () { sendUser(el.input.value); });
  el.newBtn.addEventListener('click', newTopic);
  el.customStart.addEventListener('click', function () {
    var t = el.custom.value.trim();
    if (!t) { toast('주제를 적어 주세요'); el.custom.focus(); return; }
    startTopic('custom', t.slice(0, 60));
  });
  el.custom.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); el.customStart.click(); }
  });
  el.input.addEventListener('input', autoGrow);
  el.input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendUser(el.input.value);
    }
  });
  document.querySelectorAll('.tab').forEach(function (t) {
    t.addEventListener('click', function () { if (listen.want) stopListen(true); });
  });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden && listen.want) stopListen(true);
  });

  /* --------------------------------------------------------------- 시작 */
  renderChips();
  paintAi();
  renderHistory();
  renderSession();
  autoGrow();
  if (!SR) showHint('이 브라우저에서는 음성 인식을 지원하지 않아요. 키보드로 적으면 그대로 대화할 수 있어요.');

  window.SusumuTalk = {
    stopListen: function () { stopListen(true); },
    state: function () { return state; },
    start: startTopic,
    send: sendUser
  };

  /* 배운 것 다듬기(app.js)도 스피치 탭과 같은 AI 설정(susumu.talk.ai.v1)을 써요. */
  window.SusumuAI = {
    config: aiConfig,
    modelOf: function () { return aiModelOf(aiConfig()); },
    hasKey: function () { return !!aiConfig().key; },
    chat: aiChat
  };
})();
