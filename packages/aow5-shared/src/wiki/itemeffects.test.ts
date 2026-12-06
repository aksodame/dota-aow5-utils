import assert from 'node:assert/strict';
import test from 'node:test';
import { applyEffects, effectOf, type DerivedTotals } from './itemeffects.ts';

/**
 * Scenarios run once through the partner wiki's `itemeffects.js` under Node;
 * `extra` is what it returned. The port must agree to the last digit — the
 * fixed point included.
 */
const derive = (P: Record<string, number>): DerivedTotals => {
  const m = (k: string) => 1 + ((P[k] ?? 0) + (P.all_all_stats_pct ?? 0)) / 100;
  const all = P.bonus_all_stats ?? 0;
  const str = (120 + (P.bonus_strength ?? 0) + all) * m('all_strength_pct');
  const agi = (90 + (P.bonus_agility ?? 0) + all) * m('all_agility_pct');
  const int = (80 + (P.bonus_intelligence ?? 0) + all) * m('all_intelligence_pct');
  return { str, agi, int, mana: 260 + (P.bonus_mana ?? 0) + int * 0.85 };
};

const SCENARIOS: Array<{ eq: Array<{ id: string; stats: Record<string, number> }>; extra: Record<string, number>; counted: Array<[string, boolean]> }> = [
  {
    "eq": [
      {
        "id": "item_0608",
        "stats": {
          "bonus_all_stats": 65,
          "all_all_stats_pct": 26,
          "ability_value_boost_pct": 43,
          "ability_value_c_reduce_pct": 12
        }
      },
      {
        "id": "item_0336",
        "stats": {
          "bonus_intelligence": 40,
          "bonus_mana": 600
        }
      },
      {
        "id": "item_0335",
        "stats": {
          "bonus_mana": 300
        }
      }
    ],
    "extra": {
      "bonus_intelligence": -22,
      "bonus_strength": 79,
      "bonus_agility": -18,
      "magical_damage_add_pct": 40,
      "bonus_health": 1334
    },
    "counted": [
      [
        "item_0608",
        true
      ],
      [
        "item_0336",
        true
      ],
      [
        "item_0335",
        true
      ]
    ]
  },
  {
    "eq": [
      {
        "id": "item_0876",
        "stats": {
          "physical_damage_add_pct": 20,
          "ability_value_convert_pct": 150
        }
      },
      {
        "id": "item_0100",
        "stats": {
          "physical_damage_add_pct": 15
        }
      },
      {
        "id": "item_0658",
        "stats": {
          "physical_crit_chance_pct": 30,
          "omni_crit_chance_pct": 5,
          "bonus_agility": 700
        }
      }
    ],
    "extra": {
      "physical_damage_add_pct": -35,
      "magical_damage_add_pct": 52.5,
      "physical_crit_chance_pct": -7,
      "magical_crit_chance_pct": 7
    },
    "counted": [
      [
        "item_0876",
        true
      ],
      [
        "item_0658",
        true
      ]
    ]
  },
  {
    "eq": [
      {
        "id": "item_0208",
        "stats": {
          "magical_lifesteal_pct": 12,
          "omni_lifesteal_pct": 4.5
        }
      },
      {
        "id": "item_0615",
        "stats": {}
      },
      {
        "id": "item_0737",
        "stats": {
          "bonus_strength": 300
        }
      },
      {
        "id": "item_0541",
        "stats": {}
      }
    ],
    "extra": {
      "magical_damage_add_pct": 41,
      "bonus_strength": 134,
      "bonus_agility": -13,
      "bonus_intelligence": -12
    },
    "counted": [
      [
        "item_0208",
        true
      ],
      [
        "item_0615",
        true
      ],
      [
        "item_0737",
        true
      ],
      [
        "item_0541",
        false
      ]
    ]
  }
];

test('effects match the partner wiki, fixed point included', () => {
  for (const { eq, extra, counted } of SCENARIOS) {
    const got = applyEffects(eq, derive);
    assert.deepEqual(got.extra, extra);
    assert.deepEqual(
      got.notes.map((n) => [n.itemId, n.facts !== null]),
      counted,
    );
  }
});

test('ancestors resolve to their base, by alias or through the fate stone', () => {
  assert.equal(effectOf('item_0608'), 'crown');
  assert.equal(effectOf('item_0737'), 'crown');
  assert.equal(effectOf('item_0100'), undefined);
  assert.equal(effectOf('item_9999', (id) => (id === 'item_9999' ? 'item_0335' : undefined)), 'arcaneCloak');
});

