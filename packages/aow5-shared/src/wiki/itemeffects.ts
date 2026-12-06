/**
 * Item passives that change the character panel itself — conversions, and
 * grants that scale with mana or attributes — for the wiki's stats calculator.
 *
 * The partner wiki's `itemeffects.js`. These can be counted without a fight,
 * from the build's stats alone; the formulas were read from the items' scripts
 * and checked against their texts. Procs, stacks and anything else that needs
 * combat are *not* here: the calculator lists those as "not on the panel".
 *
 * **Parameters come from the copy.** Each effect reads its numbers from the
 * pool's `ability_*` keys — the values the item editor's step chips hold — so
 * picking a better roll of a parameter (the crown's +32% → +43%) changes the
 * result. A fallback is used only when the pool has no such key.
 *
 * **Fixed point.** Effects depend on totals (mana, attributes) and totals on
 * effects (the crown adds attributes, +int → mana → the sage's boots), so the
 * pass runs up to four times until the deltas stop changing. Each effect sees
 * the pool *without its own previous deltas*: the prism and the crystal read
 * the very stats they change, and the crown must see the total "before its own
 * grant", as its script does.
 *
 * Notes come back as numbers, not sentences — the page words them in the
 * reader's language.
 */

/** Totals an effect may depend on, derived from a pool by the caller. */
export interface DerivedTotals {
  str: number;
  agi: number;
  int: number;
  mana: number;
}

export type EffectId =
  | 'prism'
  | 'crown'
  | 'sageBoots'
  | 'arcaneCloak'
  | 'sageCloak'
  | 'primalBlade'
  | 'nullifier'
  | 'primalCrystal'
  | 'overcrit'
  | 'infinity'
  | 'usurerCodex'
  | 'stoneGolem'
  | 'emperorCrown'
  | 'kingBackpack'
  | 'critEvasion'
  | 'armorToDamage'
  | 'wizardMana'
  | 'manaCritRing'
  | 'magicEater'
  | 'evasionOverflow'
  | 'cdrOverflow'
  // Level 8 (v1.523)
  | 'paladinArmor'
  | 'poisonCurse'
  | 'selfPoison'
  | 'lifestealDamage'
  | 'critModes'
  | 'sniperFocus';

/** What one effect did on the last pass, for the page to put into words. */
export type EffectFacts =
  | { kind: 'prism'; moved: number; gained: number; pct: number }
  | {
      kind: 'crown';
      boost: number;
      reduce: number;
      /** 0 strength, 1 agility, 2 intelligence. */
      best: 0 | 1 | 2;
      /** Signed grant per attribute, str/agi/int. */
      grants: [number, number, number];
    }
  | { kind: 'sageBoots'; pct: number; extra: number; threshold: number; per: number; step: number; cap: number }
  | { kind: 'arcaneCloak'; hp: number }
  | { kind: 'sageCloak'; hp: number; pct: number; mana: number }
  | { kind: 'primalBlade'; ad: number; pct: number; agi: number }
  | { kind: 'nullifier'; pct: number; lifesteal: number; step: number; per: number; cap: number }
  | { kind: 'primalCrystal'; total: number; moved: number; gained: number; convert: number; agi: number; stepAgi: number; perPct: number; cap: number }
  | { kind: 'overcrit'; total: number; cap: number; overflow: number; step: number; perStep: number; amp: number }
  | { kind: 'infinity'; physical: number; magical: number; convert: number; amp: number }
  | { kind: 'usurerCodex'; amp: number }
  | { kind: 'stoneGolem'; attackSpeed: number; moveSpeed: number; tooltipPct: number }
  | { kind: 'allStatsAura'; stats: number }
  | { kind: 'critEvasion'; amp: number; evasion: number; step: number; per: number; cap: number }
  | { kind: 'armorToDamage'; amp: number; armor: number; step: number; per: number; cap: number }
  | { kind: 'wizardMana'; mana: number; int: number; per: number }
  | { kind: 'manaCritRing'; amp: number; mana: number; per300: number; cap: number }
  | { kind: 'magicEater'; amp: number; mana: number; step: number; per: number; cap: number; reduce: number }
  | { kind: 'evasionOverflow'; amp: number; evasion: number; threshold: number; per: number }
  | { kind: 'cdrOverflow'; amp: number; cdr: number; threshold: number; rate: number }
  | { kind: 'paladinArmor'; cut: number; shield: number; health: number }
  | { kind: 'poisonCurse'; reduce: number }
  | { kind: 'selfPoison'; stacks: number; amp: number }
  | { kind: 'lifestealDamage'; pct: number; bonus: number; cap: number }
  | { kind: 'critModes'; magic: number }
  | { kind: 'sniperFocus'; pct: number };

