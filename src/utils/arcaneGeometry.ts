import { polarToCartesian, Point } from './radialMath';

export interface ArcaneGlyphDef {
  id: string;
  name: string;
  unicode: string;
  path: string;
  /** Optional small terminal dots (cx, cy) in [-10, 10] space for engraved rune sharpness */
  dots?: readonly [number, number][];
}

/**
 * Reusable 24x24 (-10..10 coordinate space) SVG Glyph Pack:
 * 24 Elder Futhark runes + 8 Classical Alchemical sigils.
 * Rendered once inside <defs> and instanced with <use href="#..." />, and also
 * exposed as base64-encoded SVG data URIs in ARCANE_BASE64_GLYPHS for fallback/CSS mask usage.
 */
export const ELDER_FUTHARK_GLYPHS: readonly ArcaneGlyphDef[] = [
  { id: 'rune-fehu', name: 'Fehu', unicode: 'ᚠ', path: 'M -4 -8.5 L -4 8.5 M -4 -3 L 4.5 -8 M -4 2 L 4.5 -3', dots: [[-4, -8.5], [4.5, -8]] },
  { id: 'rune-uruz', name: 'Uruz', unicode: 'ᚢ', path: 'M -4.5 8.5 L -4.5 -8 L 4.5 -1.5 L 4.5 8.5', dots: [[-4.5, 8.5], [4.5, 8.5]] },
  { id: 'rune-thurisaz', name: 'Thurisaz', unicode: 'ᚦ', path: 'M -3.5 -8.5 L -3.5 8.5 M -3.5 -3.8 L 4.5 0 L -3.5 3.8', dots: [[4.5, 0]] },
  { id: 'rune-ansuz', name: 'Ansuz', unicode: 'ᚨ', path: 'M -4 -8.5 L -4 8.5 M -4 -7 L 4.5 -2 M -4 -1.5 L 4.5 3.5', dots: [[4.5, -2], [4.5, 3.5]] },
  { id: 'rune-raido', name: 'Raido', unicode: 'ᚱ', path: 'M -4 -8.5 L -4 8.5 M -4 -8 L 4.5 -3.5 L -4 0.5 L 4.5 8.5', dots: [[-4, -8.5], [4.5, 8.5]] },
  { id: 'rune-kenaz', name: 'Kenaz', unicode: 'ᚲ', path: 'M 4 -7.5 L -4.5 0 L 4 7.5', dots: [[-4.5, 0]] },
  { id: 'rune-gebo', name: 'Gebo', unicode: 'ᚷ', path: 'M -5.2 -7.8 L 5.2 7.8 M 5.2 -7.8 L -5.2 7.8', dots: [[0, 0]] },
  { id: 'rune-wunjo', name: 'Wunjo', unicode: 'ᚹ', path: 'M -3.5 -8.5 L -3.5 8.5 M -3.5 -8 L 4.5 -3.2 L -3.5 1.2', dots: [[4.5, -3.2]] },
  { id: 'rune-hagalaz', name: 'Hagalaz', unicode: 'ᚺ', path: 'M -4.5 -8.5 L -4.5 8.5 M 4.5 -8.5 L 4.5 8.5 M -4.5 -2 L 4.5 2.5' },
  { id: 'rune-nauthiz', name: 'Nauthiz', unicode: 'ᚾ', path: 'M 0 -8.5 L 0 8.5 M -5.2 -2.5 L 5.2 2.5', dots: [[0, -8.5], [0, 8.5]] },
  { id: 'rune-isa', name: 'Isa', unicode: 'ᛁ', path: 'M 0 -8.5 L 0 8.5 M -2.2 -8.5 L 2.2 -8.5 M -2.2 8.5 L 2.2 8.5', dots: [[0, 0]] },
  { id: 'rune-jera', name: 'Jera', unicode: 'ᛃ', path: 'M -1.5 -8 L 4 -3.2 L -1.5 1.6 M 1.5 -1.6 L -4 3.2 L 1.5 8' },
  { id: 'rune-eihwaz', name: 'Eihwaz', unicode: 'ᛇ', path: 'M 0 -8.5 L 0 8.5 M 0 -8 L 4.5 -4.2 M 0 8 L -4.5 4.2', dots: [[4.5, -4.2], [-4.5, 4.2]] },
  { id: 'rune-perthro', name: 'Perthro', unicode: 'ᛈ', path: 'M -4 -8.5 L -4 8.5 M -4 -8 L 4.2 -4.2 L -0.5 -1.4 M -4 8 L 4.2 4.2 L -0.5 1.4' },
  { id: 'rune-algiz', name: 'Algiz', unicode: 'ᛉ', path: 'M 0 -8.5 L 0 8.5 M 0 -1.2 L -5.2 -7.2 M 0 -1.2 L 5.2 -7.2', dots: [[-5.2, -7.2], [5.2, -7.2], [0, -8.5]] },
  { id: 'rune-sowilo', name: 'Sowilo', unicode: 'ᛊ', path: 'M 4 -8 L -3.8 -1 L 3.8 1 L -4 8', dots: [[4, -8], [-4, 8]] },
  { id: 'rune-tiwaz', name: 'Tiwaz', unicode: 'ᛏ', path: 'M 0 -8 L 0 8.5 M -5.2 -2.8 L 0 -8 L 5.2 -2.8', dots: [[0, -8]] },
  { id: 'rune-berkano', name: 'Berkano', unicode: 'ᛒ', path: 'M -3.8 -8.5 L -3.8 8.5 M -3.8 -8 L 4 -3.8 L -3.8 0 L 4 4.2 L -3.8 8' },
  { id: 'rune-ehwaz', name: 'Ehwaz', unicode: 'ᛖ', path: 'M -4.8 -8.5 L -4.8 8.5 M 4.8 -8.5 L 4.8 8.5 M -4.8 -8 L 0 -2 L 4.8 -8' },
  { id: 'rune-mannaz', name: 'Mannaz', unicode: 'ᛗ', path: 'M -4.8 -8.5 L -4.8 8.5 M 4.8 -8.5 L 4.8 8.5 M -4.8 -7.8 L 4.8 1.2 M 4.8 -7.8 L -4.8 1.2' },
  { id: 'rune-laguz', name: 'Laguz', unicode: 'ᛚ', path: 'M -3.5 -8.5 L -3.5 8.5 M -3.5 -8 L 4.5 -2.2', dots: [[-3.5, 8.5], [4.5, -2.2]] },
  { id: 'rune-ingwaz', name: 'Ingwaz', unicode: 'ᛜ', path: 'M 0 -6.2 L 5.2 0 L 0 6.2 L -5.2 0 Z', dots: [[0, 0]] },
  { id: 'rune-othala', name: 'Othala', unicode: 'ᛟ', path: 'M 0 -8 L 4.8 -2.8 L -4.8 8 M 0 -8 L -4.8 -2.8 L 4.8 8', dots: [[0, -8]] },
  { id: 'rune-dagaz', name: 'Dagaz', unicode: 'ᛞ', path: 'M -4.8 -7.8 L -4.8 7.8 L 4.8 -7.8 L 4.8 7.8 Z' },
];

