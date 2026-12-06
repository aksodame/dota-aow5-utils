/**
 * What the DPS tab models, as one list: a base item and its ancestor share a
 * mechanic, and the engine and the lookup script read the same table.
 *
 * `DpsSourceId` lives in `dps.ts`; this module stays dependency-free so it can
 * be imported by a plain Node script without pulling the simulator in.
 */

export type DpsRole =
  | 'talons'
  | 'bag'
  | 'bloodEcho'
  | 'bleedCrit'
  | 'bleedProc'
  | 'flatProc'
  | 'mkb'
  | 'cobra'
  | 'gloom'
  | 'witch'
  | 'pendant'
  | 'chaosPoison'
  | 'inertia'
  | 'fearless'
  | 'pollen'
  | 'soulBlade'
  | 'shatter'
  | 'defenderHammer'
  | 'lionheartHammer'
  | 'bloodRite'
  | 'legionShield'
  | 'reaperSlash'
  | 'feather'
  | 'armorPen'
  | 'brokenArmor'
  | 'poisonOrb'
  | 'phase'
  | 'viper'
  | 'madness'
  | 'sharpAxe'
  | 'corrosiveSpike'
  | 'valor'
  | 'gaze'
  | 'skullcrusher'
  | 'feast'
  | 'vortex'
  | 'ruinHammer'
  | 'moveHunt'
  | 'tolerance'
  | 'unyielding'
  | 'beastBoots'
  | 'beastPendant'
  | 'lionheart'
  | 'shadowMask'
  | 'shatteredAxe'
  | 'viciousHorn'
  | 'maelstrom'
  | 'moonShard'
  | 'mjollnir'
  | 'galeStrike'
  | 'evernight'
  | 'havocHammer'
  | 'carnageSpike'
  | 'vanguard'
  | 'frostFang'
  | 'hunterChain'
  | 'gleamEdge'
  | 'shadowCloak'
  | 'frostPendant'
  | 'curseRibbon'
  | 'omniStrike'
  | 'assassinCreed'
  | 'frostChain'
  | 'radiance'
  | 'soulScatter'
  | 'glaive'
  | 'vulnerable'
  | 'skyrend'
  | 'hunterMark'
  | 'thousandBlades'
  | 'emberRing'
  | 'flameFury'
  | 'ashCodex'
  | 'ignite'
  | 'judgment'
  | 'manaSpring'
  | 'bloodDominion'
  | 'arcaneForge'
  // Level 7 (v1.522)
  | 'critChain'
  | 'buddhaMark'
  | 'bloodMoon'
  | 'erosion'
  | 'frostbite'
  | 'starShatter'
  | 'solarForge'
  // Level 8 (v1.523)
  | 'loveWhip'
  | 'corrosion'
  | 'thornShield'
  | 'golemHand'
  | 'snakeShadow'
  | 'hellGaze'
  | 'stormBracelet'
  | 'archmageBook'
  | 'dragonBlade'
  | 'lavaPlate'
  // Backlog batch (v1.525)
  | 'hawkCrossbow'
  | 'thunderstorm'
  | 'thunderBacklash'
  | 'afterimage'
  | 'dotAmp'
  | 'sealCurse'
  // Cast-driven batch (v1.525)
  | 'lightningWand'
  | 'eyeStorm'
  | 'chargeBlade'
  | 'archmageMask'
  | 'tidesRing'
  // Dynamic attack-speed stacks (v1.525)
  | 'critHaste'
  | 'thunderMinor'
  | 'thunderMajor'
  | 'curseCrown'
  // S4 (v1.532)
  | 'echoWheel'
  | 'lavaPlow'
  | 'oilBurst'
  | 'stormCoil';

export interface DpsFamily {
  kind: 'dps';
  role: DpsRole;
  base: string;
  ancestor?: string;
  /** The source ids this mechanic contributes to. */
  sources: readonly string[];
}

export interface PanelFamily {
  kind: 'panel';
  key: string;
  base: string;
  ancestor?: string;
}

