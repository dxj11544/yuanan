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

  /* ---------- 今日摘要 ---------- */
  function renderTodaySummary() {
    var stats = Core.computeStats(state);
    var parts = [];
    if (stats.wishCount) parts.push('盒子里已有 ' + stats.wishCount + ' 条心愿');
    if (stats.meditationCount) parts.push('累计静坐 ' + stats.meditationMinutes + ' 分钟');
    $('#todaySummary').textContent = parts.length ? parts.join(' · ') + '。今天也可以慢慢来。' : '第一次来也没关系，先坐一分钟。';
  }

  /* ---------- 上香 ---------- */
  var incenseLit = false;
  $('#incenseButton').addEventListener('click', function () {
    incenseLit = !incenseLit;
    var card = $('#incenseTitle').closest('.ritual-card');
    card.classList.toggle('is-lit', incenseLit);
    $('#incenseState').textContent = incenseLit ? '香烟袅袅' : '未点燃';
    this.textContent = incenseLit ? '让香慢慢燃着（点按熄灭）' : '点燃这炷香';
    if (incenseLit) {
      state.rituals.push({ id: Core.createId('ritual'), type: 'incense', minutes: 0, completedAt: new Date().toISOString() });
      save(); renderTodaySummary(); renderStats();
      toast('香已点燃。把心愿在心里轻轻放一放。');
    }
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
      visibility: visibility ? visibility.value : 'private'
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
    renderFormOptions(); updateWishCount();
  }

  $('#wishContent').addEventListener('input', function () {
    updateWishCount(); persistDraft();
    $('#wishError').hidden = true;
  });
  $$('input[name="visibility"]').forEach(function (radio) { radio.addEventListener('change', persistDraft); });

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
    article.className = 'wish-card';
    var actions = '';
    if (options.blessing) {
      actions += '<button class="button ' + (blessed ? 'primary' : 'secondary') + '" type="button" data-action="bless" aria-pressed="' + blessed + '">' + (blessed ? '已送祝福 · 点按取消' : '送上祝福') + '</button>';
    }
    if (options.manage) {
      actions += '<button class="button secondary" type="button" data-action="edit">编辑</button>' +
        '<button class="button danger" type="button" data-action="delete">删除</button>';
    }
    article.innerHTML =
      '<div class="wish-meta">' +
        (wish.demo ? '<span class="tag demo">演示</span>' : '') +
        '<span class="tag">' + escapeHtml(wish.category) + '</span>' +
        '<span class="tag">' + escapeHtml(wish.mood) + '</span>' +
        (options.manage ? '<span class="tag">' + (wish.visibility === 'public' ? '心愿墙可见' : '仅自己可见') + '</span>' : '') +
      '</div>' +
      '<p>' + escapeHtml(wish.content) + '</p>' +
      '<span class="wish-date">' + formatDate(wish.createdAt) + (wish.demo ? ' · 作品示例' : '') + '</span>' +
      (actions ? '<div class="wish-actions">' + actions + '</div>' : '');

    var blessButton = article.querySelector('[data-action="bless"]');
    if (blessButton) blessButton.addEventListener('click', function () {
      var nowBlessed = Core.toggleBlessing(state, wish.id);
      save(); renderWall();
      toast(nowBlessed ? '祝福已送出。' : '已取消这份祝福。');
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
  renderRoute(false);
})();
