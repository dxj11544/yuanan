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

  // 每日寄语：原创短句，按日期轮换；只安放情绪，不承诺任何效果。
  var DAILY_NOTES = [
    '把今天过慢一点，也是一种抵达。',
    '不必想清楚全部，先把眼前这一件做好。',
    '心里有风的时候，就坐下来听一会儿。',
    '愿望写下来，心就有了安放的地方。',
    '慢，不是落后；是给自己留一条回来的路。',
    '一呼一吸之间，日子已经在往前走了。',
    '有些答案，要等心静下来才肯露面。',
    '把肩膀放下，今天已经够努力了。',
    '清茶一盏，闲事暂放。',
    '愿你惦记的人，今晚都有好眠。',
    '山不催人，人也不必催自己。',
    '把烦恼写小一点，把呼吸放长一点。',
    '此刻安静，就是此刻的收获。',
    '不必事事有回音，先让自己听见自己。',
    '风会过去，坐着的人还在。',
    '愿望不必宏大，真实就好。',
    '留一刻空白给自己，不算浪费。',
    '心若安放，哪里都是归处。',
    '把今天的疲惫，轻轻放在门外。',
    '一炷香的时间，足够与自己和解。',
    '愿日子寻常，愿心里有光。',
    '不追赶，不躲藏，就在这里坐一会儿。',
    '把想说的话，写给明天的自己。',
    '安静不是没有声音，是心里不再吵闹。',
    '愿每一次出发，都有平安相随。',
    '把手头的事做完，把心头的结放下。',
    '云来云去，天空始终在那里。',
    '给自己一分钟，什么都不证明。',
    '愿你所愿，慢慢有回响。',
    '今晚早点休息，明天再慢慢来。'
  ];

  var INCENSE_TYPES = [
    { id: 'qing', name: '清香', minutes: 15, desc: '清淡，约燃 15 分钟' },
    { id: 'tan', name: '檀香', minutes: 30, desc: '温厚，约燃 30 分钟' },
    { id: 'chen', name: '沉香', minutes: 60, desc: '沉静，约燃 60 分钟' }
  ];

  // 心之所向：真实寺院仅作灵感记录，与各寺院无合作关系，不排名、不暗示效果。
  var TEMPLES = [
    { id: 'lingyin', name: '灵隐寺', place: '浙江 · 杭州', brief: '西湖西侧山林中的古寺，溪声与钟声相伴。' },
    { id: 'baima', name: '白马寺', place: '河南 · 洛阳', brief: '相传为中国最早的佛寺之一，院落古朴。' },
    { id: 'shaolin', name: '少林寺', place: '河南 · 登封', brief: '嵩山脚下，禅意与功夫在此相遇。' },
    { id: 'hanshan', name: '寒山寺', place: '江苏 · 苏州', brief: '枫桥边上，夜半钟声传了许多年。' },
    { id: 'qixia', name: '栖霞寺', place: '江苏 · 南京', brief: '栖霞山中，秋日枫叶与千佛岩相映。' },
    { id: 'daming', name: '大明寺', place: '江苏 · 扬州', brief: '蜀冈高处，可望江淮平野。' },
    { id: 'jinshan', name: '金山寺', place: '江苏 · 镇江', brief: '依山临江，殿宇层层而上。' },
    { id: 'nanputuo', name: '南普陀寺', place: '福建 · 厦门', brief: '五老峰下，面朝大海，香火安静。' },
    { id: 'guiyuan', name: '归元寺', place: '湖北 · 武汉', brief: '汉阳城内，五百罗汉各有神态。' },
    { id: 'baoguang', name: '宝光寺', place: '四川 · 成都', brief: '新都古寺，舍利塔与银杏相伴。' },
    { id: 'wenshu', name: '文殊院', place: '四川 · 成都', brief: '闹市一隅，庭院里有难得的清静。' },
    { id: 'daciensi', name: '大慈恩寺', place: '陕西 · 西安', brief: '大雁塔下，玄奘译经的故事流传至今。' },
    { id: 'famen', name: '法门寺', place: '陕西 · 宝鸡', brief: '关中平原上的古刹，地宫闻名。' },
    { id: 'taer', name: '塔尔寺', place: '青海 · 西宁', brief: '湟水河畔，酥油花细腻动人。' },
    { id: 'labrang', name: '拉卜楞寺', place: '甘肃 · 甘南', brief: '大夏河边，转经廊长长延伸。' },
    { id: 'xuankong', name: '悬空寺', place: '山西 · 大同', brief: '恒山峭壁之上，楼阁半悬半嵌。' },
    { id: 'xiantong', name: '显通寺', place: '山西 · 五台山', brief: '台怀镇中，铜殿在山色里静立。' },
    { id: 'puji', name: '普济寺', place: '浙江 · 普陀山', brief: '海岛南端，潮声隐隐入殿。' },
    { id: 'baoguo', name: '报国寺', place: '四川 · 峨眉山', brief: '峨眉山脚，是登山路的起点。' },
    { id: 'huacheng', name: '化城寺', place: '安徽 · 九华山', brief: '九华街上，古松掩着山门。' },
    { id: 'nanhua', name: '南华寺', place: '广东 · 韶关', brief: '曹溪之畔，禅宗祖庭之一。' },
    { id: 'guangxiao', name: '光孝寺', place: '广东 · 广州', brief: '老城深处，菩提树影婆娑。' },
    { id: 'qingyun', name: '庆云寺', place: '广东 · 肇庆', brief: '鼎湖山中，林深雾重，泉声不断。' },
    { id: 'tanzhe', name: '潭柘寺', place: '北京 · 门头沟', brief: '西山深处，古银杏参天。' },
    { id: 'jietai', name: '戒台寺', place: '北京 · 门头沟', brief: '马鞍山上，松风绕着戒坛。' },
    { id: 'yonghe', name: '雍和宫', place: '北京 · 东城', brief: '城中院落，建筑精美，香火不断。' },
    { id: 'yufo', name: '玉佛寺', place: '上海 · 普陀', brief: '闹市之中，一方安静的院落。' },
    { id: 'jingan', name: '静安寺', place: '上海 · 静安', brief: '高楼环绕之间，殿宇金碧辉煌。' },
    { id: 'dafo', name: '大佛寺', place: '浙江 · 新昌', brief: '石城山中，江南大佛静坐千年。' }
  ];

  function emptyDraft() {
    return { content: '', category: '心境', mood: '平静', visibility: 'private', targetDate: '', updatedAt: null };
  }

  function defaultState() {
    return {
      version: SCHEMA_VERSION,
      wishes: [],
      rituals: [],
      blessings: {},
      draft: emptyDraft(),
      settings: { theme: 'system', hideDemo: false },
      interests: { wishbook: false, membership: false },
      incense: null,
      templeId: null
    };
  }

  function dailyNote(date) {
    var d = date instanceof Date ? date : new Date();
    var dayNumber = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
    var index = ((dayNumber % DAILY_NOTES.length) + DAILY_NOTES.length) % DAILY_NOTES.length;
    return DAILY_NOTES[index];
  }

  function findIncenseType(id) {
    return INCENSE_TYPES.find(function (t) { return t.id === id; }) || null;
  }

  function findTemple(id) {
    return TEMPLES.find(function (t) { return t.id === id; }) || null;
  }

  function searchTemples(query) {
    var q = cleanText(query || '', 40);
    if (!q) return TEMPLES.slice();
    return TEMPLES.filter(function (t) {
      return (t.name + ' ' + t.place + ' ' + t.brief).indexOf(q) >= 0;
    });
  }

  // 燃烧进度按真实时间戳推算，刷新页面后仍可恢复。
  function burnProgress(incense, nowMs) {
    if (!incense) return null;
    var type = findIncenseType(incense.typeId);
    if (!type) return null;
    var totalMs = type.minutes * 60 * 1000;
    var litMs = Date.parse(incense.litAt);
    if (Number.isNaN(litMs)) return null;
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    var elapsedMs = Math.min(Math.max(now - litMs, 0), totalMs);
    return {
      type: type,
      stage: incense.stage,
      totalMs: totalMs,
      elapsedMs: elapsedMs,
      remainingMs: totalMs - elapsedMs,
      percent: Math.round((elapsedMs / totalMs) * 1000) / 10,
      done: elapsedMs >= totalMs
    };
  }

  function validTargetDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    var parts = value.split('-').map(Number);
    var d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    return d.getUTCFullYear() === parts[0] && d.getUTCMonth() === parts[1] - 1 && d.getUTCDate() === parts[2];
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
      targetDate: validTargetDate(raw.targetDate) ? raw.targetDate : null,
      achievedAt: validDateString(raw.achievedAt) ? raw.achievedAt : null,
      demo: false,
      createdAt: validDateString(raw.createdAt) ? raw.createdAt : nowIso(),
      updatedAt: validDateString(raw.updatedAt) ? raw.updatedAt : nowIso()
    };
  }

  function normalizeIncense(raw) {
    if (!isPlainObject(raw) || !findIncenseType(raw.typeId)) return null;
    if (!validDateString(raw.litAt)) return null;
    var stage = ['lit', 'honored', 'placed'].indexOf(raw.stage) >= 0 ? raw.stage : 'lit';
    return { typeId: raw.typeId, litAt: raw.litAt, stage: stage };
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
        targetDate: validTargetDate(raw.draft.targetDate) ? raw.draft.targetDate : '',
        updatedAt: validDateString(raw.draft.updatedAt) ? raw.draft.updatedAt : null
      };
    }
    state.incense = normalizeIncense(raw.incense);
    state.templeId = findTemple(raw.templeId) ? raw.templeId : null;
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
    var targetDate = input.targetDate ? String(input.targetDate) : '';
    if (targetDate && !validTargetDate(targetDate)) return { ok: false, error: '期望日期不太对，请重新选择或留空。' };
    return { ok: true, value: { content: content, category: input.category, mood: input.mood, visibility: input.visibility, targetDate: targetDate || null } };
  }

  function toggleWishAchieved(state, wishId, now) {
    var wish = state.wishes.find(function (w) { return w.id === wishId; });
    if (!wish) return null;
    wish.achievedAt = wish.achievedAt ? null : nowIso(now);
    wish.updatedAt = nowIso(now);
    return wish;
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
    var wish = Object.assign({ id: createId('wish'), demo: false, achievedAt: null, createdAt: stamp, updatedAt: stamp }, checked.value);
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
      achievedCount: state.wishes.filter(function (w) { return Boolean(w.achievedAt); }).length,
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
    DAILY_NOTES: DAILY_NOTES,
    INCENSE_TYPES: INCENSE_TYPES,
    TEMPLES: TEMPLES,
    dailyNote: dailyNote,
    findIncenseType: findIncenseType,
    findTemple: findTemple,
    searchTemples: searchTemples,
    burnProgress: burnProgress,
    validTargetDate: validTargetDate,
    toggleWishAchieved: toggleWishAchieved,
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
