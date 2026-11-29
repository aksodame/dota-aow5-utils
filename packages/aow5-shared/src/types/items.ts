/**
 * The contract between the extraction pipeline (tools/) and the app (src/).
 *
 * Anything the pipeline writes into public/data/ is described here. Keep this
 * file free of imports so both the Node tools and the browser bundle can use it.
 */

export type ItemId = string;

/** Where an icon PNG came from. Stock Dota icons are not shipped in the addon. */
export type IconSource = 'vpk' | 'cdn' | 'placeholder';

/** Item categories observed in the addon data. */
export type ItemType =
  | 'equip'
  | 'blueprint'
  | 'material'
  | 'gem'
  | 'stone'
  | 'potion'
  | 'special'
  | 'identity'
  | 'change';

/**
 * Descriptions ship as a parsed tree rather than an HTML string so the app can
 * render them as React elements — no dangerouslySetInnerHTML, no sanitizer at
 * runtime. Anything outside the allowlist fails the build instead of reaching
 * the browser.
 */
export type RichTag = 'h1' | 'b' | 'i' | 'font' | 'span' | 'br';
export type RichNode =
  | { t: 's'; v: string }
  | { t: 'br' }
  | { t: 'el'; tag: Exclude<RichTag, 'br'>; color?: string; c: RichNode[] };

export interface ItemNeed {
  id: ItemId;
  count: number;
}

/**
 * The four essence materials dismantling returns. Ids rather than a label,
 * because they are ordinary items with names, icons and recipes of their own.
 */
export const ESSENCE_IDS = {
  /** Equipment Essence — quality 1-4 equipment. */
  EQUIPMENT: 'item_M009',
  /** Sigil Essence — glyphs (itemType 'gem'). */
  SIGIL: 'item_M010',
  /** Legendary Equipment Essence — quality 5, and quality 6 treasures. */
  LEGENDARY: 'item_M315',
  /** Mythic Gear Essence — quality 6 equipment and fate stones. */
  MYTHIC: 'item_M507',
} as const;

export type EssenceId = (typeof ESSENCE_IDS)[keyof typeof ESSENCE_IDS];

/** One essence an item returns when dismantled. */
export interface DismantleOutput {
  id: EssenceId;
  /** Drop chance in percent. Absent means guaranteed. */
  chance?: number;
  /**
   * How many come back, for one copy of the item at reforge level 0.
   *
   * Absent on data emitted before this was known. It used to be absent
   * *always*, on the grounds that the client never computes it — the knapsack
   * asks the server and draws the answer — and the published pak ships its
   * server half encrypted. The author also publishes the addon's source tree
   * as a separate workshop item, and `make.lua` is in the clear there, so the
   * counts are read from the function that actually produces them. See
   * `dismantleOf` in the pipeline's 04 step.
   */
  count?: number;
}

/**
 * What dismantling an item returns, and how much of it.
 *
 * The counts are for one copy at reforge level 0. A reforged item returns more
 * — the server hands back a share of what the reforge cost — which is a
 * separate calculation this record does not carry; the item page prices the
 * reforge itself instead. See `dismantleOf` in the pipeline's 04-build-items
 * step for where the rules and the counts each come from.
 */
export interface Dismantle {
  /** The addon's own name for the rule that matched, kept verbatim. */
  rule: string;
  outputs: DismantleOutput[];
}

/**
 * One place an item comes from.
 *
 * Only the endless Greed Cave today, which is the one table in the pak that
 * says where a **fate stone** comes from at all — a stone is purchasable,
 * undroppable, and in no drop pool, treasure pool or fragment shop. The same
 * table names equipment, so both carry these.
 *
 * Deliberately not a drop *chance*. The table gives a weight within a pool and
 * a split between the pools, and turning those into "3.4% per clear" needs the
 * number of rolls a clear makes, which is server-side. A weight is honest about
 * being relative; a percentage would not be.
 */
export interface ItemSource {
  /** The addon's own row id, e.g. `GCE_BOSS_08`. */
  pool: string;
  /** The depth that row is for. */
  level: number;
  /** `boss_reward`, `merchant_base`, `merchant_bag`. */
  kind: string;
  /** This item's weight within its group, as the table states it. */
  weight: number;
  /** The share of the row's rolls that go to this item's group, in percent. */
  groupPct: number;
}

/**
 * Which kind of slot an item may go into.
 *
 * A bitmask rather than a single category, because one item can be valid in
 * several places — every item fits a backpack, and a neutral drop is also
 * ordinary equipment. Computed once by the pipeline so the app never has to
 * re-derive it, and shipped as one integer per index row.
 *
 * Derived from the addon data as follows:
 *   POTION   itemType 'potion', plus the `item_P*` entries the data types as
 *            'special' (drinks and other consumables that share the P naming)
 *   EQUIP    itemType 'equip', excluding pets and life souls, which have slots
 *            of their own
 *   RUNE     itemType 'gem' — the "Glyph: …" items the UI calls runes
 *   PET      IsPet / PetUnitName
 *   NEUTRAL  carries ItemIsNeutralActiveDrop
 *   SOUL     listed in the addon's `ak_life_souls` ruleset table
 *   BACKPACK everything
 */
export const SLOT_KIND = {
  POTION: 1,
  EQUIP: 2,
  RUNE: 4,
  PET: 8,
  NEUTRAL: 16,
  BACKPACK: 32,
  SOUL: 64,
} as const;

export type SlotKindName = keyof typeof SLOT_KIND;
export type SlotKindMask = number;

export const SLOT_KIND_NAMES = Object.keys(SLOT_KIND) as SlotKindName[];

/** True when an item's mask satisfies the kind a slot accepts. */
export function itemFitsSlot(itemKinds: SlotKindMask, slotKind: SlotKindMask): boolean {
  return (itemKinds & slotKind) !== 0;
}

