/*
 * 愿安核心逻辑（纯函数 + 本地存储适配）
 * 同时供浏览器经典脚本与 Node 测试使用，避免 file:// 下 ES module 的跨域问题。
 */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'xinyuan-box:v1';
  var BACKUP_KEY = 'xinyuan-box:v1:corrupt-backup';
  var SCHEMA_VERSION = 1;
  var CATEGORIES = ['平安', '家人', '学业', '工作', '健康', '心境'];
  var MOODS = ['平静', '期待', '疲惫', '感恩', '迷茫', '喜悦'];
  var VISIBILITIES = ['private', 'public'];
  var MAX_WISH_LENGTH = 200;

  // 演示心愿与用户数据物理分离，界面上始终标注“演示”。
  var DEMO_WISHES = [
    { id: 'demo-1', content: '愿家人身体安稳，日常有清茶与好眠。', category: '家人', mood: '感恩', visibility: 'public', demo: true, createdAt: '2026-12-20T08:00:00.000Z', updatedAt: '2026-12-20T08:00:00.000Z' },
    { id: 'demo-2', content: '把手头的事一件件做完，不慌，也不躲。', category: '工作', mood: '平静', visibility: 'public', demo: true, createdAt: '2026-12-21T08:00:00.000Z', updatedAt: '2026-12-21T08:00:00.000Z' },
    { id: 'demo-3', content: '愿心里那团雾慢慢散开，看清下一步。', category: '心境', mood: '迷茫', visibility: 'public', demo: true, createdAt: '2026-12-22T08:00:00.000Z', updatedAt: '2026-12-22T08:00:00.000Z' },
    { id: 'demo-4', content: '愿出门在外的人，都能平安回家。', category: '平安', mood: '期待', visibility: 'public', demo: true, createdAt: '2026-12-23T08:00:00.000Z', updatedAt: '2026-12-23T08:00:00.000Z' }
  ];

  function nowIso(now) {
    return (now instanceof Date ? now : new Date()).toISOString();
  }

  function createId(prefix, random) {
    var rand = typeof random === 'function' ? random() : Math.random();
    return (prefix || 'id') + '-' + Date.now().toString(36) + '-' + Math.floor(rand * 1e9).toString(36);
  }

  function emptyDraft() {
    return { content: '', category: '心境', mood: '平静', visibility: 'private', updatedAt: null };
  }

  function defaultState() {
    return {
      version: SCHEMA_VERSION,
      wishes: [],
      rituals: [],
      blessings: {},
      draft: emptyDraft(),
      settings: { theme: 'system', hideDemo: false },
      interests: { wishbook: false, membership: false }
    };
  }

  function isPlainObject(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }

  function cleanText(value, maxLength) {
    return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
  }

  function validDateString(value) {
    return typeof value === 'string' && !Number.isNaN(Date.parse(value));
  }

  function normalizeWish(raw) {
    if (!isPlainObject(raw)) return null;
    var content = cleanText(raw.content, MAX_WISH_LENGTH);
    if (!content || typeof raw.id !== 'string' || !raw.id) return null;
    return {
      id: raw.id.slice(0, 80),
      content: content,
      category: CATEGORIES.indexOf(raw.category) >= 0 ? raw.category : '心境',
      mood: MOODS.indexOf(raw.mood) >= 0 ? raw.mood : '平静',
      visibility: VISIBILITIES.indexOf(raw.visibility) >= 0 ? raw.visibility : 'private',
      demo: false,
      createdAt: validDateString(raw.createdAt) ? raw.createdAt : nowIso(),
      updatedAt: validDateString(raw.updatedAt) ? raw.updatedAt : nowIso()
    };
  }

  function normalizeRitual(raw) {
    if (!isPlainObject(raw) || typeof raw.id !== 'string' || !raw.id) return null;
    if (raw.type !== 'incense' && raw.type !== 'meditation') return null;
    var minutes = Number(raw.minutes);
    if (!Number.isFinite(minutes) || minutes < 0 || minutes > 600) return null;
    return {
      id: raw.id.slice(0, 80),
      type: raw.type,
      minutes: Math.round(minutes * 10) / 10,
      completedAt: validDateString(raw.completedAt) ? raw.completedAt : nowIso()
    };
  }

  function normalizeState(raw) {
    var state = defaultState();
    if (!isPlainObject(raw)) return state;

    if (Array.isArray(raw.wishes)) {
      var seen = {};
      raw.wishes.forEach(function (item) {
        var wish = normalizeWish(item);
        if (wish && !seen[wish.id]) { seen[wish.id] = true; state.wishes.push(wish); }
      });
    }
    if (Array.isArray(raw.rituals)) {
      var ritualSeen = {};
      raw.rituals.forEach(function (item) {
        var ritual = normalizeRitual(item);
        if (ritual && !ritualSeen[ritual.id]) { ritualSeen[ritual.id] = true; state.rituals.push(ritual); }
      });
    }
    if (isPlainObject(raw.blessings)) {
      Object.keys(raw.blessings).forEach(function (key) {
        if (raw.blessings[key] === true && key.length <= 80) state.blessings[key] = true;
      });
    }
    if (isPlainObject(raw.draft)) {
      state.draft = {
        content: typeof raw.draft.content === 'string' ? raw.draft.content.slice(0, MAX_WISH_LENGTH) : '',
        category: CATEGORIES.indexOf(raw.draft.category) >= 0 ? raw.draft.category : '心境',
        mood: MOODS.indexOf(raw.draft.mood) >= 0 ? raw.draft.mood : '平静',
        visibility: VISIBILITIES.indexOf(raw.draft.visibility) >= 0 ? raw.draft.visibility : 'private',
        updatedAt: validDateString(raw.draft.updatedAt) ? raw.draft.updatedAt : null
      };
    }
    if (isPlainObject(raw.settings)) {
      state.settings.theme = ['system', 'light', 'dark'].indexOf(raw.settings.theme) >= 0 ? raw.settings.theme : 'system';
      state.settings.hideDemo = raw.settings.hideDemo === true;
    }
    if (isPlainObject(raw.interests)) {
      state.interests.wishbook = raw.interests.wishbook === true;
      state.interests.membership = raw.interests.membership === true;
    }
    return state;
  }

  function containsCredentialKey(value, depth) {
    if (!value || typeof value !== 'object' || depth > 6) return false;
    return Object.keys(value).some(function (key) {
      if (/^(password|passwd|token|accessToken|refreshToken|secret|credential|credentials)$/i.test(key)) return true;
      return containsCredentialKey(value[key], depth + 1);
    });
  }

  function validateImport(raw) {
    if (!isPlainObject(raw)) return { ok: false, error: '导入文件不是有效的数据对象。' };
    if ((raw.app !== 'yuanan' && raw.app !== 'xinyuan-box') || raw.version !== SCHEMA_VERSION || !isPlainObject(raw.data)) {
      return { ok: false, error: '这不是愿安导出的文件，或版本不受支持。' };
    }
    if (containsCredentialKey(raw, 0)) {
      return { ok: false, error: '导入文件中含有不应出现的凭证字段，已拒绝导入。' };
    }
    if (!Array.isArray(raw.data.wishes) || !Array.isArray(raw.data.rituals)) {
      return { ok: false, error: '导入文件缺少心愿或仪式记录。' };
    }
    var normalized = normalizeState(raw.data);
    if (normalized.wishes.length !== raw.data.wishes.length || normalized.rituals.length !== raw.data.rituals.length) {
      return { ok: false, error: '导入文件中有损坏或重复的记录，已拒绝导入。' };
    }
    return { ok: true, state: normalized };
  }

  function buildExport(state, now) {
    var clean = normalizeState(state);
    return {
      app: 'yuanan',
      version: SCHEMA_VERSION,
      exportedAt: nowIso(now),
      data: clean
    };
  }

  function validateWishInput(input) {
    var content = cleanText(input && input.content, MAX_WISH_LENGTH + 1);
    if (!content) return { ok: false, error: '先写下一句心愿吧。' };
    if (content.length > MAX_WISH_LENGTH) return { ok: false, error: '心愿最多 ' + MAX_WISH_LENGTH + ' 个字。' };
    if (CATEGORIES.indexOf(input.category) < 0) return { ok: false, error: '请选择一个分类。' };
    if (MOODS.indexOf(input.mood) < 0) return { ok: false, error: '请选择此刻的心情。' };
    if (VISIBILITIES.indexOf(input.visibility) < 0) return { ok: false, error: '请选择可见范围。' };
    return { ok: true, value: { content: content, category: input.category, mood: input.mood, visibility: input.visibility } };
  }

  function upsertWish(state, input, editingId, now) {
    var checked = validateWishInput(input);
    if (!checked.ok) return checked;
    var stamp = nowIso(now);
    var existing = editingId ? state.wishes.find(function (w) { return w.id === editingId; }) : null;
    if (existing) {
      Object.assign(existing, checked.value, { updatedAt: stamp });
      return { ok: true, wish: existing, created: false };
    }
    var wish = Object.assign({ id: createId('wish'), demo: false, createdAt: stamp, updatedAt: stamp }, checked.value);
    state.wishes.unshift(wish);
    return { ok: true, wish: wish, created: true };
  }

  function toggleBlessing(state, wishId) {
    if (!wishId) return false;
    if (state.blessings[wishId]) delete state.blessings[wishId];
    else state.blessings[wishId] = true;
    return Boolean(state.blessings[wishId]);
  }

  function localDateKey(iso) {
    var d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function computeStats(state) {
    var meditation = state.rituals.filter(function (r) { return r.type === 'meditation'; });
    var days = {};
    state.rituals.forEach(function (r) {
      var key = localDateKey(r.completedAt);
      if (key) days[key] = true;
    });
    return {
      wishCount: state.wishes.length,
      publicWishCount: state.wishes.filter(function (w) { return w.visibility === 'public'; }).length,
      meditationMinutes: Math.round(meditation.reduce(function (sum, r) { return sum + r.minutes; }, 0) * 10) / 10,
      meditationCount: meditation.length,
      ritualDays: Object.keys(days).length
    };
  }

  function filterWallWishes(state, options) {
    var opts = options || {};
    var query = cleanText(opts.query || '', 60).toLowerCase();
    var category = opts.category || '全部';
    var own = state.wishes.filter(function (w) { return w.visibility === 'public'; });
    var all = own.concat(opts.hideDemo ? [] : DEMO_WISHES);
    return all.filter(function (w) {
      if (category !== '全部' && w.category !== category) return false;
      if (query && (w.content + ' ' + w.category + ' ' + w.mood).toLowerCase().indexOf(query) < 0) return false;
      return true;
    });
  }

  function createStore(storage) {
    return {
      load: function () {
        try {
          var raw = storage.getItem(STORAGE_KEY);
          if (!raw) return defaultState();
          return normalizeState(JSON.parse(raw));
        } catch (error) {
          try {
            var broken = storage.getItem(STORAGE_KEY);
            if (broken) storage.setItem(BACKUP_KEY, broken);
          } catch (ignore) { /* 本地存储不可用时以空状态运行 */ }
          return defaultState();
        }
      },
      save: function (state) {
        try {
          storage.setItem(STORAGE_KEY, JSON.stringify(normalizeState(state)));
          return true;
        } catch (error) {
          return false;
        }
      },
      clear: function () {
        try { storage.removeItem(STORAGE_KEY); return true; } catch (error) { return false; }
      }
    };
  }

  var api = {
    STORAGE_KEY: STORAGE_KEY,
    BACKUP_KEY: BACKUP_KEY,
    SCHEMA_VERSION: SCHEMA_VERSION,
    CATEGORIES: CATEGORIES,
    MOODS: MOODS,
    MAX_WISH_LENGTH: MAX_WISH_LENGTH,
    DEMO_WISHES: DEMO_WISHES,
    createId: createId,
    emptyDraft: emptyDraft,
    defaultState: defaultState,
    normalizeState: normalizeState,
    validateImport: validateImport,
    buildExport: buildExport,
    validateWishInput: validateWishInput,
    upsertWish: upsertWish,
    toggleBlessing: toggleBlessing,
    computeStats: computeStats,
    filterWallWishes: filterWallWishes,
    createStore: createStore
  };

  global.XinyuanCore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