export const ALCHEMICAL_GLYPHS: readonly ArcaneGlyphDef[] = [
  { id: 'alch-fire', name: 'Ignis', unicode: '🜂', path: 'M 0 -7.5 L 6.8 5.2 L -6.8 5.2 Z', dots: [[0, 1.2]] },
  { id: 'alch-water', name: 'Aqua', unicode: '🜄', path: 'M -6.8 -5.2 L 6.8 -5.2 L 0 7.5 Z', dots: [[0, -1.2]] },
  { id: 'alch-air', name: 'Aer', unicode: '🜁', path: 'M 0 -7.5 L 6.8 5.2 L -6.8 5.2 Z M -5.4 -0.8 L 5.4 -0.8' },
  { id: 'alch-earth', name: 'Terra', unicode: '🜃', path: 'M -6.8 -5.2 L 6.8 -5.2 L 0 7.5 Z M -5.4 0.8 L 5.4 0.8' },
  { id: 'alch-salt', name: 'Sal', unicode: '🜔', path: 'M -6.2 0 A 6.2 6.2 0 1 0 6.2 0 A 6.2 6.2 0 1 0 -6.2 0 M -6.2 0 L 6.2 0' },
  { id: 'alch-sulphur', name: 'Sulphur', unicode: '🜍', path: 'M 0 -7.8 L 5.2 0.4 L -5.2 0.4 Z M 0 0.4 L 0 8.2 M -3.8 4.8 L 3.8 4.8' },
  { id: 'alch-mercury', name: 'Mercurius', unicode: '☿', path: 'M -4.2 0 A 4.2 4.2 0 1 0 4.2 0 A 4.2 4.2 0 1 0 -4.2 0 M -4.8 -7.4 Q 0 -3.4 4.8 -7.4 M 0 4.2 L 0 8.8 M -3.4 6.6 L 3.4 6.6' },
  { id: 'alch-sol', name: 'Sol', unicode: '☉', path: 'M -6.2 0 A 6.2 6.2 0 1 0 6.2 0 A 6.2 6.2 0 1 0 -6.2 0', dots: [[0, 0]] },
];

export const ARCANE_GLYPH_PACK: readonly ArcaneGlyphDef[] = [
  ...ELDER_FUTHARK_GLYPHS,
  ...ALCHEMICAL_GLYPHS,
];

