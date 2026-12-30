'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Core = require('../js/core.js');

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
    map
  };
}

test('心愿校验拒绝空内容与超长内容', () => {
  assert.equal(Core.validateWishInput({ content: ' ', category: '平安', mood: '平静', visibility: 'private' }).ok, false);
  assert.equal(Core.validateWishInput({ content: '愿'.repeat(201), category: '平安', mood: '平静', visibility: 'private' }).ok, false);
  assert.equal(Core.validateWishInput({ content: '愿家人平安', category: '家人', mood: '感恩', visibility: 'public' }).ok, true);
});

test('新增与编辑心愿保留同一 id', () => {
  const state = Core.defaultState();
  const created = Core.upsertWish(state, { content: '愿心里安稳', category: '心境', mood: '平静', visibility: 'private' });
  assert.equal(created.ok, true);
  const edited = Core.upsertWish(state, { content: '愿心里更安稳', category: '心境', mood: '感恩', visibility: 'public' }, created.wish.id);
  assert.equal(edited.wish.id, created.wish.id);
  assert.equal(state.wishes.length, 1);
  assert.equal(state.wishes[0].visibility, 'public');
});

test('祝福同一心愿只计一次且可取消', () => {
  const state = Core.defaultState();
  assert.equal(Core.toggleBlessing(state, 'demo-1'), true);
  assert.deepEqual(Object.keys(state.blessings), ['demo-1']);
  assert.equal(Core.toggleBlessing(state, 'demo-1'), false);
  assert.deepEqual(state.blessings, {});
});

test('静坐与仪式统计按本地日期去重', () => {
  const state = Core.defaultState();
  state.rituals.push(
    { id: 'r1', type: 'meditation', minutes: 3, completedAt: '2026-12-30T08:00:00' },
    { id: 'r2', type: 'meditation', minutes: 5, completedAt: '2026-12-30T20:00:00' },
    { id: 'r3', type: 'incense', minutes: 0, completedAt: '2026-12-31T08:00:00' }
  );
  const stats = Core.computeStats(state);
  assert.equal(stats.meditationMinutes, 8);
  assert.equal(stats.meditationCount, 2);
  assert.equal(stats.ritualDays, 2);
});

test('心愿墙只展示公开心愿，并可隐藏演示内容', () => {
  const state = Core.defaultState();
  Core.upsertWish(state, { content: '公开愿望', category: '平安', mood: '期待', visibility: 'public' });
  Core.upsertWish(state, { content: '私密愿望', category: '平安', mood: '期待', visibility: 'private' });
  const withDemo = Core.filterWallWishes(state, {});
  assert.ok(withDemo.some((w) => w.content === '公开愿望'));
  assert.ok(!withDemo.some((w) => w.content === '私密愿望'));
  assert.ok(withDemo.some((w) => w.demo));
  const withoutDemo = Core.filterWallWishes(state, { hideDemo: true });
  assert.equal(withoutDemo.length, 1);
  assert.equal(Core.filterWallWishes(state, { query: '家人', hideDemo: false }).length, 1);
});

test('导出不含凭证，导入校验拒绝凭证与损坏记录', () => {
  const state = Core.defaultState();
  Core.upsertWish(state, { content: '愿家人平安', category: '家人', mood: '感恩', visibility: 'private' });
  const exported = Core.buildExport(state, new Date('2026-12-30T00:00:00Z'));
  assert.equal(JSON.stringify(exported).includes('token'), false);
  assert.equal(Core.validateImport(exported).ok, true);

  const withCredential = JSON.parse(JSON.stringify(exported));
  withCredential.data.token = 'should-not-be-here';
  assert.equal(Core.validateImport(withCredential).ok, false);

  const broken = JSON.parse(JSON.stringify(exported));
  broken.data.wishes.push({ id: 'broken', content: '' });
  assert.equal(Core.validateImport(broken).ok, false);
  assert.equal(Core.validateImport({ app: 'other' }).ok, false);
});

test('本地存储可往返，损坏数据会回退并备份', () => {
  const storage = memoryStorage();
  const store = Core.createStore(storage);
  const state = Core.defaultState();
  Core.upsertWish(state, { content: '愿日子从容', category: '心境', mood: '平静', visibility: 'private' });
  assert.equal(store.save(state), true);
  assert.equal(store.load().wishes[0].content, '愿日子从容');

  storage.setItem(Core.STORAGE_KEY, '{broken-json');
  assert.deepEqual(store.load().wishes, []);
  assert.equal(storage.map.get(Core.BACKUP_KEY), '{broken-json');
});

test('normalizeState 会清理非法分类、重复记录与设置', () => {
  const normalized = Core.normalizeState({
    wishes: [
      { id: 'a', content: '第一条', category: '不存在', mood: '不存在', visibility: '公开' },
      { id: 'a', content: '重复条', category: '平安', mood: '平静', visibility: 'public' }
    ],
    rituals: [{ id: 'bad', type: 'unknown', minutes: 3 }],
    settings: { theme: 'rainbow', hideDemo: 'yes' },
    interests: { wishbook: true, membership: 'yes' }
  });
  assert.equal(normalized.wishes.length, 1);
  assert.equal(normalized.wishes[0].category, '心境');
  assert.equal(normalized.wishes[0].visibility, 'private');
  assert.equal(normalized.rituals.length, 0);
  assert.equal(normalized.settings.theme, 'system');
  assert.equal(normalized.settings.hideDemo, false);
  assert.deepEqual(normalized.interests, { wishbook: true, membership: false });
});
