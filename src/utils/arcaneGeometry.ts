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
}

const GEOMETRY_CACHE = new Map<number, ArcaneCircleGeometry>();
const MAX_CACHE_ENTRIES = 10;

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
 * Computes (or returns cached) arcane ring paths, glyph placements, tick lines,
 * satellite circles, and animated center mandala / astrolabe geometry for a given size.
 */
export function getCachedArcaneGeometry(size: number): ArcaneCircleGeometry {
  const key = Math.round(size);
  const existing = GEOMETRY_CACHE.get(key);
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

  // Slightly wider node orbit + sleeker hub so 9-10 slot labels have clean air above center mandala
  const nodeOrbitSingleR = key * 0.306;
  const nodeOrbitDualInnerR = key * 0.215;
  const nodeOrbitDualOuterR = key * 0.365;

  const innerAstrolabeR = key * 0.228;
  const innerGeomR = key * 0.204;
  const innerCoreR = key * 0.162;
  const hubR = Math.max(36, key * 0.112);
  const hubCollarR = hubR + 7;

  // 72 circumferential ticks on outer double ring (every 5 deg)
  const ticks: TickInstance[] = [];
  for (let i = 0; i < 72; i++) {
    const angle = i * 5;
    const major = i % 6 === 0;
    const medium = !major && i % 3 === 0;
    const rStart = outerR;
    const rEnd = major ? outerInnerLineR - 5 : medium ? outerInnerLineR - 1 : outerR - 3.5;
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
  const outerRuneScale = Number(Math.max(0.46, key * 0.00142).toFixed(3));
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
  };

  if (GEOMETRY_CACHE.size >= MAX_CACHE_ENTRIES) {
    const firstKey = GEOMETRY_CACHE.keys().next().value;
    if (firstKey !== undefined) {
      GEOMETRY_CACHE.delete(firstKey);
    }
  }
  GEOMETRY_CACHE.set(key, result);

  return result;
}