export interface EffectNote {
  itemId: string;
  effect: EffectId;
  /** Holds only under a condition (the codex: while the debt lasts). */
  conditional: boolean;
  /** Null when the effect did nothing with this build (no physical damage to convert, …). */
  facts: EffectFacts | null;
}

type Pool = Record<string, number>;

const param = (P: Pool, key: string, fallback: number): number => {
  const v = P[key];
  return v === undefined || !Number.isFinite(v) ? fallback : v;
};
const add = (P: Pool, key: string, delta: number): void => {
  P[key] = (P[key] ?? 0) + delta;
};

/**
 * The game's `GetTotalCritChancePct(type, omni)` as the item scripts use it:
 * the type's own chance plus the omni chance. The base 5% attack crit is not
 * part of this helper — the damage pipeline combines it with the type chance
 * only when it rolls the hit (`ProcessCriticalStrike`), while item effects such
 * as Overflow read the summed stat before that roll.
 */
export function totalCritChancePct(typePct: number, omniPct: number): number {
  return (Number.isFinite(typePct) ? typePct : 0) + (Number.isFinite(omniPct) ? omniPct : 0);
}

interface EffectDef {
  conditional?: true;
  apply(P: Pool, D: DerivedTotals): EffectFacts | null;
}

const REG: Record<EffectId, EffectDef> = {
  // Prism of Transmutation: moves ALL physical damage % into magical, with a
  // premium. physical −= c, magical += c × convert_pct/100.
  prism: {
    apply(P) {
      const c = Math.max(0, P.physical_damage_add_pct ?? 0);
      if (!c) return null;
      const pct = param(P, 'ability_value_convert_pct', 120);
      add(P, 'physical_damage_add_pct', -c);
      add(P, 'magical_damage_add_pct', (c * pct) / 100);
      return { kind: 'prism', moved: c, gained: (c * pct) / 100, pct };
    },
  },

  // Crown of Paranoia: the highest attribute gains boost% of its total, the
  // other two lose reduce%. grant = floor(total × pct/100 / (1 + attr% /100)).
  crown: {
    apply(P, D) {
      const boost = param(P, 'ability_value_boost_pct', 32);
      const reduce = param(P, 'ability_value_c_reduce_pct', 15);
      const rows = [
        ['bonus_strength', D.str, 'all_strength_pct'],
        ['bonus_agility', D.agi, 'all_agility_pct'],
        ['bonus_intelligence', D.int, 'all_intelligence_pct'],
      ] as const;
      const raw = rows.map(([, v]) => Math.max(0, v || 0));
      const best = raw.indexOf(Math.max(...raw)) as 0 | 1 | 2;
      const grants: [number, number, number] = [0, 0, 0];
      rows.forEach(([key, , pctKey], n) => {
        const pct = n === best ? boost : reduce;
        // "% to all attributes" adds to the attribute's own percentage in the script.
        const mult = 1 + ((P[pctKey] ?? 0) + (P.all_all_stats_pct ?? 0)) / 100;
        const grant = Math.floor((raw[n]! * Math.max(0, pct)) / 100 / mult);
        const signed = n === best ? grant : -grant;
        if (grant) add(P, key, signed);
        grants[n] = signed;
      });
      return { kind: 'crown', boost, reduce, best, grants };
    },
  },

  // Sage's Boots: magic damage % from mana above a threshold.
  // min(cap, floor((mana − threshold) / per) × step).
  sageBoots: {
    apply(P, D) {
      const threshold = param(P, 'ability_mana_threshold', 250);
      const per = Math.max(1, param(P, 'ability_value_c_mana_per_magic_damage_pct', 15));
      const step = param(P, 'ability_bonus_magic_damage_pct_per_step', 1);
      const cap = param(P, 'ability_value_bonus_magic_damage_pct_max', 40);
      const extra = Math.max(0, (D.mana || 0) - threshold);
      const pct = Math.min(cap, Math.floor(extra / per) * step);
      if (pct <= 0) return null;
      add(P, 'magical_damage_add_pct', pct);
      return { kind: 'sageBoots', pct, extra: Math.floor(extra), threshold, per, step, cap };
    },
  },

  // Arcane Cloak: health equal to the mana pool. bonus_health = floor(mana).
  arcaneCloak: {
    apply(P, D) {
      const hp = Math.floor(Math.max(0, D.mana || 0));
      if (hp <= 0) return null;
      add(P, 'bonus_health', hp);
      return { kind: 'arcaneCloak', hp };
    },
  },

  // Sage's Cloak (0442): health from the mana pool at its own percentage.
  // bonus_health = floor(max_mana × ability_value_max_mana_to_health_pct / 100).
  sageCloak: {
    apply(P, D) {
      const mana = Math.max(0, D.mana || 0);
      const pct = Math.max(0, param(P, 'ability_value_max_mana_to_health_pct', 120));
      const hp = Math.floor((mana * pct) / 100);
      if (hp <= 0) return null;
      add(P, 'bonus_health', hp);
      return { kind: 'sageCloak', hp, pct, mana };
    },
  },

  // Primal Blade (0655) and its ancestor (0882): total agility becomes extra
  // attack damage through GetAttributeBonus — bonus_attack_damage = agility × pct/100.
  primalBlade: {
    apply(P, D) {
      const agi = Math.max(0, D.agi || 0);
      const pct = Math.max(0, param(P, 'ability_value_agility_to_damage_pct', 100));
      const ad = (agi * pct) / 100;
      if (ad <= 0) return null;
      add(P, 'bonus_attack_damage', ad);
      return { kind: 'primalBlade', ad, pct, agi };
    },
  },

  // Nullifier: magic damage % from magical (and omni) lifesteal.
  // min(cap, floor(lifesteal / step) × per).
  nullifier: {
    apply(P) {
      const step = Math.max(1, param(P, 'ability_lifesteal_step_pct', 1));
      const per = param(P, 'ability_value_damage_bonus_per_step_pct', 1);
      const cap = param(P, 'ability_value_damage_bonus_max_pct', 30);
      const lifesteal = (P.magical_lifesteal_pct ?? 0) + (P.omni_lifesteal_pct ?? 0);
      const pct = Math.min(cap, Math.floor(lifesteal / step) * per);
      if (pct <= 0) return null;
      add(P, 'magical_damage_add_pct', pct);
      return { kind: 'nullifier', pct, lifesteal, step, per, cap };
    },
  },

  // Primal Crystal: part of physical + omni crit chance becomes magical crit.
  // convert = min(cap, floor(agi / stepAgi) × perPct); magic += total × convert/100,
  // physical −= total × min(100, convert)/100.
  primalCrystal: {
    apply(P, D) {
      const stepAgi = Math.max(1, param(P, 'ability_value_c_agility_per_step', 300));
      const perPct = param(P, 'ability_value_crit_convert_pct_per_step', 10);
      const cap = param(P, 'ability_value_crit_convert_cap_pct', 100);
      const total = (P.physical_crit_chance_pct ?? 0) + (P.omni_crit_chance_pct ?? 0);
      const convert = Math.min(cap, Math.floor((D.agi || 0) / stepAgi) * perPct);
      if (!total || convert <= 0) return null;
      const moved = (total * Math.min(100, convert)) / 100;
      const gained = (total * convert) / 100;
      add(P, 'physical_crit_chance_pct', -moved);
      add(P, 'magical_crit_chance_pct', gained);
      return { kind: 'primalCrystal', total, moved, gained, convert, agi: Math.floor(D.agi || 0), stepAgi, perPct, cap };
    },
  },

  // Overflow (item_0610 / ancestor 0820): the physical crit chance above the
  // cap becomes crit damage — floor((total − cap) / step) × perStep. The script
  // reads `physical_crit_chance_pct + omni_crit_chance_pct` every 0.3 s, so in
  // the fixed point it must see Primal Crystal's conversion and vice versa.
  overcrit: {
    apply(P) {
      const cap = Math.max(1, param(P, 'ability_value_c_crit_cap_pct', 100));
      const step = Math.max(1, param(P, 'ability_overflow_per_step', 2));
      const perStep = Math.max(0, param(P, 'ability_value_crit_damage_per_step', 3));
      const total = totalCritChancePct(P.physical_crit_chance_pct ?? 0, P.omni_crit_chance_pct ?? 0);
      const overflow = Math.max(0, Math.floor(total - cap));
      const amp = Math.floor(overflow / step) * perStep;
      if (amp <= 0) return null;
      add(P, 'crit_damage_pct', amp);
      return { kind: 'overcrit', total, cap, overflow, step, perStep, amp };
    },
  },

  // Infinity (item_0368 / ancestor 0779): both the physical and the magical
  // total crit chance turn into crit damage, so omni counts in both halves.
  infinity: {
    apply(P) {
      const convert = param(P, 'ability_value_crit_damage_convert_pct', 70);
      const physical = totalCritChancePct(P.physical_crit_chance_pct ?? 0, P.omni_crit_chance_pct ?? 0);
      const magical = totalCritChancePct(P.magical_crit_chance_pct ?? 0, P.omni_crit_chance_pct ?? 0);
      const amp = ((physical + magical) * convert) / 100;
      if (amp <= 0) return null;
      add(P, 'crit_damage_pct', amp);
      return { kind: 'infinity', physical, magical, convert, amp };
    },
  },

  // Stonebreaker (0239): the script hardcodes −10 % attack speed and −10 %
  // movement; the tooltip and `ability_sdjd` say only −5 % movement.
  stoneGolem: {
    apply(P) {
      add(P, 'attack_speed_pct', -10);
      add(P, 'bonus_movespeed_pct', -10);
      return { kind: 'stoneGolem', attackSpeed: 10, moveSpeed: 10, tooltipPct: param(P, 'ability_sdjd', 5) };
    },
  },

  // Usurer's Codex: magic damage % while the "debt" lasts (it grows with each
  // spell cast). Out of combat there is no debt, so it counts — with a caveat.
  usurerCodex: {
    conditional: true,
    apply(P) {
      const amp = param(P, 'ability_value_magic_amp_pct', 25);
      if (amp <= 0) return null;
      add(P, 'magical_damage_add_pct', amp);
      return { kind: 'usurerCodex', amp };
    },
  },

  // 0314 / 0315: a friendly aura that also lands on its owner. The panel is
  // the hero's own, so the aura value is added to all stats.
  emperorCrown: {
    apply(P) {
      const stats = param(P, 'ability_aura_all_stats', 10);
      if (stats <= 0) return null;
      add(P, 'bonus_all_stats', stats);
      return { kind: 'allStatsAura', stats };
    },
  },
  kingBackpack: {
    apply(P) {
      const stats = param(P, 'ability_value_aura_all_stats', 15);
      if (stats <= 0) return null;
      add(P, 'bonus_all_stats', stats);
      return { kind: 'allStatsAura', stats };
    },
  },

  // 0401 / 0639: every point of evasion becomes crit damage, capped.
  critEvasion: {
    apply(P) {
      const step = Math.max(0.01, param(P, 'ability_evasion_step_pct', 1));
      const per = Math.max(
        0,
        param(P, 'ability_value_crit_damage_per_step_pct', param(P, 'ability_crit_damage_per_step_pct', 1)),
      );
      const cap = Math.max(
        0,
        param(P, 'ability_value_crit_damage_max_pct', param(P, 'ability_crit_damage_max_pct', 60)),
      );
      const evasion = Math.max(0, P.evasion_pct ?? 0);
      const amp = Math.min(cap, Math.floor(evasion / step) * per);
      if (amp <= 0) return null;
      add(P, 'crit_damage_pct', amp);
      return { kind: 'critEvasion', amp, evasion, step, per, cap };
    },
  },

  // 0536: armour turns into final damage while the wearer takes more damage.
  armorToDamage: {
    apply(P) {
      const step = Math.max(1, param(P, 'ability_value_c_armor_step', 10));
      const per = Math.max(0, param(P, 'ability_outgoing_damage_pct_per_step', 1));
      const cap = Math.max(0, param(P, 'ability_value_outgoing_damage_max_pct', 50));
      const armor = Math.max(0, P.bonus_armor ?? 0);
      const amp = Math.min(cap, Math.floor(armor / step) * per);
      if (amp <= 0) return null;
      add(P, 'outgoing_damage_pct_2', amp);
      return { kind: 'armorToDamage', amp, armor, step, per, cap };
    },
  },

  // 0537: every point of intelligence adds a fraction of a point of mana.
  wizardMana: {
    apply(P, D) {
      const per = Math.max(0, param(P, 'ability_value_mana_per_int', 0.8));
      const int = Math.max(0, D.int || 0);
      const mana = int * per;
      if (mana <= 0) return null;
      add(P, 'bonus_mana', mana);
      return { kind: 'wizardMana', mana, int, per };
    },
  },

  // 0545: mana above the step grants magical crit chance, capped.
  manaCritRing: {
    apply(P, D) {
      const per300 = Math.max(0, param(P, 'ability_value_crit_pct_per_300_mana', 5));
      const cap = Math.max(0, param(P, 'ability_value_crit_cap_pct', 50));
      const mana = Math.max(0, D.mana || 0);
      const amp = Math.min(cap, (mana / 300) * per300);
      if (amp <= 0) return null;
      add(P, 'magical_crit_chance_pct', amp);
      return { kind: 'manaCritRing', amp, mana, per300, cap };
    },
  },

  // 0543 / 0625: mana turns into magical lifesteal while all lifesteal heals
  // are reduced by a flat percentage.
  magicEater: {
    apply(P, D) {
      const step = Math.max(1, param(P, 'ability_mana_step', 300));
      const per = Math.max(
        0,
        param(P, 'ability_value_magical_lifesteal_per_mana_step', param(P, 'ability_magical_lifesteal_per_mana_step', 10)),
      );
      const cap = Math.max(
        0,
        param(P, 'ability_value_magical_lifesteal_cap_pct', param(P, 'ability_magical_lifesteal_cap_pct', 50)),
      );
      const reduce = Math.max(
        0,
        param(P, 'ability_value_c_lifesteal_reduce_pct', param(P, 'ability_c_lifesteal_reduce_pct', 60)),
      );
      const mana = Math.max(0, D.mana || 0);
      const amp = Math.min(cap, (mana / step) * per);
      if (amp <= 0 && reduce <= 0) return null;
      if (amp > 0) add(P, 'magical_lifesteal_pct', amp);
      if (reduce > 0) add(P, 'lifesteal_amp_pct', -reduce);
      return { kind: 'magicEater', amp, mana, step, per, cap, reduce };
    },
  },

  // 0599 / 0700: evasion above a threshold becomes outgoing damage.
  evasionOverflow: {
    apply(P) {
      const threshold = Math.max(
        0,
        param(P, 'ability_value_c_evasion_threshold_pct', param(P, 'ability_c_evasion_threshold_pct', 50)),
      );
      const per = Math.max(
        0,
        param(P, 'ability_value_dmg_per_evasion_pct', param(P, 'ability_dmg_per_evasion_pct', 1.5)),
      );
      const evasion = Math.max(0, P.evasion_pct ?? 0);
      const amp = Math.max(0, evasion - threshold) * per;
      if (amp <= 0) return null;
      add(P, 'outgoing_damage_pct', amp);
      return { kind: 'evasionOverflow', amp, evasion, threshold, per };
    },
  },

  // 0612: cooldown reduction above a threshold becomes spell damage.
  cdrOverflow: {
    apply(P) {
      const threshold = Math.max(0, param(P, 'ability_value_c_overflow_threshold_pct', 30));
      const rate = Math.max(0, param(P, 'ability_value_convert_per_pct', 2));
      const cdr = Math.max(0, P.cooldown_reduction_pct ?? 0);
      const amp = Math.floor(Math.max(0, cdr - threshold) * rate);
      if (amp <= 0) return null;
      add(P, 'spell_amplify_pct', amp);
      return { kind: 'cdrOverflow', amp, cdr, threshold, rate };
    },
  },

  // 0609 / 0634: cut raw max health and turn the cut into an energy shield.
  paladinArmor: {
    apply(P) {
      const cutPct = Math.min(
        99,
        Math.max(
          0,
          param(P, 'ability_value_health_cut_pct', param(P, 'ability_health_cut_pct', 40)),
        ),
      );
      const convert = Math.max(
        0,
        param(
          P,
          'ability_value_shield_convert_pct',
          param(P, 'ability_shield_convert_pct', 120),
        ),
      );
      const raw = Math.max(0, P.bonus_health ?? 0);
      const cut = (raw * cutPct) / 100;
      if (cut <= 0) return null;
      const shield = (cut * convert) / 100;
      add(P, 'bonus_health', -cut);
      add(P, 'base_energy_shield', shield);
      return { kind: 'paladinArmor', cut, shield, health: raw - cut };
    },
  },

  // 0644 / 0645: the wearer's poison damage is reduced (and may crit; the
  // engine reads the crit part from the item itself).
  poisonCurse: {
    apply(P) {
      const reduce = Math.max(
        0,
        param(
          P,
          'ability_value_c_poison_damage_reduction_pct',
          param(P, 'ability_c_poison_damage_reduction_pct', 0),
        ),
      );
      if (reduce <= 0) return null;
      add(P, 'poison_outgoing_damage_pct', -reduce);
      return { kind: 'poisonCurse', reduce };
    },
  },

  // 0661: ten permanent self-poison stacks, +1 % outgoing per stack.
  selfPoison: {
    apply(P) {
      const stacks = Math.max(0, Math.floor(param(P, 'ability_permanent_poison_stacks', 10)));
      const perStack = Math.max(0, param(P, 'ability_value_damage_pct_per_poison_stack', 1));
      const amp = stacks * perStack;
      if (amp <= 0) return null;
      add(P, 'outgoing_damage_pct', amp);
      return { kind: 'selfPoison', stacks, amp };
    },
  },

  // 0399 / 0811: physical lifesteal becomes final damage, +1 % per 1 %, cap 50.
  lifestealDamage: {
    apply(P) {
      const step = Math.max(1, param(P, 'ability_lifesteal_step_pct', 1));
      const per = Math.max(0, param(P, 'ability_value_damage_bonus_per_step_pct', 1));
      const cap = Math.max(0, param(P, 'ability_value_damage_bonus_max_pct', 50));
      const pct = Math.max(0, P.physical_lifesteal_pct ?? 0);
      const bonus = Math.min(cap, Math.floor(pct / step) * per);
      if (bonus <= 0) return null;
      add(P, 'outgoing_damage_pct_2', bonus);
      return { kind: 'lifestealDamage', pct, bonus, cap };
    },
  },

  // 0669: above 60 % health the item adds magical damage; the low-health
  // crit-doubling mode is a DPS-tab toggle, not a panel stat.
  critModes: {
    apply(P) {
      const magic = Math.max(0, param(P, 'ability_value_magic_damage_pct', 30));
      if (magic <= 0) return null;
      add(P, 'magical_damage_add_pct', magic);
      return { kind: 'critModes', magic };
    },
  },

  // 0374: standing still for two seconds grants the focus buff. The DPS tab
  // assumes the reader is standing, so the bonus is always on.
  sniperFocus: {
    apply(P) {
      const pct = Math.max(0, param(P, 'ability_value_damage_amp_pct', 12));
      if (pct <= 0) return null;
      add(P, 'outgoing_damage_pct', pct);
      return { kind: 'sniperFocus', pct };
    },
  },
};

