import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  GUILD_ANY_LEVEL,
  GUILD_EXCHANGE,
  GUILD_ORDER_LEVELS,
  GUILD_REWARDS,
  GUILD_RULES,
  GUILD_RUNE_TASKS,
  GUILD_TASK_SLOTS,
  ancientPrice,
  exchangePoints,
  guildOrderNeedRange,
  guildOrderRows,
  guildSlotsForLevel,
  refreshSeconds,
  regularPoolAt,
  regularPrice,
  talentKeys,
  vendorAddress,
  vendorPageFacts,
  vendorPaths,
  type GuildOrdersFile,
  type VendorsFile,
  type VendorsLocale,
} from './vendors.ts';

/** Vendor pricing and stock helpers, against the emitted `wiki/vendors.json`. */

const ROOT = path.resolve(fileURLToPath(import.meta.url), '../../..');
const vendors = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/wiki/vendors.json'), 'utf8')) as VendorsFile;

test('regular prices are floored multiples of cost', () => {
  assert.deepEqual(regularPrice(15), { min: 22, max: 52 });
  assert.deepEqual(regularPrice(3000, true), { min: 4500, max: 10500, precious: 15750 });
});

test('ancient prices are a fifth of the gold price', () => {
  assert.deepEqual(ancientPrice(8000), { coinMin: 2400, coinMax: 5600, sellGold: 4000 });
});

test('exchange points: formula, cap and manual override', () => {
  assert.equal(exchangePoints('item_M403', 3000, 5), 42);
  assert.equal(exchangePoints('item_X', 10_000_000, 6), 800);
  assert.equal(exchangePoints('item_M318', 600, 4), 500);
});

test('refresh shortens with shop_time, capped', () => {
  const r = vendors.regular.refresh;
  assert.equal(refreshSeconds(r, 0), r.baseSec);
  assert.equal(refreshSeconds(r, 999), Math.floor((r.baseSec * (100 - r.maxReductionPct)) / 100));
});

test('the shop pool grows with level and holds every precious item', () => {
  const l1 = regularPoolAt(vendors.regular, 1);
  const l10 = regularPoolAt(vendors.regular, 10);
  assert.ok(l1.length > 0 && l10.length > l1.length);
  const all = new Set(l10);
  for (const id of vendors.regular.precious) assert.ok(all.has(id), id);
});

test('each vendor names its talent keys', () => {
  assert.ok(talentKeys(vendors.regular.talents).includes('shop_level'));
  assert.ok(talentKeys(vendors.ancient.talents).includes('ancient_shop_count'));
  assert.deepEqual(talentKeys(vendors.guild.talents), ['merchant_daily_task_reward_bonus']);
});

test('exchange offers carry positive stock', () => {
  for (const [, stock] of vendors.guild.exchange.offers) assert.ok(stock > 0);
});

test('guild order slots: eight, the first three open, four to eight bought with crystals', () => {
  assert.equal(GUILD_TASK_SLOTS.length, 8);
  assert.deepEqual(
    GUILD_TASK_SLOTS.map((slot) => slot.difficulty),
    [1, 2, 2, 3, 3, 4, 4, 4],
  );
  for (const slot of GUILD_TASK_SLOTS.slice(0, 3)) assert.equal(slot.unlock, undefined, `slot ${slot.slot}`);
  assert.deepEqual(
    GUILD_TASK_SLOTS.slice(3).map((slot) => slot.unlock?.itemId),
    ['item_M203', 'item_M300', 'item_M401', 'item_M501', 'item_M517'],
  );
  for (const slot of GUILD_TASK_SLOTS.slice(3)) assert.equal(slot.unlock?.count, 10);
  assert.deepEqual(guildSlotsForLevel(1), [1]);
  assert.deepEqual(guildSlotsForLevel(2), [2, 3]);
  assert.deepEqual(guildSlotsForLevel(3), [4, 5]);
  assert.deepEqual(guildSlotsForLevel(4), [6, 7, 8]);
  assert.equal(guildSlotsForLevel(5).length, 0);
});

test('guild order need follows the slot roll, not a fixed per-item number', () => {
  // Soul of Pride costs 25 000; a Master slot rolls 1-5 and its target value
  // is far below the marked-up cost, so every roll survives: 1-5, not 1-1.
  assert.deepEqual(guildOrderNeedRange(4, 25_000), { min: 1, max: 5 });
  assert.ok((guildOrderNeedRange(4, 25_000)?.max ?? 0) >= 4);
  // A cheap Common material is pushed up by the target value, then capped at 10.
  assert.deepEqual(guildOrderNeedRange(1, 10), { min: 4, max: 10 });
  // Precious materials are halved after the target check.
  assert.deepEqual(guildOrderNeedRange(4, 25_000, true), { min: 1, max: 3 });
  assert.equal(guildOrderNeedRange(5, 100), undefined);
  assert.equal(guildOrderNeedRange(4, 0), undefined);
});