export type MechanicFamily = DpsFamily | PanelFamily;

/**
 * The DPS mechanics: 98 families, base + ancestor = 151 item ids. Sorrow is
 * included because its armour penetration is read in `dpsInput.ts`, not
 * because it has a proc.
 */
export const DPS_FAMILIES: readonly DpsFamily[] = [
  { kind: 'dps', role: 'talons', base: 'item_0665', ancestor: 'item_0894', sources: ['talonsLight', 'talonsHeavy'] },
  { kind: 'dps', role: 'bag', base: 'item_0659', ancestor: 'item_0888', sources: ['burn'] },
  { kind: 'dps', role: 'bloodEcho', base: 'item_0504', ancestor: 'item_0868', sources: ['bloodEcho'] },
  { kind: 'dps', role: 'bleedCrit', base: 'item_0398', ancestor: 'item_0810', sources: ['bleed'] },
  { kind: 'dps', role: 'bleedProc', base: 'item_0467', ancestor: 'item_0841', sources: ['bleed'] },
  { kind: 'dps', role: 'bleedProc', base: 'item_0243', sources: ['bleed'] },
  { kind: 'dps', role: 'flatProc', base: 'item_0129', sources: ['dartProc'] },
  { kind: 'dps', role: 'flatProc', base: 'item_0131', sources: ['crystalProc'] },
  { kind: 'dps', role: 'mkb', base: 'item_0217', ancestor: 'item_0853', sources: [] },
  { kind: 'dps', role: 'cobra', base: 'item_0365', ancestor: 'item_0719', sources: ['poison', 'poisonBurst'] },
  { kind: 'dps', role: 'gloom', base: 'item_0238', ancestor: 'item_0704', sources: ['poison'] },
  { kind: 'dps', role: 'witch', base: 'item_0209', ancestor: 'item_0831', sources: ['witchBlade'] },
  { kind: 'dps', role: 'pendant', base: 'item_0402', ancestor: 'item_0836', sources: ['poison'] },
  { kind: 'dps', role: 'chaosPoison', base: 'item_0382', ancestor: 'item_0780', sources: ['poison'] },
  { kind: 'dps', role: 'chaosPoison', base: 'item_0636', sources: ['poison'] },
  { kind: 'dps', role: 'inertia', base: 'item_0211', sources: [] },
  { kind: 'dps', role: 'fearless', base: 'item_0461', ancestor: 'item_0727', sources: [] },
  { kind: 'dps', role: 'pollen', base: 'item_0270', ancestor: 'item_0708', sources: ['poison'] },
  { kind: 'dps', role: 'soulBlade', base: 'item_0165', sources: ['soulBlade'] },
  { kind: 'dps', role: 'shatter', base: 'item_0206', sources: ['shatterProc'] },
  { kind: 'dps', role: 'defenderHammer', base: 'item_0331', sources: ['defenderHammer'] },
  { kind: 'dps', role: 'lionheartHammer', base: 'item_0460', ancestor: 'item_0726', sources: ['lionheartHammer'] },
  { kind: 'dps', role: 'bloodRite', base: 'item_0332', ancestor: 'item_0715', sources: [] },
  { kind: 'dps', role: 'legionShield', base: 'item_0255', ancestor: 'item_0707', sources: [] },
  { kind: 'dps', role: 'reaperSlash', base: 'item_0362', ancestor: 'item_0778', sources: ['reaperSlash'] },
  { kind: 'dps', role: 'feather', base: 'item_0646', ancestor: 'item_0827', sources: ['feather'] },
  { kind: 'dps', role: 'armorPen', base: 'item_0444', ancestor: 'item_0723', sources: [] },
  { kind: 'dps', role: 'brokenArmor', base: 'item_0124', sources: [] },
  { kind: 'dps', role: 'poisonOrb', base: 'item_0166', sources: ['poison'] },
  { kind: 'dps', role: 'phase', base: 'item_0152', sources: [] },
  { kind: 'dps', role: 'viper', base: 'item_0303', sources: ['poison'] },
  { kind: 'dps', role: 'madness', base: 'item_0155', sources: [] },
  { kind: 'dps', role: 'sharpAxe', base: 'item_0121', sources: ['sharpAxe'] },
  { kind: 'dps', role: 'corrosiveSpike', base: 'item_0234', sources: ['corrosiveSpike'] },
  { kind: 'dps', role: 'valor', base: 'item_0457', sources: ['valorSword'] },
  { kind: 'dps', role: 'gaze', base: 'item_0161', sources: ['gaze'] },
  { kind: 'dps', role: 'skullcrusher', base: 'item_0210', ancestor: 'item_0729', sources: ['skullcrusher'] },
  { kind: 'dps', role: 'feast', base: 'item_0300', ancestor: 'item_0730', sources: ['feast'] },
  { kind: 'dps', role: 'vortex', base: 'item_0307', ancestor: 'item_0731', sources: ['vortex', 'vortexDot'] },
  { kind: 'dps', role: 'ruinHammer', base: 'item_0340', ancestor: 'item_0728', sources: ['ruinHammer'] },
  { kind: 'dps', role: 'moveHunt', base: 'item_0360', ancestor: 'item_0718', sources: [] },
  { kind: 'dps', role: 'moveHunt', base: 'item_0205', sources: [] },
  { kind: 'dps', role: 'tolerance', base: 'item_0392', sources: [] },
  { kind: 'dps', role: 'unyielding', base: 'item_0240', ancestor: 'item_0705', sources: [] },
  { kind: 'dps', role: 'unyielding', base: 'item_0447', sources: [] },
  { kind: 'dps', role: 'unyielding', base: 'item_0448', sources: [] },
  { kind: 'dps', role: 'curseRibbon', base: 'item_0379', sources: ['curseRibbon'] },
  { kind: 'dps', role: 'omniStrike', base: 'item_0372', sources: ['omniStrike'] },
  { kind: 'dps', role: 'shatter', base: 'item_0229', sources: ['shatterProc'] },
  { kind: 'dps', role: 'assassinCreed', base: 'item_0361', sources: ['assassinCreed'] },
  { kind: 'dps', role: 'assassinCreed', base: 'item_0453', sources: ['assassinCreed'] },
  { kind: 'dps', role: 'frostChain', base: 'item_0342', sources: ['frostChain'] },
  { kind: 'dps', role: 'beastBoots', base: 'item_0350', sources: [] },
  { kind: 'dps', role: 'beastPendant', base: 'item_0349', sources: [] },
  { kind: 'dps', role: 'lionheart', base: 'item_0329', ancestor: 'item_0714', sources: [] },
  { kind: 'dps', role: 'shadowMask', base: 'item_0317', sources: [] },
  { kind: 'dps', role: 'shatteredAxe', base: 'item_0305', ancestor: 'item_0425', sources: [] },
  { kind: 'dps', role: 'viciousHorn', base: 'item_0289', ancestor: 'item_0711', sources: [] },
  { kind: 'dps', role: 'maelstrom', base: 'item_0117', sources: ['maelstrom'] },
  { kind: 'dps', role: 'moonShard', base: 'item_0158', sources: ['moonShard'] },
  { kind: 'dps', role: 'mjollnir', base: 'item_0428', ancestor: 'item_0722', sources: ['mjollnir'] },
  { kind: 'dps', role: 'galeStrike', base: 'item_0351', sources: ['galeStrike'] },
  { kind: 'dps', role: 'evernight', base: 'item_0406', ancestor: 'item_0721', sources: ['evernight'] },
  { kind: 'dps', role: 'havocHammer', base: 'item_0377', sources: ['havocHammer'] },
  { kind: 'dps', role: 'carnageSpike', base: 'item_0319', sources: ['poison'] },
  { kind: 'dps', role: 'vanguard', base: 'item_0225', ancestor: 'item_0703', sources: [] },
  { kind: 'dps', role: 'frostFang', base: 'item_0296', ancestor: 'item_0712', sources: [] },
  { kind: 'dps', role: 'hunterChain', base: 'item_0654', ancestor: 'item_0881', sources: [] },
  { kind: 'dps', role: 'gleamEdge', base: 'item_MT006', ancestor: 'item_0887', sources: [] },
  { kind: 'dps', role: 'shadowCloak', base: 'item_0168', ancestor: 'item_0701', sources: [] },
  { kind: 'dps', role: 'frostPendant', base: 'item_0175', ancestor: 'item_0702', sources: [] },
  // Level 6 (v1.522): mechanics read from the items' own scripts.
  { kind: 'dps', role: 'radiance', base: 'item_0216', ancestor: 'item_0864', sources: ['radiance', 'burn'] },
  { kind: 'dps', role: 'soulScatter', base: 'item_0219', ancestor: 'item_0865', sources: ['soulScatter'] },
  { kind: 'dps', role: 'glaive', base: 'item_0309', sources: ['bleed'] },
  { kind: 'dps', role: 'vulnerable', base: 'item_0311', sources: [] },
  { kind: 'dps', role: 'emberRing', base: 'item_0407', sources: ['burn'] },
  { kind: 'dps', role: 'ashCodex', base: 'item_0408', ancestor: 'item_0866', sources: ['ashCodex'] },
  { kind: 'dps', role: 'bloodDominion', base: 'item_0515', ancestor: 'item_0760', sources: [] },
  { kind: 'dps', role: 'skyrend', base: 'item_0517', sources: ['skyrend'] },
  { kind: 'dps', role: 'arcaneForge', base: 'item_0525', sources: [] },
  { kind: 'dps', role: 'thousandBlades', base: 'item_0528', ancestor: 'item_0767', sources: ['vulnDetonate'] },
  { kind: 'dps', role: 'ignite', base: 'item_0534', ancestor: 'item_0768', sources: ['ignite'] },
  { kind: 'dps', role: 'ignite', base: 'item_0582', sources: ['ignite'] },
  { kind: 'dps', role: 'flameFury', base: 'item_0550', ancestor: 'item_0770', sources: ['burn'] },
  { kind: 'dps', role: 'manaSpring', base: 'item_0551', ancestor: 'item_0771', sources: ['manaSpring'] },
  { kind: 'dps', role: 'hunterMark', base: 'item_0567', ancestor: 'item_0773', sources: [] },
  { kind: 'dps', role: 'hunterMark', base: 'item_0586', sources: [] },
  { kind: 'dps', role: 'judgment', base: 'item_0581', ancestor: 'item_0869', sources: ['verdict'] },
  // Level 7 (v1.522): mechanics read from the items' own scripts.
  { kind: 'dps', role: 'critChain', base: 'item_0218', ancestor: 'item_0774', sources: ['critChain'] },
  { kind: 'dps', role: 'critChain', base: 'item_0232', sources: ['critChain'] },
  { kind: 'dps', role: 'critChain', base: 'item_0648', ancestor: 'item_0874', sources: ['critChain'] },
  { kind: 'dps', role: 'buddhaMark', base: 'item_0348', ancestor: 'item_0777', sources: [] },
  { kind: 'dps', role: 'bloodMoon', base: 'item_0420', ancestor: 'item_0784', sources: ['bloodMoon', 'bleed'] },
  { kind: 'dps', role: 'bloodMoon', base: 'item_0638', sources: ['bloodMoon', 'bleed'] },
  { kind: 'dps', role: 'erosion', base: 'item_0593', ancestor: 'item_0795', sources: [] },
  { kind: 'dps', role: 'frostbite', base: 'item_0620', ancestor: 'item_0800', sources: ['frostbite'] },
  { kind: 'dps', role: 'starShatter', base: 'item_0622', sources: [] },
  { kind: 'dps', role: 'solarForge', base: 'item_0619', ancestor: 'item_0799', sources: [] },
  // Level 8 (v1.523): mechanics read from the items' own scripts.
  { kind: 'dps', role: 'loveWhip', base: 'item_0344', ancestor: 'item_0804', sources: ['loveWhip'] },
  { kind: 'dps', role: 'corrosion', base: 'item_0371', sources: [] },
  { kind: 'dps', role: 'corrosion', base: 'item_0679', sources: [] },
  { kind: 'dps', role: 'thornShield', base: 'item_0380', sources: ['thornShield'] },
  { kind: 'dps', role: 'golemHand', base: 'item_0396', ancestor: 'item_0808', sources: ['golemHand'] },
  { kind: 'dps', role: 'snakeShadow', base: 'item_0397', ancestor: 'item_0809', sources: ['snakeBurst'] },
  { kind: 'dps', role: 'hellGaze', base: 'item_0415', ancestor: 'item_0813', sources: ['hellGaze'] },
  { kind: 'dps', role: 'stormBracelet', base: 'item_0606', ancestor: 'item_0818', sources: ['stormBracelet'] },
  { kind: 'dps', role: 'stormBracelet', base: 'item_0632', sources: ['stormBracelet'] },
  { kind: 'dps', role: 'archmageBook', base: 'item_0650', ancestor: 'item_0878', sources: ['archmageBook'] },
  { kind: 'dps', role: 'dragonBlade', base: 'item_0667', ancestor: 'item_0896', sources: [] },
  { kind: 'dps', role: 'lavaPlate', base: 'item_0677', sources: ['lavaPlate'] },
  // Backlog batch (v1.525): level-5 thunder/afterimage, level-9 multipliers.
  { kind: 'dps', role: 'hawkCrossbow', base: 'item_0341', ancestor: 'item_0850', sources: ['hawkCrossbow'] },
  { kind: 'dps', role: 'thunderstorm', base: 'item_0468', ancestor: 'item_0842', sources: ['thunderstorm'] },
  { kind: 'dps', role: 'thunderBacklash', base: 'item_0472', sources: ['thunderBacklash'] },
  { kind: 'dps', role: 'afterimage', base: 'item_0523', ancestor: 'item_0764', sources: ['afterimage'] },
  { kind: 'dps', role: 'dotAmp', base: 'item_0568', ancestor: 'item_0734', sources: [] },
  { kind: 'dps', role: 'sealCurse', base: 'item_0607', ancestor: 'item_0740', sources: [] },
  // Cast-driven batch (v1.525)
  { kind: 'dps', role: 'lightningWand', base: 'item_0345', sources: ['wandLightning'] },
  { kind: 'dps', role: 'eyeStorm', base: 'item_0470', sources: ['eyeStorm'] },
  { kind: 'dps', role: 'chargeBlade', base: 'item_0503', ancestor: 'item_0848', sources: ['chargeBlade'] },
  { kind: 'dps', role: 'archmageMask', base: 'item_0337', ancestor: 'item_0855', sources: ['archmageBurst'] },
  { kind: 'dps', role: 'tidesRing', base: 'item_0602', ancestor: 'item_0736', sources: [] },
  { kind: 'dps', role: 'critHaste', base: 'item_0445', ancestor: 'item_0860', sources: [] },
  { kind: 'dps', role: 'thunderMinor', base: 'item_0469', ancestor: 'item_0843', sources: [] },
  { kind: 'dps', role: 'thunderMajor', base: 'item_0473', ancestor: 'item_0844', sources: [] },
  { kind: 'dps', role: 'curseCrown', base: 'item_0576', ancestor: 'item_0872', sources: [] },
  // S4 (v1.532): the new arena gear. The gleamEdge mechanic already exists for
  // MT006/0887; the S4 item is the same after-cast strike with its own numbers.
  { kind: 'dps', role: 'echoWheel', base: 'item_0683', sources: ['echoWheel'] },
  { kind: 'dps', role: 'lavaPlow', base: 'item_0684', sources: ['lavaPlow'] },
  { kind: 'dps', role: 'oilBurst', base: 'item_0685', sources: ['oilBurst'] },
  { kind: 'dps', role: 'stormCoil', base: 'item_0686', sources: ['stormCoil'] },
  { kind: 'dps', role: 'gleamEdge', base: 'item_0693', ancestor: 'item_0906', sources: ['gleamEdge'] },
];