function encodeSvgDataUri(glyph: ArcaneGlyphDef, strokeColor = '#e2e8f0'): string {
  const dotMarkup = (glyph.dots || [])
    .map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="1.05" fill="${strokeColor}"/>`)
    .join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-12 -12 24 24"><path d="${glyph.path}" fill="none" stroke="${strokeColor}" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/>${dotMarkup}</svg>`;
  if (typeof btoa === 'function') {
    return `data:image/svg+xml;base64,${btoa(svg)}`;
  }
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/**
 * Base64-encoded SVG glyph set keyed by glyph id (zero font-download dependency).
 */
export const ARCANE_BASE64_GLYPHS: Record<string, string> = Object.fromEntries(
  ARCANE_GLYPH_PACK.map((glyph) => [glyph.id, encodeSvgDataUri(glyph)])
);

export const ROMAN_MARKS: readonly string[] = [
  'XII',
  'I',
  'II',
  'III',
  'IV',
  'V',
  'VI',
  'VII',
  'VIII',
  'IX',
  'X',
  'XI',
];

export interface GlyphPlacement {
  glyphId: string;
  x: number;
  y: number;
  angle: number;
  scale: number;
  dotX?: number;
  dotY?: number;
}

export interface RomanMarkInstance {
  x: number;
  y: number;
  angle: number;
  label: string;
}

export interface TickInstance {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  major: boolean;
}

export interface SatelliteInstance {
  x: number;
  y: number;
  angle: number;
  r: number;
  glyphId: string;
}

export interface AstrolabeFinial {
  x: number;
  y: number;
  angle: number;
  path: string;
}

export interface DecoCircleInstance {
  id: number;
  tier: 'major' | 'minor';
  cx: number;
  cy: number;
  r: number;
  innerRimR: number;
  runeTrackR: number;
  innerTrackR: number;
  coreR: number;
  outerSpeed: number;
  innerSpeed: number;
  glyphId: string;
  crestScale: number;
  ticks: TickInstance[];
  runes: GlyphPlacement[];
  innerPolyPaths: string[];
  lobes: { x: number; y: number; r: number }[];
}

export interface DecoChordInstance {
  x1a: number;
  y1a: number;
  x2a: number;
  y2a: number;
  x1b: number;
  y1b: number;
  x2b: number;
  y2b: number;
  midX: number;
  midY: number;
}

export interface ArcaneCircleGeometry {
  size: number;
  center: number;
  outerR: number;
  outerInnerLineR: number;
  outerRuneR: number;
  romanR: number;
  middleOuterR: number;
  middleInnerR: number;
  middleRuneR: number;
  satelliteR: number;
  innerAstrolabeR: number;
  innerGeomR: number;
  innerCoreR: number;
  hubCollarR: number;
  hubR: number;
  nodeOrbitSingleR: number;
  nodeOrbitDualInnerR: number;
  nodeOrbitDualOuterR: number;
  ticks: TickInstance[];
  outerRunes: GlyphPlacement[];
  romanMarks: RomanMarkInstance[];
  middleRunes: GlyphPlacement[];
  satellites: SatelliteInstance[];
  /** Animated Center Sacred Mandala / Octagram + Vesica Lotus Petals (replaces static star) */
  mandalaSquareA: string;
  mandalaSquareB: string;
  mandalaPetalPaths: string[];
  mandalaDiamondPts: Point[];
  /** Counter-rotating Astrolabe Brackets & Cardinal Spear Finials */
  astrolabeArcs: string[];
  astrolabeFinials: AstrolabeFinial[];
  innerConnectorLines: { x1: number; y1: number; x2: number; y2: number }[];
  /** Steampunk style precomputed gear paths & studs */
  gearOuterPath: string;
  gearMiddlePath: string;
  gearInnerHubPath: string;
  gearSpokes: { x1: number; y1: number; x2: number; y2: number }[];
  gearRivets: { x: number; y: number }[];
  /** Soulslike style gothic arches, thorns & cathedral diamond tracery */
  gothicThornOuterPath: string;
  gothicRoseArches: string[];
  gothicMiddleTracery: string;
  gothicCardinalCrests: { x: number; y: number; angle: number }[];
  /** Futuristic HUD segmented arcs, octagon & coordinate markers */
  futuristicOuterArcs: string[];
  futuristicMiddleArcs: string[];
  futuristicInnerOctagon: string;
  futuristicBracketMarks: { x: number; y: number; angle: number; label: string }[];
}

export interface DecoLayout {
  decoCircles: DecoCircleInstance[];
  decoChords: DecoChordInstance[];
}

export function createRandomDecoSeed(excludeSeed?: number): number {
  let next = Math.floor(Math.random() * 0x7ffffffd) + 1;
  while (excludeSeed !== undefined && next === excludeSeed) {
    next = Math.floor(Math.random() * 0x7ffffffd) + 1;
  }
  return next;
}

function createSeededRng(seed: number): () => number {
  let state = (seed ^ (seed >>> 16)) >>> 0 || 0x9e3779b9;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates an asymmetric, randomly placed cluster of decorative magic circles
 * anywhere around the wheel circumference. Main wheels and subfolders use distinct
 * seeds, counts, angular phases, and geometric mixes so they are never the same.
 */
export function generateRandomDecoLayout(
  center: number,
  outerR: number,
  seed: number,
  isSubfolder: boolean = false
): DecoLayout {
  const effectiveSeed = isSubfolder ? ((seed ^ 0x5bd1e995) >>> 0) : (seed >>> 0);
  const rand = createSeededRng(effectiveSeed);

  const count = isSubfolder ? (rand() < 0.5 ? 4 : 5) : (rand() < 0.5 ? 6 : 7);
  const majorCount = isSubfolder ? (count === 4 ? 2 : 3) : 3;

  const tiers: ('major' | 'minor')[] = [];
  for (let i = 0; i < count; i++) {
    tiers.push(i < majorCount ? 'major' : 'minor');
  }
  for (let i = tiers.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [tiers[i], tiers[j]] = [tiers[j], tiers[i]];
  }

  const crestPool = [...ALCHEMICAL_GLYPHS, ...ELDER_FUTHARK_GLYPHS.slice(0, 12)];
  for (let i = crestPool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [crestPool[i], crestPool[j]] = [crestPool[j], crestPool[i]];
  }

  const baseAngle = rand() * 360;
  const sectorSpan = 360 / count;
  const lobeCandidateMajor = Math.floor(rand() * majorCount);
  let seenMajor = 0;

  const decoCircles: DecoCircleInstance[] = [];
  for (let idx = 0; idx < count; idx++) {
    const tier = tiers[idx];
    const isMajor = tier === 'major';

    // Random angular placement within each stratified circumference sector
    const jitter = 0.12 + rand() * 0.76;
    const angleDeg = (baseAngle + (idx + jitter) * sectorSpan) % 360;
    const distRatio = isMajor
      ? 0.90 + rand() * 0.16
      : 0.88 + rand() * 0.22;
    const radiusRatio = isMajor
      ? (isSubfolder ? 0.245 + rand() * 0.065 : 0.26 + rand() * 0.075)
      : (isSubfolder ? 0.145 + rand() * 0.055 : 0.155 + rand() * 0.06);

    const epicenter = polarToCartesian(center, center, outerR * distRatio, angleDeg);
    const r = outerR * radiusRatio;
    const innerRimR = r * 0.89;
    const runeTrackR = r * 0.74;
    const innerTrackR = r * 0.56;
    const coreR = r * 0.34;

    const tickCount = isMajor ? (rand() < 0.5 ? 32 : 36) : (rand() < 0.5 ? 20 : 24);
    const decoTicks: TickInstance[] = [];
    for (let tIdx = 0; tIdx < tickCount; tIdx++) {
      const a = (tIdx * 360) / tickCount;
      const majorTick = tIdx % 3 === 0;
      const tStart = polarToCartesian(0, 0, r, a);
      const tEnd = polarToCartesian(0, 0, majorTick ? innerRimR * 0.94 : r - r * 0.08, a);
      decoTicks.push({
        x1: Number(tStart.x.toFixed(2)),
        y1: Number(tStart.y.toFixed(2)),
        x2: Number(tEnd.x.toFixed(2)),
        y2: Number(tEnd.y.toFixed(2)),
        major: majorTick,
      });
    }

    const runeCount = isMajor ? 10 + Math.floor(rand() * 4) : 7 + Math.floor(rand() * 4);
    const runeOffset = Math.floor(rand() * ELDER_FUTHARK_GLYPHS.length);
    const decoRuneScale = Number(Math.max(0.22, r * 0.0088).toFixed(3));
    const decoRunes: GlyphPlacement[] = [];
    for (let rIdx = 0; rIdx < runeCount; rIdx++) {
      const a = (rIdx * 360) / runeCount;
      const pt = polarToCartesian(0, 0, runeTrackR, a);
      const glyph = ELDER_FUTHARK_GLYPHS[(runeOffset + rIdx * 2) % ELDER_FUTHARK_GLYPHS.length];
      decoRunes.push({
        glyphId: glyph.id,
        x: Number(pt.x.toFixed(2)),
        y: Number(pt.y.toFixed(2)),
        angle: a,
        scale: decoRuneScale,
      });
    }

    const polyOptionsMajor = [3, 4, 5, 6];
    const polyOptionsMinor = [0, 0, 3, 4];
    const polySides = isMajor
      ? polyOptionsMajor[Math.floor(rand() * polyOptionsMajor.length)]
      : polyOptionsMinor[Math.floor(rand() * polyOptionsMinor.length)];
    const polyAngle = rand() * 60;
    const innerPolyPaths: string[] = [];
    if (polySides === 6) {
      innerPolyPaths.push(polygonPath(0, 0, innerTrackR, 3, polyAngle).d);
      innerPolyPaths.push(polygonPath(0, 0, innerTrackR, 3, polyAngle + 180).d);
    } else if (polySides === 5) {
      innerPolyPaths.push(polygonPath(0, 0, innerTrackR, 5, polyAngle).d);
    } else if (polySides === 4) {
      innerPolyPaths.push(polygonPath(0, 0, innerTrackR, 4, polyAngle).d);
      innerPolyPaths.push(polygonPath(0, 0, innerTrackR, 4, polyAngle + 45).d);
    } else if (polySides === 3) {
      innerPolyPaths.push(polygonPath(0, 0, innerTrackR, 3, polyAngle).d);
      innerPolyPaths.push(polygonPath(0, 0, innerTrackR * 0.72, 3, polyAngle + 180).d);
    }

    let hasLobes = false;
    if (isMajor) {
      hasLobes = seenMajor === lobeCandidateMajor && (!isSubfolder || rand() < 0.65);
      seenMajor++;
    }
    const lobeCount = rand() < 0.5 ? 3 : 4;
    const lobes = hasLobes
      ? Array.from({ length: lobeCount }, (_, li) => {
          const lobeAngle = polyAngle + (li * 360) / lobeCount;
          const lp = polarToCartesian(0, 0, r * 1.03, lobeAngle);
          return {
            x: Number(lp.x.toFixed(2)),
            y: Number(lp.y.toFixed(2)),
            r: Number((r * 0.23).toFixed(2)),
          };
        })
      : [];

    const outerDir = rand() < 0.5 ? 1 : -1;
    const outerSpeed = Number((outerDir * (7.5 + rand() * 8.5)).toFixed(2));
    const innerSpeed = Number((-outerDir * (13.0 + rand() * 11.5)).toFixed(2));
    const crestGlyph = crestPool[idx % crestPool.length];

    decoCircles.push({
      id: idx,
      tier,
      cx: Number(epicenter.x.toFixed(2)),
      cy: Number(epicenter.y.toFixed(2)),
      r: Number(r.toFixed(2)),
      innerRimR: Number(innerRimR.toFixed(2)),
      runeTrackR: Number(runeTrackR.toFixed(2)),
      innerTrackR: Number(innerTrackR.toFixed(2)),
      coreR: Number(coreR.toFixed(2)),
      outerSpeed,
      innerSpeed,
      glyphId: crestGlyph.id,
      crestScale: Number(Math.max(0.32, r * 0.0155).toFixed(3)),
      ticks: decoTicks,
      runes: decoRunes,
      innerPolyPaths,
      lobes,
    });
  }

  // Adaptive double-line sacred chord struts linking the major random epicenters
  const majorIndices = decoCircles
    .map((c, i) => (c.tier === 'major' ? i : -1))
    .filter((i) => i >= 0);
  const minorIndices = decoCircles
    .map((c, i) => (c.tier === 'minor' ? i : -1))
    .filter((i) => i >= 0);

  const chordPairs: [number, number][] = [];
  if (majorIndices.length >= 3) {
    chordPairs.push(
      [majorIndices[0], majorIndices[1]],
      [majorIndices[1], majorIndices[2]],
      [majorIndices[2], majorIndices[0]]
    );
  } else if (majorIndices.length === 2) {
    chordPairs.push([majorIndices[0], majorIndices[1]]);
    if (minorIndices.length >= 1) {
      chordPairs.push([majorIndices[1], minorIndices[0]], [minorIndices[0], majorIndices[0]]);
    }
  }

  const chordHalfGap = Math.max(1.8, outerR * 0.0115);
  const decoChords: DecoChordInstance[] = [];
  for (const [aIdx, bIdx] of chordPairs) {
    const a = decoCircles[aIdx];
    const b = decoCircles[bIdx];
    if (!a || !b) continue;
    const dx = b.cx - a.cx;
    const dy = b.cy - a.cy;
    const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * chordHalfGap;
    const ny = (dx / len) * chordHalfGap;
    decoChords.push({
      x1a: Number((a.cx + nx).toFixed(2)),
      y1a: Number((a.cy + ny).toFixed(2)),
      x2a: Number((b.cx + nx).toFixed(2)),
      y2a: Number((b.cy + ny).toFixed(2)),
      x1b: Number((a.cx - nx).toFixed(2)),
      y1b: Number((a.cy - ny).toFixed(2)),
      x2b: Number((b.cx - nx).toFixed(2)),
      y2b: Number((b.cy - ny).toFixed(2)),
      midX: Number(((a.cx + b.cx) / 2).toFixed(2)),
      midY: Number(((a.cy + b.cy) / 2).toFixed(2)),
    });
  }

  return { decoCircles, decoChords };
}

const GEOMETRY_CACHE = new Map<string, ArcaneCircleGeometry>();
const MAX_CACHE_ENTRIES = 16;

function polygonPath(cx: number, cy: number, radius: number, sides: number, offsetDeg: number): { d: string; vertices: Point[] } {
  const vertices: Point[] = [];
  for (let i = 0; i < sides; i++) {
    const deg = offsetDeg + (i * 360) / sides;
    vertices.push(polarToCartesian(cx, cy, radius, deg));
  }
  const d =
    vertices.map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(2)} ${pt.y.toFixed(2)}`).join(' ') + ' Z';
  return { d, vertices };
}

function arcSegmentPath(cx: number, cy: number, radius: number, startDeg: number, endDeg: number): string {
  const p1 = polarToCartesian(cx, cy, radius, startDeg);
  const p2 = polarToCartesian(cx, cy, radius, endDeg);
  const largeArc = endDeg - startDeg > 180 ? 1 : 0;
  return `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)} A ${radius.toFixed(2)} ${radius.toFixed(2)} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
}

