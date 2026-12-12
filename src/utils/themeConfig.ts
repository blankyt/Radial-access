import { RadialTheme, RadialWheelStyle } from '../types/radial';

export interface ThemeColors {
  name: string;
  desc: string;
  bgApp: string;
  bgCanvas: string;
  bgPanel: string;
  bgHover: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  bgHex: string;
  surfaceHex: string;
  accent: string;
  subfolderAccent: string;
  subfolderLabel: string;
  textHex: string;
  accentGlow: string;
  sectorNormal: string;
  sectorHover: string;
  sectorActive: string;
  hubBg: string;
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [251, 191, 36];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function hexToRgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  const a = Math.max(0, Math.min(1, alpha));
  return `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;
}

export function mixHex(hexA: string, hexB: string, t: number): string {
  const ratio = Math.max(0, Math.min(1, t));
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  const r = Math.round(r1 + (r2 - r1) * ratio);
  const g = Math.round(g1 + (g2 - g1) * ratio);
  const b = Math.round(b1 + (b2 - b1) * ratio);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

export const THEME_CONFIG: Record<RadialTheme, ThemeColors> = {
  solar_grimoire: {
    name: 'Solar Grimoire & Lapis Lazuli',
    desc: 'Pitch-black OLED void with blazing Sunfire Gold & Electric Lapis seals',
    bgApp: 'bg-black',
    bgCanvas: 'bg-[#050814]/80',
    bgPanel: 'bg-[#050814]/95',
    bgHover: 'bg-[#FFC82C]/14',
    border: 'border-[#3B9EFF]/30',
    textPrimary: 'text-[#FEFCE8]',
    textSecondary: 'text-[#60A5FA]',
    bgHex: '#000000',
    surfaceHex: '#060A17',
    accent: '#FFC82C',
    subfolderAccent: '#3B9EFF',
    subfolderLabel: 'Electric Lapis',
    textHex: '#FEFCE8',
    accentGlow: 'rgba(255, 200, 44, 0.56)',
    sectorNormal: 'rgba(5, 8, 18, 0.96)',
    sectorHover: 'rgba(42, 32, 8, 0.98)',
    sectorActive: 'rgba(255, 200, 44, 0.34)',
    hubBg: 'rgba(2, 3, 6, 0.98)',
  },
  frostbite_rune: {
    name: 'Frostbite Rune & Glacial Silver',
    desc: 'Pure OLED obsidian frost with Neon Glacial Cyan & Chrome Silver trim',
    bgApp: 'bg-black',
    bgCanvas: 'bg-[#040B0F]/80',
    bgPanel: 'bg-[#040B0F]/95',
    bgHover: 'bg-[#2CF2FF]/14',
    border: 'border-[#E2EEFF]/30',
    textPrimary: 'text-[#F8FAFC]',
    textSecondary: 'text-[#E2EEFF]',
    bgHex: '#000000',
    surfaceHex: '#050E14',
    accent: '#2CF2FF',
    subfolderAccent: '#DCE8F7',
    subfolderLabel: 'Frosted Silver',
    textHex: '#F8FAFC',
    accentGlow: 'rgba(44, 242, 255, 0.54)',
    sectorNormal: 'rgba(4, 10, 14, 0.96)',
    sectorHover: 'rgba(8, 38, 46, 0.98)',
    sectorActive: 'rgba(44, 242, 255, 0.32)',
    hubBg: 'rgba(2, 4, 6, 0.98)',
  },
  void_rift: {
    name: 'Void Rift & Magenta Plasma',
    desc: 'True OLED black abyss with Hyper Magenta Plasma & Electric Teal portals',
    bgApp: 'bg-black',
    bgCanvas: 'bg-[#0A0410]/80',
    bgPanel: 'bg-[#0A0410]/95',
    bgHover: 'bg-[#F056FF]/14',
    border: 'border-[#14F5D6]/30',
    textPrimary: 'text-[#F5F3FF]',
    textSecondary: 'text-[#14F5D6]',
    bgHex: '#000000',
    surfaceHex: '#0B0512',
    accent: '#F056FF',
    subfolderAccent: '#14F5D6',
    subfolderLabel: 'Phase Teal',
    textHex: '#F5F3FF',
    accentGlow: 'rgba(240, 86, 255, 0.56)',
    sectorNormal: 'rgba(9, 4, 14, 0.96)',
    sectorHover: 'rgba(44, 12, 52, 0.98)',
    sectorActive: 'rgba(240, 86, 255, 0.34)',
    hubBg: 'rgba(3, 1, 5, 0.98)',
  },
  pyromancer_ember: {
    name: 'Pyromancer Ember & Forged Iron',
    desc: 'OLED pitch carbon with Vivid Molten Ember & Tempered Steel trim',
    bgApp: 'bg-black',
    bgCanvas: 'bg-[#0D0705]/80',
    bgPanel: 'bg-[#0D0705]/95',
    bgHover: 'bg-[#FF7B1C]/14',
    border: 'border-[#A6B6CC]/30',
    textPrimary: 'text-[#FFF7ED]',
    textSecondary: 'text-[#A6B6CC]',
    bgHex: '#000000',
    surfaceHex: '#0F0805',
    accent: '#FF7B1C',
    subfolderAccent: '#A6B6CC',
    subfolderLabel: 'Tempered Iron',
    textHex: '#FFF7ED',
    accentGlow: 'rgba(255, 123, 28, 0.56)',
    sectorNormal: 'rgba(12, 6, 4, 0.96)',
    sectorHover: 'rgba(48, 22, 6, 0.98)',
    sectorActive: 'rgba(255, 123, 28, 0.34)',
    hubBg: 'rgba(4, 2, 1, 0.98)',
  },
  sylvan_fae: {
    name: 'Sylvan Fae & Copper Leaf',
    desc: 'Pitch-black midnight canopy with Bioluminescent Emerald & Burnished Copper',
    bgApp: 'bg-black',
    bgCanvas: 'bg-[#040D07]/80',
    bgPanel: 'bg-[#040D07]/95',
    bgHover: 'bg-[#2EFF7B]/14',
    border: 'border-[#F08258]/30',
    textPrimary: 'text-[#ECFDF5]',
    textSecondary: 'text-[#F08258]',
    bgHex: '#000000',
    surfaceHex: '#050F09',
    accent: '#2EFF7B',
    subfolderAccent: '#F08258',
    subfolderLabel: 'Burnished Copper',
    textHex: '#ECFDF5',
    accentGlow: 'rgba(46, 255, 123, 0.54)',
    sectorNormal: 'rgba(4, 12, 7, 0.96)',
    sectorHover: 'rgba(8, 44, 22, 0.98)',
    sectorActive: 'rgba(46, 255, 123, 0.34)',
    hubBg: 'rgba(1, 4, 2, 0.98)',
  },
  chronomancer_sand: {
    name: 'Chronomancer Sand & Cobalt',
    desc: 'OLED bronze-void black with Electric Chronos Cobalt & Solar Hourglass Gold',
    bgApp: 'bg-black',
    bgCanvas: 'bg-[#0C0905]/80',
    bgPanel: 'bg-[#0C0905]/95',
    bgHover: 'bg-[#3B8BFF]/14',
    border: 'border-[#FFD014]/30',
    textPrimary: 'text-[#FAF8F5]',
    textSecondary: 'text-[#FFD014]',
    bgHex: '#000000',
    surfaceHex: '#0E0B06',
    accent: '#3B8BFF',
    subfolderAccent: '#FFD014',
    subfolderLabel: 'Sands of Time Gold',
    textHex: '#FAF8F5',
    accentGlow: 'rgba(59, 139, 255, 0.56)',
    sectorNormal: 'rgba(10, 8, 5, 0.96)',
    sectorHover: 'rgba(12, 26, 54, 0.98)',
    sectorActive: 'rgba(59, 139, 255, 0.34)',
    hubBg: 'rgba(3, 3, 2, 0.98)',
  },
  stormcaller_indigo: {
    name: 'Stormcaller Indigo & Pale Gold',
    desc: 'True OLED night sky with High-Voltage Lightning Arc & Champagne Gold',
    bgApp: 'bg-black',
    bgCanvas: 'bg-[#050812]/80',
    bgPanel: 'bg-[#050812]/95',
    bgHover: 'bg-[#5CD6FF]/14',
    border: 'border-[#FFE885]/30',
    textPrimary: 'text-[#F1F5F9]',
    textSecondary: 'text-[#FFE885]',
    bgHex: '#000000',
    surfaceHex: '#060916',
    accent: '#5CD6FF',
    subfolderAccent: '#FFE885',
    subfolderLabel: 'Pale Champagne',
    textHex: '#F1F5F9',
    accentGlow: 'rgba(92, 214, 255, 0.56)',
    sectorNormal: 'rgba(5, 7, 16, 0.96)',
    sectorHover: 'rgba(12, 32, 54, 0.98)',
    sectorActive: 'rgba(92, 214, 255, 0.34)',
    hubBg: 'rgba(2, 2, 5, 0.98)',
  },
  soulforged_teal: {
    name: 'Soulforged Teal & Vermilion',
    desc: 'Pitch OLED phantom trench with Vivid Wraith Seafoam & Spirit Vermilion',
    bgApp: 'bg-black',
    bgCanvas: 'bg-[#030B0C]/80',
    bgPanel: 'bg-[#030B0C]/95',
    bgHover: 'bg-[#2FF5D6]/14',
    border: 'border-[#FF5454]/30',
    textPrimary: 'text-[#F0FDFA]',
    textSecondary: 'text-[#FF5454]',
    bgHex: '#000000',
    surfaceHex: '#040E0F',
    accent: '#2FF5D6',
    subfolderAccent: '#FF5454',
    subfolderLabel: 'Spirit Vermilion',
    textHex: '#F0FDFA',
    accentGlow: 'rgba(47, 245, 214, 0.56)',
    sectorNormal: 'rgba(4, 11, 12, 0.96)',
    sectorHover: 'rgba(6, 44, 40, 0.98)',
    sectorActive: 'rgba(47, 245, 214, 0.34)',
    hubBg: 'rgba(1, 4, 4, 0.98)',
  },
  blood_moon: {
    name: 'Blood Moon & Obsidian Rose',
    desc: 'Pure OLED eclipse black with Vivid Crimson Rose & Lunar Gold seals',
    bgApp: 'bg-black',
    bgCanvas: 'bg-[#0D0306]/80',
    bgPanel: 'bg-[#0D0306]/95',
    bgHover: 'bg-[#FF4D79]/14',
    border: 'border-[#FFE44D]/30',
    textPrimary: 'text-[#FFF1F2]',
    textSecondary: 'text-[#FFE44D]',
    bgHex: '#000000',
    surfaceHex: '#0F0408',
    accent: '#FF4D79',
    subfolderAccent: '#FFE44D',
    subfolderLabel: 'Lunar Gold',
    textHex: '#FFF1F2',
    accentGlow: 'rgba(255, 77, 121, 0.56)',
    sectorNormal: 'rgba(12, 3, 7, 0.96)',
    sectorHover: 'rgba(52, 10, 22, 0.98)',
    sectorActive: 'rgba(255, 77, 121, 0.34)',
    hubBg: 'rgba(4, 1, 2, 0.98)',
  },
  astral_prism: {
    name: 'Astral Prism & Starlight Opal',
    desc: 'Deep space OLED black with Luminous Indigo Starlight & Neon Nebula Pink',
    bgApp: 'bg-black',
    bgCanvas: 'bg-[#060712]/80',
    bgPanel: 'bg-[#060712]/95',
    bgHover: 'bg-[#8FA4FF]/14',
    border: 'border-[#FF5CB8]/30',
    textPrimary: 'text-[#EEF2FF]',
    textSecondary: 'text-[#FF5CB8]',
    bgHex: '#000000',
    surfaceHex: '#070917',
    accent: '#8FA4FF',
    subfolderAccent: '#FF5CB8',
    subfolderLabel: 'Nebula Pink',
    textHex: '#EEF2FF',
    accentGlow: 'rgba(143, 164, 255, 0.56)',
    sectorNormal: 'rgba(6, 8, 18, 0.96)',
    sectorHover: 'rgba(22, 26, 58, 0.98)',
    sectorActive: 'rgba(143, 164, 255, 0.34)',
    hubBg: 'rgba(2, 2, 6, 0.98)',
  },
  runesmith_forge: {
    name: 'Runesmith Brass & Obsidian Steel',
    desc: 'Jet-black OLED anvil slate with Radiant Arcane Brass & Aether Sky inlays',
    bgApp: 'bg-black',
    bgCanvas: 'bg-[#07080A]/80',
    bgPanel: 'bg-[#07080A]/95',
    bgHover: 'bg-[#FFAE00]/14',
    border: 'border-[#29C7FF]/30',
    textPrimary: 'text-[#F8FAFC]',
    textSecondary: 'text-[#29C7FF]',
    bgHex: '#000000',
    surfaceHex: '#090A0D',
    accent: '#FFAE00',
    subfolderAccent: '#29C7FF',
    subfolderLabel: 'Aether Sky',
    textHex: '#F8FAFC',
    accentGlow: 'rgba(255, 174, 0, 0.56)',
    sectorNormal: 'rgba(8, 9, 12, 0.96)',
    sectorHover: 'rgba(46, 31, 4, 0.98)',
    sectorActive: 'rgba(255, 174, 0, 0.34)',
    hubBg: 'rgba(2, 3, 4, 0.98)',
  },
  venom_alchemist: {
    name: 'Venom Vial & Nightshade',
    desc: 'Pitch OLED cauldron void with Electric Acid Lime & Nightshade Violet',
    bgApp: 'bg-black',
    bgCanvas: 'bg-[#050A04]/80',
    bgPanel: 'bg-[#050A04]/95',
    bgHover: 'bg-[#A6FF1A]/14',
    border: 'border-[#C66EFF]/30',
    textPrimary: 'text-[#F7FEE7]',
    textSecondary: 'text-[#C66EFF]',
    bgHex: '#000000',
    surfaceHex: '#070D05',
    accent: '#A6FF1A',
    subfolderAccent: '#C66EFF',
    subfolderLabel: 'Nightshade Violet',
    textHex: '#F7FEE7',
    accentGlow: 'rgba(166, 255, 26, 0.54)',
    sectorNormal: 'rgba(6, 11, 5, 0.96)',
    sectorHover: 'rgba(28, 46, 6, 0.98)',
    sectorActive: 'rgba(166, 255, 26, 0.34)',
    hubBg: 'rgba(2, 4, 1, 0.98)',
  },
  abyssal_leviathan: {
    name: 'Abyssal Trench & Biolume Coral',
    desc: 'Pure OLED hadal black with Electric Biolume Cyan & Vivid Coral Reef',
    bgApp: 'bg-black',
    bgCanvas: 'bg-[#03070D]/80',
    bgPanel: 'bg-[#03070D]/95',
    bgHover: 'bg-[#00F0FF]/14',
    border: 'border-[#FF5C7C]/30',
    textPrimary: 'text-[#ECFEFF]',
    textSecondary: 'text-[#FF5C7C]',
    bgHex: '#000000',
    surfaceHex: '#040A12',
    accent: '#00F0FF',
    subfolderAccent: '#FF5C7C',
    subfolderLabel: 'Coral Reef',
    textHex: '#ECFEFF',
    accentGlow: 'rgba(0, 240, 255, 0.56)',
    sectorNormal: 'rgba(3, 9, 16, 0.96)',
    sectorHover: 'rgba(4, 40, 52, 0.98)',
    sectorActive: 'rgba(0, 240, 255, 0.34)',
    hubBg: 'rgba(1, 3, 5, 0.98)',
  },
  imperial_jade: {
    name: 'Imperial Jade & Cinnabar Seal',
    desc: 'OLED black lacquer with Luminous Imperial Jade & Cinnabar Gold sigils',
    bgApp: 'bg-black',
    bgCanvas: 'bg-[#030A08]/80',
    bgPanel: 'bg-[#030A08]/95',
    bgHover: 'bg-[#1DF2A4]/14',
    border: 'border-[#FFCC29]/30',
    textPrimary: 'text-[#ECFDF5]',
    textSecondary: 'text-[#FFCC29]',
    bgHex: '#000000',
    surfaceHex: '#040D0A',
    accent: '#1DF2A4',
    subfolderAccent: '#FFCC29',
    subfolderLabel: 'Cinnabar Gold',
    textHex: '#ECFDF5',
    accentGlow: 'rgba(29, 242, 164, 0.56)',
    sectorNormal: 'rgba(4, 12, 9, 0.96)',
    sectorHover: 'rgba(6, 46, 32, 0.98)',
    sectorActive: 'rgba(29, 242, 164, 0.34)',
    hubBg: 'rgba(1, 4, 3, 0.98)',
  },
};

const LEGACY_THEME_MAP: Record<string, RadialTheme> = {
  obsidian: 'stormcaller_indigo',
  cobalt: 'chronomancer_sand',
  violet: 'void_rift',
  crimson: 'soulforged_teal',
  sakura: 'void_rift',
  mint_slate: 'sylvan_fae',
  nord: 'frostbite_rune',
  emerald: 'sylvan_fae',
  amber: 'solar_grimoire',
  cyberpunk: 'pyromancer_ember',
  monolith: 'frostbite_rune',
  high_contrast: 'stormcaller_indigo',
};

export function normalizeThemeId(raw?: string): RadialTheme {
  const clean = (raw || '').trim().toLowerCase();
  if (clean in THEME_CONFIG) {
    return clean as RadialTheme;
  }
  return LEGACY_THEME_MAP[clean] || 'solar_grimoire';
}

export interface WheelStylePreset {
  id: RadialWheelStyle;
  name: string;
  tagline: string;
  desc: string;
}

export const WHEEL_STYLE_PRESETS: readonly WheelStylePreset[] = [
  {
    id: 'arcana',
    name: 'Arcana',
    tagline: 'Occult Grimoire',
    desc: 'Ornate Elder Futhark runes, sacred octagram, satellites & off-center magic circles',
  },
  {
    id: 'minimalistic',
    name: 'Minimalistic',
    tagline: 'Pure Precision',
    desc: 'Ultra-clean OLED rings, razor hairline guides & zero visual clutter',
  },
  {
    id: 'soulslike',
    name: 'Soulslike',
    tagline: 'Cathedral Covenant',
    desc: 'Gothic pointed arches, barbed iron thorns, solemn Roman crests & ember core',
  },
  {
    id: 'steampunk',
    name: 'Steampunk',
    tagline: 'Clockwork Astrolabe',
    desc: 'Interlocking cogwheel teeth, riveted bezels, vernier ticks & escapement gears',
  },
  {
    id: 'futuristic',
    name: 'Futuristic',
    tagline: 'Orbital HUD',
    desc: 'Segmented targeting arcs, chamfered hex nodes, corner lock-ons & telemetry',
  },
];

export function normalizeWheelStyle(raw?: string): RadialWheelStyle {
  const clean = (raw || '').trim().toLowerCase();
  if (
    clean === 'arcana' ||
    clean === 'minimalistic' ||
    clean === 'soulslike' ||
    clean === 'steampunk' ||
    clean === 'futuristic'
  ) {
    return clean;
  }
  return 'arcana';
}