/** A single entry of `items.full.json`. Lazy-loaded; detail views only. */
export interface ItemFull {
  id: ItemId;
  /** Position in the frozen, append-only id table. This is what the URL encodes. */
  idx: number;
  type: ItemType | string;
  /** 1-7 custom rarity. 0 for the one vanilla item whose quality is a string. */
  quality: number;
  /** 1-10 progression tier. */
  level: number;
  cost: number;
  timeCost?: number;

  texture: string;
  icon: string;
  iconSource: IconSource;
  iconW: number;
  iconH: number;

  /** Crafting ingredients. Empty for items that are not crafted. */
  needs: ItemNeed[];
  /** Reverse of `needs`: items that consume this one. */
  usedBy: ItemId[];
  /** For blueprints, the item this recipe produces. */
  produces?: ItemId;
  /** For fate stones, the item this one upgrades from. */
  upgradesFrom?: ItemId;
  isRecipe?: boolean;
  synthesis?: number;
  /** Essences returned when this item is dismantled; absent when it cannot be. */
  dismantle?: Dismantle;

  /** Flat stat map. Almost always numeric; one entry in the data is a string. */
  values: Record<string, number | string>;

  ability?: {
    behavior?: string[];
    castPoint?: number;
    castRange?: number;
    cooldown?: number;
    manaCost?: number;
    healthCostPct?: number;
    targetTeam?: string;
    targetType?: string[];
    targetFlags?: string;
  };

  gem?: {
    kind?: string;
    /** Parsed from `gem_value` entries of the form `tag_gem_damage:10`. */
    values: Record<string, number>;
  };

  professions?: {
    allowed?: string[];
    preferred?: string[];
  };

  color?: [number, number, number];
  colorHex?: string;
  tags?: string[];
  subclass?: string;
  size?: number;
  model?: string;
  effect?: string;
  scriptFile?: string;

  stackable?: number;
  carryLimit?: number;
  initialCharges?: number;
  purchasable?: number;
  droppable?: number;
  sellable?: number;

  isPet?: boolean;
  /** Drops from neutral creeps; eligible for the neutral slot. */
  isNeutral?: boolean;
  /**
   * A Life Soul — the addon's own item category, listed in its `ak_life_souls`
   * ruleset table. Typed `equip` in the item table like everything worn, but
   * the addon's library excludes them from Equipment and gives them a tab of
   * their own, so the pipeline gives them a slot kind of their own too.
   */
  isSoul?: boolean;
  petUnitName?: string;
  /** Where it comes from, where the pak says. Absent for most items. */
  sources?: ItemSource[];
  /**
   * The seasons this item exists in, as the numbers `seasons.ts` uses.
   *
   * Absent means every season, which is what the addon's `AllowedRulesets`
   * saying nothing means. Present is a real restriction: the client deletes a
   * restricted item from its catalogue outside those rulesets.
   */
  seasons?: number[];
  /**
   * The item exists only in a ruleset the site does not model yet (the s4-only
   * Muerta runes). It keeps its card and links so the preview hero page can
   * show it, but the catalogue, pickers and calculators leave it out.
   */
  future?: true;
  /** Bitmask of SLOT_KIND values this item may be placed into. */
  kinds: SlotKindMask;

  flags: {
    inGame: 0 | 1;
    hidden: 0 | 1;
    /** `inGame === 1 && hidden !== 1`. The filter applied to items.index.json. */
    playable: boolean;
  };
}

/**
 * `items.index.json` row. Tuple-packed: this file loads on every page view, and
 * object keys would roughly triple it for 1,500+ rows.
 */
export type IndexRow = [
  idx: number,
  id: ItemId,
  type: string,
  quality: number,
  level: number,
  cost: number,
  icon: string,
  kinds: SlotKindMask,
  /** 1 when the item is only in a future ruleset (S4 preview); absent otherwise. */
  future?: 1,
];

export const INDEX_IDX = 0;
export const INDEX_ID = 1;
export const INDEX_TYPE = 2;
export const INDEX_QUALITY = 3;
export const INDEX_LEVEL = 4;
export const INDEX_COST = 5;
export const INDEX_ICON = 6;
export const INDEX_KINDS = 7;

export interface ItemsIndex {
  schema: 1;
  generatedAt: string;
  /** Guards against decoding a link built against a different item table. */
  idTableHash: string;
  idTableLength: number;
  rows: IndexRow[];
}

export interface LocaleNames {
  schema: 1;
  lang: string;
  names: Record<ItemId, string>;
}

export interface LocaleDetail {
  desc?: RichNode[];
  /** Flattened description text, for substring search. */
  descPlain?: string;
  lore?: string;
  /** Human-readable label per `values` key, e.g. `bonus_all_stats` -> "+All Stats". */
  values?: Record<string, string>;
}

export interface LocaleDetails {
  schema: 1;
  lang: string;
  items: Record<ItemId, LocaleDetail>;
}

export interface Meta {
  schema: 1;
  codecVersion: number;
  generatedAt: string;
  vpkBytes: number;
  vpkMtimeMs: number;
  vpkEntryCount: number;
  itemCount: number;
  playableCount: number;
  /** Rows in `items.index.json`: playable items plus the pets the game hides. */
  shippedCount: number;
  idTableHash: string;
  idTableLength: number;
  /** Playable heroes and the abilities they may actually take. */
  heroCount: number;
  abilityCount: number;
  /** The abilities' own frozen table; spells encode indices into it. */
  abilityTableHash: string;
  abilityTableLength: number;
  /** Maps a guide can be filed under, and their own frozen table. */
  mapCount: number;
  mapTableHash: string;
  mapTableLength: number;
  languages: string[];
  icons: Record<IconSource, number>;
}