test('guild order levels and rewards match their slots', () => {
  assert.equal(GUILD_ORDER_LEVELS.length, 4);
  assert.deepEqual(
    GUILD_ORDER_LEVELS.map((level) => [level.level, level.valueMin, level.valueMax]),
    [
      [1, 50, 300],
      [2, 380, 520],
      [3, 1200, 6200],
      [4, 4500, 15000],
    ],
  );
  assert.deepEqual(
    GUILD_REWARDS.map((reward) => [reward.level, reward.pointsMin, reward.pointsMax, reward.chest]),
    [
      [1, 3, 4, 'item_P300'],
      [2, 4, 6, 'item_P301'],
      [3, 6, 10, 'item_P302'],
      [4, 48, 90, 'item_P303'],
    ],
  );
  // Every level's slots lie inside its published value range.
  for (const level of GUILD_ORDER_LEVELS) {
    const slots = GUILD_TASK_SLOTS.filter((slot) => slot.difficulty === level.level);
    assert.ok(slots.length > 0, `level ${level.level}`);
    for (const slot of slots) {
      assert.ok(slot.valueMin >= level.valueMin && slot.valueMax <= level.valueMax, `slot ${slot.slot}`);
      assert.ok(slot.levelMax === GUILD_ANY_LEVEL || slot.levelMax >= slot.levelMin, `slot ${slot.slot}`);
    }
  }
});

test('guild rune orders include the PA/Lina/Dragon Knight bags', () => {
  assert.deepEqual(
    GUILD_RUNE_TASKS.map((task) => [task.difficulty, task.needMin, task.needMax, task.rewards.length]),
    [
      [2, 15, 20, 6],
      [3, 45, 60, 6],
    ],
  );
  assert.ok(GUILD_RUNE_TASKS[0]!.rewards.includes('item_P329'));
  assert.ok(GUILD_RUNE_TASKS[0]!.rewards.includes('item_P331'));
  assert.ok(GUILD_RUNE_TASKS[1]!.rewards.includes('item_P329_2'));
  assert.ok(GUILD_RUNE_TASKS[1]!.rewards.includes('item_P331_2'));
  for (const task of GUILD_RUNE_TASKS) assert.equal(task.chancePct, 20);
});

test('guild server rules and exchange limits match the server data', () => {
  assert.equal(GUILD_RULES.refreshItem, 'item_M408');
  assert.equal(GUILD_RULES.refreshCost, 6);
  assert.equal(GUILD_RULES.refreshDailyLimit, 6);
  assert.equal(GUILD_RULES.taskResetCost, 2);
  assert.equal(GUILD_RULES.initialSlots, 3);
  assert.equal(GUILD_RULES.maxSlots, 8);
  assert.equal(GUILD_RULES.dailyCompletionLimit, 6);
  assert.equal(GUILD_RULES.dailyTaskTargetCount, 6);
  assert.equal(GUILD_RULES.dailyTaskRewardPoints, 50);
  assert.equal(GUILD_RULES.preciousPointMultiplier, 2);
  assert.equal(GUILD_RULES.needCap, 10);
  assert.equal(GUILD_EXCHANGE.divisor, 150);
  assert.equal(GUILD_EXCHANGE.qualityFloor, 3);
  assert.equal(GUILD_EXCHANGE.dailyBase, 10);
  assert.equal(GUILD_EXCHANGE.dailyMax, 25);
  assert.equal(GUILD_EXCHANGE.perSlot, 5);
  assert.equal(GUILD_EXCHANGE.refreshDailyLimit, 3);
  assert.equal(GUILD_EXCHANGE.baseCost, 20);
  assert.equal(GUILD_EXCHANGE.priceCap, 800);
});

const orders = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/guild-orders.json'), 'utf8')) as GuildOrdersFile;

test('guild order rows: the partner snapshot, one row per level', () => {
  assert.equal(orders.version, 'v1.507');
  const all = guildOrderRows(orders);
  assert.equal(all.length, 217);
  assert.deepEqual([...new Set(all.map((r) => r.level))], [1, 2, 3, 4]);
  for (const r of all) assert.ok(r.needMin >= 1 && r.needMax >= r.needMin, r.id);
  assert.ok(guildOrderRows(orders, 4).every((r) => r.level === 4));
});

test('vendor addresses: bare is regular, bare guild is its orders, the rest names nothing', () => {
  assert.deepEqual(vendorAddress([]), { vendor: 'regular' });
  assert.deepEqual(vendorAddress(['ancient']), { vendor: 'ancient' });
  assert.deepEqual(vendorAddress(['guild']), { vendor: 'guild', guild: 'tasks' });
  assert.deepEqual(vendorAddress(['guild', 'exchange']), { vendor: 'guild', guild: 'exchange' });
  assert.equal(vendorAddress(['guild', 'shop']), undefined);
  assert.equal(vendorAddress(['regular', 'x']), undefined);
  assert.equal(vendorAddress(['nobody']), undefined);
  for (const p of vendorPaths()) assert.ok(vendorAddress(p), p.join('/'));
});

test('vendor page facts name the currency, the restock and the stock in every language', () => {
  for (const lang of ['en', 'ru', 'zh'] as const) {
    const locale = JSON.parse(fs.readFileSync(path.join(ROOT, `public/data/wiki/locale.${lang}.vendors.json`), 'utf8')) as VendorsLocale;
    for (const p of vendorPaths()) {
      const f = vendorPageFacts(vendors, locale, vendorAddress(p)!, lang);
      assert.ok(f.name.length > 0 && f.facts.length > 0 && f.description.length > 0, `${lang} ${p.join('/')}`);
      assert.ok(!f.facts.includes('{'), f.facts);
    }
  }
  const en = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/wiki/locale.en.vendors.json'), 'utf8')) as VendorsLocale;
  assert.match(vendorPageFacts(vendors, en, { vendor: 'regular' }, 'en').facts, /^Gold · restocks every 30 min · /);
});