test('the codex is conditional and nothing else is', () => {
  const { notes } = applyEffects([{ id: 'item_0615', stats: {} }, { id: 'item_0335', stats: {} }], derive);
  assert.deepEqual(notes.map((n) => n.conditional), [true, false]);
});

test('Overflow turns physical crit above the cap into crit damage', () => {
  const got = applyEffects(
    [
      {
        id: 'item_0610',
        stats: {
          physical_crit_chance_pct: 124,
          ability_value_c_crit_cap_pct: 100,
          ability_overflow_per_step: 2,
          ability_value_crit_damage_per_step: 3,
        },
      },
    ],
    derive,
  );
  assert.equal(got.extra.crit_damage_pct, 36);
  assert.deepEqual(got.notes.find((n) => n.itemId === 'item_0610')?.facts, {
    kind: 'overcrit',
    total: 124,
    cap: 100,
    overflow: 24,
    step: 2,
    perStep: 3,
    amp: 36,
  });
  assert.equal(effectOf('item_0820'), 'overcrit');
});

test('Primal Crystal conversion happens before Overflow reads the crit chance', () => {
  const got = applyEffects(
    [
      {
        id: 'item_0610',
        stats: {
          physical_crit_chance_pct: 130,
          ability_value_c_crit_cap_pct: 100,
          ability_overflow_per_step: 2,
          ability_value_crit_damage_per_step: 3,
        },
      },
      { id: 'item_0658', stats: { bonus_agility: 600 } },
    ],
    derive,
  );
  // 658 converts 20% of 130 = 26 physical into magical, so 610 sees 104 and
  // adds floor((104 − 100) / 2) × 3 = 6, not 45 from the pre-conversion 130.
  assert.equal(got.extra.physical_crit_chance_pct, -26);
  assert.equal(got.extra.crit_damage_pct, 6);
});

test('Stonebreaker follows the script, not its −5 % tooltip', () => {
  const got = applyEffects([{ id: 'item_0239', stats: { ability_sdjd: 5 } }], derive);
  assert.equal(got.extra.attack_speed_pct, -10);
  assert.equal(got.extra.bonus_movespeed_pct, -10);
  assert.deepEqual(got.notes.find((n) => n.itemId === 'item_0239')?.facts, {
    kind: 'stoneGolem',
    attackSpeed: 10,
    moveSpeed: 10,
    tooltipPct: 5,
  });
});

test('Infinity turns both crit chances into crit damage', () => {
  const got = applyEffects(
    [
      {
        id: 'item_0368',
        stats: {
          physical_crit_chance_pct: 50,
          magical_crit_chance_pct: 20,
          omni_crit_chance_pct: 10,
          ability_value_crit_damage_convert_pct: 70,
        },
      },
    ],
    derive,
  );
  assert.equal(got.extra.crit_damage_pct, 63);
  assert.deepEqual(got.notes.find((n) => n.itemId === 'item_0368')?.facts, {
    kind: 'infinity',
    physical: 60,
    magical: 30,
    convert: 70,
    amp: 63,
  });
  assert.equal(effectOf('item_0779'), 'infinity');
});

test('the crown and king backpack auras reach their owner', () => {
  const got = applyEffects(
    [
      { id: 'item_0314', stats: { ability_aura_all_stats: 10 } },
      { id: 'item_0315', stats: { ability_value_aura_all_stats: 15 } },
    ],
    derive,
  );
  assert.equal(got.extra.bonus_all_stats, 25);
  assert.equal(effectOf('item_0314'), 'emperorCrown');
  assert.equal(effectOf('item_0315'), 'kingBackpack');
});

test('0442 Sage Cloak turns 120 % of the mana pool into health', () => {
  const got = applyEffects(
    [{ id: 'item_0442', stats: { ability_value_max_mana_to_health_pct: 120, bonus_mana: 32, bonus_intelligence: 50 } }],
    derive,
  );
  // mana = 260 + 32 + (80 + 50) × 0.85 = 402.5 → floor(402.5 × 1.2) = 483
  assert.equal(got.extra.bonus_health, 483);
  assert.deepEqual(got.notes.find((n) => n.itemId === 'item_0442')?.facts, {
    kind: 'sageCloak',
    hp: 483,
    pct: 120,
    mana: 402.5,
  });
});