/**
 * Generates an SVG gear-tooth ring path centered at (cx, cy).
 */
export function gearCirclePathD(
  cx: number,
  cy: number,
  tipRadius: number,
  rootRadius: number,
  teeth: number,
  offsetDeg: number = 0
): string {
  const safeTeeth = Math.max(6, Math.round(teeth));
  const step = 360 / safeTeeth;
  const parts: string[] = [];
  for (let i = 0; i < safeTeeth; i++) {
    const base = offsetDeg + i * step;
    const a0 = base;
    const a1 = base + step * 0.14;
    const a2 = base + step * 0.48;
    const a3 = base + step * 0.62;
    const p0 = polarToCartesian(cx, cy, rootRadius, a0);
    const p1 = polarToCartesian(cx, cy, tipRadius, a1);
    const p2 = polarToCartesian(cx, cy, tipRadius, a2);
    const p3 = polarToCartesian(cx, cy, rootRadius, a3);
    parts.push(
      `${i === 0 ? 'M' : 'L'} ${p0.x.toFixed(2)} ${p0.y.toFixed(2)}`,
      `L ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
      `L ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
      `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`
    );
  }
  return `${parts.join(' ')} Z`;
}

/**
 * Generates a chamfered octagon SVG path (futuristic HUD node / frame).
 */