/**
 * Passives that move the panel itself and therefore every DPS figure built
 * from it: 26 families, 45 item ids.
 */
export const PANEL_FAMILIES: readonly PanelFamily[] = [
  { kind: 'panel', key: 'prism', base: 'item_0541', ancestor: 'item_0876' },
  { kind: 'panel', key: 'crown', base: 'item_0608', ancestor: 'item_0737' },
  { kind: 'panel', key: 'sageBoots', base: 'item_0336', ancestor: 'item_0716' },
  { kind: 'panel', key: 'arcaneCloak', base: 'item_0335' },
  { kind: 'panel', key: 'nullifier', base: 'item_0208', ancestor: 'item_0830' },
  { kind: 'panel', key: 'primalCrystal', base: 'item_0658', ancestor: 'item_0884' },
  { kind: 'panel', key: 'overcrit', base: 'item_0610', ancestor: 'item_0820' },
  { kind: 'panel', key: 'infinity', base: 'item_0368', ancestor: 'item_0779' },
  { kind: 'panel', key: 'usurerCodex', base: 'item_0615' },
  { kind: 'panel', key: 'emperorCrown', base: 'item_0314' },
  { kind: 'panel', key: 'kingBackpack', base: 'item_0315' },
  // Level 6 (v1.522): set counts and attack-speed-driven stats.
  { kind: 'panel', key: 'demonGloves', base: 'item_0516', ancestor: 'item_0761' },
  { kind: 'panel', key: 'bloodSoulBlade', base: 'item_0520', ancestor: 'item_0763' },
  { kind: 'panel', key: 'sageSign', base: 'item_0526', ancestor: 'item_0765' },
  { kind: 'panel', key: 'lionheartCrown', base: 'item_0527', ancestor: 'item_0766' },
  { kind: 'panel', key: 'shadowPendant', base: 'item_0651', ancestor: 'item_0879' },
  // Level 7 (v1.522): panel conversions and percentage-point grants.
  { kind: 'panel', key: 'critEvasion', base: 'item_0401', ancestor: 'item_0783' },
  { kind: 'panel', key: 'critEvasion', base: 'item_0639' },
  { kind: 'panel', key: 'armorToDamage', base: 'item_0536', ancestor: 'item_0787' },
  { kind: 'panel', key: 'wizardMana', base: 'item_0537', ancestor: 'item_0788' },
  { kind: 'panel', key: 'manaCritRing', base: 'item_0545', ancestor: 'item_0791' },
  { kind: 'panel', key: 'magicEater', base: 'item_0543', ancestor: 'item_0790' },
  { kind: 'panel', key: 'magicEater', base: 'item_0625' },
  { kind: 'panel', key: 'evasionOverflow', base: 'item_0599', ancestor: 'item_0797' },
  { kind: 'panel', key: 'evasionOverflow', base: 'item_0700' },
  { kind: 'panel', key: 'cdrOverflow', base: 'item_0612', ancestor: 'item_0798' },
  // Level 8 (v1.523): panel conversions, stat modes and actives.
  { kind: 'panel', key: 'harmonizer', base: 'item_0294', ancestor: 'item_0803' },
  { kind: 'panel', key: 'lifestealDamage', base: 'item_0399', ancestor: 'item_0811' },
  { kind: 'panel', key: 'voidScale', base: 'item_0421', ancestor: 'item_0814' },
  { kind: 'panel', key: 'royalBanner', base: 'item_0422', ancestor: 'item_0815' },
  { kind: 'panel', key: 'bloodSacrifice', base: 'item_0596', ancestor: 'item_0817' },
  { kind: 'panel', key: 'bloodSacrifice', base: 'item_0630' },
  { kind: 'panel', key: 'paladinArmor', base: 'item_0609', ancestor: 'item_0819' },
  { kind: 'panel', key: 'paladinArmor', base: 'item_0634' },
  { kind: 'panel', key: 'poisonCurse', base: 'item_0644', ancestor: 'item_0822' },
  { kind: 'panel', key: 'poisonCurse', base: 'item_0645' },
  { kind: 'panel', key: 'selfPoison', base: 'item_0661', ancestor: 'item_0890' },
  { kind: 'panel', key: 'potionFury', base: 'item_0663', ancestor: 'item_0892' },
  { kind: 'panel', key: 'earthDragonArmor', base: 'item_0664', ancestor: 'item_0893' },
  { kind: 'panel', key: 'critModes', base: 'item_0669', ancestor: 'item_0898' },
  { kind: 'panel', key: 'blessingCrown', base: 'item_0611', ancestor: 'item_0821' },
  { kind: 'panel', key: 'burnAmp', base: 'item_0680' },
  { kind: 'panel', key: 'dragonFang', base: 'item_0670', ancestor: 'item_0899' },
  { kind: 'panel', key: 'beastRing', base: 'item_0668', ancestor: 'item_0897' },
  { kind: 'panel', key: 'sniperFocus', base: 'item_0374' },
  // S4 (v1.532): the two conversion passives the new ancestors carry.
  { kind: 'panel', key: 'primalBlade', base: 'item_0695', ancestor: 'item_0901' },
  { kind: 'panel', key: 'primalCrystal', base: 'item_0697', ancestor: 'item_0903' },
];

