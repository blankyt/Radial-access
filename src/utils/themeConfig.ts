import { RadialTheme } from '../types/radial';

export interface ThemeColors {
  bgApp: string;
  bgCanvas: string;
  bgPanel: string;
  bgHover: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  accent: string;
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
  if (Number.isNaN(num)) return [123, 79, 176];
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
  obsidian: {
    bgApp: 'bg-[#050507]',
    bgCanvas: 'bg-white/[0.04]',
    bgPanel: 'bg-neutral-950/75',
    bgHover: 'bg-white/[0.08]',
    border: 'border-white/25',
    textPrimary: 'text-zinc-100',
    textSecondary: 'text-zinc-400',
    accent: '#e9d5ff',
    accentGlow: 'rgba(192, 132, 252, 0.35)',
    sectorNormal: 'rgba(14, 14, 22, 0.44)',
    sectorHover: 'rgba(34, 24, 52, 0.58)',
    sectorActive: 'rgba(255, 255, 255, 0.20)',
    hubBg: 'rgba(12, 10, 20, 0.62)',
  },
  cyberpunk: {
    bgApp: 'bg-zinc-950',
    bgCanvas: 'bg-black/80',
    bgPanel: 'bg-zinc-900',
    bgHover: 'bg-zinc-800',
    border: 'border-yellow-500/30',
    textPrimary: 'text-yellow-400',
    textSecondary: 'text-zinc-400',
    accent: '#facc15',
    accentGlow: 'rgba(250, 204, 21, 0.45)',
    sectorNormal: 'rgba(18, 18, 20, 0.92)',
    sectorHover: 'rgba(39, 39, 42, 0.98)',
    sectorActive: 'rgba(250, 204, 21, 0.35)',
    hubBg: 'rgba(9, 9, 11, 0.98)',
  },
  nord: {
    bgApp: 'bg-slate-900',
    bgCanvas: 'bg-slate-950/70',
    bgPanel: 'bg-slate-800',
    bgHover: 'bg-slate-700/80',
    border: 'border-teal-500/20',
    textPrimary: 'text-slate-100',
    textSecondary: 'text-slate-300',
    accent: '#2dd4bf',
    accentGlow: 'rgba(45, 212, 191, 0.35)',
    sectorNormal: 'rgba(30, 41, 59, 0.90)',
    sectorHover: 'rgba(51, 65, 85, 0.98)',
    sectorActive: 'rgba(45, 212, 191, 0.25)',
    hubBg: 'rgba(15, 23, 42, 0.96)',
  },
  emerald: {
    bgApp: 'bg-zinc-950',
    bgCanvas: 'bg-zinc-900/70',
    bgPanel: 'bg-zinc-900',
    bgHover: 'bg-zinc-800',
    border: 'border-emerald-500/25',
    textPrimary: 'text-emerald-100',
    textSecondary: 'text-emerald-400/80',
    accent: '#10b981',
    accentGlow: 'rgba(16, 185, 129, 0.4)',
    sectorNormal: 'rgba(6, 30, 20, 0.90)',
    sectorHover: 'rgba(13, 50, 35, 0.98)',
    sectorActive: 'rgba(16, 185, 129, 0.3)',
    hubBg: 'rgba(4, 25, 16, 0.97)',
  },
  amber: {
    bgApp: 'bg-stone-950',
    bgCanvas: 'bg-stone-900/70',
    bgPanel: 'bg-stone-900',
    bgHover: 'bg-stone-800',
    border: 'border-amber-500/25',
    textPrimary: 'text-stone-100',
    textSecondary: 'text-amber-200/70',
    accent: '#f59e0b',
    accentGlow: 'rgba(245, 158, 11, 0.4)',
    sectorNormal: 'rgba(28, 25, 23, 0.90)',
    sectorHover: 'rgba(41, 37, 36, 0.98)',
    sectorActive: 'rgba(245, 158, 11, 0.28)',
    hubBg: 'rgba(20, 18, 16, 0.97)',
  },
  crimson: {
    bgApp: 'bg-[#090507]',
    bgCanvas: 'bg-rose-950/20',
    bgPanel: 'bg-neutral-950/90',
    bgHover: 'bg-rose-950/40',
    border: 'border-rose-500/25',
    textPrimary: 'text-rose-50',
    textSecondary: 'text-rose-300/75',
    accent: '#f43f5e',
    accentGlow: 'rgba(244, 63, 94, 0.42)',
    sectorNormal: 'rgba(22, 10, 15, 0.90)',
    sectorHover: 'rgba(42, 16, 26, 0.98)',
    sectorActive: 'rgba(244, 63, 94, 0.28)',
    hubBg: 'rgba(14, 7, 10, 0.97)',
  },
  violet: {
    bgApp: 'bg-[#07050d]',
    bgCanvas: 'bg-purple-950/20',
    bgPanel: 'bg-neutral-950/90',
    bgHover: 'bg-purple-950/40',
    border: 'border-purple-500/25',
    textPrimary: 'text-purple-50',
    textSecondary: 'text-purple-300/75',
    accent: '#a855f7',
    accentGlow: 'rgba(168, 85, 247, 0.42)',
    sectorNormal: 'rgba(18, 12, 30, 0.90)',
    sectorHover: 'rgba(34, 21, 56, 0.98)',
    sectorActive: 'rgba(168, 85, 247, 0.28)',
    hubBg: 'rgba(12, 8, 20, 0.97)',
  },
  cobalt: {
    bgApp: 'bg-[#050811]',
    bgCanvas: 'bg-blue-950/25',
    bgPanel: 'bg-slate-950/90',
    bgHover: 'bg-blue-950/45',
    border: 'border-blue-500/25',
    textPrimary: 'text-blue-50',
    textSecondary: 'text-blue-300/75',
    accent: '#3b82f6',
    accentGlow: 'rgba(59, 130, 246, 0.42)',
    sectorNormal: 'rgba(11, 18, 36, 0.90)',
    sectorHover: 'rgba(21, 34, 66, 0.98)',
    sectorActive: 'rgba(59, 130, 246, 0.28)',
    hubBg: 'rgba(8, 12, 24, 0.97)',
  },
  sakura: {
    bgApp: 'bg-[#0b060a]',
    bgCanvas: 'bg-pink-950/20',
    bgPanel: 'bg-neutral-950/90',
    bgHover: 'bg-pink-950/40',
    border: 'border-pink-400/25',
    textPrimary: 'text-pink-50',
    textSecondary: 'text-pink-300/75',
    accent: '#f472b6',
    accentGlow: 'rgba(244, 114, 182, 0.4)',
    sectorNormal: 'rgba(24, 12, 21, 0.90)',
    sectorHover: 'rgba(44, 21, 38, 0.98)',
    sectorActive: 'rgba(244, 114, 182, 0.28)',
    hubBg: 'rgba(16, 8, 14, 0.97)',
  },
  mint_slate: {
    bgApp: 'bg-[#060a09]',
    bgCanvas: 'bg-emerald-950/20',
    bgPanel: 'bg-zinc-950/90',
    bgHover: 'bg-emerald-950/35',
    border: 'border-emerald-400/25',
    textPrimary: 'text-emerald-50',
    textSecondary: 'text-emerald-300/75',
    accent: '#34d399',
    accentGlow: 'rgba(52, 211, 153, 0.38)',
    sectorNormal: 'rgba(13, 24, 21, 0.90)',
    sectorHover: 'rgba(22, 42, 37, 0.98)',
    sectorActive: 'rgba(52, 211, 153, 0.25)',
    hubBg: 'rgba(9, 16, 14, 0.97)',
  },
  monolith: {
    bgApp: 'bg-[#030304]',
    bgCanvas: 'bg-white/[0.03]',
    bgPanel: 'bg-black/92',
    bgHover: 'bg-white/[0.10]',
    border: 'border-white/30',
    textPrimary: 'text-white',
    textSecondary: 'text-zinc-400',
    accent: '#ffffff',
    accentGlow: 'rgba(255, 255, 255, 0.45)',
    sectorNormal: 'rgba(10, 10, 12, 0.94)',
    sectorHover: 'rgba(30, 30, 36, 0.98)',
    sectorActive: 'rgba(255, 255, 255, 0.22)',
    hubBg: 'rgba(5, 5, 6, 0.98)',
  },
  high_contrast: {
    bgApp: 'bg-black',
    bgCanvas: 'bg-black',
    bgPanel: 'bg-black',
    bgHover: 'bg-neutral-900',
    border: 'border-white',
    textPrimary: 'text-white',
    textSecondary: 'text-neutral-300',
    accent: '#00ffff',
    accentGlow: 'rgba(0, 255, 255, 0.8)',
    sectorNormal: 'rgba(0, 0, 0, 0.98)',
    sectorHover: 'rgba(24, 24, 27, 1)',
    sectorActive: 'rgba(0, 255, 255, 0.4)',
    hubBg: 'rgba(0, 0, 0, 1)',
  },
};