export function chamferedOctagonPathD(cx: number, cy: number, radius: number, offsetDeg: number = 22.5): string {
  return polygonPath(cx, cy, radius, 8, offsetDeg).d;
}

/**
 * Generates a spiked gothic thorn-ring path centered at (cx, cy).
 */
export function gothicThornRingPathD(
  cx: number,
  cy: number,
  baseRadius: number,
  spikeRadius: number,
  points: number,
  offsetDeg: number = 0
): string {
  const safePts = Math.max(4, Math.round(points));
  const step = 360 / safePts;
  const parts: string[] = [];
  for (let i = 0; i < safePts; i++) {
    const mid = offsetDeg + i * step;
    const pL = polarToCartesian(cx, cy, baseRadius, mid - step * 0.16);
    const pTip = polarToCartesian(cx, cy, spikeRadius, mid);
    const pR = polarToCartesian(cx, cy, baseRadius, mid + step * 0.16);
    parts.push(
      `M ${pL.x.toFixed(2)} ${pL.y.toFixed(2)} L ${pTip.x.toFixed(2)} ${pTip.y.toFixed(2)} L ${pR.x.toFixed(2)} ${pR.y.toFixed(2)}`
    );
  }
  return parts.join(' ');
}

/**
 * Computes (or returns cached) arcane ring paths, glyph placements, tick lines,
 * satellite circles, and animated center mandala / astrolabe geometry for a given size.
 */
