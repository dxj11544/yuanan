/* 愿安界面逻辑：无后端、无登录、无外部请求。 */
(function () {
  'use strict';
  var Core = window.XinyuanCore;
  var store = Core.createStore(window.localStorage);
  var state = store.load();
  var editingId = null;
  var toastTimer = null;
  var confirmAction = null;

  var $ = function (selector) { return document.querySelector(selector); };
  var $$ = function (selector) { return Array.from(document.querySelectorAll(selector)); };

  function save(showError) {
    var ok = store.save(state);
    if (!ok && showError !== false) toast('本地存储空间不足，这次修改可能没有保存。');
    return ok;
  }

  function toast(message) {
    var el = $('#toast');
    el.textContent = message;
    el.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { el.hidden = true; }, 3200);
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function formatDate(iso) {
    var d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.getFullYear() + ' 年 ' + (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日';
  }

  function formatTargetDate(value) {
    if (!value) return '';
    var parts = value.split('-').map(Number);
    return parts[0] + ' 年 ' + parts[1] + ' 月 ' + parts[2] + ' 日';
  }

  /* ---------- 主题与路由 ---------- */
  function applyTheme() {
    if (state.settings.theme === 'system') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', state.settings.theme);
  }

  $('#themeToggle').addEventListener('click', function () {
    var order = ['system', 'light', 'dark'];
    var next = order[(order.indexOf(state.settings.theme) + 1) % order.length];
    state.settings.theme = next;
    applyTheme(); save();
    toast(next === 'system' ? '主题已跟随系统' : next === 'light' ? '已切换为浅色主题' : '已切换为深色主题');
  });

  var routes = ['today', 'write', 'wall', 'footprint', 'about'];
  function currentRoute() {
    var hash = window.location.hash.replace('#', '');
    if (hash === 'ritual') return 'today';
    return routes.indexOf(hash) >= 0 ? hash : 'today';
  }

  function renderRoute(focusHeading) {
    var route = currentRoute();
    $$('.view').forEach(function (view) { view.hidden = view.dataset.view !== route; });
    $$('[data-nav]').forEach(function (link) {
      if (link.dataset.nav === route) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    if (window.location.hash === '#ritual') {
      window.setTimeout(function () { $('#ritual').scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 30);
    } else if (focusHeading) {
      var heading = $('#view-' + route + ' h1');
      if (heading) heading.focus({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }
  window.addEventListener('hashchange', function () { renderRoute(true); });

  /* ---------- 每日寄语与今日摘要 ---------- */
  function renderDailyNote() {
    $('#dailyNote').textContent = Core.dailyNote(new Date());
    var temple = Core.findTemple(state.templeId);
    var line = $('#todayTemple');
    if (temple) {
      line.hidden = false;
      line.textContent = '心之所向：' + temple.name + '（' + temple.place + '）。想去看看，或只是惦记。';
    } else {
      line.hidden = true;
      line.textContent = '';
    }
  }

  function renderTodaySummary() {
    var stats = Core.computeStats(state);
    var parts = [];
    if (stats.wishCount) parts.push('盒子里已有 ' + stats.wishCount + ' 条心愿');
    if (stats.meditationCount) parts.push('累计静坐 ' + stats.meditationMinutes + ' 分钟');
    $('#todaySummary').textContent = parts.length ? parts.join(' · ') + '。今天也可以慢慢来。' : '第一次来也没关系，先坐一分钟。';
  }

  /* ---------- 上香三步：选香 → 点燃 → 敬香 → 安放 ---------- */
  var selectedIncenseType = 'qing';
  var burnTimerId = null;

  function incenseCard() { return $('#incenseTitle').closest('.ritual-card'); }

  function renderIncenseTypes(locked) {
    var wrap = $('#incenseTypes');
    wrap.innerHTML = '';
    Core.INCENSE_TYPES.forEach(function (type) {
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'chip';
      button.disabled = locked;
      button.setAttribute('aria-pressed', String(type.id === (locked && state.incense ? state.incense.typeId : selectedIncenseType)));
      button.innerHTML = escapeHtml(type.name) + '<small>' + escapeHtml(type.desc) + '</small>';
      button.addEventListener('click', function () {
        selectedIncenseType = type.id;
        renderIncense();
      });
      wrap.appendChild(button);
    });
  }

  function formatRemaining(ms) {
    var minutes = Math.ceil(ms / 60000);
    if (minutes >= 60) return '约剩 1 小时';
    if (minutes <= 1) return '快燃尽了';
    return '约剩 ' + minutes + ' 分钟';
  }

  function renderIncense() {
    var incense = state.incense;
    var progress = Core.burnProgress(incense, Date.now());
    if (incense && progress && progress.done) selectedIncenseType = incense.typeId;
    renderIncenseTypes(Boolean(incense && progress && !progress.done));
    var card = incenseCard();
    var button = $('#incenseButton');
    var stop = $('#incenseStop');
    var steps = { choose: 0, light: 1, honor: 2, place: 3 };
    var current = 'choose';
    if (incense && progress && progress.done) current = 'done';
    else if (incense) current = incense.stage === 'lit' ? 'honor' : incense.stage === 'honored' ? 'place' : 'done';

    $$('#incenseSteps li').forEach(function (li) {
      var idx = steps[li.dataset.step];
      var curIdx = current === 'done' ? 4 : steps[current === 'choose' ? 'light' : current];
      li.classList.toggle('is-current', current !== 'done' && idx === curIdx);
      li.classList.toggle('is-done', idx < curIdx);
    });

    card.classList.toggle('is-lit', Boolean(incense && progress && !progress.done));
    stop.hidden = !incense;

    if (!incense) {
      $('#incenseState').textContent = '未点燃';
      $('#incenseHint').textContent = '选一炷香，点燃，敬一敬，再安放。把注意力放在呼吸上，不必想出答案。';
      button.textContent = '点燃这炷香';
      $('#burnWrap').hidden = true;
      return;
    }
    var type = progress ? progress.type : Core.findIncenseType(incense.typeId);
    $('#burnWrap').hidden = false;
    if (progress) {
      $('#burnFill').style.width = progress.percent + '%';
      $('#burnBar').setAttribute('aria-valuenow', String(Math.round(progress.percent)));
      $('#burnText').textContent = progress.done
        ? type.name + '已燃尽。香灰安静，心也安静。'
        : type.name + '燃着 · ' + formatRemaining(progress.remainingMs) + '（刷新页面也不会丢）';
    }
    if (progress && progress.done) {
      $('#incenseState').textContent = '已燃尽';
      $('#incenseHint').textContent = '这一炷香走完了。想再点一炷，或者就坐一会儿。';
      button.textContent = '再点一炷香';
      stop.textContent = '收起香灰';
    } else if (incense.stage === 'lit') {
      $('#incenseState').textContent = '已点燃';
      $('#incenseHint').textContent = '双手合十，在心里把愿望轻轻说一遍，再点「敬香」。';
      button.textContent = '敬香';
      stop.textContent = '提前熄灭';
    } else if (incense.stage === 'honored') {
      $('#incenseState').textContent = '已敬香';
      $('#incenseHint').textContent = '把香稳稳安放好，让它自己慢慢燃。';
      button.textContent = '安放这炷香';
      stop.textContent = '提前熄灭';
    } else {
      $('#incenseState').textContent = '香烟袅袅';
      $('#incenseHint').textContent = '香已安放。接下来不用做什么，坐一会儿就好。';
      button.textContent = '去静坐一会儿';
      stop.textContent = '提前熄灭';
    }
  }

  function ensureBurnTicker() {
    if (burnTimerId) return;
    burnTimerId = window.setInterval(function () {
      if (state.incense) renderIncense();
    }, 30000);
  }

  $('#incenseButton').addEventListener('click', function () {
    var incense = state.incense;
    var progress = Core.burnProgress(incense, Date.now());
    if (!incense || (progress && progress.done)) {
      state.incense = { typeId: selectedIncenseType, litAt: new Date().toISOString(), stage: 'lit' };
      save(); renderIncense(); ensureBurnTicker();
      toast('香已点燃。双手合十，敬一敬。');
      return;
    }
    if (incense.stage === 'lit') {
      incense.stage = 'honored';
      save(); renderIncense();
      toast('敬香完成。把香安放好。');
      return;
    }
    if (incense.stage === 'honored') {
      incense.stage = 'placed';
      state.rituals.push({ id: Core.createId('ritual'), type: 'incense', minutes: 0, completedAt: new Date().toISOString() });
      save(); renderIncense(); renderTodaySummary(); renderStats();
      toast('香已安放。把心愿在心里轻轻放一放。');
      return;
    }
    $('#meditationTitle').scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  $('#incenseStop').addEventListener('click', function () {
    var progress = Core.burnProgress(state.incense, Date.now());
    state.incense = null;
    save(); renderIncense();
    toast(progress && progress.done ? '香灰已收起。' : '香已熄灭。想点时再点。');
  });

  /* ---------- 静坐计时 ---------- */
  var timer = {
    durationMinutes: 3,
    remainingMs: 3 * 60 * 1000,
    running: false,
    endAt: null,
    intervalId: null
  };

  function formatClock(ms) {
    var total = Math.max(0, Math.ceil(ms / 1000));
    return String(Math.floor(total / 60)).padStart(2, '0') + ':' + String(total % 60).padStart(2, '0');
  }

  function breathPhase(elapsedMs) {
    var cycle = (elapsedMs / 1000) % 12;
    if (cycle < 4) return { text: '吸气，慢慢来', scale: 1.08 };
    if (cycle < 6) return { text: '停留，感受当下', scale: 1.08 };
    return { text: '呼气，放松肩膀', scale: 0.82 };
  }

  function renderTimer() {
    var totalMs = timer.durationMinutes * 60 * 1000;
    var elapsed = totalMs - timer.remainingMs;
    $('#timerText').textContent = formatClock(timer.remainingMs);
    $('#timerProgress').style.strokeDashoffset = String(603 * (timer.remainingMs / totalMs));
    if (timer.running) {
      var phase = breathPhase(elapsed);
      $('#breathText').textContent = phase.text;
      $('#breathCircle').style.transform = 'scale(' + phase.scale + ')';
    }
  }

  function stopTimerInterval() {
    if (timer.intervalId) window.clearInterval(timer.intervalId);
    timer.intervalId = null;
  }

  function completeMeditation() {
    timer.running = false;
    timer.remainingMs = 0;
    stopTimerInterval();
    renderTimer();
    $('#breathText').textContent = '这一坐，完成了';
    $('#breathCircle').style.transform = 'scale(0.92)';
    $('#meditationState').textContent = '已完成';
    $('#timerToggle').textContent = '再坐一次';
    state.rituals.push({
      id: Core.createId('ritual'), type: 'meditation',
      minutes: timer.durationMinutes, completedAt: new Date().toISOString()
    });
    save(); renderTodaySummary(); renderStats();
    toast('静坐完成，已记入足迹。');
  }

  function tickTimer() {
    timer.remainingMs = timer.endAt - Date.now();
    if (timer.remainingMs <= 0) completeMeditation();
    else renderTimer();
  }

  $$('[data-duration]').forEach(function (button) {
    button.addEventListener('click', function () {
      if (timer.running) { toast('静坐进行中，先暂停再调整时长。'); return; }
      timer.durationMinutes = Number(button.dataset.duration);
      timer.remainingMs = timer.durationMinutes * 60 * 1000;
      $$('[data-duration]').forEach(function (b) { b.setAttribute('aria-pressed', String(b === button)); });
      $('#meditationState').textContent = '准备好了';
      $('#timerToggle').textContent = '开始静坐';
      $('#breathText').textContent = '坐稳，肩膀放下';
      renderTimer();
    });
  });

  $('#timerToggle').addEventListener('click', function () {
    if (timer.running) {
      timer.remainingMs = Math.max(0, timer.endAt - Date.now());
      timer.running = false;
      stopTimerInterval(); renderTimer();
      $('#meditationState').textContent = '已暂停';
      $('#breathText').textContent = '停在这里，也很好';
      this.textContent = '继续静坐';
      return;
    }
    if (timer.remainingMs <= 0) timer.remainingMs = timer.durationMinutes * 60 * 1000;
    timer.running = true;
    timer.endAt = Date.now() + timer.remainingMs;
    timer.intervalId = window.setInterval(tickTimer, 200);
    $('#meditationState').textContent = '静坐中';
    this.textContent = '暂停';
    renderTimer();
  });

  $('#timerReset').addEventListener('click', function () {
    timer.running = false;
    stopTimerInterval();
    timer.remainingMs = timer.durationMinutes * 60 * 1000;
    $('#meditationState').textContent = '准备好了';
    $('#timerToggle').textContent = '开始静坐';
    $('#breathText').textContent = '坐稳，肩膀放下';
    $('#breathCircle').style.transform = 'scale(0.82)';
    renderTimer();
  });

  /* ---------- 木鱼与环境音（WebAudio 本地合成，无外部音频） ---------- */
  var audioCtx = null;
  var woodfishCount = 0;
  var ambient = { on: false, nodes: null };

  function ensureAudio() {
    if (!audioCtx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      audioCtx = new AC();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  }

  function knockWoodfish() {
    var ctx = ensureAudio();
    if (ctx) {
      var t = ctx.currentTime;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(620, t);
      osc.frequency.exponentialRampToValueAtTime(210, t + 0.09);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.32, t + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t); osc.stop(t + 0.3);
      // 一点木质敲击的噪声边
      var noiseLen = Math.floor(ctx.sampleRate * 0.03);
      var buffer = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
      var data = buffer.getChannelData(0);
      for (var i = 0; i < noiseLen; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / noiseLen);
      var noise = ctx.createBufferSource(); noise.buffer = buffer;
      var noiseFilter = ctx.createBiquadFilter(); noiseFilter.type = 'bandpass'; noiseFilter.frequency.value = 1800; noiseFilter.Q.value = 1.2;
      var noiseGain = ctx.createGain(); noiseGain.gain.value = 0.12;
      noise.connect(noiseFilter).connect(noiseGain).connect(ctx.destination);
      noise.start(t);
    }
    woodfishCount += 1;
    $('#woodfishCount').textContent = woodfishCount;
    var btn = $('#woodfishButton');
    btn.classList.remove('is-knock');
    void btn.offsetWidth;
    btn.classList.add('is-knock');
    window.setTimeout(function () { btn.classList.remove('is-knock'); }, 340);
  }
  $('#woodfishButton').addEventListener('click', knockWoodfish);
  $('#woodfishReset').addEventListener('click', function () {
    woodfishCount = 0;
    $('#woodfishCount').textContent = '0';
  });

  function stopAmbient() {
    if (!ambient.nodes) return;
    var nodes = ambient.nodes;
    ambient.nodes = null;
    ambient.on = false;
    try {
      var t = audioCtx.currentTime;
      nodes.master.gain.cancelScheduledValues(t);
      nodes.master.gain.setValueAtTime(nodes.master.gain.value, t);
      nodes.master.gain.linearRampToValueAtTime(0.0001, t + 0.6);
      window.setTimeout(function () {
        nodes.sources.forEach(function (src) { try { src.stop(); } catch (e) { /* 已停止 */ } });
        nodes.master.disconnect();
      }, 700);
    } catch (e) { /* 忽略音频清理错误 */ }
  }

  function startAmbient() {
    var ctx = ensureAudio();
    if (!ctx) { toast('这个浏览器不支持本地合成声音。'); return false; }
    var master = ctx.createGain();
    master.gain.value = 0.0001;
    master.connect(ctx.destination);
    var sources = [];
    // 雨声般的柔和噪声
    var len = ctx.sampleRate * 2;
    var buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    var data = buffer.getChannelData(0);
    var last = 0;
    for (var i = 0; i < len; i++) {
      var white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.2;
    }
    var noise = ctx.createBufferSource(); noise.buffer = buffer; noise.loop = true;
    var lowpass = ctx.createBiquadFilter(); lowpass.type = 'lowpass'; lowpass.frequency.value = 520;
    var noiseGain = ctx.createGain(); noiseGain.gain.value = 0.5;
    noise.connect(lowpass).connect(noiseGain).connect(master);
    noise.start(); sources.push(noise);
    // 低音量泛音垫
    [196, 294].forEach(function (freq, idx) {
      var osc = ctx.createOscillator(); osc.type = 'sine'; osc.frequency.value = freq;
      var g = ctx.createGain(); g.gain.value = idx === 0 ? 0.16 : 0.07;
      var lfo = ctx.createOscillator(); lfo.frequency.value = 0.07 + idx * 0.03;
      var lfoGain = ctx.createGain(); lfoGain.gain.value = 0.04;
      lfo.connect(lfoGain).connect(g.gain);
      osc.connect(g).connect(master);
      osc.start(); lfo.start();
      sources.push(osc); sources.push(lfo);
    });
    master.gain.linearRampToValueAtTime(0.14, ctx.currentTime + 1.2);
    ambient.nodes = { master: master, sources: sources };
    ambient.on = true;
    return true;
  }

  $('#ambientToggle').addEventListener('click', function () {
    if (ambient.on) {
      stopAmbient();
      this.textContent = '开启环境音';
      this.setAttribute('aria-pressed', 'false');
      toast('环境音已关闭。');
    } else if (startAmbient()) {
      this.textContent = '关闭环境音';
      this.setAttribute('aria-pressed', 'true');
      toast('环境音已开启，声音很轻。');
    }
  });

  /* ---------- 心之所向 ---------- */
  function renderTempleOptions() {
    var select = $('#templeSelect');
    var temples = Core.searchTemples($('#templeSearch').value);
    select.innerHTML = '';
    var placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = temples.length ? '请选择一座寺院…' : '没有找到，换个关键词试试';
    select.appendChild(placeholder);
    temples.forEach(function (temple) {
      var option = document.createElement('option');
      option.value = temple.id;
      option.textContent = temple.name + ' · ' + temple.place;
      select.appendChild(option);
    });
    select.value = state.templeId || '';
    renderTempleDetail();
  }

  function renderTempleDetail() {
    var temple = Core.findTemple(state.templeId);
    $('#templeState').textContent = temple ? temple.name : '尚未选择';
    $('#templeClear').hidden = !temple;
    $('#templeDetail').innerHTML = temple
      ? '<strong>' + escapeHtml(temple.name) + '</strong> · ' + escapeHtml(temple.place) + ' — ' + escapeHtml(temple.brief) + ' 已记为你的心之所向，只保存在本机。'
      : '还没有选择。选一座想去看看、或只是惦记的寺院，放在心里就好。';
    renderDailyNote();
  }

  $('#templeSearch').addEventListener('input', renderTempleOptions);
  $('#templeSelect').addEventListener('change', function () {
    state.templeId = this.value || null;
    save(); renderTempleDetail();
    var temple = Core.findTemple(state.templeId);
    toast(temple ? '心之所向已记下：' + temple.name + '。' : '已清除心之所向。');
  });
  $('#templeClear').addEventListener('click', function () {
    state.templeId = null;
    save(); renderTempleOptions();
    toast('已清除心之所向。');
  });

  /* ---------- 写心愿 ---------- */
  var selectedCategory = state.draft.category;
  var selectedMood = state.draft.mood;

  function renderChips(container, values, selected, onSelect) {
    container.innerHTML = '';
    values.forEach(function (value) {
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'chip';
      button.textContent = value;
      button.setAttribute('aria-pressed', String(value === selected));
      button.addEventListener('click', function () { onSelect(value); });
      container.appendChild(button);
    });
  }

  function currentFormValue() {
    var visibility = document.querySelector('input[name="visibility"]:checked');
    return {
      content: $('#wishContent').value,
      category: selectedCategory,
      mood: selectedMood,
      visibility: visibility ? visibility.value : 'private',
      targetDate: $('#wishTargetDate').value || ''
    };
  }

  function updateWishCount() {
    var length = $('#wishContent').value.trim().length;
    $('#wishCount').textContent = length + ' / ' + Core.MAX_WISH_LENGTH;
    $('#wishCount').style.color = length > Core.MAX_WISH_LENGTH ? 'var(--danger)' : '';
  }

  function persistDraft() {
    if (editingId) return;
    var value = currentFormValue();
    state.draft = Object.assign({}, value, { updatedAt: new Date().toISOString() });
    save(false);
    $('#draftStatus').textContent = value.content.trim() ? '草稿已保存在本机' : '草稿会自动保存';
  }

  function renderFormOptions() {
    renderChips($('#categoryOptions'), Core.CATEGORIES, selectedCategory, function (value) {
      selectedCategory = value; renderFormOptions(); persistDraft();
    });
    renderChips($('#moodOptions'), Core.MOODS, selectedMood, function (value) {
      selectedMood = value; renderFormOptions(); persistDraft();
    });
  }

  function fillForm(value) {
    $('#wishContent').value = value.content || '';
    selectedCategory = value.category || '心境';
    selectedMood = value.mood || '平静';
    $$('input[name="visibility"]').forEach(function (radio) { radio.checked = radio.value === (value.visibility || 'private'); });
    $('#wishTargetDate').value = value.targetDate || '';
    renderFormOptions(); updateWishCount();
  }

  $('#wishContent').addEventListener('input', function () {
    updateWishCount(); persistDraft();
    $('#wishError').hidden = true;
  });
  $$('input[name="visibility"]').forEach(function (radio) { radio.addEventListener('change', persistDraft); });
  $('#wishTargetDate').addEventListener('change', persistDraft);

  $('#wishForm').addEventListener('submit', function (event) {
    event.preventDefault();
    var result = Core.upsertWish(state, currentFormValue(), editingId);
    if (!result.ok) {
      var error = $('#wishError');
      error.textContent = result.error;
      error.hidden = false;
      $('#wishContent').focus();
      return;
    }
    var wasEditing = Boolean(editingId);
    editingId = null;
    state.draft = Core.emptyDraft();
    save();
    fillForm(state.draft);
    $('#draftStatus').textContent = '草稿会自动保存';
    $('#wishSubmit').textContent = '收下这份心愿';
    $('#wishCancelEdit').hidden = true;
    renderAll();
    toast(wasEditing ? '心愿已更新。' : result.wish.visibility === 'public' ? '心愿已收好，并放到本机心愿墙。' : '心愿已收好，只留给你自己。');
    window.location.hash = result.wish.visibility === 'public' ? 'wall' : 'footprint';
  });

  $('#wishCancelEdit').addEventListener('click', function () {
    editingId = null;
    fillForm(state.draft);
    $('#wishSubmit').textContent = '收下这份心愿';
    this.hidden = true;
    toast('已取消编辑，草稿还在。');
  });

  function startEdit(wish) {
    editingId = wish.id;
    fillForm(wish);
    $('#wishSubmit').textContent = '保存修改';
    $('#wishCancelEdit').hidden = false;
    window.location.hash = 'write';
    window.setTimeout(function () { $('#wishContent').focus(); }, 60);
  }

  /* ---------- 心愿卡片 ---------- */
  function wishCard(wish, options) {
    var blessed = Boolean(state.blessings[wish.id]);
    var article = document.createElement('article');
    article.className = 'wish-card' + (wish.achievedAt ? ' is-achieved' : '');
    var actions = '';
    if (options.blessing) {
      actions += '<button class="button ' + (blessed ? 'primary' : 'secondary') + '" type="button" data-action="bless" aria-pressed="' + blessed + '">' + (blessed ? '已送祝福 · 点按取消' : '送上祝福') + '</button>';
    }
    if (options.manage) {
      actions += '<button class="button ' + (wish.achievedAt ? 'secondary' : 'primary') + '" type="button" data-action="achieve" aria-pressed="' + Boolean(wish.achievedAt) + '">' + (wish.achievedAt ? '恢复未达成' : '标记已达成') + '</button>' +
        '<button class="button secondary" type="button" data-action="edit">编辑</button>' +
        '<button class="button danger" type="button" data-action="delete">删除</button>';
    }
    article.innerHTML =
      '<div class="wish-meta">' +
        (wish.demo ? '<span class="tag demo">演示</span>' : '') +
        '<span class="tag">' + escapeHtml(wish.category) + '</span>' +
        '<span class="tag">' + escapeHtml(wish.mood) + '</span>' +
        (options.manage ? '<span class="tag">' + (wish.visibility === 'public' ? '心愿墙可见' : '仅自己可见') + '</span>' : '') +
        (wish.achievedAt ? '<span class="tag achieved">已达成</span>' : '') +
      '</div>' +
      '<p>' + escapeHtml(wish.content) + '</p>' +
      (wish.targetDate ? '<span class="wish-target">期望在 ' + formatTargetDate(wish.targetDate) + ' 前后</span>' : '') +
      '<span class="wish-date">' + formatDate(wish.createdAt) + (wish.demo ? ' · 作品示例' : '') + '</span>' +
      (actions ? '<div class="wish-actions">' + actions + '</div>' : '');

    var blessButton = article.querySelector('[data-action="bless"]');
    if (blessButton) blessButton.addEventListener('click', function () {
      var nowBlessed = Core.toggleBlessing(state, wish.id);
      save(); renderWall();
      toast(nowBlessed ? '祝福已送出。' : '已取消这份祝福。');
    });
    var achieveButton = article.querySelector('[data-action="achieve"]');
    if (achieveButton) achieveButton.addEventListener('click', function () {
      var updated = Core.toggleWishAchieved(state, wish.id);
      save(); renderAll();
      toast(updated && updated.achievedAt ? '这条心愿已达成。恭喜，慢慢来也有回响。' : '已恢复为未达成，继续惦记也很好。');
    });
    var editButton = article.querySelector('[data-action="edit"]');
    if (editButton) editButton.addEventListener('click', function () { startEdit(wish); });
    var deleteButton = article.querySelector('[data-action="delete"]');
    if (deleteButton) deleteButton.addEventListener('click', function () {
      askConfirm('删除这条心愿？', '删除后无法恢复。心愿墙上的公开版本也会一起消失。', function () {
        state.wishes = state.wishes.filter(function (w) { return w.id !== wish.id; });
        delete state.blessings[wish.id];
        save(); renderAll();
        toast('这条心愿已删除。');
      });
    });
    return article;
  }

  /* ---------- 心愿墙 ---------- */
  function renderWall() {
    var wishes = Core.filterWallWishes(state, {
      query: $('#wallSearch').value,
      category: $('#wallCategory').value,
      hideDemo: state.settings.hideDemo
    });
    var list = $('#wallList');
    list.innerHTML = '';
    wishes.forEach(function (wish) { list.appendChild(wishCard(wish, { blessing: true })); });
    $('#wallEmpty').hidden = wishes.length > 0;
    var demoCount = wishes.filter(function (w) { return w.demo; }).length;
    $('#wallSummary').textContent = wishes.length
      ? '共 ' + wishes.length + ' 条公开心愿' + (demoCount ? '，其中 ' + demoCount + ' 条为演示内容。' : '。')
      : '';
    $('#hideDemo').checked = state.settings.hideDemo;
  }
  $('#wallSearch').addEventListener('input', renderWall);
  $('#wallCategory').addEventListener('change', renderWall);
  $('#hideDemo').addEventListener('change', function () {
    state.settings.hideDemo = this.checked;
    save(); renderWall();
  });

  /* ---------- 足迹与数据 ---------- */
  function renderStats() {
    var stats = Core.computeStats(state);
    $('#statWishes').textContent = stats.wishCount;
    $('#statAchieved').textContent = stats.achievedCount;
    $('#statMinutes').textContent = stats.meditationMinutes;
    $('#statSessions').textContent = stats.meditationCount;
    $('#statDays').textContent = stats.ritualDays;
  }

  function renderMyWishes() {
    var list = $('#myWishList');
    list.innerHTML = '';
    state.wishes.forEach(function (wish) { list.appendChild(wishCard(wish, { manage: true })); });
    $('#myWishEmpty').hidden = state.wishes.length > 0;
  }

  $('#exportButton').addEventListener('click', function () {
    var payload = JSON.stringify(Core.buildExport(state), null, 2);
    var blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = '愿安-数据导出.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    toast('数据已导出。文件不含任何账号凭证。');
  });

  $('#importInput').addEventListener('change', function () {
    var file = this.files && this.files[0];
    this.value = '';
    if (!file) return;
    file.text().then(function (text) {
      var parsed;
      try { parsed = JSON.parse(text); } catch (error) { toast('导入失败：文件不是有效的 JSON。'); return; }
      var result = Core.validateImport(parsed);
      if (!result.ok) { toast('导入失败：' + result.error); return; }
      askConfirm('导入这份数据？', '导入会替换当前设备上的心愿、仪式记录与设置。建议先导出一份当前数据备份。', function () {
        state = result.state;
        editingId = null;
        save(); applyTheme(); fillForm(state.draft); renderAll();
        toast('导入完成。');
      });
    }).catch(function () { toast('导入失败：无法读取这个文件。'); });
  });

  $('#clearButton').addEventListener('click', function () {
    askConfirm('清空全部本地数据？', '心愿、草稿、静坐记录、祝福与兴趣登记都会被删除，且无法恢复。', function () {
      state = Core.defaultState();
      editingId = null;
      store.clear(); save(false);
      applyTheme(); fillForm(state.draft); renderAll();
      toast('本地数据已清空。');
    });
  });

  /* ---------- 兴趣登记 ---------- */
  function renderInterests() {
    $$('[data-interest]').forEach(function (button) {
      var registered = Boolean(state.interests[button.dataset.interest]);
      button.textContent = registered ? '已登记 · 点按取消' : '登记兴趣';
      button.setAttribute('aria-pressed', String(registered));
    });
  }
  $$('[data-interest]').forEach(function (button) {
    button.addEventListener('click', function () {
      var key = button.dataset.interest;
      state.interests[key] = !state.interests[key];
      save(); renderInterests();
      toast(state.interests[key]
        ? '兴趣已记在这台设备上。尚未开通，不会产生付款。'
        : '已取消兴趣登记。');
    });
  });

  /* ---------- 确认弹窗 ---------- */
  function askConfirm(title, message, action) {
    $('#confirmTitle').textContent = title;
    $('#confirmMessage').textContent = message;
    confirmAction = action;
    var dialog = $('#confirmDialog');
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else if (window.confirm(title + '\n' + message)) action();
  }
  $('#confirmDialog').addEventListener('close', function () {
    if (this.returnValue === 'confirm' && confirmAction) confirmAction();
    confirmAction = null;
  });

  /* ---------- 初始化 ---------- */
  function renderAll() {
    renderDailyNote();
    renderIncense();
    renderTempleOptions();
    renderTodaySummary();
    renderWall();
    renderStats();
    renderMyWishes();
    renderInterests();
  }

  Core.CATEGORIES.forEach(function (category) {
    var option = document.createElement('option');
    option.textContent = category;
    $('#wallCategory').appendChild(option);
  });
  applyTheme();
  fillForm(state.draft);
  if (state.draft.content.trim()) $('#draftStatus').textContent = '已恢复上次未写完的草稿';
  renderTimer();
  renderAll();
  ensureBurnTicker();
  renderRoute(false);
})();