/**
 * Level-6 set membership, copied from the scripts' whitelists
 * (`shared/bleed_set.lua`, `shadow_set.lua`, `sage_set.lua`,
 * `lionheart_set.lua`). The descriptions say "an item whose name contains …",
 * but the game counts these exact ids; the calculator must too.
 */
export const SET_ITEMS = {
  bleed: ['item_0467', 'item_0502', 'item_0516', 'item_0841', 'item_0847', 'item_0761'],
  shadow: [
    'item_0360',
    'item_0404',
    'item_0523',
    'item_0651',
    'item_0445',
    'item_0718',
    'item_0837',
    'item_0764',
    'item_0879',
    'item_0860',
  ],
  sage: [
    'item_0456',
    'item_0336',
    'item_0442',
    'item_0526',
    'item_0384',
    'item_0724',
    'item_0716',
    'item_0839',
    'item_0765',
    'item_0807',
  ],
  lionheart: [
    'item_0329',
    'item_0460',
    'item_0396',
    'item_0527',
    'item_0385',
    'item_0536',
    'item_0714',
    'item_0726',
    'item_0808',
    'item_0766',
    'item_0858',
    'item_0787',
  ],
} as const;

/** The base item of each modelled effect. */
export const EFFECT_ITEMS: Readonly<Record<string, EffectId>> = {
  item_0541: 'prism',
  item_0608: 'crown',
  item_0336: 'sageBoots',
  item_0335: 'arcaneCloak',
  item_0442: 'sageCloak',
  item_0655: 'primalBlade',
  item_0695: 'primalBlade',
  item_0882: 'primalBlade',
  item_0208: 'nullifier',
  item_0658: 'primalCrystal',
  item_0697: 'primalCrystal',
  item_0610: 'overcrit',
  item_0368: 'infinity',
  item_0615: 'usurerCodex',
  item_0239: 'stoneGolem',
  item_0314: 'emperorCrown',
  item_0315: 'kingBackpack',
  item_0401: 'critEvasion',
  item_0639: 'critEvasion',
  item_0536: 'armorToDamage',
  item_0537: 'wizardMana',
  item_0545: 'manaCritRing',
  item_0543: 'magicEater',
  item_0625: 'magicEater',
  item_0599: 'evasionOverflow',
  item_0700: 'evasionOverflow',
  item_0612: 'cdrOverflow',
  item_0399: 'lifestealDamage',
  item_0609: 'paladinArmor',
  item_0634: 'paladinArmor',
  item_0644: 'poisonCurse',
  item_0645: 'poisonCurse',
  item_0661: 'selfPoison',
  item_0669: 'critModes',
  item_0374: 'sniperFocus',
};

