import assert from 'node:assert/strict';
import test from 'node:test';
import {
  magicResistanceMultiplier,
  moveHuntAgility,
  simulateDps,
  type DpsBuild,
  type DpsEnemy,
  type DpsItemStats,
} from './dps.ts';
import {
  DPS_FAMILY_COUNT,
  DPS_ITEM_COUNT,
  MODELED_ITEM_COUNT,
  PANEL_FAMILY_COUNT,
  PANEL_ITEM_COUNT,
  mechanicFamilyOf,
} from './dps-mechanics.ts';

const enemy = (over: Partial<DpsEnemy> = {}): DpsEnemy => ({
  maxHp: 1_000_000_000,
  armor: 0,
  magicResistancePct: 0,
  healthRegen: 0,
  kind: 'normal',
  damageReductionPct: 0,
  damageResistancePct: 0,
  physicalDamageIncreasePct: 0,
  ...over,
});

const build = (over: Partial<DpsBuild> = {}): DpsBuild => ({
  attackDamage: 1000,
  allAttackDamagePct: 0,
  attackSpeed: 0,
  attackSpeedPct: 0,
  baseAttackTime: 1,
  critChancePct: 0,
  abilityCritChancePct: 0,
  physicalCritChancePct: 0,
  omniCritChancePct: 0,
  critDamagePct: 180,
  physicalDamageAddPct: 0,
  totalArmor: 0,
  outgoingMultiplier: 1,
  spellAmplifyPct: 0,
  normalAttackAmpPct: 0,
  armorPenetrationPct: 0,
  bleedOutgoingPct: 0,
  dotOutgoingPct: 0,
  extraDamagePct: { normal: 0, elite: 0, miniboss: 0, boss: 0 },
  seasonDamagePct: 0,
  totalAttributes: 0,
  totalStrength: 0,
  maxHealth: 0,
  totalAgility: 0,
  agilityPct: 0,
  totalIntelligence: 0,
  baseMoveSpeed: 0,
  primaryAttr: 'str',
  attackDamagePerAgi: 0,
  attackDamagePerStr: 0,
  energyShield: 0,
  maxMana: 0,
  anyLifestealPct: 0,
  lifestealAmpPct: 0,
  attackHealPct: 0,
  spellHealPct: 0,
  noCrit: false,
  agilityAttackSpeedCap: 240,
  agilityAttackSpeedDecay: 500,
  magicalDamageAddPct: 0,
  magicalCritChancePct: 0,
  poisonOutgoingPct: 0,
  poisonFasterPct: 0,
  cooldownReductionPct: 0,
  items: [],
  ...over,
});

const item = (id: string, stats: Record<string, number>, cooldown?: number): DpsItemStats => ({
  id,
  stats,
  ...(cooldown !== undefined ? { cooldown } : {}),
});
const source = (r: ReturnType<typeof simulateDps>, id: string): number => r.sources.find((s) => s.id === id)?.damage ?? 0;
const near = (a: number, b: number, eps = 1e-6): void => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);

test('auto-attacks use the armor curve and armor penetration', () => {
  const noArmor = simulateDps(build(), enemy(), { duration: 10, mode: 'dummy' });
  near(noArmor.damage, 10_000);
  near(noArmor.dps, 1000);

  // 188 armor passes 1 − 188 / (26.66 + 188) = 12.42 %.
  const armored = simulateDps(build(), enemy({ armor: 188 }), { duration: 10, mode: 'dummy' });
  near(armored.damage, 10_000 * (1 - 188 / (26.66 + 188)), 1e-3);

  // Half the armor is pierced: 94 armor, 22.1 % passes.
  const pierced = simulateDps(build({ armorPenetrationPct: 50 }), enemy({ armor: 188 }), { duration: 10, mode: 'dummy' });
  near(pierced.damage, 10_000 * (1 - 94 / (26.66 + 94)), 1e-3);
});

test('attack speed is capped at 800 and becomes attacks per second through BAT', () => {
  const r = simulateDps(build({ attackSpeed: 1000, baseAttackTime: 1 }), enemy(), { duration: 10, mode: 'dummy' });
  near(r.attacksPerSecond, 9);
  assert.equal(r.attacks, 90);
});