export function getCachedArcaneGeometry(size: number, hubRadiusOverride?: number): ArcaneCircleGeometry {
  const key = Math.round(size);
  const defaultHub = Math.max(26, key * 0.116);
  const hubR = Number(
    (
      hubRadiusOverride !== undefined
        ? Math.max(26, Math.min(key * 0.145, hubRadiusOverride))
        : defaultHub
    ).toFixed(1)
  );
  const cacheKey = `${key}:${hubR}`;
  const existing = GEOMETRY_CACHE.get(cacheKey);
  if (existing) {
    return existing;
  }

  const center = key / 2;
  const outerR = key * 0.472;
  const outerInnerLineR = key * 0.448;
  const romanR = key * 0.460;
  const outerRuneR = key * 0.417;

  const middleOuterR = key * 0.378;
  const middleInnerR = key * 0.344;
  const middleRuneR = key * 0.361;
  const satelliteR = key * 0.378;

  // Slightly wider node orbit + regulated hub so slot labels have clean air above center mandala across all sizes
  const nodeOrbitSingleR = key * 0.306;
  const nodeOrbitDualInnerR = key * 0.215;
  const nodeOrbitDualOuterR = key * 0.365;

  const innerAstrolabeR = key * 0.228;
  const innerGeomR = key * 0.204;
  const innerCoreR = key * 0.162;
  const hubCollarR = hubR + Math.max(4.5, key * 0.0155);

  // 72 circumferential ticks on outer double ring (every 5 deg)
  const ticks: TickInstance[] = [];
  for (let i = 0; i < 72; i++) {
    const angle = i * 5;
    const major = i % 6 === 0;
    const medium = !major && i % 3 === 0;
    const rStart = outerR;
    const rEnd = major
      ? outerInnerLineR - key * 0.012
      : medium
      ? outerInnerLineR - key * 0.0025
      : outerR - key * 0.0085;
    const p1 = polarToCartesian(center, center, rStart, angle);
    const p2 = polarToCartesian(center, center, rEnd, angle);
    ticks.push({
      x1: Number(p1.x.toFixed(2)),
      y1: Number(p1.y.toFixed(2)),
      x2: Number(p2.x.toFixed(2)),
      y2: Number(p2.y.toFixed(2)),
      major,
    });
  }

  // 24 Elder Futhark runes from the 24x24 SVG Glyph Pack + separator dots
  const outerRuneScale = Number(Math.max(0.36, key * 0.00142).toFixed(3));
  const outerRunes: GlyphPlacement[] = ELDER_FUTHARK_GLYPHS.map((glyph, idx) => {
    const step = 360 / ELDER_FUTHARK_GLYPHS.length;
    const angle = idx * step;
    const pt = polarToCartesian(center, center, outerRuneR, angle);
    const dotPt = polarToCartesian(center, center, outerRuneR, angle + step / 2);
    return {
      glyphId: glyph.id,
      x: Number(pt.x.toFixed(2)),
      y: Number(pt.y.toFixed(2)),
      angle,
      scale: outerRuneScale,
      dotX: Number(dotPt.x.toFixed(2)),
      dotY: Number(dotPt.y.toFixed(2)),
    };
  });

  // 12 Cinzel Roman numeral marks around outer ring track
  const romanMarks: RomanMarkInstance[] = ROMAN_MARKS.map((label, idx) => {
    const angle = idx * 30;
    const pt = polarToCartesian(center, center, romanR, angle);
    return {
      x: Number(pt.x.toFixed(2)),
      y: Number(pt.y.toFixed(2)),
      angle,
      label,
    };
  });

  // 16 Alchemical / Runic glyphs on the counter-rotating middle ring
  const middleRuneScale = Number(Math.max(0.38, key * 0.00116).toFixed(3));
  const middleGlyphCount = 16;
  const middleRunes: GlyphPlacement[] = [];
  for (let i = 0; i < middleGlyphCount; i++) {
    const angle = i * (360 / middleGlyphCount) + 11.25;
    const pt = polarToCartesian(center, center, middleRuneR, angle);
    const glyph =
      i % 2 === 0
        ? ALCHEMICAL_GLYPHS[(i / 2) % ALCHEMICAL_GLYPHS.length]
        : ELDER_FUTHARK_GLYPHS[(i * 3) % ELDER_FUTHARK_GLYPHS.length];
    middleRunes.push({
      glyphId: glyph.id,
      x: Number(pt.x.toFixed(2)),
      y: Number(pt.y.toFixed(2)),
      angle,
      scale: middleRuneScale,
    });
  }

  // 6 orbiting satellite sigil circles on the middle ring
  const satCount = 6;
  const satCircleR = Math.max(6.8, key * 0.0195);
  const satellites: SatelliteInstance[] = [];
  for (let i = 0; i < satCount; i++) {
    const angle = i * (360 / satCount);
    const pt = polarToCartesian(center, center, satelliteR, angle);
    satellites.push({
      x: Number(pt.x.toFixed(2)),
      y: Number(pt.y.toFixed(2)),
      angle,
      r: Number(satCircleR.toFixed(2)),
      glyphId: ALCHEMICAL_GLYPHS[i % ALCHEMICAL_GLYPHS.length].id,
    });
  }

  // Animated Center Sacred Mandala / Octagram + Curved Vesica Lotus Petals (replaces static star)
  const sqA = polygonPath(center, center, innerGeomR, 4, 0);
  const sqB = polygonPath(center, center, innerGeomR, 4, 45);
  const mandalaDiamondPts = [...sqA.vertices, ...sqB.vertices];

  // 8 Curved Vesica Lotus Arcs connecting hub collar toward outer mandala vertices
  const mandalaPetalPaths: string[] = [];
  for (let i = 0; i < 8; i++) {
    const baseDeg = i * 45;
    const pStart = polarToCartesian(center, center, innerCoreR * 0.85, baseDeg - 18);
    const pTip = polarToCartesian(center, center, innerGeomR, baseDeg);
    const pEnd = polarToCartesian(center, center, innerCoreR * 0.85, baseDeg + 18);
    const ctrlL = polarToCartesian(center, center, innerGeomR * 0.94, baseDeg - 14);
    const ctrlR = polarToCartesian(center, center, innerGeomR * 0.94, baseDeg + 14);
    mandalaPetalPaths.push(
      `M ${pStart.x.toFixed(2)} ${pStart.y.toFixed(2)} Q ${ctrlL.x.toFixed(2)} ${ctrlL.y.toFixed(2)} ${pTip.x.toFixed(2)} ${pTip.y.toFixed(2)} Q ${ctrlR.x.toFixed(2)} ${ctrlR.y.toFixed(2)} ${pEnd.x.toFixed(2)} ${pEnd.y.toFixed(2)}`
    );
  }

  // Connecting chords from octagram vertices toward middle track
  const innerConnectorLines = mandalaDiamondPts.map((v, idx) => {
    const deg = idx < 4 ? idx * 90 : (idx - 4) * 90 + 45;
    const outerAnchor = polarToCartesian(center, center, middleInnerR, deg);
    return {
      x1: Number(v.x.toFixed(2)),
      y1: Number(v.y.toFixed(2)),
      x2: Number(outerAnchor.x.toFixed(2)),
      y2: Number(outerAnchor.y.toFixed(2)),
    };
  });

  // Counter-rotating Astrolabe Brackets + 4 Cardinal Spear Finials around center mandala
  const astrolabeArcs = [
    arcSegmentPath(center, center, innerAstrolabeR, 14, 76),
    arcSegmentPath(center, center, innerAstrolabeR, 104, 166),
    arcSegmentPath(center, center, innerAstrolabeR, 194, 256),
    arcSegmentPath(center, center, innerAstrolabeR, 284, 346),
  ];

  const astrolabeFinials: AstrolabeFinial[] = [0, 90, 180, 270].map((angle) => {
    const pt = polarToCartesian(center, center, innerAstrolabeR, angle);
    return {
      x: Number(pt.x.toFixed(2)),
      y: Number(pt.y.toFixed(2)),
      angle,
      path: 'M 0 -5.5 L 3.4 0 L 0 5.5 L -3.4 0 Z',
    };
  });

  // Steampunk clockwork gear teeth, balance spokes & bezel rivets
  const gearOuterPath = gearCirclePathD(center, center, outerR + key * 0.011, outerR - key * 0.004, 36, -5);
  const gearMiddlePath = gearCirclePathD(center, center, middleOuterR + key * 0.0085, middleOuterR - key * 0.0045, 24, 0);
  const gearInnerHubPath = gearCirclePathD(center, center, innerAstrolabeR + key * 0.006, innerAstrolabeR - key * 0.004, 16, 11.25);
  const gearSpokes = [0, 90, 180, 270].map((deg) => {
    const s = polarToCartesian(center, center, hubCollarR, deg);
    const e = polarToCartesian(center, center, middleInnerR, deg);
    return {
      x1: Number(s.x.toFixed(2)),
      y1: Number(s.y.toFixed(2)),
      x2: Number(e.x.toFixed(2)),
      y2: Number(e.y.toFixed(2)),
    };
  });
  const gearRivets = Array.from({ length: 12 }, (_, idx) => {
    const pt = polarToCartesian(center, center, (outerR + outerInnerLineR) / 2, idx * 30 + 15);
    return { x: Number(pt.x.toFixed(2)), y: Number(pt.y.toFixed(2)) };
  });

  // Soulslike cathedral gothic thorns, pointed arches & crest anchors
  const gothicThornOuterPath = gothicThornRingPathD(center, center, outerR, outerR + key * 0.014, 16, 0);
  const gothicRoseArches: string[] = [];
  for (let i = 0; i < 8; i++) {
    const aDeg = i * 45;
    const pL = polarToCartesian(center, center, innerCoreR * 0.92, aDeg - 19);
    const pPeak = polarToCartesian(center, center, middleInnerR * 0.96, aDeg);
    const pR = polarToCartesian(center, center, innerCoreR * 0.92, aDeg + 19);
    const cL = polarToCartesian(center, center, innerGeomR * 1.15, aDeg - 10);
    const cR = polarToCartesian(center, center, innerGeomR * 1.15, aDeg + 10);
    gothicRoseArches.push(
      `M ${pL.x.toFixed(2)} ${pL.y.toFixed(2)} Q ${cL.x.toFixed(2)} ${cL.y.toFixed(2)} ${pPeak.x.toFixed(2)} ${pPeak.y.toFixed(2)} Q ${cR.x.toFixed(2)} ${cR.y.toFixed(2)} ${pR.x.toFixed(2)} ${pR.y.toFixed(2)}`
    );
  }
  const gothicMiddleTracery = polygonPath(center, center, middleOuterR, 8, 22.5).d;
  const gothicCardinalCrests = [0, 45, 90, 135, 180, 225, 270, 315].map((angle) => {
    const pt = polarToCartesian(center, center, middleRuneR, angle);
    return { x: Number(pt.x.toFixed(2)), y: Number(pt.y.toFixed(2)), angle };
  });

  // Futuristic orbital HUD segmented arcs, octagon & degree coordinates
  const futuristicOuterArcs = [
    arcSegmentPath(center, center, outerR + 1.5, 10, 78),
    arcSegmentPath(center, center, outerR + 1.5, 100, 168),
    arcSegmentPath(center, center, outerR + 1.5, 190, 258),
    arcSegmentPath(center, center, outerR + 1.5, 280, 348),
    arcSegmentPath(center, center, outerInnerLineR - 2, 26, 64),
    arcSegmentPath(center, center, outerInnerLineR - 2, 116, 154),
    arcSegmentPath(center, center, outerInnerLineR - 2, 206, 244),
    arcSegmentPath(center, center, outerInnerLineR - 2, 296, 334),
  ];
  const futuristicMiddleArcs = [
    arcSegmentPath(center, center, middleOuterR, 14, 106),
    arcSegmentPath(center, center, middleOuterR, 134, 226),
    arcSegmentPath(center, center, middleOuterR, 254, 346),
  ];
  const futuristicInnerOctagon = chamferedOctagonPathD(center, center, innerGeomR, 22.5);
  const futuristicBracketMarks = [0, 45, 90, 135, 180, 225, 270, 315].map((angle) => {
    const pt = polarToCartesian(center, center, romanR, angle);
    return {
      x: Number(pt.x.toFixed(2)),
      y: Number(pt.y.toFixed(2)),
      angle,
      label: `${String(angle).padStart(3, '0')}°`,
    };
  });

  const result: ArcaneCircleGeometry = {
    size: key,
    center,
    outerR,
    outerInnerLineR,
    outerRuneR,
    romanR,
    middleOuterR,
    middleInnerR,
    middleRuneR,
    satelliteR,
    innerAstrolabeR,
    innerGeomR,
    innerCoreR,
    hubCollarR,
    hubR,
    nodeOrbitSingleR,
    nodeOrbitDualInnerR,
    nodeOrbitDualOuterR,
    ticks,
    outerRunes,
    romanMarks,
    middleRunes,
    satellites,
    mandalaSquareA: sqA.d,
    mandalaSquareB: sqB.d,
    mandalaPetalPaths,
    mandalaDiamondPts,
    astrolabeArcs,
    astrolabeFinials,
    innerConnectorLines,
    gearOuterPath,
    gearMiddlePath,
    gearInnerHubPath,
    gearSpokes,
    gearRivets,
    gothicThornOuterPath,
    gothicRoseArches,
    gothicMiddleTracery,
    gothicCardinalCrests,
    futuristicOuterArcs,
    futuristicMiddleArcs,
    futuristicInnerOctagon,
    futuristicBracketMarks,
  };

  if (GEOMETRY_CACHE.size >= MAX_CACHE_ENTRIES) {
    const firstKey = GEOMETRY_CACHE.keys().next().value;
    if (firstKey !== undefined) {
      GEOMETRY_CACHE.delete(firstKey);
    }
  }
  GEOMETRY_CACHE.set(cacheKey, result);

  return result;
}