/** Ancestral item → its base item: an ancestor carries the base's passive with its own numbers. */
export const EFFECT_ALIASES: Readonly<Record<string, string>> = {
  item_0876: 'item_0541',
  item_0737: 'item_0608',
  item_0716: 'item_0336',
  item_0830: 'item_0208',
  item_0884: 'item_0658',
  item_0820: 'item_0610',
  item_0779: 'item_0368',
  item_0783: 'item_0401',
  item_0787: 'item_0536',
  item_0788: 'item_0537',
  item_0791: 'item_0545',
  item_0790: 'item_0543',
  item_0797: 'item_0599',
  item_0798: 'item_0612',
  item_0811: 'item_0399',
  item_0819: 'item_0609',
  item_0822: 'item_0644',
  item_0890: 'item_0661',
  item_0898: 'item_0669',
  item_0901: 'item_0695',
  item_0903: 'item_0697',
};

/**
 * The effect an item carries, or undefined. `baseOf` resolves an ancestral
 * item to its base through the fate stone (`stoneLinks`), for an ancestor the
 * alias table does not name.
 */
export function effectOf(itemId: string, baseOf?: (id: string) => string | undefined): EffectId | undefined {
  const direct = EFFECT_ITEMS[itemId];
  if (direct !== undefined) return direct;
  const alias = EFFECT_ALIASES[itemId];
  if (alias !== undefined) return EFFECT_ITEMS[alias];
  const base = baseOf?.(itemId);
  return base !== undefined ? EFFECT_ITEMS[base] : undefined;
}