test('crit chance combines the base 5 % with the physical chance and omni', () => {
  const r = simulateDps(
    build({ critChancePct: 5, physicalCritChancePct: 50, critDamagePct: 200 }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  // 100 × (1 − 0.95 × 0.5) = 52.5 %, and a 2.0× crit adds 52.5 %.
  near(r.critChancePct, 52.5);
  near(r.damage, 10_000 * 1.525);
});

test('bleed is a 70 % pool paid over ten ticks', () => {
  const r = simulateDps(
    build({
      items: [item('item_0467', { ability_value_min_trigger_chance_pct: 100, ability_value_max_trigger_chance_pct: 100 })],
    }),
    enemy(),
    { duration: 1.6, mode: 'dummy' },
  );
  // One attack at 1 s, one tick at 1.5 s; the pool was 700, so the tick is 70.
  near(source(r, 'auto'), 1000);
  near(source(r, 'bleed'), 70);
});

test('0504 turns its share of a bleed tick into a physical hit', () => {
  const r = simulateDps(
    build({
      items: [
        item('item_0467', { ability_value_min_trigger_chance_pct: 100, ability_value_max_trigger_chance_pct: 100 }),
        item('item_0504', { ability_value_bleed_to_physical_pct: 50 }),
      ],
    }),
    enemy(),
    { duration: 1.6, mode: 'dummy' },
  );
  near(source(r, 'bleed'), 70);
  near(source(r, 'bloodEcho'), 35);
});

test('0665 strikes scale from the boss maximum health and do not start a bleed', () => {
  const r = simulateDps(
    build({
      attackDamage: 0,
      items: [
        item('item_0665', {
          ability_boss_damage_pct: 50,
          ability_value_light_max_health_pct: 1,
          ability_value_heavy_max_health_pct: 10,
          ability_heavy_chance_pct: 50,
        }),
        item('item_0467', { ability_value_min_trigger_chance_pct: 100, ability_value_max_trigger_chance_pct: 100 }),
      ],
    }),
    enemy({ kind: 'boss', maxHp: 1_000_000 }),
    { duration: 1.2, mode: 'dummy' },
  );
  // 1,000,000 × 50 % = 500,000 scaled health; light 1 % = 5,000, heavy 10 % = 50,000 at 50 %.
  near(source(r, 'talonsLight'), 5000);
  near(source(r, 'talonsHeavy'), 25_000);
  assert.equal(source(r, 'bleed'), 0);
});

test('the bag burns for a capped share of health and its mark amplifies later hits', () => {
  const r = simulateDps(
    build({
      totalAttributes: 1000,
      items: [
        item('item_0659', {
          ability_burn_duration: 3,
          ability_trigger_interval: 1,
          ability_max_stacks: 10,
          ability_value_damage_pct_per_stack: 5,
        }),
      ],
    }),
    enemy({ kind: 'boss', maxHp: 1_000_000 }),
    { duration: 3.2, mode: 'dummy' },
  );
  // 1,000,000 × 15 % × 0.5 × 0.1 = 7,500 per tick, four ticks while burn lasts.
  near(source(r, 'burn'), 30_000);
  // First hit has no mark; the next two have one and two stacks.
  near(source(r, 'auto'), 1000 + 1050 + 1100);
});

test('kill mode stops at zero and reports the time to kill', () => {
  const r = simulateDps(build(), enemy({ maxHp: 2500 }), { duration: 10, mode: 'kill' });
  near(r.ttk ?? -1, 3);
  near(r.damage, 3000);
  near(r.dps, 1000);
  assert.equal(r.hpLeft, 0);
});

test('the window timeline sums to the window damage and the kill log stops at zero', () => {
  const window = simulateDps(build(), enemy(), { duration: 10, mode: 'dummy' });
  assert.equal(window.timeline.length, 10);
  near(window.timeline.reduce((sum, p) => sum + p.damage, 0), window.damage);
  near(window.timeline[0]?.damage ?? -1, 1000);
  assert.equal(window.events.length, 10);

  const kill = simulateDps(build(), enemy({ maxHp: 2500 }), { duration: 10, mode: 'kill' });
  assert.equal(kill.timeline[0]?.hp, 1500);
  assert.equal(kill.timeline[2]?.hp, 0);
  assert.ok((kill.events.at(-1)?.hp ?? 1) === 0);
});

test('poison applies a stack, a burst and magical ticks that ignore armor', () => {
  const poisonBuild = build({
    attackDamage: 0,
    totalAttributes: 1000,
    items: [
      item('item_0365', {
        ability_value_poison_trigger_chance_pct: 100,
        ability_value_all_stats_damage_pct: 80,
      }),
    ],
  });
  const unarmored = simulateDps(poisonBuild, enemy({ kind: 'boss', magicResistancePct: 0 }), {
    duration: 1.6,
    mode: 'dummy',
  });
  // One attack at 1 s: burst 1000 × 80 % = 800; two poison ticks at 1.25 and 1.5 s.
  near(source(unarmored, 'poisonBurst'), 800);
  assert.ok(source(unarmored, 'poison') > 0);
  assert.equal(unarmored.poisonStacks, 1);

  const armored = simulateDps(poisonBuild, enemy({ kind: 'boss', magicResistancePct: 0, armor: 1000 }), {
    duration: 1.6,
    mode: 'dummy',
  });
  near(source(armored, 'poisonBurst'), source(unarmored, 'poisonBurst'));
  near(source(armored, 'poison'), source(unarmored, 'poison'));
});

test('Witch Blade pays a spellblade tick and its doom stacks', () => {
  const witch = build({
    attackDamage: 0,
    totalAttributes: 1000,
    items: [
      item('item_0209', {
        ability_value_dot_trigger_chance_pct: 100,
        ability_all_stats_damage_pct: 80,
        ability_value_trigger_chance_pct: 100,
        ability_value_magic_resistance_reduce_pct: 10,
        ability_max_stacks: 5,
        ability_decay_interval: 3,
      }),
    ],
  });
  const r = simulateDps(witch, enemy({ kind: 'boss', magicResistancePct: 50 }), { duration: 1.6, mode: 'dummy' });
  assert.ok(source(r, 'witchBlade') > 0);
  assert.equal(r.doomStacks, 1);
});

test('doom multiplies the unresisted share instead of subtracting resistance points', () => {
  // 92 % MR lets 8 % through; one 10 % doom stack raises that to 8.8 %.
  near(magicResistanceMultiplier(92, 1, 10), 0.088);
  // Five stacks are a single −50 % modifier: 8 % × 1.5 = 12 %.
  near(magicResistanceMultiplier(92, 5, 10), 0.12);
  // At 0 % the same modifier is a plain +10 % damage taken.
  near(magicResistanceMultiplier(0, 1, 10), 1.1);
  // At 99 % the remaining 1 % grows to 1.1 %, not to 10 %.
  near(magicResistanceMultiplier(99, 1, 10), 0.011);
  // The 99 % clamp still applies after the doom, so the 1 % floor stays.
  near(magicResistanceMultiplier(150, 1, 10), 0.01);
  // Negative resistance keeps the same relative multiplication: 135 % × 1.1.
  near(magicResistanceMultiplier(-35, 1, 10), 1.485);
});

test('Witch Blade doom at the endless 92 % resistance', () => {
  const witch = build({
    attackDamage: 0,
    totalAttributes: 1000,
    items: [
      item('item_0209', {
        ability_value_dot_trigger_chance_pct: 100,
        ability_all_stats_damage_pct: 80,
        ability_value_trigger_chance_pct: 100,
        ability_value_magic_resistance_reduce_pct: 10,
        ability_max_stacks: 5,
        ability_decay_interval: 3,
      }),
    ],
  });
  const r = simulateDps(witch, enemy({ kind: 'boss', magicResistancePct: 92 }), { duration: 1.6, mode: 'dummy' });
  // 800 raw × 8 % taken × 1.10 doom = 70.4. Flat MR subtraction would pay 144.
  near(source(r, 'witchBlade'), 70.4);
});

test('a decay tick still hits while any poison stacks remain', () => {
  const poisonBuild = build({
    attackDamage: 0,
    totalAttributes: 1000,
    items: [
      item('item_0365', {
        ability_value_poison_trigger_chance_pct: 100,
        ability_value_all_stats_damage_pct: 0,
      }),
    ],
  });
  // The first stack lands at 1 s, so the modifier decays at 4 s; the tick at
  // that boundary must still deal damage with the reduced stack count.
  const r = simulateDps(poisonBuild, enemy({ kind: 'boss', magicResistancePct: 0 }), {
    duration: 4.2,
    mode: 'dummy',
  });
  const tick = r.events.find((e) => e.source === 'poison' && Math.abs(e.time - 4) < 1e-6);
  assert.ok(tick !== undefined, 'the decay tick is missing');
  assert.ok((tick?.damage ?? 0) > 0);
});

test('0382 adds one poison stack per debuff application and does not chain', () => {
  const base = build({
    attackDamage: 0,
    totalAttributes: 1000,
    items: [
      item('item_0365', {
        ability_value_poison_trigger_chance_pct: 100,
        ability_value_all_stats_damage_pct: 0,
      }),
    ],
  });
  const half = build({
    ...base,
    items: [...base.items, item('item_0382', { ability_value_trigger_chance_pct: 50 })],
  });
  const always = build({
    ...base,
    items: [...base.items, item('item_0382', { ability_value_trigger_chance_pct: 100 })],
  });
  const plain = simulateDps(base, enemy({ kind: 'boss', magicResistancePct: 0 }), { duration: 1.6, mode: 'dummy' });
  const halfRoll = simulateDps(half, enemy({ kind: 'boss', magicResistancePct: 0 }), { duration: 1.6, mode: 'dummy' });
  const alwaysRoll = simulateDps(always, enemy({ kind: 'boss', magicResistancePct: 0 }), { duration: 1.6, mode: 'dummy' });
  near(plain.poisonStacks, 1);
  near(halfRoll.poisonStacks, 1.5);
  // The extra stack is guarded in the script: it does not roll again.
  near(alwaysRoll.poisonStacks, 2);
});

test('0382 turns a non-poison debuff into poison and a pendant tick', () => {
  const r = simulateDps(
    build({
      totalAttributes: 1000,
      critChancePct: 100,
      items: [
        item('item_0217', { ability_value_trigger_chance_pct: 100 }),
        item('item_0382', { ability_value_trigger_chance_pct: 100 }),
        item('item_0402', {}),
      ],
    }),
    enemy({ kind: 'boss', magicResistancePct: 0 }),
    { duration: 1.6, mode: 'dummy' },
  );
  near(r.poisonStacks, 1);
  assert.ok(source(r, 'poison') > 0);
});

test('the poison pendant settles an extra tick on a poison application', () => {
  const base = build({
    attackDamage: 0,
    totalAttributes: 1000,
    items: [
      item('item_0365', {
        ability_value_poison_trigger_chance_pct: 100,
        ability_value_all_stats_damage_pct: 0,
      }),
    ],
  });
  const withPendant = build({
    ...base,
    items: [...base.items, item('item_0402', {})],
  });
  const plain = simulateDps(base, enemy({ kind: 'boss', magicResistancePct: 0 }), { duration: 1.6, mode: 'dummy' });
  const pendant = simulateDps(withPendant, enemy({ kind: 'boss', magicResistancePct: 0 }), { duration: 1.6, mode: 'dummy' });
  assert.ok(source(pendant, 'poison') > source(plain, 'poison'));
});

test('ancestral poison items use the same mechanics as their bases', () => {
  const ancestral = build({
    attackDamage: 0,
    totalAttributes: 1000,
    items: [
      item('item_0719', {
        ability_value_poison_trigger_chance_pct: 100,
        ability_value_all_stats_damage_pct: 0,
      }),
      item('item_0831', {
        ability_value_dot_trigger_chance_pct: 100,
        ability_all_stats_damage_pct: 80,
      }),
    ],
  });
  const r = simulateDps(ancestral, enemy({ kind: 'boss', magicResistancePct: 0 }), { duration: 1.6, mode: 'dummy' });
  assert.ok(source(r, 'poison') > 0);
  assert.ok(source(r, 'witchBlade') > 0);
  assert.equal(r.doomStacks, 0);
});

test('the feather pendant active runs on cooldown and respects CDR', () => {
  const pendant = build({
    attackDamage: 0,
    totalAttributes: 1000,
    items: [
      item(
        'item_0646',
        { ability_all_stats_damage_pct: 50, ability_duration: 10, ability_interval: 1 },
        30,
      ),
    ],
  });
  const off = simulateDps(pendant, enemy({ armor: 1000, magicResistancePct: 99 }), { duration: 60, mode: 'dummy' });
  assert.equal(source(off, 'feather'), 0);

  const on = simulateDps(pendant, enemy({ armor: 1000, magicResistancePct: 99 }), {
    duration: 60,
    mode: 'dummy',
    active: new Set(['item_0646']),
  });
  // Activations at 0 and 30 s, ten ticks each of 50 % × 1000; armour and MR do not apply.
  near(source(on, 'feather'), 20 * 500);

  const reduced = simulateDps(
    build({ ...pendant, cooldownReductionPct: 50 }),
    enemy(),
    { duration: 60, mode: 'dummy', active: new Set(['item_0646']) },
  );
  // 15 s cooldown: activations at 0, 15, 30 and 45 s.
  near(source(reduced, 'feather'), 40 * 500);
});

test('the dart and crystal sword pay one flat physical proc on one target', () => {
  const dart = build({
    attackDamage: 0,
    items: [item('item_0129', {})],
  });
  const dartRun = simulateDps(dart, enemy(), { duration: 1.6, mode: 'dummy' });
  // 25 % × 50, one auto-attack at 1 s; no crit, armour or amplifiers.
  near(source(dartRun, 'dartProc'), 12.5);

  const crystal = build({
    attackDamage: 0,
    items: [item('item_0131', { ability_ps_chance: 100, ability_ps_damage: 50 })],
  });
  const crystalRun = simulateDps(crystal, enemy(), { duration: 1.6, mode: 'dummy' });
  near(source(crystalRun, 'crystalProc'), 50);
});

test('0853 lowers armor and adds vulnerable only after its first proc', () => {
  const r = simulateDps(
    build({
      critChancePct: 100,
      items: [
        item('item_0217', {
          ability_value_trigger_chance_pct: 100,
          ability_value_armor_max_stacks: 30,
          ability_vulnerable_duration: 5,
          ability_armor_duration: 3,
        }),
      ],
    }),
    enemy(),
    { duration: 3.2, mode: 'dummy' },
  );
  // 1.8× crit; the first hit has no vulnerable stack, the next two have 17 % and 19 %.
  near(source(r, 'auto'), 1800 + 2106 + 2142);
});


test('Phase Boots and Mask of Madness respect cooldown reduction over a full window', () => {
  const items = [
    item('item_0152', { ability_phase_duration: 12, ability_phase_ms_pct: 35, ability_evasion_pct: 20 }, 60),
    item('item_0155', { ability_duration: 6, ability_bonus_attack_speed: 100, ability_bonus_move_speed: 25 }, 60),
    item('item_0360', {
      ability_value_c_movespeed_threshold: 250,
      ability_value_c_movespeed_per_attack_damage: 5,
      ability_bonus_attack_damage_per_step: 1,
    }),
  ];
  const base = build({
    attackDamage: 1000,
    attackSpeed: 100,
    totalAgility: 100,
    totalAttributes: 100,
    baseMoveSpeed: 300,
    primaryAttr: 'agi',
    attackDamagePerAgi: 0.8,
    items,
  });
  const active = new Set(['item_0152', 'item_0155']);
  const normal = simulateDps(base, enemy(), { duration: 60, mode: 'dummy', active });
  const reduced = simulateDps(build({ ...base, cooldownReductionPct: 80 }), enemy(), {
    duration: 60,
    mode: 'dummy',
    active,
  });
  assert.ok(reduced.damage > normal.damage);
});

test('Maelstrom, Moon Shard and Mjollnir scale their hits from attack damage', () => {
  const baseBuild = build({ attackSpeed: 100 });
  const maelstrom = simulateDps(
    build({ attackSpeed: 100, items: [item('item_0117', { ability_trigger_chance_pct: 30, ability_damage: 150 })] }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  const moon = simulateDps(
    build({ attackSpeed: 100, items: [item('item_0158', { ability_trigger_chance_pct: 30, ability_damage: 100 })] }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  const mjollnir = simulateDps(
    build({ attackSpeed: 100, items: [item('item_0428', { ability_trigger_chance_pct: 50, ability_value_damage: 250 }, 1)] }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  assert.ok(source(maelstrom, 'maelstrom') > 0);
  assert.ok(source(moon, 'moonShard') > 0);
  assert.ok(source(mjollnir, 'mjollnir') > 0);
  // The procs are counted once per attack with their expected chance, not
  // multiplied by the chain-lightning jump count.
  near(source(maelstrom, 'maelstrom'), 20 * 1500 * 0.3);
  near(source(moon, 'moonShard'), 20 * 1000 * 0.3);
  assert.ok(source(mjollnir, 'mjollnir') <= 10 * 2500 * 0.5 + 1e-6);
  assert.ok(source(simulateDps(baseBuild, enemy(), { duration: 10, mode: 'dummy' }), 'auto') > 0);
});

test('physical item hits feed 0467/0398 bleed and 0217 MKB', () => {
  const evernight = item('item_0406', {
    ability_value_c_required_attack_count: 4,
    ability_value_damage_multiplier: 250,
  });
  const bleedProc = item('item_0467', {
    ability_value_min_trigger_chance_pct: 100,
    ability_value_max_trigger_chance_pct: 100,
  });
  const bleedCrit = item('item_0398', { ability_value_trigger_chance_pct: 100 });
  const mkb = item('item_0217', {
    ability_value_trigger_chance_pct: 100,
    ability_value_armor_max_stacks: 30,
    ability_armor_duration: 3,
    ability_vulnerable_duration: 5,
  });

  const procOnly = simulateDps(build({ items: [evernight, bleedProc] }), enemy(), {
    duration: 10,
    mode: 'dummy',
  });
  const critOnly = simulateDps(
    build({ physicalCritChancePct: 100, items: [evernight, bleedCrit] }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  const withMkb = simulateDps(
    build({ physicalCritChancePct: 100, items: [evernight, mkb] }),
    enemy({ armor: 100 }),
    { duration: 10, mode: 'dummy' },
  );
  assert.ok(source(procOnly, 'bleed') > 0);
  assert.ok(source(critOnly, 'bleed') > 0);
  assert.ok(withMkb.armorAfterBreak < 100);
});

test('0351 and 0406 pay their attack-combo bonus on the following attack', () => {
  const gale = simulateDps(
    build({ items: [item('item_0351', { ability_required_attack_count: 5, ability_damage_multiplier: 200 })] }),
    enemy(),
    { duration: 12, mode: 'dummy' },
  );
  const evernight = simulateDps(
    build({ items: [item('item_0406', { ability_value_c_required_attack_count: 4, ability_value_damage_multiplier: 250 })] }),
    enemy(),
    { duration: 12, mode: 'dummy' },
  );
  // 12 one-second attacks: Gale fires on 6 and 11, Evernight on 5 and 9.
  near(source(gale, 'galeStrike'), 2 * 1000 * 2);
  near(source(evernight, 'evernight'), 2 * 1000 * 2.5);
});

test('0225 Vanguard feeds its active shield into 0377 on cooldown', () => {
  const items = [
    item('item_0225', {
      ability_duration: 6,
      ability_value_shield_amount: 300,
      ability_value_max_health_pct: 25,
      ability_self_movespeed_pct: 15,
    }, 60),
    item('item_0377', { ability_current_shield_damage_pct: 80 }, 2),
  ];
  const inactive = simulateDps(build({ maxHealth: 1000, items }), enemy(), { duration: 10, mode: 'dummy' });
  const active = simulateDps(build({ maxHealth: 1000, items }), enemy(), {
    duration: 10,
    mode: 'dummy',
    active: new Set(['item_0225']),
  });
  assert.ok(source(active, 'havocHammer') > source(inactive, 'havocHammer'));
});

test('the level-3 ancestors use their own values', () => {
  const base = simulateDps(
    build({ energyShield: 1000, items: [item('item_0428', { ability_trigger_chance_pct: 50, ability_value_damage: 250 }, 1)] }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  const ancestor = simulateDps(
    build({ energyShield: 1000, items: [item('item_0722', { ability_trigger_chance_pct: 50, ability_value_damage: 500 }, 1)] }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  assert.ok(source(ancestor, 'mjollnir') > source(base, 'mjollnir'));
});

test('0319 Carnage Spike adds a poison stack on its 0.5 s cooldown', () => {
  const r = simulateDps(
    build({
      totalAttributes: 100,
      items: [item('item_0319', { ability_cold_duration: 5 }, 0.5)],
    }),
    enemy(),
    { duration: 1.5, mode: 'dummy' },
  );
  // One auto at t = 1 s; the poison tick then runs from the added stack.
  near(r.poisonStacks, 1);
  assert.ok(source(r, 'poison') > 0);
});

test('0377 Havoc Hammer converts the energy shield on its 2 s cooldown', () => {
  const r = simulateDps(
    build({
      attackSpeed: 100,
      energyShield: 1000,
      items: [item('item_0377', { ability_current_shield_damage_pct: 80 }, 2)],
    }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  near(source(r, 'havocHammer'), 5 * 800);
  assert.equal(r.sources.find((s) => s.id === 'havocHammer')?.hits, 5);
});

test('0392 and 0240 turn crits off; 0392 adds damage from lost movement', () => {
  const plain = simulateDps(build({ baseMoveSpeed: 300 }), enemy(), { duration: 10, mode: 'dummy' });
  const tolerance = simulateDps(
    build({
      baseMoveSpeed: 300,
      items: [
        item('item_0392', {
          ability_movespeed_threshold: 340,
          ability_movespeed_step: 5,
          ability_bonus_pct_per_step: 1,
          ability_bonus_pct_max: 30,
        }),
      ],
    }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  const unyielding = simulateDps(
    build({ items: [item('item_0240', { ability_value_movespeed_threshold: 340, ability_movespeed_step: 3 })] }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  assert.equal(tolerance.critChancePct, 0);
  assert.equal(unyielding.critChancePct, 0);
  assert.ok(tolerance.damage > plain.damage);
});

test('0229 Battle Axe runs the shatter script with its own numbers', () => {
  const r = simulateDps(
    build({
      items: [item('item_0229', {
        ability_ps_chance: 25,
        ability_ps_damage: 350,
        ability_armor_reduce: 5,
        ability_duration: 3,
      })],
    }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  assert.ok(source(r, 'shatterProc') > 0);
});

test("0361 / 0453 assassin's creed scales by TOTAL attack speed; 0453 wins the mutex", () => {
  const creed = (id: string, stats: Record<string, number>) =>
    build({ attackSpeed: 100, totalAgility: 200, items: [item(id, stats)] });
  const r361 = simulateDps(
    creed('item_0361', {
      ability_value_trigger_chance_pct: 10,
      ability_value_agility_damage_pct: 80,
      ability_damage_pct_per_attack_speed: 1,
    }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  assert.ok(source(r361, 'assassinCreed') > 0);
  const stats453 = {
    ability_value_trigger_chance_pct: 23,
    ability_value_agility_damage_pct: 180,
    ability_damage_pct_per_attack_speed: 1,
    ability_target_damage_pct: 50,
    ability_internal_cooldown: 0.1,
  };
  const only453 = simulateDps(creed('item_0453', stats453), enemy(), { duration: 10, mode: 'dummy' });
  const both = simulateDps(
    build({
      attackSpeed: 100,
      totalAgility: 200,
      items: [item('item_0361', { ability_value_trigger_chance_pct: 10 }), item('item_0453', stats453)],
    }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  near(both.damage, only453.damage);
});

test('0342 Frost Chain procs on attack on its 0.5 s cooldown', () => {
  const r = simulateDps(
    build({ attackDamage: 1000, attackSpeed: 0, items: [item('item_0342', { ability_value_attack_damage_pct: 180 }, 0.5)] }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  // aps = 1, so every attack; 180 % of 1000 as magic, ten attacks.
  near(source(r, 'frostChain'), 18000);
});

test('0241 stores lifesteal as attack damage, capped and decaying', () => {
  const plain = simulateDps(build({ attackDamage: 1000, attackSpeed: 100 }), enemy(), { duration: 20, mode: 'dummy' });
  const heart = simulateDps(
    build({
      attackDamage: 1000,
      attackSpeed: 100,
      attackHealPct: 20,
      items: [item('item_0241', {
        ability_attack_per_lifesteal_pct: 25,
        ability_max_bonus_attack: 250,
        ability_decay_pct_per_second: 15,
        ability_decay_min_per_second: 10,
      })],
    }),
    enemy(),
    { duration: 20, mode: 'dummy' },
  );
  assert.ok(heart.damage > plain.damage);
  // At the 250 cap the last hits are 25 % stronger.
  const last = heart.timeline.at(-1)?.damage ?? 0;
  const lastPlain = plain.timeline.at(-1)?.damage ?? 0;
  assert.ok(last > lastPlain * 1.2, `${last} vs ${lastPlain}`);
});

test('0196 and 0363 hang the generic vulnerability without MKB', () => {
  const plain = simulateDps(build({ attackSpeed: 100 }), enemy(), { duration: 60, mode: 'dummy' });
  const cursed = simulateDps(
    build({
      attackSpeed: 100,
      items: [item('item_0363', { ability_value_trigger_chance_pct: 50, ability_vulnerable_duration: 5 })],
    }),
    enemy(),
    { duration: 60, mode: 'dummy' },
  );
  // Stacks cap at 5 → ×1.25; at 2 attacks/s the ramp costs a few seconds of a 60 s window.
  const ratio = cursed.damage / plain.damage;
  assert.ok(ratio > 1.2 && ratio < 1.26, `ratio ${ratio}`);
  const orchid = simulateDps(
    build({
      attackSpeed: 100,
      items: [item('item_0196', { ability_trigger_chance_pct: 25, ability_vulnerable_duration: 5 }, 1)],
    }),
    enemy(),
    { duration: 60, mode: 'dummy' },
  );
  assert.ok(orchid.damage > plain.damage);
});

test('0447 and 0448 share the 0240 script: they turn crits off with no bonus', () => {
  for (const id of ['item_0447', 'item_0448']) {
    const r = simulateDps(build({ critChancePct: 50, items: [item(id, {})] }), enemy(), { duration: 10, mode: 'dummy' });
    assert.equal(r.critChancePct, 0);
  }
});

test('0349 gives its owner twice the aura attack speed', () => {
  const plain = simulateDps(build({ attackSpeed: 100 }), enemy(), { duration: 10, mode: 'dummy' });
  const pendant = simulateDps(
    build({ attackSpeed: 100, items: [item('item_0349', { ability_attack_speed: 15 })] }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  assert.ok(pendant.attackSpeed >= plain.attackSpeed + 30);
});

test('level-3 self-buffs use their cooldowns and scale attack damage', () => {
  const baseBuild = simulateDps(
    build({ attackDamage: 1000, attackSpeed: 100, totalAttributes: 100, maxHealth: 1000 }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  const shadow = simulateDps(
    build({
      attackDamage: 1000,
      attackSpeed: 100,
      totalAttributes: 100,
      maxHealth: 1000,
      items: [item('item_0317', { ability_duration: 10, ability_bonus_attack_speed: 100, ability_bonus_move_speed: 25 }, 100)],
    }),
    enemy(),
    { duration: 10, mode: 'dummy', active: new Set(['item_0317']) },
  );
  const axe = simulateDps(
    build({
      attackDamage: 1000,
      attackSpeed: 100,
      totalAttributes: 100,
      maxHealth: 1000,
      items: [item('item_0305', { ability_duration: 10, ability_value_all_attack_damage_percent: 30, ability_value_base_health_pct: 20 }, 30)],
    }),
    enemy(),
    { duration: 10, mode: 'dummy', active: new Set(['item_0305']) },
  );
  const horn = simulateDps(
    build({
      attackDamage: 1000,
      attackSpeed: 100,
      totalAttributes: 100,
      attackDamagePerStr: 0.8,
      maxHealth: 1000,
      items: [item('item_0289', { ability_duration: 30, ability_bonus_strength: 35 }, 120)],
    }),
    enemy(),
    { duration: 10, mode: 'dummy', active: new Set(['item_0289']) },
  );
  assert.ok(shadow.attackSpeed > baseBuild.attackSpeed);
  assert.ok(axe.damage > baseBuild.damage);
  assert.ok(horn.damage > baseBuild.damage);
});

test('0165 pays its hardcoded 20 magic on every landed attack', () => {
  const r = simulateDps(
    build({
      items: [item('item_0165', { ability_damage: 60 })],
    }),
    enemy({ kind: 'boss', magicResistancePct: 0 }),
    { duration: 1.6, mode: 'dummy' },
  );
  // The script hardcodes 20 even though the item text says 60.
  near(source(r, 'soulBlade'), 20);
});

test('0206 procs 250 physical and lowers armour by 5', () => {
  const r = simulateDps(
    build({
      items: [
        item('item_0206', {
          ability_ps_chance: 25,
          ability_ps_damage: 250,
          ability_armor_reduce: 5,
          ability_duration: 3,
        }),
      ],
    }),
    enemy({ kind: 'boss' }),
    { duration: 1.6, mode: 'dummy' },
  );
  near(source(r, 'shatterProc'), 62.5);
});

test('0270 adds a 40 % poison stack per attack', () => {
  const r = simulateDps(
    build({
      attackDamage: 0,
      totalAttributes: 1000,
      items: [item('item_0270', {})],
    }),
    enemy({ kind: 'boss', magicResistancePct: 0 }),
    { duration: 1.6, mode: 'dummy' },
  );
  near(r.poisonStacks, 0.4);
  assert.ok(source(r, 'poison') > 0);
});

test('0211 turns movement above 250 into attack speed', () => {
  const r = simulateDps(
    build({
      attackSpeed: 100,
      baseMoveSpeed: 350,
      items: [
        item('item_0211', {
          ability_movespeed_threshold: 250,
          ability_movespeed_per_attack_speed: 3,
          ability_bonus_attack_speed_per_step: 1,
        }),
      ],
    }),
    enemy(),
    { duration: 1.6, mode: 'dummy' },
  );
  near(r.attackSpeed, 133);
});

test('0461 turns movement lost below 380 into outgoing damage', () => {
  const r = simulateDps(
    build({
      baseMoveSpeed: 300,
      items: [
        item('item_0461', {
          ability_value_movespeed_threshold: 380,
          ability_movespeed_step: 4,
          ability_bonus_pct_per_step: 1,
          ability_value_bonus_pct_max: 30,
        }),
      ],
    }),
    enemy(),
    { duration: 1.6, mode: 'dummy' },
  );
  near(r.damage, 1200);
});

test('0331 pays 50 % of the shield on its 0.5 s cooldown', () => {
  const r = simulateDps(
    build({
      energyShield: 1000,
      items: [
        item('item_0331', { ability_current_shield_damage_pct: 50 }, 0.5),
      ],
    }),
    enemy(),
    { duration: 1.6, mode: 'dummy' },
  );
  near(source(r, 'defenderHammer'), 500);
});

test('0460 pays the shield and scales it by armour up to 80 %', () => {
  const r = simulateDps(
    build({
      energyShield: 1000,
      totalArmor: 50,
      items: [
        item(
          'item_0460',
          {
            ability_value_current_shield_damage_pct: 100,
            ability_armor_damage_pct_per_point: 1,
            ability_value_armor_damage_pct_per_point_max: 80,
          },
          0.6,
        ),
      ],
    }),
    enemy(),
    { duration: 1.6, mode: 'dummy' },
  );
  near(source(r, 'lionheartHammer'), 1500);
});

test('0332 active adds attack speed and movement on its duty cycle', () => {
  const r = simulateDps(
    build({
      attackSpeed: 100,
      baseMoveSpeed: 300,
      items: [
        item(
          'item_0332',
          { ability_value_duration: 6, ability_value_bonus_attack_speed: 100, ability_value_bonus_move_speed: 50 },
          100,
        ),
      ],
    }),
    enemy(),
    { duration: 60, mode: 'dummy', active: new Set(['item_0332']) },
  );
  // 6 s of a 60 s window: 10 % uptime, so +10 attack speed.
  near(r.attackSpeed, 110);
});

test('0362 pays 350 % of all attributes as pure damage on its cooldown', () => {
  const r = simulateDps(
    build({
      totalAttributes: 1000,
      items: [
        item(
          'item_0362',
          {
            ability_value_damage_pct: 350,
            ability_lifesteal_damage_bonus_pct: 0.5,
            ability_value_lifesteal_damage_bonus_max_pct: 50,
          },
          4.5,
        ),
      ],
    }),
    enemy({ kind: 'boss', armor: 188, magicResistancePct: 91 }),
    { duration: 1.6, mode: 'dummy' },
  );
  near(source(r, 'reaperSlash'), 3500);
});

test('0362 scales its slash with every lifesteal type', () => {
  const r = simulateDps(
    build({
      totalAttributes: 1000,
      anyLifestealPct: 20,
      items: [
        item(
          'item_0362',
          {
            ability_value_damage_pct: 350,
            ability_lifesteal_damage_bonus_pct: 0.5,
            ability_value_lifesteal_damage_bonus_max_pct: 50,
          },
          4.5,
        ),
      ],
    }),
    enemy({ kind: 'boss' }),
    { duration: 1.6, mode: 'dummy' },
  );
  near(source(r, 'reaperSlash'), 3850);
});

test('0255 active shield feeds 0331', () => {
  const without = simulateDps(
    build({
      attackDamage: 0,
      maxHealth: 10000,
      items: [item('item_0331', { ability_current_shield_damage_pct: 50 }, 0.5)],
    }),
    enemy(),
    { duration: 1.6, mode: 'dummy' },
  );
  const withShield = simulateDps(
    build({
      attackDamage: 0,
      maxHealth: 10000,
      items: [
        item('item_0331', { ability_current_shield_damage_pct: 50 }, 0.5),
        item(
          'item_0255',
          { ability_duration: 10, ability_value_shield_amount: 30, ability_self_movespeed: 80 },
          100,
        ),
      ],
    }),
    enemy(),
    { duration: 60, mode: 'dummy', active: new Set(['item_0255']) },
  );
  assert.equal(source(without, 'defenderHammer'), 0);
  assert.ok(source(withShield, 'defenderHammer') > 0);
});

test('the mechanics registry counts and resolves both sides of every pair', () => {
  assert.equal(DPS_FAMILY_COUNT, 130);
  assert.equal(DPS_ITEM_COUNT, 203);
  assert.equal(PANEL_FAMILY_COUNT, 47);
  assert.equal(PANEL_ITEM_COUNT, 82);
  assert.equal(MODELED_ITEM_COUNT, 285);
  assert.equal(mechanicFamilyOf('item_0209')?.base, 'item_0209');
  assert.equal(mechanicFamilyOf('item_0831')?.base, 'item_0209');
  assert.equal(mechanicFamilyOf('item_0836')?.base, 'item_0402');
  assert.equal(mechanicFamilyOf('item_0780')?.base, 'item_0382');
  assert.equal(mechanicFamilyOf('item_0683')?.base, 'item_0683');
  assert.equal(mechanicFamilyOf('item_0906')?.base, 'item_0693');
  assert.equal(mechanicFamilyOf('item_0901')?.base, 'item_0695');
  assert.equal(mechanicFamilyOf('item_0903')?.base, 'item_0697');
  const epicChaos = mechanicFamilyOf('item_0636');
  assert.equal(epicChaos?.kind, 'dps');
  assert.equal(epicChaos?.kind === 'dps' ? epicChaos.role : undefined, 'chaosPoison');
  assert.equal(mechanicFamilyOf('item_0708')?.base, 'item_0270');
  assert.equal(mechanicFamilyOf('item_0715')?.base, 'item_0332');
  assert.equal(mechanicFamilyOf('item_0707')?.base, 'item_0255');
  assert.equal(mechanicFamilyOf('item_0726')?.base, 'item_0460');
  assert.equal(mechanicFamilyOf('item_0727')?.base, 'item_0461');
  assert.equal(mechanicFamilyOf('item_0778')?.base, 'item_0362');
  assert.equal(mechanicFamilyOf('item_0827')?.base, 'item_0646');
  assert.equal(mechanicFamilyOf('item_0730')?.base, 'item_0300');
  assert.equal(mechanicFamilyOf('item_0728')?.base, 'item_0340');
  assert.equal(mechanicFamilyOf('item_0718')?.base, 'item_0360');
  assert.equal(mechanicFamilyOf('item_0722')?.base, 'item_0428');
  assert.equal(mechanicFamilyOf('item_0703')?.base, 'item_0225');
  assert.equal(mechanicFamilyOf('item_0721')?.base, 'item_0406');
  assert.equal(mechanicFamilyOf('item_0711')?.base, 'item_0289');
  assert.equal(mechanicFamilyOf('item_9999'), undefined);
});

test('level-2 broken-armour items add their own physical hits and lower armour', () => {
  const items = [
    item('item_0124', {}),
    item('item_0234', { ability_agility_damage_pct: 35, ability_armor_reduce: 5 }),
    item('item_0300', { ability_value_agility_damage_pct: 80, ability_armor_reduce: 6 }),
  ];
  const base = build({ attackSpeed: 100, totalAgility: 100, totalAttributes: 100 });
  const withItems = build({ attackSpeed: 100, totalAgility: 100, totalAttributes: 100, items });
  const plain = simulateDps(base, enemy({ armor: 100 }), { duration: 10, mode: 'dummy' });
  const r = simulateDps(withItems, enemy({ armor: 100 }), { duration: 10, mode: 'dummy' });
  assert.ok(source(r, 'corrosiveSpike') > 0);
  assert.ok(source(r, 'feast') > 0);
  // 0124 (−2), 0234 (−5) and 0300 (−6) leave the target on 87 armour after
  // the first hit, so the following autos hit harder than without them.
  assert.ok(source(r, 'auto') > source(plain, 'auto'));
});

test('0121, 0210 and 0340 pay max-health damage on their own cooldowns', () => {
  const items = [
    item('item_0121', { ability_bonus_max_health_pct: 30 }, 3),
    item('item_0210', { ability_value_bonus_max_health_pct: 30 }, 1),
    item('item_0340', { ability_value_max_health_damage_pct: 35 }, 1.5),
  ];
  const r = simulateDps(build({ attackSpeed: 100, maxHealth: 1000, items }), enemy(), {
    duration: 10,
    mode: 'dummy',
  });
  assert.ok(source(r, 'sharpAxe') > 0);
  assert.ok(source(r, 'skullcrusher') > 0);
  assert.ok(source(r, 'ruinHammer') > 0);
});

test('0457 Sword of Valor is a 30 % chance for 80 physical on one target', () => {
  const r = simulateDps(
    build({ attackSpeed: 100, items: [item('item_0457', { ability_ps_chance: 30, ability_ps_damage: 80 })] }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  // 2 attacks/s over 10 s × 30 % × 80 = 480 expected.
  near(source(r, 'valorSword'), 480);
  near(r.sources.find((s) => s.id === 'valorSword')?.hits ?? 0, 6);
});

test('0307 pays its magic hit and the 3 s vortex on one target', () => {
  const r = simulateDps(
    build({
      totalAgility: 100,
      totalIntelligence: 100,
      items: [
        item('item_0307', {
          ability_value_trigger_chance_pct: 25,
          ability_value_damage_pct: 120,
          ability_dot_pct: 20,
        }),
      ],
    }),
    enemy(),
    { duration: 4, mode: 'dummy' },
  );
  // 4 attacks, 25 % each: 240 immediate and 144 vortex damage per proc.
  near(source(r, 'vortex'), 240);
  near(source(r, 'vortexDot'), 144);
});

test('0161 Gaze strikes for all attributes every 4 s', () => {
  const r = simulateDps(
    build({ totalAttributes: 100, items: [item('item_0161', { ability_damage: 80 }, 4)] }),
    enemy(),
    { duration: 9, mode: 'dummy' },
  );
  // At 4 s and 8 s: 100 × 80 % = 80 each.
  near(source(r, 'gaze'), 160);
  assert.equal(r.sources.find((s) => s.id === 'gaze')?.hits, 2);
});

test('0166 and 0303 add one poison stack whenever their cooldown is ready', () => {
  const r = simulateDps(
    build({
      totalAttributes: 100,
      items: [item('item_0166', {}, 1), item('item_0303', {}, 1)],
    }),
    enemy(),
    { duration: 1.5, mode: 'dummy' },
  );
  // One auto at t = 1 s; both items apply one stack.
  near(r.poisonStacks, 2);
  assert.ok(source(r, 'poison') > 0);
});

test('Phase Boots and Mask of Madness average their uptime; 0360 reads the movement', () => {
  const items = [
    item('item_0152', { ability_phase_duration: 12, ability_phase_ms_pct: 35, ability_evasion_pct: 20 }, 60),
    item('item_0155', { ability_duration: 6, ability_bonus_attack_speed: 100, ability_bonus_move_speed: 25 }, 60),
    item('item_0360', {
      ability_value_c_movespeed_threshold: 250,
      ability_value_c_movespeed_per_attack_damage: 5,
      ability_bonus_attack_damage_per_step: 1,
    }),
  ];
  const base = build({
    attackDamage: 1000,
    attackSpeed: 100,
    totalAgility: 100,
    totalAttributes: 100,
    baseMoveSpeed: 300,
    primaryAttr: 'agi',
    attackDamagePerAgi: 0.8,
    items,
  });
  const off = simulateDps(base, enemy(), { duration: 10, mode: 'dummy' });
  const on = simulateDps(base, enemy(), { duration: 10, mode: 'dummy', active: new Set(['item_0152', 'item_0155']) });
  // No active: the average is the build's own speed, whose grant the panel
  // already carries — the engine must add nothing on top of it.
  near(off.attackSpeed, 100);
  // A 10 s window is covered by Phase's 12 s buff for its whole length;
  // Madness covers 6 of the 10 seconds. That is 420 average movement: 34
  // agility at the threshold, of which the panel already has 10 (at 300).
  const surplus = 34 - 10;
  // Mask of Madness adds its 100 attack speed for 6 of the 10 seconds too.
  const expected = 240 * ((100 + surplus) / (100 + surplus + 500) - 100 / 600) + 100 + 100 * 0.6;
  near(on.attackSpeed, expected);
  assert.ok(on.damage > off.damage);
});

test('moveHuntAgility follows each script: 0205 hardcodes its step, 0360/0718 read theirs', () => {
  const hunt = (step: number) => ({
    ability_value_c_movespeed_threshold: 250,
    ability_value_c_movespeed_per_attack_damage: 5,
    ability_bonus_attack_damage_per_step: step,
  });
  assert.equal(moveHuntAgility([item('item_0205', {})], 249), 0);
  assert.equal(moveHuntAgility([item('item_0205', {})], 300), 10);
  assert.equal(moveHuntAgility([item('item_0360', hunt(1))], 350), 20);
  assert.equal(moveHuntAgility([item('item_0718', hunt(2))], 350), 40);
  // Every equipped item counts, and items outside the family contribute nothing.
  assert.equal(moveHuntAgility([item('item_0360', hunt(1)), item('item_0718', hunt(2))], 300), 30);
  assert.equal(moveHuntAgility([item('item_0205', {}), item('item_0317', {})], 400), 30);
});

test('0379 curseRibbon multiplies magical damage from the second attack onward', () => {
  const noRibbon = simulateDps(
    build({
      attackDamage: 0,
      totalAttributes: 1000,
      attackSpeed: 100,
      items: [
        item('item_0209', {
          ability_value_dot_trigger_chance_pct: 100,
          ability_all_stats_damage_pct: 100,
          ability_value_trigger_chance_pct: 100,
        }),
      ],
    }),
    enemy({ kind: 'boss', magicResistancePct: 0 }),
    { duration: 3, mode: 'dummy' },
  );
  const withRibbon = simulateDps(
    build({
      attackDamage: 0,
      totalAttributes: 1000,
      attackSpeed: 100,
      items: [
        item('item_0379', { ability_magical_damage_add_pct: 100 }),
        item('item_0209', {
          ability_value_dot_trigger_chance_pct: 100,
          ability_all_stats_damage_pct: 100,
          ability_value_trigger_chance_pct: 100,
        }),
      ],
    }),
    enemy({ kind: 'boss', magicResistancePct: 0 }),
    { duration: 3, mode: 'dummy' },
  );
  // curseRibbon's debuff applies on magical damage dealt, so from the second
  // attack onward all magical damage is multiplied (1 + 100 % = 2×).
  assert.ok(withRibbon.damage > noRibbon.damage);
  assert.ok(source(withRibbon, 'witchBlade') > source(noRibbon, 'witchBlade'));
});

test('0372 omniStrike pays a flat magical proc on every attack', () => {
  const r = simulateDps(
    build({
      attackDamage: 0,
      totalAttributes: 1000,
      attackSpeed: 100,
      items: [item('item_0372', { ability_all_stats_damage_pct: 50 })],
    }),
    enemy({ kind: 'boss', magicResistancePct: 0 }),
    { duration: 3, mode: 'dummy' },
  );
  const hits = r.sources.find((s) => s.id === 'omniStrike')?.hits ?? 0;
  assert.ok(hits > 0);
  // Each hit: 1000 × 50 % = 500 magical damage, no crit, no armour.
  near(source(r, 'omniStrike'), hits * 500);
});

test('0243 bleeds for 100 % of final damage on any physical hit', () => {
  const r = simulateDps(
    build({
      items: [item('item_0243', { ability_trigger_chance_pct: 100 })],
    }),
    enemy(),
    { duration: 1.6, mode: 'dummy' },
  );
  // One attack at 1 s, one tick at 1.5 s; pool is 100 % of 1000 = 1000, tick is 100.
  near(source(r, 'auto'), 1000);
  near(source(r, 'bleed'), 100);
});

test('0309 starts a bleed from physical damage', () => {
  const r = simulateDps(
    build({ items: [item('item_0309', { ability_trigger_chance_pct: 20 })] }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  assert.ok(source(r, 'bleed') > 0);
});

test('0407 burns a target that is not burning yet, on a cooldown', () => {
  const r = simulateDps(
    build({ totalAttributes: 1000, items: [item('item_0407', { ability_burn_duration: 4 }, 1.5)] }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  assert.ok(source(r, 'burn') > 0);
});

test('debuff_duration_outgoing_pct stretches generic burns', () => {
  const make = () =>
    build({ totalAttributes: 1000, items: [item('item_0407', { ability_burn_duration: 4 }, 100)] });
  const normal = simulateDps(make(), enemy(), { duration: 10, mode: 'dummy' });
  const longer = simulateDps({ ...make(), debuffDurationOutgoingPct: 100 }, enemy(), { duration: 10, mode: 'dummy' });
  assert.ok(source(longer, 'burn') > source(normal, 'burn'));
});

test('0534 turns burn applications into Ignite stacks', () => {
  const bag = item('item_0659', {
    ability_burn_duration: 3,
    ability_trigger_interval: 0.5,
    ability_value_damage_pct_per_stack: 1,
    ability_max_stacks: 10,
  });
  const crest = item('item_0534', {
    ability_value_ignite_trigger_chance_pct: 50,
    ability_value_ignite_pct_per_stack: 250,
    ability_ignite_max_stacks: 10,
    ability_ignite_duration: 5,
  });
  const r = simulateDps(build({ totalAttributes: 1000, items: [bag, crest] }), enemy(), {
    duration: 10,
    mode: 'dummy',
  });
  assert.ok(source(r, 'ignite') > 0);
});

test('0216 Radiance burns 16 % of max shield per second', () => {
  const r = simulateDps(
    build({
      energyShield: 10000,
      items: [
        item('item_0216', {
          ability_value_shield_damage_pct: 20,
          ability_damage_interval: 1,
          ability_burn_duration: 3,
        }),
      ],
    }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  near(source(r, 'radiance'), 1600 * 10);
});

test('0219 Soul Scatter spends mana for magic damage (the code uses the raw ×200)', () => {
  const r = simulateDps(
    build({
      maxMana: 10000,
      items: [
        item('item_0219', {
          ability_mana_cost_threshold_pct: 50,
          ability_mana_cost_current_pct: 5,
          ability_value_bonus_damage_multiplier: 200,
          ability_mana_restore_threshold_pct: 50,
          ability_value_mana_restore: 5,
        }),
      ],
    }),
    enemy(),
    { duration: 2, mode: 'dummy' },
  );
  // Two attacks at 1 s and 2 s: 100 000 + 95 000.
  near(source(r, 'soulScatter'), 195000);
});

test('0551 Magic Spring deals max mana as pure damage every second', () => {
  const r = simulateDps(build({ maxMana: 10000, items: [item('item_0551', {})] }), enemy(), {
    duration: 10,
    mode: 'dummy',
  });
  near(source(r, 'manaSpring'), 100000);
});

test('0567 Hunter Mark raises the wearer damage', () => {
  const without = simulateDps(build(), enemy(), { duration: 5, mode: 'dummy' });
  const withMark = simulateDps(
    build({
      items: [
        item('item_0567', {
          ability_value_trigger_chance_pct: 75,
          ability_dmg_pct_per_stack: 1,
          ability_value_max_stacks: 30,
          ability_mark_duration: 3,
        }),
      ],
    }),
    enemy(),
    { duration: 5, mode: 'dummy' },
  );
  assert.ok(source(withMark, 'auto') > source(without, 'auto'));
});

test('0311 applies vulnerable from attacks', () => {
  const plain = simulateDps(build({ critChancePct: 100 }), enemy(), { duration: 5, mode: 'dummy' });
  const withBlade = simulateDps(
    build({
      critChancePct: 100,
      items: [item('item_0311', { ability_trigger_chance_pct: 35, ability_vulnerable_duration: 5 }, 1)],
    }),
    enemy(),
    { duration: 5, mode: 'dummy' },
  );
  assert.ok(source(withBlade, 'auto') > source(plain, 'auto'));
});

test('0528 detonates at the vulnerable cap', () => {
  const r = simulateDps(
    build({
      critChancePct: 100,
      items: [
        item('item_0217', {
          ability_value_trigger_chance_pct: 100,
          ability_vulnerable_duration: 5,
          ability_armor_max_stacks: 5,
          ability_armor_duration: 3,
        }),
        item('item_0528', { ability_value_extra_stack_chance_pct: 50, ability_value_detonate_damage_pct: 560 }),
      ],
    }),
    enemy(),
    { duration: 5, mode: 'dummy' },
  );
  assert.ok(source(r, 'vulnDetonate') > 0);
});

test('0525 turns a non-base physical proc into magic', () => {
  const creed = {
    ability_value_trigger_chance_pct: 100,
    ability_value_agility_damage_pct: 80,
    ability_damage_pct_per_attack_speed: 1,
  };
  const armored = enemy({ armor: 100 });
  const plain = simulateDps(build({ totalAgility: 100, items: [item('item_0361', creed)] }), armored, {
    duration: 2,
    mode: 'dummy',
  });
  const forge = simulateDps(build({ totalAgility: 100, items: [item('item_0361', creed), item('item_0525', {})] }), armored, {
    duration: 2,
    mode: 'dummy',
  });
  assert.ok(source(forge, 'assassinCreed') > source(plain, 'assassinCreed'));
});

test('0581 duplicates DOT damage as pure damage', () => {
  const r = simulateDps(
    build({
      items: [
        item('item_0467', { ability_value_min_trigger_chance_pct: 100 }),
        item('item_0581', { ability_value_dmg_per_debuff: 6 }),
      ],
    }),
    enemy(),
    { duration: 3, mode: 'dummy' },
  );
  assert.ok(source(r, 'verdict') > 0);
});

test('0515 turns lifesteal healing into attack damage', () => {
  const plain = simulateDps(build({ attackHealPct: 20 }), enemy(), { duration: 5, mode: 'dummy' });
  const dominion = simulateDps(
    build({
      attackHealPct: 20,
      items: [
        item('item_0515', {
          ability_value_attack_per_lifesteal_pct: 35,
          ability_value_max_bonus_attack: 300,
          ability_decay_pct_per_second: 15,
          ability_decay_min_per_second: 10,
        }),
      ],
    }),
    enemy(),
    { duration: 5, mode: 'dummy' },
  );
  assert.ok(source(dominion, 'auto') > source(plain, 'auto'));
});

test('0362 pure damage can crit only through omni crit chance', () => {
  const slash = {
    ability_value_damage_pct: 350,
    ability_value_lifesteal_damage_bonus_max_pct: 0,
    ability_lifesteal_damage_bonus_pct: 0,
  };
  const noOmni = simulateDps(
    build({ attackDamage: 0, totalAttributes: 1000, items: [item('item_0362', slash)] }),
    enemy(),
    { duration: 5, mode: 'dummy' },
  );
  near(source(noOmni, 'reaperSlash'), 3500);

  const withOmni = simulateDps(
    build({
      attackDamage: 0,
      totalAttributes: 1000,
      omniCritChancePct: 50,
      critDamagePct: 280,
      items: [item('item_0362', slash)],
    }),
    enemy(),
    { duration: 5, mode: 'dummy' },
  );
  // 3500 × (1 + 0.5 × (2.8 − 1)) = 6650.
  near(source(withOmni, 'reaperSlash'), 6650);
});

test('0218 adds a second physical hit after a crit, without critting itself', () => {
  const r = simulateDps(
    build({
      attackDamage: 1000,
      attackSpeed: 0,
      baseAttackTime: 1,
      critChancePct: 100,
      critDamagePct: 180,
      items: [item('item_0218', { ability_value_chain_chance_pct: 100, ability_chain_no_crit: 1 })],
    }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  // Ten guaranteed crits; each adds 1000 × 1.8 as a separate physical hit.
  near(source(r, 'auto'), 18_000);
  near(source(r, 'critChain'), 18_000);
});

test('0648 chains a magic hit of the same size on a crit', () => {
  const r = simulateDps(
    build({
      attackDamage: 1000,
      attackSpeed: 0,
      baseAttackTime: 1,
      critChancePct: 100,
      critDamagePct: 180,
      items: [item('item_0648', { ability_value_chain_chance_pct: 100, ability_chain_no_crit: 1 })],
    }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  near(source(r, 'critChain'), 18_000);
});

test('0348 amplifies the wearer’s damage as the target loses health', () => {
  const r = simulateDps(
    build({
      attackDamage: 1000,
      attackSpeed: 0,
      baseAttackTime: 1,
      items: [
        item('item_0348', {
          ability_loss_health_step_pct: 2,
          ability_damage_bonus_per_step_pct: 1,
          ability_value_damage_bonus_limit_pct: 40,
          ability_mark_duration: 5,
        }),
      ],
    }),
    enemy({ maxHp: 10_000 }),
    { duration: 3, mode: 'kill' },
  );
  const autos = r.events.filter((e) => e.source === 'auto');
  near(autos[0]!.damage, 1000);
  // 10 % missing → five 2 % steps → +5 %.
  near(autos[1]!.damage, 1050);
});

test('0420 uses its active wave and leaves the Blood Moon mark', () => {
  const r = simulateDps(
    build({
      attackDamage: 1000,
      attackSpeed: 0,
      baseAttackTime: 1.7,
      items: [
        item(
          'item_0420',
          {
            ability_attack_damage_pct: 500,
            ability_bloodmoon_duration: 6,
            ability_value_vulnerable_chance_pct: 73,
            ability_vulnerable_duration: 5,
          },
          45,
        ),
      ],
    }),
    enemy(),
    { duration: 1, mode: 'dummy', active: new Set(['item_0420']) },
  );
  near(source(r, 'bloodMoon'), 5000);
  // The wave also starts a bleed pool: 70 % of 5000 over ten ticks.
  assert.ok(source(r, 'bleed') > 0);
});

test('0593 turns own DOT ticks into crit chance and crit damage', () => {
  const bleed = item('item_0467', {
    ability_value_min_trigger_chance_pct: 100,
    ability_value_max_trigger_chance_pct: 100,
  });
  const plain = simulateDps(
    build({ attackDamage: 1000, attackSpeed: 0, baseAttackTime: 1, items: [bleed] }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  const erosion = simulateDps(
    build({
      attackDamage: 1000,
      attackSpeed: 0,
      baseAttackTime: 1,
      items: [
        bleed,
        item('item_0593', {
          ability_crit_per_stack: 1,
          ability_critdmg_per_stack: 1,
          ability_value_max_stacks: 35,
          ability_erode_decay_pct: 5,
        }),
      ],
    }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  assert.ok(erosion.critChancePct > 0);
  assert.ok(source(erosion, 'auto') > source(plain, 'auto'));
});

test('0620 bursts ten freeze stacks into a Frostbite DOT', () => {
  const r = simulateDps(
    build({
      attackDamage: 1000,
      attackSpeed: 800,
      baseAttackTime: 1,
      totalAttributes: 100,
      items: [
        item('item_0620', {
          ability_freeze_stack_threshold: 10,
          ability_frostbite_duration: 5,
          ability_value_damage_all_stats_pct: 200,
        }),
      ],
    }),
    enemy(),
    { duration: 2.2, mode: 'dummy' },
  );
  // 200 % of 100 attributes; the tenth attack is at 1.111 s and the first
  // Frostbite tick lands one second later.
  near(source(r, 'frostbite'), 200);
});

test('0619 retypes non-base physical damage as magic at 120 %', () => {
  const dart = item('item_0129', {});
  const plain = simulateDps(
    build({ attackDamage: 1000, attackSpeed: 0, baseAttackTime: 1, items: [dart] }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  const solar = simulateDps(
    build({
      attackDamage: 1000,
      attackSpeed: 0,
      baseAttackTime: 1,
      items: [dart, item('item_0619', { ability_value_magic_amp_pct: 120 })],
    }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  near(source(plain, 'dartProc'), 125);
  near(source(solar, 'dartProc'), 150);
});

test('0622 adds vulnerable stacks on physical crits', () => {
  const plain = simulateDps(
    build({ attackDamage: 1000, attackSpeed: 0, baseAttackTime: 1, critChancePct: 100 }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  const axe = simulateDps(
    build({
      attackDamage: 1000,
      attackSpeed: 0,
      baseAttackTime: 1,
      critChancePct: 100,
      items: [item('item_0622', { ability_trigger_chance_pct: 30, ability_vulnerable_duration: 5 }, 0.25)],
    }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  assert.ok(source(axe, 'auto') > source(plain, 'auto'));
});

// Level 8 (v1.523)
test('0344 Love Whip adds 60 % of all attributes as pure damage', () => {
  const r = simulateDps(
    build({
      attackDamage: 0,
      totalAttributes: 1000,
      attackSpeed: 0,
      items: [item('item_0344', {
        ability_value_trigger_chance_pct: 60,
        ability_value_damage_all_stats_pct: 100,
        ability_debuff_duration: 3,
      })],
    }),
    enemy(),
    { duration: 1.1, mode: 'dummy' },
  );
  near(source(r, 'loveWhip'), 600);
});

test('0371 / 0679 corrosion is a flat armour debuff applied after the hit', () => {
  const r = simulateDps(
    build({
      attackSpeed: 0,
      items: [item('item_0371', { ability_armor_reduction: 1, ability_max_stacks: 10, ability_duration: 5 })],
    }),
    enemy({ armor: 100 }),
    { duration: 1.1, mode: 'dummy' },
  );
  near(r.armorAfterBreak, 99);
});

test('0380 Thorn Shield pulses 10 % of the total shield every second', () => {
  const r = simulateDps(
    build({
      energyShield: 1000,
      items: [item('item_0380', { ability_max_shield_damage_pct: 10, ability_interval: 1 })],
    }),
    enemy(),
    { duration: 1.1, mode: 'dummy' },
  );
  near(source(r, 'thornShield'), 100);
});

test('0396 Golem Hand pulses 200 % of the shield every three seconds', () => {
  const r = simulateDps(
    build({
      energyShield: 1000,
      items: [item('item_0396', { ability_value_max_shield_damage_pct: 200, ability_interval: 3 })],
    }),
    enemy(),
    { duration: 3.1, mode: 'dummy' },
  );
  near(source(r, 'golemHand'), 2000);
});

test('0397 bursts poison applications at 50 stacks without consuming the target stacks', () => {
  const r = simulateDps(
    build({
      totalAttributes: 1000,
      attackSpeed: 0,
      items: [
        item('item_0397', {
          ability_value_c_burst_stack_threshold: 50,
          ability_value_burst_damage_all_stats_pct: 500,
          ability_value_self_poison_bonus_poison_pct: 40,
          ability_value_self_poison_bonus_damage_pct: 20,
        }),
        item('item_0166', { ability_poison_trigger_chance_pct: 100 }),
        item('item_0661', {}),
      ],
    }),
    enemy(),
    { duration: 60, mode: 'dummy' },
  );
  // One burst: 500 % × 1000 attributes, ×1.2 outgoing and ×1.4 poison.
  near(source(r, 'snakeBurst'), 8400, 1e-3);
  assert.ok(r.poisonStacks > 0);
});

test('0415 Hell Gaze procs from the wearer DOT ticks', () => {
  const r = simulateDps(
    build({
      totalAttributes: 1000,
      attackSpeed: 0,
      items: [
        item('item_0415', { ability_value_trigger_chance_pct: 50, ability_value_all_stats_damage_pct: 80, ability_vulnerable_duration: 5 }),
        item('item_0166', { ability_poison_trigger_chance_pct: 100 }),
      ],
    }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  assert.ok(source(r, 'hellGaze') > 0);
});

test('0606 / 0632 hammer scales from attack damage and attack speed', () => {
  const r = simulateDps(
    build({
      attackDamage: 1000,
      attackSpeed: 0,
      items: [item('item_0606', {
        ability_value_attack_damage_pct: 100,
        ability_attack_speed_threshold: 350,
        ability_attack_speed_step: 100,
      })],
    }),
    enemy(),
    { duration: 3.1, mode: 'dummy' },
  );
  near(source(r, 'stormBracelet'), 3000);
});

test('0650 Archmage Book bursts from max mana every ten seconds', () => {
  const r = simulateDps(
    build({
      maxMana: 1000,
      items: [item('item_0650', {
        ability_value_mana_cost_pct: 15,
        ability_value_int_damage_pct: 1400,
        ability_value_c_mana_per_bonus_pct: 3,
      }, 10)],
    }),
    enemy(),
    { duration: 0.3, mode: 'dummy' },
  );
  // 150 mana spent: 1400 % + floor(150 / 3) × 2 = 1500 % of max mana.
  near(source(r, 'archmageBook'), 15000);
});

test('0667 Dragon Blade stacks attack damage on consecutive hits', () => {
  const plain = simulateDps(build(), enemy(), { duration: 10, mode: 'dummy' });
  const stacked = simulateDps(
    build({ items: [item('item_0667', { ability_value_damage_pct_per_stack: 8, ability_max_stacks: 50 })] }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  // Ten attacks with 0…9 stacks: 10 000 + 8 % × 45 000.
  near(source(stacked, 'auto'), 13_600);
  assert.ok(source(stacked, 'auto') > source(plain, 'auto'));
});

test('0677 Lava Plate burns 2.5 % of max health every second', () => {
  const r = simulateDps(
    build({
      maxHealth: 10_000,
      items: [item('item_0677', { ability_max_health_damage_pct: 2.5, ability_interval: 1 })],
    }),
    enemy(),
    { duration: 3.1, mode: 'dummy' },
  );
  near(source(r, 'lavaPlate'), 750);
});

test('0644 lets poison ticks roll a magical crit', () => {
  const plain = simulateDps(
    build({
      totalAttributes: 1000,
      magicalCritChancePct: 100,
      items: [item('item_0166', { ability_poison_trigger_chance_pct: 100 })],
    }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  const cursed = simulateDps(
    build({
      totalAttributes: 1000,
      magicalCritChancePct: 100,
      items: [item('item_0166', { ability_poison_trigger_chance_pct: 100 }), item('item_0644', {})],
    }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  near(source(cursed, 'poison') / source(plain, 'poison'), 1.8, 1e-6);
});

test('0596 / 0630 blood rite gives its outgoing bonus on cooldown', () => {
  const plain = simulateDps(build(), enemy(), { duration: 30, mode: 'dummy' });
  const active = simulateDps(
    build({
      items: [item('item_0596', { ability_value_damage_amp_pct: 50, ability_duration: 6 }, 30)],
    }),
    enemy(),
    { duration: 30, mode: 'dummy', active: new Set(['item_0596']) },
  );
  near(source(active, 'auto'), source(plain, 'auto') * 1.1);
});

test('0668 beast ring gives +60 % attack damage on cooldown', () => {
  const plain = simulateDps(build(), enemy(), { duration: 50, mode: 'dummy' });
  const active = simulateDps(
    build({
      items: [item('item_0668', { ability_value_attack_damage_pct: 60, ability_duration: 10 }, 50)],
    }),
    enemy(),
    { duration: 50, mode: 'dummy', active: new Set(['item_0668']) },
  );
  near(source(active, 'auto'), source(plain, 'auto') * 1.12);
});

test('0421 Void Scale adds spell amplify on cooldown', () => {
  const plain = simulateDps(
    build({ totalAttributes: 1000, items: [item('item_0372', { ability_all_stats_damage_pct: 100 })] }),
    enemy(),
    { duration: 45, mode: 'dummy' },
  );
  const active = simulateDps(
    build({
      totalAttributes: 1000,
      items: [
        item('item_0372', { ability_all_stats_damage_pct: 100 }),
        item('item_0421', { ability_value_spell_amplify_pct: 50, ability_duration: 8 }, 45),
      ],
    }),
    enemy(),
    { duration: 45, mode: 'dummy', active: new Set(['item_0421']) },
  );
  assert.ok(source(active, 'omniStrike') > source(plain, 'omniStrike'));
});

test('0422 royal banner adds physical damage on cooldown', () => {
  const plain = simulateDps(build(), enemy(), { duration: 60, mode: 'dummy' });
  const active = simulateDps(
    build({
      items: [item('item_0422', { ability_value_physical_damage_add_pct: 40, ability_duration: 16 }, 60)],
    }),
    enemy(),
    { duration: 60, mode: 'dummy', active: new Set(['item_0422']) },
  );
  assert.ok(source(active, 'auto') > source(plain, 'auto'));
});

test('0663 potion resonance counts potion kinds and doubles during its active', () => {
  const potion = item('item_0663', {
    ability_value_final_damage_pct_per_potion: 5,
    ability_active_multiplier: 2,
    ability_duration: 10,
  }, 60);
  const noPotions = simulateDps(
    build({ potionKinds: 0, items: [potion] }),
    enemy(),
    { duration: 60, mode: 'dummy', active: new Set(['item_0663']) },
  );
  const twoKinds = simulateDps(
    build({ potionKinds: 2, items: [potion] }),
    enemy(),
    { duration: 60, mode: 'dummy', active: new Set(['item_0663']) },
  );
  // Two kinds × 5 %, doubled on the 10/60 active duty: 11.67 % final damage.
  near(source(twoKinds, 'auto'), source(noPotions, 'auto') * (1 + (10 * (1 + 1 / 6)) / 100));
});

test('0341 Black Hawk Crossbow volleys three all-stat hits on its cooldown', () => {
  const crossbow = item('item_0341', {
    ability_value_hit_count: 3,
    ability_value_all_stats_damage_pct: 60,
  }, 0.6);
  const r = simulateDps(
    build({ totalAttributes: 1000, attackSpeed: 100, items: [crossbow] }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  // 2 attacks/s but the 0.6 s cooldown admits every other attack: 10 volleys × 3 × 600.
  near(source(r, 'hawkCrossbow'), 18_000);
});

test('0468 Thunder Wrath adds strength damage per attack while its active runs', () => {
  const storm = item('item_0468', {
    ability_value_strength_damage_pct: 300,
    ability_storm_duration: 8,
  }, 25);
  const r = simulateDps(
    build({ totalStrength: 1000, attackSpeed: 100, items: [storm] }),
    enemy(),
    { duration: 10, mode: 'dummy', active: new Set(['item_0468']) },
  );
  // 20 attacks at 2 attacks/s; the 8 s active covers the 10 s window (duty 0.8).
  near(source(r, 'thunderstorm'), 20 * 3000 * 0.8);
});

test('0472 Thunder Knot procs 10 % of attacks for 200 % attack damage as magic', () => {
  const amulet = item('item_0472', {
    ability_trigger_chance_pct: 10,
    ability_attack_damage_pct: 200,
  }, 1);
  const r = simulateDps(
    build({ attackDamage: 1000, attackSpeed: 100, items: [amulet] }),
    enemy(),
    { duration: 60, mode: 'dummy' },
  );
  // 2 attacks/s, the 1 s cooldown admits 60 attempts; 10 % × 2000 magic.
  near(source(r, 'thunderBacklash'), 12_000);
});

test('0523 Swift Shadow Gloves proc every 800 units at 400 movement speed', () => {
  const gloves = item('item_0523', {
    ability_value_agility_damage_pct: 1000,
    ability_value_c_distance_per_stack: 800,
    ability_movespeed_threshold: 300,
    ability_bonus_movespeed_per_damage_pct: 3,
    ability_damage_amp_per_step_pct: 2,
  });
  const r = simulateDps(
    build({ totalAgility: 100, baseMoveSpeed: 400, items: [gloves] }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  // 400/800 = 0.5 procs/s; 100 × 1000 % × (1 + floor(100/3) × 2 %).
  near(source(r, 'afterimage'), 5 * 1000 * (1 + 66 / 100));
});

test('0568 Poison Merge amplifies every DOT by 25 % per DOT type on the target', () => {
  const bag = item('item_0659', { ability_burn_duration: 3, ability_trigger_interval: 1 });
  const merge = item('item_0568', { ability_value_dot_amp_per_dot_type: 25 });
  const plain = simulateDps(build({ attackSpeed: 100, items: [bag] }), enemy(), { duration: 10, mode: 'dummy' });
  const withMerge = simulateDps(build({ attackSpeed: 100, items: [bag, merge] }), enemy(), { duration: 10, mode: 'dummy' });
  near(source(withMerge, 'burn'), source(plain, 'burn') * 1.25);
});

test('0607 Seal of Curse assumes the 13-stack spell-damage cap', () => {
  const amulet = item('item_0472', { ability_trigger_chance_pct: 100, ability_attack_damage_pct: 200 }, 1);
  const seal = item('item_0607', { ability_amp_per_stack: 3, ability_value_max_stacks: 13 });
  const plain = simulateDps(build({ attackDamage: 1000, attackSpeed: 100, items: [amulet] }), enemy(), { duration: 10, mode: 'dummy' });
  const withSeal = simulateDps(build({ attackDamage: 1000, attackSpeed: 100, items: [amulet, seal] }), enemy(), { duration: 10, mode: 'dummy' });
  near(source(withSeal, 'thunderBacklash'), source(plain, 'thunderBacklash') * 1.39);
});

test('0345 Lightning Rod fires three decaying intelligence hits per successful cast', () => {
  const rod = item('item_0345', {
    ability_trigger_chance_pct: 100,
    ability_lightning_count: 3,
    ability_int_damage_pct: 120,
    ability_same_target_decay_pct: 50,
  });
  const r = simulateDps(
    build({ totalIntelligence: 1000, castsPerSecond: 1, items: [rod] }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  // 1000 × 120 % × (1 + 0.5 + 0.25) per cast × 10 casts.
  near(source(r, 'wandLightning'), 21_000);
});

test('0470 Eye of the Storm fires the stronger guaranteed cast lightning', () => {
  const eye = item('item_0470', {
    ability_lightning_count: 3,
    ability_value_int_damage_pct: 150,
    ability_value_c_same_target_decay_pct: 50,
  });
  const r = simulateDps(
    build({ totalIntelligence: 1000, castsPerSecond: 1, items: [eye] }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  // 1000 × 150 % × 1.75 per cast × 10 casts.
  near(source(r, 'eyeStorm'), 26_250);
});

test('0337 Archmage Mask averages its stacks and bursts every fifth cast', () => {
  const mask = item('item_0337', {
    ability_value_spell_amplify_pct_per_stack: 5,
    ability_max_stacks: 5,
    ability_value_burst_int_damage_pct: 300,
    ability_duration: 8,
  });
  const r = simulateDps(
    build({ totalIntelligence: 1000, castsPerSecond: 1, items: [mask] }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  // Avg 2 stacks = +10 % spell amp; 0.2 bursts/s × 3000 × 1.1 × 10 s.
  near(source(r, 'archmageBurst'), 6600);
});

test('0503 Charge Blade spends one charge per attack at a matching cast rate', () => {
  const blade = item('item_0503', {
    ability_value_empower_pct: 230,
    ability_value_max_charges: 3,
  });
  const r = simulateDps(
    build({ attackDamage: 1000, attackSpeed: 100, castsPerSecond: 2, items: [blade] }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  // 20 attacks × 230 % × 1000 physical.
  near(source(r, 'chargeBlade'), 46_000);
});

test('0602 Ring of Tides turns casts into four average Surge spell-amp stacks', () => {
  const ring = item('item_0602', {
    ability_surge_spell_amp: 4,
    ability_value_max_stacks: 10,
    ability_decay_interval: 2,
  });
  const amulet = item('item_0472', { ability_trigger_chance_pct: 100, ability_attack_damage_pct: 200 }, 1);
  const plain = simulateDps(build({ attackDamage: 1000, attackSpeed: 100, items: [amulet] }), enemy(), { duration: 10, mode: 'dummy' });
  const withRing = simulateDps(
    build({ attackDamage: 1000, attackSpeed: 100, castsPerSecond: 2, items: [amulet, ring] }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  // 2 casts/s × 2 s decay = 4 stacks = +16 % spell amp.
  near(source(withRing, 'thunderBacklash'), source(plain, 'thunderBacklash') * 1.16);
});

test('0670 Dragon Fang caps its final-damage stacks from the cast rate', () => {
  const fang = item('item_0670', {
    ability_final_damage_pct_per_cast: 10,
    ability_bonus_chance_pct: 25,
    ability_bonus_final_damage_pct: 10,
    ability_duration: 8,
    ability_value_final_damage_max_pct: 60,
  });
  const plain = simulateDps(build({ attackDamage: 1000, attackSpeed: 100 }), enemy(), { duration: 10, mode: 'dummy' });
  const withFang = simulateDps(
    build({ attackDamage: 1000, attackSpeed: 100, castsPerSecond: 1, items: [fang] }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  near(source(withFang, 'auto'), source(plain, 'auto') * 1.6);
});

test('0570 Crown of Curses turns five self-debuffs into 25 % omni crit', () => {
  const crown = item('item_0570', {
    ability_value_c_debuff_threshold: 5,
    ability_value_omni_crit_pct: 25,
  });
  const plain = simulateDps(build({ attackDamage: 1000, attackSpeed: 100 }), enemy(), { duration: 10, mode: 'dummy' });
  const cursed = simulateDps(
    build({ attackDamage: 1000, attackSpeed: 100, selfDebuffs: 5, items: [crown] }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  // 25 % omni crit at the 180 % crit multiplier: ×(1 + 0.25 × 0.8).
  near(source(cursed, 'auto'), source(plain, 'auto') * 1.2);
});

test('0604 Overheated Core turns buffs over nine stacks into spell amp', () => {
  const core = item('item_0604', { ability_value_spell_amp_per_stack: 6 });
  const amulet = item('item_0472', { ability_trigger_chance_pct: 100, ability_attack_damage_pct: 200 }, 1);
  const plain = simulateDps(build({ attackDamage: 1000, attackSpeed: 100, items: [amulet] }), enemy(), { duration: 10, mode: 'dummy' });
  const hot = simulateDps(
    build({ attackDamage: 1000, attackSpeed: 100, buffsOver9: 2, items: [amulet, core] }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  // Two buffs × 6 % = 12 % spell amp.
  near(source(hot, 'thunderBacklash'), source(plain, 'thunderBacklash') * 1.12);
});

test('0576 Crown of Cursed Fire adds outgoing damage per self-debuff', () => {
  const crown = item('item_0576', { ability_value_bonus_pct_per_debuff: 10 });
  const plain = simulateDps(build({ attackDamage: 1000, attackSpeed: 100 }), enemy(), { duration: 10, mode: 'dummy' });
  const cursed = simulateDps(
    build({ attackDamage: 1000, attackSpeed: 100, selfDebuffs: 3, items: [crown] }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  near(source(cursed, 'auto'), source(plain, 'auto') * 1.3);
});

// --- S4 (v1.532) arena gear -------------------------------------------------

test('0683 Echo Wheel: 35 % on attack, two passes of 250 % intelligence', () => {
  const wheel = item('item_0683', {
    ability_trigger_chance_pct: 35,
    ability_value_int_damage_pct: 250,
  }, 3);
  const r = simulateDps(
    build({ attackSpeed: 100, totalIntelligence: 1000, items: [wheel] }),
    enemy(),
    { duration: 30, mode: 'dummy' },
  );
  // aps 2, the 3 s cooldown caps the proc at 1/6 per attack; 10 procs × 2 × 2500.
  near(source(r, 'echoWheel'), 50_000);
});

test('0684 Lava Plow: movement charges 300 % AD line hits', () => {
  const plow = item('item_0684', {
    ability_value_c_distance_per_charge: 1200,
    ability_value_attack_damage_pct: 300,
  });
  const r = simulateDps(
    build({
      attackDamage: 1000,
      attackSpeed: 0,
      baseAttackTime: 1,
      baseMoveSpeed: 1200,
      averageMoveSpeed: 1200,
      noCrit: true,
      items: [plow],
    }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  // 1200 units/s is one charge per second, one attack per second: every attack spends one.
  near(source(r, 'lavaPlow'), 30_000);
});

test('0685 Oil Gauntlet: attacks add poison stacks', () => {
  const pipe = item('item_0685', {
    ability_trigger_chance_pct: 30,
    ability_poison_stack: 2,
    ability_value_all_stats_damage_pct: 300,
  }, 0.5);
  const r = simulateDps(
    build({ attackSpeed: 100, totalAttributes: 1000, items: [pipe] }),
    enemy(),
    { duration: 10, mode: 'dummy' },
  );
  assert.ok(source(r, 'poison') > 0, 'the stacks feed the poison tick');
});

test('0686 Storm Coil: an 8 s all-stat magic strike, +10 % on a normal target', () => {
  const coil = item('item_0686', {
    ability_value_all_stats_damage_pct: 600,
    ability_bonus_pct_per_enemy: 10,
    ability_bonus_max_pct: 100,
  }, 8);
  const r = simulateDps(
    build({ totalAttributes: 1000, items: [coil] }),
    enemy({ kind: 'normal' }),
    { duration: 24, mode: 'dummy' },
  );
  // First at 0.5 s, then every 8 s: 3 strikes × 600 % × 1.1.
  near(source(r, 'stormCoil'), 19_800);
});

test('0693 Gleam Edge: a cast arms the next attack for 200 % AD magic', () => {
  const edge = item('item_0693', { ability_value_attack_damage_pct: 200 }, 5);
  const r = simulateDps(
    build({ attackDamage: 1000, attackSpeed: 100, castsPerSecond: 1, items: [edge] }),
    enemy(),
    { duration: 30, mode: 'dummy' },
  );
  // One cast per second, the 5 s item cooldown caps it at 0.2/s; aps 2 means
  // the expected share of attacks is 0.1, each worth 2 × AD.
  near(source(r, 'gleamEdge'), 12_000);
});