const ids = (f: MechanicFamily): string[] => (f.ancestor === undefined ? [f.base] : [f.base, f.ancestor]);

/** Every item id a DPS role covers, base first. */
export function dpsItemIds(role: DpsRole): readonly string[] {
  return DPS_FAMILIES.filter((f) => f.role === role).flatMap(ids);
}

/** The family an item belongs to, or undefined when only its raw stats are used. */
export function mechanicFamilyOf(itemId: string): MechanicFamily | undefined {
  return [...DPS_FAMILIES, ...PANEL_FAMILIES].find((f) => f.base === itemId || f.ancestor === itemId);
}

export const DPS_ITEM_IDS: ReadonlySet<string> = new Set(DPS_FAMILIES.flatMap(ids));
export const ACTIVE_ITEM_IDS: ReadonlySet<string> = new Set([
  ...dpsItemIds('feather'),
  ...dpsItemIds('phase'),
  ...dpsItemIds('madness'),
  ...dpsItemIds('shadowMask'),
  ...dpsItemIds('shatteredAxe'),
  ...dpsItemIds('viciousHorn'),
  ...dpsItemIds('vanguard'),
  ...dpsItemIds('bloodRite'),
  ...dpsItemIds('legionShield'),
  ...dpsItemIds('bloodMoon'),
  // Level 8 (v1.523): panel items with a timed active.
  'item_0421',
  'item_0814',
  'item_0422',
  'item_0815',
  'item_0596',
  'item_0817',
  'item_0630',
  'item_0663',
  'item_0892',
  'item_0664',
  'item_0893',
  'item_0668',
  'item_0897',
]);
export const PANEL_ITEM_IDS: ReadonlySet<string> = new Set(PANEL_FAMILIES.flatMap(ids));
export const MODELED_ITEM_IDS: ReadonlySet<string> = new Set([...DPS_ITEM_IDS, ...PANEL_ITEM_IDS]);

export const DPS_FAMILY_COUNT = DPS_FAMILIES.length;
export const DPS_ITEM_COUNT = DPS_ITEM_IDS.size;
export const PANEL_FAMILY_COUNT = PANEL_FAMILIES.length;
export const PANEL_ITEM_COUNT = PANEL_ITEM_IDS.size;
export const MODELED_ITEM_COUNT = MODELED_ITEM_IDS.size;

// 98 families / 151 item ids / 196 modelled (level-7 additions: 0218, 0232,
// 0348, 0420, 0593, 0619, 0620, 0622, 0636, 0638, 0648 and the panel effects)