export interface EffectsResult {
  /** What to add to the summed item stats. */
  extra: Record<string, number>;
  notes: EffectNote[];
}

/** How many passes the fixed point is given. */
export const EFFECT_PASSES = 4;

/**
 * Runs every modelled effect of the equipped items over their summed stats.
 *
 * `equipped` is each item's id with its stats (already rolled, fate stone
 * included); `derive` turns a pool into the totals effects read.
 */
export function applyEffects(
  equipped: ReadonlyArray<{ id: string; stats: Record<string, number> }>,
  derive: (pool: Record<string, number>) => DerivedTotals,
  baseOf?: (id: string) => string | undefined,
): EffectsResult {
  const base: Pool = {};
  for (const e of equipped) for (const [k, v] of Object.entries(e.stats)) base[k] = (base[k] ?? 0) + v;

  const items = equipped
    .map((e) => ({ id: e.id, effect: effectOf(e.id, baseOf) }))
    .filter((x): x is { id: string; effect: EffectId } => x.effect !== undefined);
  if (items.length === 0) return { extra: {}, notes: [] };

  let deltas: Pool[] = items.map(() => ({}));
  let notes: EffectNote[] = [];
  for (let pass = 0; pass < EFFECT_PASSES; pass++) {
    const next: Pool[] = items.map(() => ({}));
    notes = [];
    items.forEach(({ id, effect }, idx) => {
      const P: Pool = { ...base };
      deltas.forEach((d, j) => {
        if (j !== idx) for (const [k, v] of Object.entries(d)) P[k] = (P[k] ?? 0) + v;
      });
      const D = derive(P);
      const def = REG[effect];
      const before: Pool = { ...P };
      const facts = def.apply(P, D);
      for (const [k, v] of Object.entries(P)) {
        const d = v - (before[k] ?? 0);
        if (d) next[idx]![k] = d;
      }
      notes.push({ itemId: id, effect, conditional: def.conditional === true, facts });
    });
    const stable = JSON.stringify(next) === JSON.stringify(deltas);
    deltas = next;
    if (stable) break;
  }

  const extra: Pool = {};
  for (const d of deltas) for (const [k, v] of Object.entries(d)) extra[k] = (extra[k] ?? 0) + v;
  return { extra, notes };
}