test('0655 / 0882 Primal Blade adds agility-scaled attack damage', () => {
  const base = applyEffects(
    [{ id: 'item_0655', stats: { ability_value_agility_to_damage_pct: 100, bonus_agility: 42 } }],
    derive,
  );
  // 90 + 42 = 132 agility → 132 attack damage.
  assert.ok(Math.abs(base.extra.bonus_attack_damage! - 132) < 1e-9);
  const ancestor = applyEffects(
    [{ id: 'item_0882', stats: { ability_value_agility_to_damage_pct: 65, bonus_agility: 111 } }],
    derive,
  );
  // s3: 65 % of (90 + 111) = 130.65.
  assert.ok(Math.abs(ancestor.extra.bonus_attack_damage! - 130.65) < 1e-9);
  assert.equal(effectOf('item_0882'), 'primalBlade');
});

test('S4 0695/0901 and 0697/0903 reuse the essence passives', () => {
  assert.equal(effectOf('item_0695'), 'primalBlade');
  assert.equal(effectOf('item_0901'), 'primalBlade');
  assert.equal(effectOf('item_0697'), 'primalCrystal');
  assert.equal(effectOf('item_0903'), 'primalCrystal');
  const blade = applyEffects(
    [{ id: 'item_0695', stats: { ability_value_agility_to_damage_pct: 60, bonus_agility: 100 } }],
    derive,
  );
  // 90 + 100 = 190 agility → 114 attack damage.
  assert.ok(Math.abs(blade.extra.bonus_attack_damage! - 114) < 1e-9);
});

test('level-7 conversions read their own rolls and the panel totals', () => {
  const crit = applyEffects(
    [
      {
        id: 'item_0401',
        stats: {
          evasion_pct: 30,
          ability_evasion_step_pct: 1,
          ability_value_crit_damage_per_step_pct: 1,
          ability_value_crit_damage_max_pct: 60,
        },
      },
    ],
    derive,
  );
  assert.equal(crit.extra.crit_damage_pct, 30);

  const armour = applyEffects(
    [
      {
        id: 'item_0536',
        stats: {
          bonus_armor: 60,
          ability_value_c_armor_step: 10,
          ability_outgoing_damage_pct_per_step: 1,
          ability_value_outgoing_damage_max_pct: 50,
        },
      },
    ],
    derive,
  );
  assert.equal(armour.extra.outgoing_damage_pct_2, 6);

  const mana = applyEffects(
    [
      {
        id: 'item_0537',
        stats: { bonus_intelligence: 50, ability_value_mana_per_int: 0.8 },
      },
    ],
    derive,
  );
  // int = 80 + 50 = 130 → 104 mana.
  assert.equal(mana.extra.bonus_mana, 104);

  const ring = applyEffects(
    [
      {
        id: 'item_0545',
        stats: {
          bonus_mana: 272,
          ability_value_crit_pct_per_300_mana: 5,
          ability_value_crit_cap_pct: 50,
        },
      },
    ],
    derive,
  );
  // mana = 260 + 272 + 80 × 0.85 = 600 → 10 % magic crit.
  assert.equal(ring.extra.magical_crit_chance_pct, 10);

  const eater = applyEffects(
    [
      {
        id: 'item_0543',
        stats: {
          bonus_mana: 272,
          ability_mana_step: 300,
          ability_value_magical_lifesteal_per_mana_step: 10,
          ability_value_magical_lifesteal_cap_pct: 50,
          ability_value_c_lifesteal_reduce_pct: 60,
        },
      },
    ],
    derive,
  );
  assert.equal(eater.extra.magical_lifesteal_pct, 20);
  assert.equal(eater.extra.lifesteal_amp_pct, -60);

  const overflow = applyEffects(
    [
      {
        id: 'item_0599',
        stats: {
          evasion_pct: 70,
          ability_value_c_evasion_threshold_pct: 50,
          ability_value_dmg_per_evasion_pct: 1.5,
        },
      },
    ],
    derive,
  );
  assert.equal(overflow.extra.outgoing_damage_pct, 30);

  const cdr = applyEffects(
    [
      {
        id: 'item_0612',
        stats: {
          cooldown_reduction_pct: 50,
          ability_value_c_overflow_threshold_pct: 30,
          ability_value_convert_per_pct: 2,
        },
      },
    ],
    derive,
  );
  assert.equal(cdr.extra.spell_amplify_pct, 40);
});
