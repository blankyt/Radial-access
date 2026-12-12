import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { RadialItem, RadialSettings } from '../../types/radial';
import { hitTest, polarToCartesian } from '../../utils/radialMath';
import {
  getCachedArcaneGeometry,
  generateRandomDecoLayout,
  createRandomDecoSeed,
  gearCirclePathD,
  ARCANE_GLYPH_PACK,
} from '../../utils/arcaneGeometry';
import { soundManager } from '../../utils/audio';
import { THEME_CONFIG, hexToRgba, mixHex, normalizeThemeId, normalizeWheelStyle } from '../../utils/themeConfig';
import { ArcaneSigilNode } from './RadialSector';
import { ArcaneInnerHubSigil, ArcaneInnerHubState } from './ArcaneInnerHubSigil';
import { DynamicIcon } from '../common/DynamicIcon';
import { X, ArrowLeft, ChevronRight, MousePointerClick } from 'lucide-react';

/**
 * Tunable constants for the Arcane Magic Circle radial menu.
 */
export const ARCANE_CIRCLE_CONFIG = {
  /** Default overall diameter (px) when scaling responsively */
  defaultSizePx: 416,
  /** Purple accent (#7b4fb0) for hovered/selected state, arc beam, and hub glow */
  accentColor: '#7b4fb0',
  accentBright: '#c09cf2',
  /** Static radial-gradient glow intensity multiplier (0..1) */
  glowIntensity: 1.0,
  /** Ring angular velocities in degrees/sec (+ = clockwise, - = counter-clockwise) */
  outerRingSpeedDegPerSec: 6.2,
  middleRingSpeedDegPerSec: -10.4,
  innerGeometrySpeedDegPerSec: 9.8,
  innerAstrolabeSpeedDegPerSec: -14.5,
  /** Lifecycle transition durations (ms) */
  openDurationMs: 250,
  closeDurationMs: 150,
  /** Frame-time budget (ms): throttles rAF updates to 30fps only on sustained slow frames */
  frameBudgetMs: 34,
  /** Fallback capped cadence interval when frame budget is exceeded (30fps) */
  cappedFrameIntervalMs: 1000 / 30,
} as const;

interface RadialMenuOverlayProps {
  isOpen: boolean;
  position: { x: number; y: number };
  items: RadialItem[];
  settings: RadialSettings;
  /** Optional single size variable (diameter in px) overriding responsive calculation */
  size?: number;
  onClose: () => void;
  onSelectItem: (item: RadialItem) => void;
  onAddSlotRequest?: () => void;
  onOpenSettings?: () => void;
}

interface MenuStackEntry {
  title: string;
  icon?: string;
  color?: string;
  items: RadialItem[];
  epicenter?: { x: number; y: number };
  openedIndex?: number;
  decoSeed: number;
}

interface SecondaryTooltipData {
  item: RadialItem;
  x: number;
  y: number;
  angle: number;
}

type LifecyclePhase = 'closed' | 'opening' | 'open' | 'closing';

function shortestAngleDiff(a: number, b: number): number {
  const diff = Math.abs((((a - b) % 360) + 540) % 360 - 180);
  return diff;
}

export const RadialMenuOverlay: React.FC<RadialMenuOverlayProps> = ({
  isOpen,
  position,
  items,
  settings,
  size: sizeOverride,
  onClose,
  onSelectItem,
  onAddSlotRequest,
  onOpenSettings,
}) => {
  const [lifecyclePhase, setLifecyclePhase] = useState<LifecyclePhase>('closed');
  const [menuStack, setMenuStack] = useState<MenuStackEntry[]>(() => [
    {
      title: settings.customRadialName || 'Radial Access',
      icon: 'Compass',
      items,
      decoSeed: createRandomDecoSeed(),
    },
  ]);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [isCenterHubHovered, setIsCenterHubHovered] = useState<boolean>(false);
  const [pendingFolderIndex, setPendingFolderIndex] = useState<number | null>(null);
  const [secondaryTooltip, setSecondaryTooltip] = useState<SecondaryTooltipData & { stackInfo?: string } | null>(null);
  const [stackedIndices, setStackedIndices] = useState<Record<string, number>>({});
  const [rippleKey, setRippleKey] = useState<number>(0);
  const [osReducedMotion, setOsReducedMotion] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );

  // Refs for lifecycle, timers, animation frame & direct GPU DOM mutation (zero React per-frame state)
  const lifecyclePhaseRef = useRef<LifecyclePhase>('closed');
  const isClosingRef = useRef<boolean>(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const wheelWrapperRef = useRef<HTMLDivElement>(null);
  const pointerLineRef = useRef<SVGLineElement>(null);
  const outerRingGroupRef = useRef<SVGGElement>(null);
  const middleRingGroupRef = useRef<SVGGElement>(null);
  const innerGeomGroupRef = useRef<SVGGElement>(null);
  const innerAstrolabeGroupRef = useRef<SVGGElement>(null);
  const outerRuneRefs = useRef<(SVGGElement | null)[]>([]);
  const middleRuneRefs = useRef<(SVGGElement | null)[]>([]);
  const decoOuterRefs = useRef<(SVGGElement | null)[]>([]);
  const decoInnerRefs = useRef<(SVGGElement | null)[]>([]);

  const rafIdRef = useRef<number | null>(null);
  const ringAnglesRef = useRef({ outer: 0, middle: 0, inner: 0, astrolabe: 0 });
  const decoAnglesRef = useRef<{ outer: number[]; inner: number[] }>({
    outer: [0, 0, 0, 0, 0, 0, 0],
    inner: [0, 0, 0, 0, 0, 0, 0],
  });
  const hoveredIndexRef = useRef<number | null>(null);
  const prevHoveredIndexRef = useRef<number | null>(null);
  const stackedIndicesRef = useRef<Record<string, number>>({});
  const rememberedStackIndicesRef = useRef<Record<string, number>>({});
  const wheelAccumRef = useRef<{ accum: number; lastTime: number }>({ accum: 0, lastTime: 0 });

  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const subfolderHoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lifecycleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clickGuardTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const submenuCooldownUntilRef = useRef<number>(0);
  const ignoreNextClickRef = useRef<boolean>(false);
  const lastPointerPosRef = useRef<{ x: number; y: number } | null>(null);
  const suppressedFolderRef = useRef<{ depth: number; slotIndex: number } | null>(null);

  const isReducedMotion = Boolean(settings.reducedMotion) || osReducedMotion;
  const isMounted = lifecyclePhase !== 'closed';

  // Keep refs synced
  hoveredIndexRef.current = hoveredIndex;
  lifecyclePhaseRef.current = lifecyclePhase;
  stackedIndicesRef.current = stackedIndices;

  // Listen to OS prefers-reduced-motion ONLY while menu is mounted
  useEffect(() => {
    if (!isMounted || typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setOsReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setOsReducedMotion(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [isMounted]);

  // Sync root items when props change
  useEffect(() => {
    setMenuStack([
      {
        title: settings.customRadialName || 'Radial Access',
        icon: settings.customRadialLogoIcon || 'Compass',
        items,
        decoSeed: createRandomDecoSeed(),
      },
    ]);
  }, [items, settings.customRadialName, settings.customRadialLogoIcon]);

  const currentLevel = menuStack[menuStack.length - 1] || { title: 'Menu', items, decoSeed: 1 };
  const rawActiveItems = currentLevel.items;

  // Data-driven slot list including optional "+ Add Slot"
  const activeItems = useMemo(() => {
    const list = [...rawActiveItems];
    if (settings.showAddSlotButton && onAddSlotRequest && list.length < 16) {
      list.push({
        id: 'radial-item-add-slot',
        label: '+ Add Slot',
        shortLabel: '+ Add',
        icon: 'Plus',
        color: '#94a3b8',
        type: 'add_slot',
        description: 'Add a new file, folder, or tool slot to this wheel',
      });
    }
    return list;
  }, [rawActiveItems, settings.showAddSlotButton, onAddSlotRequest]);

  const isSubMenu = menuStack.length > 1;
  const theme = THEME_CONFIG[normalizeThemeId(settings.theme)];
  const wheelStyle = normalizeWheelStyle(settings.wheelStyle);

  // Primary theme palette (used by Main Radial Wheel & blurred background root circle)
  const rootAccent = theme.accent;
  const rootBright = mixHex(rootAccent, '#ffffff', 0.18);
  const rootSilverEtched = mixHex(theme.textHex || '#e2e8f0', rootBright, 0.42);
  const rootRingTint = mixHex(theme.textHex || '#e2e8f0', rootBright, 0.78);
  const rootDiscCenterBg = mixHex('#000000', rootAccent, 0.06);

  // Active foreground palette: switches cleanly to theme's alternate hue when a subfolder is open
  const activeAccent = isSubMenu ? theme.subfolderAccent : rootAccent;
  const activeBright = mixHex(activeAccent, '#ffffff', 0.18);
  const activeHighlight = mixHex(activeBright, '#ffffff', 0.44);
  const silverEtched = mixHex(theme.textHex || '#e2e8f0', activeBright, 0.42);
  const ringTint = mixHex(theme.textHex || '#e2e8f0', activeBright, 0.78);
  const discCenterBg = mixHex('#000000', activeAccent, isSubMenu ? 0.08 : 0.05);
  const activeSectorNormal = isSubMenu
    ? hexToRgba(mixHex('#000000', activeAccent, 0.08), 0.96)
    : theme.sectorNormal;
  const activeSectorHover = isSubMenu
    ? hexToRgba(mixHex('#000000', activeAccent, 0.28), 0.98)
    : theme.sectorHover;
  const activeSectorActive = isSubMenu
    ? hexToRgba(activeAccent, 0.36)
    : theme.sectorActive;
  const activeHubBg = isSubMenu
    ? hexToRgba(mixHex('#000000', activeAccent, 0.06), 0.98)
    : theme.hubBg;

  // Root display items (always available so main radial renders blurred behind open subfolders)
  const rootEntry = menuStack[0] || {
    title: settings.customRadialName || 'Radial Access',
    icon: settings.customRadialLogoIcon || 'Compass',
    items,
    decoSeed: 1,
  };
  const rootItems = useMemo(() => {
    const list = [...rootEntry.items];
    if (settings.showAddSlotButton && onAddSlotRequest && list.length < 16) {
      list.push({
        id: 'radial-item-add-slot',
        label: '+ Add Slot',
        shortLabel: '+ Add',
        icon: 'Plus',
        color: '#94a3b8',
        type: 'add_slot',
        description: 'Add a new file, folder, or tool slot to this wheel',
      });
    }
    return list;
  }, [rootEntry.items, settings.showAddSlotButton, onAddSlotRequest]);

  // Responsive & single-size scaling for Root wheel and smaller Subfolder Arcana circle
  const isRootDualRing =
    settings.layoutMode === 'dual' ||
    (settings.layoutMode === 'auto' && rootItems.length >= 13) ||
    rootItems.length > 12;

  const isDualRing = isSubMenu
    ? activeItems.length > 12
    : isRootDualRing;

  const viewportMin =
    typeof window !== 'undefined' ? Math.min(window.innerWidth, window.innerHeight) : 900;

  const baseOuterSetting = Math.max(110, Math.min(260, settings.outerRadius || 180));
  const rawRootDiameter = baseOuterSetting * (isRootDualRing ? 3.05 : 2.8);
  const maxViewportDiameter = Math.max(300, viewportMin - 28);

  const rootCircleSize =
    sizeOverride ??
    Math.round(
      Math.max(296, Math.min(rawRootDiameter, maxViewportDiameter, 740))
    );

  const subCircleSize = Math.round(
    Math.max(
      216,
      Math.min(
        maxViewportDiameter - 24,
        rootCircleSize * (isDualRing ? 0.76 : 0.64)
      )
    )
  );

  const activeCircleSize = isSubMenu ? subCircleSize : rootCircleSize;

  // Regulate center hub radius proportionally to Main Circle size and user Deadzone ratio
  const deadzoneFraction = Math.max(
    0.18,
    Math.min(0.32, (settings.centerDeadzone || Math.round(baseOuterSetting * 0.24)) / baseOuterSetting)
  );
  const regulatedRootHubR = Number(
    Math.max(26, Math.min(rootCircleSize * 0.142, rootCircleSize * deadzoneFraction * 0.485)).toFixed(1)
  );
  const regulatedSubHubR = Number(
    Math.max(24, Math.min(subCircleSize * 0.142, subCircleSize * 0.125)).toFixed(1)
  );

  // Pre-computed cached static geometry (zero re-computation on reopen)
  const rootGeom = useMemo(
    () => getCachedArcaneGeometry(rootCircleSize, regulatedRootHubR),
    [rootCircleSize, regulatedRootHubR]
  );
  const geom = useMemo(
    () => getCachedArcaneGeometry(activeCircleSize, isSubMenu ? regulatedSubHubR : regulatedRootHubR),
    [activeCircleSize, isSubMenu, regulatedSubHubR, regulatedRootHubR]
  );
  const rootDecoSeed = rootEntry.decoSeed;
  const activeDecoSeed = currentLevel.decoSeed;
  const rootDecoLayout = useMemo(
    () => generateRandomDecoLayout(rootGeom.center, rootGeom.outerR, rootDecoSeed, false),
    [rootGeom.center, rootGeom.outerR, rootDecoSeed]
  );
  const decoLayout = useMemo(
    () => generateRandomDecoLayout(geom.center, geom.outerR, activeDecoSeed, isSubMenu),
    [geom.center, geom.outerR, activeDecoSeed, isSubMenu]
  );
  const svgSize = geom.size;
  const svgCenter = geom.center;

  // Clamp main radial center so the full magic circle never clips offscreen
  const margin = Math.min(rootGeom.size / 2 + 12, Math.max(40, viewportMin / 2 - 8));
  const clampedX =
    typeof window !== 'undefined'
      ? Math.min(Math.max(position.x, margin), Math.max(margin, window.innerWidth - margin))
      : position.x;
  const clampedY =
    typeof window !== 'undefined'
      ? Math.min(Math.max(position.y, margin), Math.max(margin, window.innerHeight - margin))
      : position.y;

  // Subfolder opens centered on the exact dock symbol epicenter (clamped only if offscreen)
  const subMargin = Math.min(geom.outerR + 20, Math.max(40, viewportMin / 2 - 8));
  const activeX = isSubMenu
    ? typeof window !== 'undefined' && currentLevel.epicenter
      ? Math.min(
          Math.max(currentLevel.epicenter.x, subMargin),
          Math.max(subMargin, window.innerWidth - subMargin)
        )
      : currentLevel.epicenter?.x ?? clampedX
    : clampedX;
  const activeY = isSubMenu
    ? typeof window !== 'undefined' && currentLevel.epicenter
      ? Math.min(
          Math.max(currentLevel.epicenter.y, subMargin),
          Math.max(subMargin, window.innerHeight - subMargin)
        )
      : currentLevel.epicenter?.y ?? clampedY
    : clampedY;

  // Single dispose path: guarantees zero running animations, zero timers, zero will-change, zero leaked state
  const dispose = useCallback(() => {
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    if (subfolderHoverTimerRef.current) {
      clearTimeout(subfolderHoverTimerRef.current);
      subfolderHoverTimerRef.current = null;
    }
    if (lifecycleTimerRef.current) {
      clearTimeout(lifecycleTimerRef.current);
      lifecycleTimerRef.current = null;
    }
    if (clickGuardTimerRef.current) {
      clearTimeout(clickGuardTimerRef.current);
      clickGuardTimerRef.current = null;
    }

    // Remove will-change hints & transient glyph attributes cleanly
    if (wheelWrapperRef.current) {
      wheelWrapperRef.current.style.willChange = 'auto';
    }
    if (outerRingGroupRef.current) {
      outerRingGroupRef.current.style.willChange = 'auto';
    }
    if (middleRingGroupRef.current) {
      middleRingGroupRef.current.style.willChange = 'auto';
    }
    if (innerGeomGroupRef.current) {
      innerGeomGroupRef.current.style.willChange = 'auto';
    }
    if (innerAstrolabeGroupRef.current) {
      innerAstrolabeGroupRef.current.style.willChange = 'auto';
    }
    decoOuterRefs.current.forEach((el) => {
      if (el) el.style.willChange = 'auto';
    });
    decoInnerRefs.current.forEach((el) => {
      if (el) el.style.willChange = 'auto';
    });
    outerRuneRefs.current.forEach((el) => el?.removeAttribute('opacity'));
    middleRuneRefs.current.forEach((el) => el?.removeAttribute('opacity'));

    prevHoveredIndexRef.current = null;
    hoveredIndexRef.current = null;
    lastPointerPosRef.current = null;
    suppressedFolderRef.current = null;
    wheelAccumRef.current = { accum: 0, lastTime: 0 };
  }, []);

  // Explicit open() lifecycle method
  const open = useCallback(() => {
    dispose();
    isClosingRef.current = false;
    decoAnglesRef.current = { outer: [0, 0, 0, 0, 0, 0, 0], inner: [0, 0, 0, 0, 0, 0, 0] };
    setMenuStack((prev) => {
      const base = prev[0] || {
        title: settings.customRadialName || 'Radial Access',
        icon: settings.customRadialLogoIcon || 'Compass',
        items,
      };
      return [{ ...base, decoSeed: createRandomDecoSeed() }];
    });
    setHoveredIndex(null);
    setIsCenterHubHovered(false);
    setPendingFolderIndex(null);
    setSecondaryTooltip(null);
    setStackedIndices({});
    suppressedFolderRef.current = null;
    setRippleKey((k) => k + 1);

    if (isReducedMotion) {
      setLifecyclePhase('open');
      return;
    }

    setLifecyclePhase('opening');
    lifecycleTimerRef.current = setTimeout(() => {
      lifecycleTimerRef.current = null;
      setLifecyclePhase((curr) => (curr === 'opening' ? 'open' : curr));
    }, ARCANE_CIRCLE_CONFIG.openDurationMs);
  }, [dispose, isReducedMotion, items, settings.customRadialName, settings.customRadialLogoIcon]);

  // Explicit close() lifecycle method -> reverse animation (~150ms) -> single dispose() -> unmount DOM
  const close = useCallback(
    (notifyParent: boolean = true) => {
      if (isClosingRef.current || lifecyclePhaseRef.current === 'closed') {
        return;
      }
      isClosingRef.current = true;

      if (hoverTimerRef.current) {
        clearTimeout(hoverTimerRef.current);
        hoverTimerRef.current = null;
      }
      if (subfolderHoverTimerRef.current) {
        clearTimeout(subfolderHoverTimerRef.current);
        subfolderHoverTimerRef.current = null;
      }
      if (lifecycleTimerRef.current) {
        clearTimeout(lifecycleTimerRef.current);
        lifecycleTimerRef.current = null;
      }

      // Stop continuous rAF & strip will-change immediately on close trigger
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      if (wheelWrapperRef.current) wheelWrapperRef.current.style.willChange = 'auto';
      if (outerRingGroupRef.current) outerRingGroupRef.current.style.willChange = 'auto';
      if (middleRingGroupRef.current) middleRingGroupRef.current.style.willChange = 'auto';
      if (innerGeomGroupRef.current) innerGeomGroupRef.current.style.willChange = 'auto';
      if (innerAstrolabeGroupRef.current) innerAstrolabeGroupRef.current.style.willChange = 'auto';
      decoOuterRefs.current.forEach((el) => {
        if (el) el.style.willChange = 'auto';
      });
      decoInnerRefs.current.forEach((el) => {
        if (el) el.style.willChange = 'auto';
      });

      setSecondaryTooltip(null);
      setPendingFolderIndex(null);
      setHoveredIndex(null);
      setIsCenterHubHovered(false);
      setStackedIndices({});

      if (notifyParent) {
        onClose();
      }

      if (isReducedMotion || ARCANE_CIRCLE_CONFIG.closeDurationMs <= 0) {
        dispose();
        isClosingRef.current = false;
        setLifecyclePhase('closed');
        return;
      }

      setLifecyclePhase('closing');
      lifecycleTimerRef.current = setTimeout(() => {
        dispose();
        isClosingRef.current = false;
        setLifecyclePhase('closed');
      }, ARCANE_CIRCLE_CONFIG.closeDurationMs);
    },
    [dispose, isReducedMotion, onClose]
  );

  // Sync open/close prop transitions into clean open() / close() lifecycle
  useEffect(() => {
    if (isOpen) {
      if (lifecyclePhaseRef.current === 'closed' || lifecyclePhaseRef.current === 'closing') {
        open();
      }
    } else {
      if (lifecyclePhaseRef.current === 'opening' || lifecyclePhaseRef.current === 'open') {
        close(false);
      }
    }
  }, [isOpen, open, close]);

  // Guaranteed unmount cleanup
  useEffect(() => {
    return () => {
      dispose();
    };
  }, [dispose]);

  // Reset/re-evaluate hover & pointer vector when submenu stack changes while open
  useEffect(() => {
    if (!isMounted || lifecyclePhase === 'closing') return;
    setIsCenterHubHovered(false);
    setPendingFolderIndex(null);
    setSecondaryTooltip(null);
    setRippleKey((k) => k + 1);
    if (pointerLineRef.current) {
      pointerLineRef.current.setAttribute('x2', String(svgCenter));
      pointerLineRef.current.setAttribute('y2', String(svgCenter));
    }

    const supp = suppressedFolderRef.current;
    if (supp && supp.depth === menuStack.length) {
      if (lastPointerPosRef.current) {
        const dx = lastPointerPosRef.current.x - activeX;
        const dy = lastPointerPosRef.current.y - activeY;
        const deadzoneR = isSubMenu ? geom.hubR : geom.hubR * 0.94;
        const restoredHover = hitTest(
          dx,
          dy,
          activeItems.length,
          null,
          isDualRing ? 'dual' : 'single',
          settings.holdToFlickMode ?? true,
          deadzoneR,
          geom.middleOuterR,
          geom.outerR
        );
        if (restoredHover === supp.slotIndex) {
          setHoveredIndex(restoredHover);
          return;
        }
      }
      suppressedFolderRef.current = null;
    }

    setHoveredIndex(null);
  }, [
    menuStack.length,
    svgCenter,
    isMounted,
    lifecyclePhase,
    activeX,
    activeY,
    activeItems.length,
    isDualRing,
    isSubMenu,
    geom.hubR,
    geom.middleOuterR,
    geom.outerR,
    settings.holdToFlickMode,
  ]);

  // Single GPU-composited requestAnimationFrame loop (active ONLY while opening/open and !reducedMotion)
  useEffect(() => {
    const shouldAnimate =
      isMounted &&
      (lifecyclePhase === 'opening' || lifecyclePhase === 'open') &&
      !isReducedMotion;

    if (!shouldAnimate) {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      if (outerRingGroupRef.current) outerRingGroupRef.current.style.willChange = 'auto';
      if (middleRingGroupRef.current) middleRingGroupRef.current.style.willChange = 'auto';
      if (innerGeomGroupRef.current) innerGeomGroupRef.current.style.willChange = 'auto';
      if (innerAstrolabeGroupRef.current) innerAstrolabeGroupRef.current.style.willChange = 'auto';
      decoOuterRefs.current.forEach((el) => {
        if (el) el.style.willChange = 'auto';
      });
      decoInnerRefs.current.forEach((el) => {
        if (el) el.style.willChange = 'auto';
      });
      return;
    }

    // Apply will-change ONLY while open and actively animating
    if (wheelWrapperRef.current) wheelWrapperRef.current.style.willChange = 'transform, opacity';
    if (outerRingGroupRef.current) outerRingGroupRef.current.style.willChange = 'transform';
    if (middleRingGroupRef.current) middleRingGroupRef.current.style.willChange = 'transform';
    if (innerGeomGroupRef.current) innerGeomGroupRef.current.style.willChange = 'transform';
    if (innerAstrolabeGroupRef.current) innerAstrolabeGroupRef.current.style.willChange = 'transform';
    decoOuterRefs.current.forEach((el) => {
      if (el) el.style.willChange = 'transform';
    });
    decoInnerRefs.current.forEach((el) => {
      if (el) el.style.willChange = 'transform';
    });

    let lastTimestamp = performance.now();
    let lastDrawTimestamp = lastTimestamp;
    let slowFrameStreak = 0;
    let fastFrameStreak = 0;
    let isCapped30Fps = false;
    let hadHoveredGlyphs = false;

    const slotCountForAngle = Math.max(1, isDualRing ? 8 : activeItems.length);
    const sectorSpanDeg = 360 / slotCountForAngle;

    const tick = (now: number) => {
      const rawDt = now - lastTimestamp;
      lastTimestamp = now;

      // Skip initial opening compositor/font warmup frames from tripping 30fps fallback
      if (lifecyclePhaseRef.current === 'opening') {
        slowFrameStreak = 0;
      } else if (rawDt > ARCANE_CIRCLE_CONFIG.frameBudgetMs && rawDt < 200) {
        slowFrameStreak++;
        fastFrameStreak = 0;
        if (slowFrameStreak >= 10) {
          isCapped30Fps = true;
        }
      } else if (rawDt <= 18.5) {
        fastFrameStreak++;
        slowFrameStreak = 0;
        if (isCapped30Fps && fastFrameStreak >= 6) {
          isCapped30Fps = false;
        }
      }

      if (isCapped30Fps && now - lastDrawTimestamp < ARCANE_CIRCLE_CONFIG.cappedFrameIntervalMs) {
        rafIdRef.current = requestAnimationFrame(tick);
        return;
      }

      const elapsedSec = Math.min(0.05, Math.max(0, (now - lastDrawTimestamp) / 1000));
      lastDrawTimestamp = now;

      const angles = ringAnglesRef.current;
      angles.outer = (angles.outer + ARCANE_CIRCLE_CONFIG.outerRingSpeedDegPerSec * elapsedSec) % 360;
      angles.middle = (angles.middle + ARCANE_CIRCLE_CONFIG.middleRingSpeedDegPerSec * elapsedSec) % 360;
      angles.inner = (angles.inner + ARCANE_CIRCLE_CONFIG.innerGeometrySpeedDegPerSec * elapsedSec) % 360;
      angles.astrolabe = (angles.astrolabe + ARCANE_CIRCLE_CONFIG.innerAstrolabeSpeedDegPerSec * elapsedSec) % 360;

      // Rotate whole ring layers via sub-pixel smooth 60fps GPU transforms
      if (outerRingGroupRef.current) {
        outerRingGroupRef.current.style.transform = `rotate3d(0, 0, 1, ${angles.outer.toFixed(3)}deg)`;
      }
      if (middleRingGroupRef.current) {
        middleRingGroupRef.current.style.transform = `rotate3d(0, 0, 1, ${angles.middle.toFixed(3)}deg)`;
      }
      if (innerGeomGroupRef.current) {
        innerGeomGroupRef.current.style.transform = `rotate3d(0, 0, 1, ${angles.inner.toFixed(3)}deg)`;
      }
      if (innerAstrolabeGroupRef.current) {
        innerAstrolabeGroupRef.current.style.transform = `rotate3d(0, 0, 1, ${angles.astrolabe.toFixed(3)}deg)`;
      }

      // Counter-rotate off-center decorative circles independently around each circle's own epicenter
      const decoAngles = decoAnglesRef.current;
      for (let i = 0; i < decoLayout.decoCircles.length; i++) {
        const dc = decoLayout.decoCircles[i];
        decoAngles.outer[i] = ((decoAngles.outer[i] ?? 0) + dc.outerSpeed * elapsedSec) % 360;
        decoAngles.inner[i] = ((decoAngles.inner[i] ?? 0) + dc.innerSpeed * elapsedSec) % 360;
        const dOut = decoOuterRefs.current[i];
        if (dOut) {
          dOut.style.transform = `rotate3d(0, 0, 1, ${decoAngles.outer[i].toFixed(3)}deg)`;
        }
        const dIn = decoInnerRefs.current[i];
        if (dIn) {
          dIn.style.transform = `rotate3d(0, 0, 1, ${decoAngles.inner[i].toFixed(3)}deg)`;
        }
      }

      // Subtle neighboring glyph resonance flicker ONLY around hovered slot
      const activeIdx = hoveredIndexRef.current;
      if (activeIdx !== null) {
        hadHoveredGlyphs = true;
        const targetAngle = ((activeIdx % slotCountForAngle) * sectorSpanDeg + 360) % 360;

        for (let i = 0; i < geom.outerRunes.length; i++) {
          const el = outerRuneRefs.current[i];
          if (!el) continue;
          const worldAngle = (geom.outerRunes[i].angle + angles.outer + 360) % 360;
          if (shortestAngleDiff(worldAngle, targetAngle) <= 32) {
            const wave = 0.5 + 0.5 * Math.sin(now * 0.017 + i * 1.9);
            el.setAttribute('opacity', (0.55 + 0.42 * wave).toFixed(2));
          } else {
            el.removeAttribute('opacity');
          }
        }

        for (let i = 0; i < geom.middleRunes.length; i++) {
          const el = middleRuneRefs.current[i];
          if (!el) continue;
          const worldAngle = (geom.middleRunes[i].angle + angles.middle + 360) % 360;
          if (shortestAngleDiff(worldAngle, targetAngle) <= 34) {
            const wave = 0.5 + 0.5 * Math.sin(now * 0.02 + i * 2.3);
            el.setAttribute('opacity', (0.58 + 0.4 * wave).toFixed(2));
          } else {
            el.removeAttribute('opacity');
          }
        }
      } else if (hadHoveredGlyphs) {
        hadHoveredGlyphs = false;
        for (let i = 0; i < outerRuneRefs.current.length; i++) {
          outerRuneRefs.current[i]?.removeAttribute('opacity');
        }
        for (let i = 0; i < middleRuneRefs.current.length; i++) {
          middleRuneRefs.current[i]?.removeAttribute('opacity');
        }
      }

      rafIdRef.current = requestAnimationFrame(tick);
    };

    rafIdRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      if (outerRingGroupRef.current) outerRingGroupRef.current.style.willChange = 'auto';
      if (middleRingGroupRef.current) middleRingGroupRef.current.style.willChange = 'auto';
      if (innerGeomGroupRef.current) innerGeomGroupRef.current.style.willChange = 'auto';
      if (innerAstrolabeGroupRef.current) innerAstrolabeGroupRef.current.style.willChange = 'auto';
      decoOuterRefs.current.forEach((el) => {
        if (el) el.style.willChange = 'auto';
      });
      decoInnerRefs.current.forEach((el) => {
        if (el) el.style.willChange = 'auto';
      });
    };
  }, [isMounted, lifecyclePhase, isReducedMotion, isDualRing, activeItems.length, geom, decoLayout]);

  // Audio tick on sector hover change
  useEffect(() => {
    if (hoveredIndex !== null && hoveredIndex !== prevHoveredIndexRef.current) {
      soundManager.playHoverTick(hoveredIndex);
    }
    prevHoveredIndexRef.current = hoveredIndex;
  }, [hoveredIndex]);

  // Helper to resolve active RDR-cycled child for a stacked folder/submenu slot
  const getStackedChildInfo = useCallback(
    (slotItem: RadialItem, map: Record<string, number> = stackedIndices) => {
      if (
        (slotItem.type === 'folder' || slotItem.type === 'sub_menu') &&
        Array.isArray(slotItem.children) &&
        slotItem.children.length > 0 &&
        map[slotItem.id] !== undefined
      ) {
        const total = slotItem.children.length;
        const idx = ((map[slotItem.id] % total) + total) % total;
        return { child: slotItem.children[idx], index: idx, total };
      }
      return null;
    },
    [stackedIndices]
  );

  // 500ms Hover Timer for Secondary Tooltip with full item description
  useEffect(() => {
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    setSecondaryTooltip(null);

    if (!isMounted || lifecyclePhase === 'closing') return;

    if (hoveredIndex !== null && activeItems[hoveredIndex]) {
      const rawTargetItem = activeItems[hoveredIndex];
      const stackedInfo = getStackedChildInfo(rawTargetItem);
      const targetItem = stackedInfo ? stackedInfo.child : rawTargetItem;
      const stackLabel = stackedInfo
        ? `Stacked ${stackedInfo.index + 1}/${stackedInfo.total} · ${rawTargetItem.label}`
        : undefined;
      const targetIdx = hoveredIndex;

      hoverTimerRef.current = setTimeout(() => {
        let centerAngle = 0;
        let tooltipRadius = geom.outerR + 28;

        if (isDualRing) {
          const ring = targetIdx >= 8 ? 1 : 0;
          const s = targetIdx % 8;
          centerAngle = s * 45;
          tooltipRadius =
            ring === 0
              ? geom.nodeOrbitDualInnerR + Math.max(36, svgSize * 0.1)
              : geom.outerR + Math.max(22, svgSize * 0.065);
        } else {
          const sectorSpan = 360 / Math.max(1, activeItems.length);
          centerAngle = targetIdx * sectorSpan;
          tooltipRadius = geom.outerR + Math.max(22, svgSize * 0.065);
        }

        const rawPoint = polarToCartesian(activeX, activeY, tooltipRadius, centerAngle);
        const tooltipX = Math.min(Math.max(rawPoint.x, 140), window.innerWidth - 140);
        const tooltipY = Math.min(Math.max(rawPoint.y, 60), window.innerHeight - 60);

        setSecondaryTooltip({
          item: targetItem,
          x: tooltipX,
          y: tooltipY,
          angle: centerAngle,
          stackInfo: stackLabel,
        });
      }, 500);
    }

    return () => {
      if (hoverTimerRef.current) {
        clearTimeout(hoverTimerRef.current);
        hoverTimerRef.current = null;
      }
    };
  }, [hoveredIndex, activeItems, activeX, activeY, isDualRing, isMounted, lifecyclePhase, geom, svgSize, getStackedChildInfo]);

  // Exact screen position of a slot's dock symbol on the currently active wheel
  const getSlotCenterPosition = useCallback(
    (slotIdx: number) => {
      let centerAngle = 0;
      let orbitR = geom.nodeOrbitSingleR;
      if (isDualRing) {
        const ring = slotIdx >= 8 ? 1 : 0;
        const s = slotIdx % 8;
        centerAngle = s * 45;
        orbitR = ring === 0 ? geom.nodeOrbitDualInnerR : geom.nodeOrbitDualOuterR;
      } else {
        const sectorSpan = 360 / Math.max(1, activeItems.length);
        centerAngle = slotIdx * sectorSpan;
        orbitR = geom.nodeOrbitSingleR;
      }
      return polarToCartesian(activeX, activeY, orbitR, centerAngle);
    },
    [activeX, activeY, isDualRing, geom, activeItems.length]
  );

  // Handle item activation
  const handleItemClick = useCallback(
    (item: RadialItem, fromSectorClick: boolean = false, forceSubfolder: boolean = false) => {
      if (Date.now() < submenuCooldownUntilRef.current) {
        return;
      }
      if (fromSectorClick && ignoreNextClickRef.current) {
        ignoreNextClickRef.current = false;
        return;
      }

      setSecondaryTooltip(null);
      if (hoverTimerRef.current) {
        clearTimeout(hoverTimerRef.current);
        hoverTimerRef.current = null;
      }
      if (subfolderHoverTimerRef.current) {
        clearTimeout(subfolderHoverTimerRef.current);
        subfolderHoverTimerRef.current = null;
      }
      setPendingFolderIndex(null);

      // If this folder slot has an active RDR-scrolled stacked child and Shift isn't forcing folder open, execute the cycled child!
      const slotIdx = activeItems.findIndex((it) => it.id === item.id);
      const dockEpicenter =
        slotIdx >= 0 ? getSlotCenterPosition(slotIdx) : { x: activeX, y: activeY };

      if (
        !forceSubfolder &&
        (item.type === 'folder' || item.type === 'sub_menu') &&
        item.children &&
        item.children.length > 0 &&
        stackedIndicesRef.current[item.id] !== undefined
      ) {
        const total = item.children.length;
        const cIdx = ((stackedIndicesRef.current[item.id] % total) + total) % total;
        const stackedTarget = item.children[cIdx];
        if (stackedTarget) {
          if (
            (stackedTarget.type === 'folder' || stackedTarget.type === 'sub_menu') &&
            stackedTarget.children &&
            stackedTarget.children.length > 0
          ) {
            suppressedFolderRef.current = null;
            submenuCooldownUntilRef.current = Date.now() + 260;
            ignoreNextClickRef.current = true;
            soundManager.playActionChime(true);
            setMenuStack((prev) => [
              ...prev,
              {
                title: stackedTarget.label,
                icon: stackedTarget.icon || 'Folder',
                color: stackedTarget.color,
                items: stackedTarget.children!,
                epicenter: dockEpicenter,
                openedIndex: slotIdx,
                decoSeed: createRandomDecoSeed(currentLevel.decoSeed),
              },
            ]);
            setHoveredIndex(null);
            return;
          }
          soundManager.playActionChime(true);
          onSelectItem(stackedTarget);
          close(true);
          return;
        }
      }

      if (item.type === 'add_slot') {
        soundManager.playActionChime(true);
        if (onAddSlotRequest) {
          close(true);
          onAddSlotRequest();
        }
        return;
      }

      if ((item.type === 'folder' || item.type === 'sub_menu') && item.children && item.children.length > 0) {
        suppressedFolderRef.current = null;
        submenuCooldownUntilRef.current = Date.now() + 260;
        ignoreNextClickRef.current = true;
        soundManager.playActionChime(true);
        setMenuStack((prev) => [
          ...prev,
          {
            title: item.label,
            icon: item.icon || 'Folder',
            color: item.color,
            items: item.children!,
            epicenter: dockEpicenter,
            openedIndex: slotIdx,
            decoSeed: createRandomDecoSeed(currentLevel.decoSeed),
          },
        ]);
        setHoveredIndex(null);
      } else if (item.type === 'folder' && (!item.children || item.children.length === 0)) {
        suppressedFolderRef.current = null;
        submenuCooldownUntilRef.current = Date.now() + 260;
        ignoreNextClickRef.current = true;
        soundManager.playActionChime(true);
        setMenuStack((prev) => [
          ...prev,
          {
            title: item.label,
            icon: item.icon || 'Folder',
            color: item.color,
            epicenter: dockEpicenter,
            openedIndex: slotIdx,
            decoSeed: createRandomDecoSeed(currentLevel.decoSeed),
            items: [
              {
                id: `add-to-folder-${item.id}`,
                label: '+ Add to Folder',
                shortLabel: '+ Add',
                icon: 'Plus',
                color: item.color || '#94a3b8',
                type: 'add_slot',
                description: `Add custom file or tool to ${item.label}`,
              },
            ],
          },
        ]);
        setHoveredIndex(null);
      } else {
        soundManager.playActionChime(true);
        onSelectItem(item);
        close(true);
      }
    },
    [onSelectItem, close, onAddSlotRequest, activeItems, getSlotCenterPosition, activeX, activeY, currentLevel.decoSeed]
  );

  const handleBack = useCallback(() => {
    setSecondaryTooltip(null);
    setPendingFolderIndex(null);
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    if (subfolderHoverTimerRef.current) {
      clearTimeout(subfolderHoverTimerRef.current);
      subfolderHoverTimerRef.current = null;
    }

    if (isSubMenu) {
      soundManager.playHoverTick(1);
      submenuCooldownUntilRef.current = Date.now() + 180;
      const topEntry = menuStack[menuStack.length - 1];
      if (topEntry && typeof topEntry.openedIndex === 'number' && topEntry.openedIndex >= 0) {
        suppressedFolderRef.current = {
          depth: menuStack.length - 1,
          slotIndex: topEntry.openedIndex,
        };
      } else {
        suppressedFolderRef.current = null;
      }
      setMenuStack((prev) => prev.slice(0, prev.length - 1));
      setHoveredIndex(null);
      setIsCenterHubHovered(false);
    } else {
      suppressedFolderRef.current = null;
      soundManager.playCloseSound();
      close(true);
    }
  }, [isSubMenu, close, menuStack]);

  // Debounced Hover-to-Open Subfolder
  useEffect(() => {
    if (subfolderHoverTimerRef.current) {
      clearTimeout(subfolderHoverTimerRef.current);
      subfolderHoverTimerRef.current = null;
    }
    setPendingFolderIndex(null);

    if (!isMounted || lifecyclePhase === 'closing' || settings.hoverToOpenSubfolder === false) {
      return;
    }

    if (hoveredIndex !== null && activeItems[hoveredIndex]) {
      // Do not auto-reopen a just-exited folder until the user moves cursor off it and back again
      const supp = suppressedFolderRef.current;
      if (supp && supp.depth === menuStack.length && supp.slotIndex === hoveredIndex) {
        return;
      }

      const targetItem = activeItems[hoveredIndex];
      // Pause dwell-to-open subfolder once user enters RDR scroll stack preview on this slot
      if (stackedIndices[targetItem.id] !== undefined) {
        return;
      }

      const isFolder =
        (targetItem.type === 'folder' || targetItem.type === 'sub_menu') &&
        Array.isArray(targetItem.children) &&
        targetItem.children.length > 0;

      if (isFolder) {
        const baseDelay = Math.max(150, Math.min(1000, settings.subfolderHoverDelayMs ?? 320));
        const cooldownRemaining = Math.max(0, submenuCooldownUntilRef.current - Date.now());
        const effectiveDelay = baseDelay + cooldownRemaining;
        const targetIdx = hoveredIndex;

        setPendingFolderIndex(targetIdx);
        subfolderHoverTimerRef.current = setTimeout(() => {
          subfolderHoverTimerRef.current = null;
          setPendingFolderIndex(null);
          handleItemClick(targetItem, false);
        }, effectiveDelay);
      }
    }

    return () => {
      if (subfolderHoverTimerRef.current) {
        clearTimeout(subfolderHoverTimerRef.current);
        subfolderHoverTimerRef.current = null;
      }
    };
  }, [
    isMounted,
    lifecyclePhase,
    hoveredIndex,
    activeItems,
    menuStack.length,
    settings.hoverToOpenSubfolder,
    settings.subfolderHoverDelayMs,
    stackedIndices,
    handleItemClick,
  ]);

  // Track pointer ONLY on the mounted overlay (zero listeners attached when closed)
  const handleMouseMove = useCallback(
    (e: React.MouseEvent) => {
      if (lifecyclePhaseRef.current === 'closing') return;
      lastPointerPosRef.current = { x: e.clientX, y: e.clientY };
      const dx = e.clientX - activeX;
      const dy = e.clientY - activeY;
      const dist = Math.hypot(dx, dy);

      if (pointerLineRef.current) {
        const maxLen = geom.nodeOrbitSingleR * 0.92;
        const scale = dist > maxLen && dist > 0 ? maxLen / dist : 0.72;
        pointerLineRef.current.setAttribute('x2', String(svgCenter + dx * scale));
        pointerLineRef.current.setAttribute('y2', String(svgCenter + dy * scale));
      }

      const deadzoneR = isSubMenu ? geom.hubR : geom.hubR * 0.94;
      const hubHovered = dist < deadzoneR;
      if (hubHovered !== isCenterHubHovered) {
        setIsCenterHubHovered(hubHovered);
      }

      const newHover = hitTest(
        dx,
        dy,
        activeItems.length,
        hoveredIndex,
        isDualRing ? 'dual' : 'single',
        settings.holdToFlickMode ?? true,
        deadzoneR,
        geom.middleOuterR,
        geom.outerR
      );

      // Clear subfolder-exit suppression once the cursor moves off that exited folder slot
      const supp = suppressedFolderRef.current;
      if (supp && supp.depth === menuStack.length && newHover !== supp.slotIndex) {
        suppressedFolderRef.current = null;
      }

      if (newHover !== hoveredIndex) {
        setHoveredIndex(newHover);
      }
    },
    [
      activeX,
      activeY,
      geom.nodeOrbitSingleR,
      geom.hubR,
      geom.middleOuterR,
      geom.outerR,
      svgCenter,
      activeItems.length,
      hoveredIndex,
      isCenterHubHovered,
      isSubMenu,
      isDualRing,
      settings.holdToFlickMode,
      menuStack.length,
    ]
  );

  const handleSectorSelect = useCallback(
    (item: RadialItem, forceSubfolder: boolean = false) => {
      handleItemClick(item, true, forceSubfolder);
    },
    [handleItemClick]
  );

  // RDR2 Weapon Wheel Scroll Feature:
  // - Hovering a stacked folder/submenu slot cycles through its children seamlessly
  // - Hovering anywhere else cycles slot focus step-by-step around the wheel
  useEffect(() => {
    if (!isMounted || lifecyclePhase === 'closing') return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();

      if (lifecyclePhaseRef.current === 'closing' || activeItems.length === 0) return;

      const rawDelta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (rawDelta === 0) return;
      const scale = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 400 : 1;
      const pxDelta = rawDelta * scale;

      const now = performance.now();
      const acc = wheelAccumRef.current;
      if (now - acc.lastTime > 260 || (acc.accum !== 0 && Math.sign(pxDelta) !== Math.sign(acc.accum))) {
        acc.accum = 0;
      }
      acc.lastTime = now;
      acc.accum += pxDelta;

      const threshold = 36;
      if (Math.abs(acc.accum) < threshold) return;
      const dir = acc.accum > 0 ? 1 : -1;
      acc.accum = acc.accum % threshold;

      const curHover = hoveredIndexRef.current;
      const hoveredSlot = curHover !== null ? activeItems[curHover] : null;
      const hasChildren =
        hoveredSlot &&
        (hoveredSlot.type === 'folder' || hoveredSlot.type === 'sub_menu') &&
        Array.isArray(hoveredSlot.children) &&
        hoveredSlot.children.length > 0;

      if (hoveredSlot && hasChildren) {
        if (subfolderHoverTimerRef.current) {
          clearTimeout(subfolderHoverTimerRef.current);
          subfolderHoverTimerRef.current = null;
        }
        setPendingFolderIndex(null);

        const len = hoveredSlot.children!.length;
        const curIdx = stackedIndicesRef.current[hoveredSlot.id];
        let nextIdx: number;
        if (curIdx === undefined) {
          const prevMem = rememberedStackIndicesRef.current[hoveredSlot.id];
          nextIdx =
            prevMem !== undefined
              ? ((prevMem % len) + len) % len
              : dir > 0
              ? 0
              : len - 1;
        } else {
          nextIdx = (((curIdx + dir) % len) + len) % len;
        }
        rememberedStackIndicesRef.current[hoveredSlot.id] = nextIdx;
        setStackedIndices((prev) => ({ ...prev, [hoveredSlot.id]: nextIdx }));
        soundManager.playHoverTick(nextIdx);
        return;
      }

      const count = activeItems.length;
      const nextSlot =
        curHover === null
          ? dir > 0
            ? 0
            : count - 1
          : (((curHover + dir) % count) + count) % count;

      const supp = suppressedFolderRef.current;
      if (supp && supp.depth === menuStack.length && nextSlot !== supp.slotIndex) {
        suppressedFolderRef.current = null;
      }
      setHoveredIndex(nextSlot);
    };

    window.addEventListener('wheel', handleWheel, { passive: false });
    return () => window.removeEventListener('wheel', handleWheel);
  }, [isMounted, lifecyclePhase, activeItems, menuStack.length]);

  const handleSectorHover = useCallback(
    (idx: number) => {
      if (lifecyclePhaseRef.current === 'closing') return;
      const supp = suppressedFolderRef.current;
      if (supp && supp.depth === menuStack.length && idx !== supp.slotIndex) {
        suppressedFolderRef.current = null;
      }
      setHoveredIndex((prev) => (prev === idx ? prev : idx));
    },
    [menuStack.length]
  );

  // Hold-to-flick marking menu: releasing mouse button outside deadzone executes hovered item
  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement> | React.MouseEvent<HTMLDivElement>) => {
      if (lifecyclePhaseRef.current === 'closing') return;
      if (Date.now() < submenuCooldownUntilRef.current) {
        return;
      }
      if (settings.holdToFlickMode && hoveredIndex !== null && activeItems[hoveredIndex]) {
        e.preventDefault();
        e.stopPropagation();
        ignoreNextClickRef.current = true;
        clickGuardTimerRef.current = setTimeout(() => {
          clickGuardTimerRef.current = null;
          ignoreNextClickRef.current = false;
        }, 60);
        const selected = activeItems[hoveredIndex];
        handleItemClick(selected, false);
      }
    },
    [settings.holdToFlickMode, hoveredIndex, activeItems, handleItemClick]
  );

  // Keyboard navigation attached ONLY while mounted
  useEffect(() => {
    if (!isMounted || lifecyclePhase === 'closing') return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        soundManager.playCloseSound();
        close(true);
        return;
      }
      if (e.key === 'Backspace' && isSubMenu) {
        e.preventDefault();
        handleBack();
        return;
      }

      if (e.key === 'Enter' || (e.key === ' ' && hoveredIndex !== null)) {
        e.preventDefault();
        if (hoveredIndex !== null && activeItems[hoveredIndex]) {
          handleItemClick(activeItems[hoveredIndex]);
        }
        return;
      }

      if (e.key === 'Tab' && isDualRing && hoveredIndex !== null) {
        e.preventDefault();
        const currentRing = hoveredIndex >= 8 ? 1 : 0;
        const currentSector = hoveredIndex % 8;
        if (currentRing === 0) {
          const outerTarget = currentSector + 8;
          if (outerTarget < activeItems.length) {
            setHoveredIndex(outerTarget);
          }
        } else {
          setHoveredIndex(currentSector);
        }
        return;
      }

      const isCurrentOuter = hoveredIndex !== null && hoveredIndex >= 8;
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHoveredIndex(isDualRing && isCurrentOuter && 8 < activeItems.length ? 8 : 0);
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (isDualRing) {
          setHoveredIndex(isCurrentOuter && 10 < activeItems.length ? 10 : 2);
        } else {
          const eastIdx = Math.round(activeItems.length * 0.25) % activeItems.length;
          setHoveredIndex(eastIdx);
        }
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (isDualRing) {
          setHoveredIndex(isCurrentOuter && 12 < activeItems.length ? 12 : 4);
        } else {
          const southIdx = Math.round(activeItems.length * 0.5) % activeItems.length;
          setHoveredIndex(southIdx);
        }
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (isDualRing) {
          setHoveredIndex(isCurrentOuter && 14 < activeItems.length ? 14 : 6);
        } else {
          const westIdx = Math.round(activeItems.length * 0.75) % activeItems.length;
          setHoveredIndex(westIdx);
        }
        return;
      }

      if (
        (e.key === ',' && (e.ctrlKey || e.metaKey)) ||
        (e.key.toLowerCase() === 's' &&
          !e.ctrlKey &&
          !e.metaKey &&
          !e.altKey &&
          !activeItems.some((it) => it.shortcutKey?.toUpperCase() === 'S'))
      ) {
        e.preventDefault();
        soundManager.playCloseSound();
        close(true);
        onOpenSettings?.();
        return;
      }

      const pressedUpper = e.key.toUpperCase();
      const matchedItem = activeItems.find(
        (it) => it.shortcutKey && it.shortcutKey.toUpperCase() === pressedUpper
      );
      if (matchedItem) {
        e.preventDefault();
        handleItemClick(matchedItem);
        return;
      }

      let numStr: string | null = null;
      if (/^[1-9]$/.test(e.key)) {
        numStr = e.key;
      } else if (e.code.startsWith('Numpad')) {
        numStr = e.code.replace('Numpad', '');
      }
      const num = numStr ? parseInt(numStr, 10) : NaN;
      if (!isNaN(num) && num >= 1 && num <= activeItems.length) {
        e.preventDefault();
        const selected = activeItems[num - 1];
        if (selected) {
          handleItemClick(selected);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    isMounted,
    lifecyclePhase,
    activeItems,
    hoveredIndex,
    handleItemClick,
    handleBack,
    close,
    onOpenSettings,
    isSubMenu,
    isDualRing,
  ]);

  // ZERO RESOURCE USE WHEN CLOSED: completely remove DOM, SVG, listeners, and animations
  if (!isMounted) return null;

  const currentHoveredItem = hoveredIndex !== null ? activeItems[hoveredIndex] : null;
  const hoveredStackedInfo = currentHoveredItem ? getStackedChildInfo(currentHoveredItem) : null;
  const displayHoveredItem = hoveredStackedInfo ? hoveredStackedInfo.child : currentHoveredItem;
  const hoveredHasStack = Boolean(
    currentHoveredItem &&
      (currentHoveredItem.type === 'folder' || currentHoveredItem.type === 'sub_menu') &&
      Array.isArray(currentHoveredItem.children) &&
      currentHoveredItem.children.length > 0
  );
  const isClosing = lifecyclePhase === 'closing';
  const nodeR = isSubMenu
    ? isDualRing
      ? Math.max(12, Math.min(24, Math.round(svgSize * 0.042)))
      : Math.max(13, Math.min(28, Math.round(svgSize * 0.056)))
    : isDualRing
    ? Math.max(13, Math.min(28, Math.round(svgSize * 0.04)))
    : activeItems.length > 10
    ? Math.max(14, Math.min(30, Math.round(svgSize * 0.045)))
    : Math.max(15, Math.min(36, Math.round(svgSize * 0.053)));
  const rootNodeR = isRootDualRing
    ? Math.max(13, Math.min(28, Math.round(rootGeom.size * 0.04)))
    : rootItems.length > 10
    ? Math.max(14, Math.min(30, Math.round(rootGeom.size * 0.045)))
    : Math.max(15, Math.min(36, Math.round(rootGeom.size * 0.053)));
  const hubDiameter = Math.round(geom.hubR * 2);
  const rootHubDiameter = Math.round(rootGeom.hubR * 2);
  const hubScale = hubDiameter / 104;
  const openedRootSlotIndex = menuStack[1]?.openedIndex ?? -1;

  const hoveredAngleDeg =
    hoveredIndex === null
      ? null
      : isDualRing
      ? (hoveredIndex % 8) * 45
      : hoveredIndex * (360 / Math.max(1, activeItems.length));

  const innerHubState: ArcaneInnerHubState = isClosing
    ? 'closing'
    : pendingFolderIndex !== null
    ? 'pending-folder'
    : currentHoveredItem !== null
    ? 'hovering'
    : lifecyclePhase === 'opening'
    ? 'opening'
    : 'open';

  return (
    <div
      ref={containerRef}
      className={`fixed inset-0 z-50 overflow-hidden select-none ${isReducedMotion ? 'radial-reduced-motion' : ''}`}
      style={
        {
          '--arcane-open-ms': `${ARCANE_CIRCLE_CONFIG.openDurationMs}ms`,
          '--arcane-close-ms': `${ARCANE_CIRCLE_CONFIG.closeDurationMs}ms`,
        } as React.CSSProperties
      }
      role="menu"
      aria-label={currentLevel.title || 'Arcane Radial Menu'}
      onMouseMove={handleMouseMove}
      onPointerDown={() => {
        ignoreNextClickRef.current = false;
      }}
      onPointerUp={handlePointerUp}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      {/* True OLED pitch-black atmospheric backdrop */}
      <div
        className={`absolute inset-0 ${
          isClosing ? 'arcane-backdrop-close' : 'arcane-backdrop-open'
        }`}
        style={{ backgroundColor: 'rgba(0, 0, 0, 0.86)' }}
        onClick={() => close(true)}
      />

      {/* Blurred & translucent Main Radial Circle in background (keeps Primary Accent while subfolder shines in Alternate Accent) */}
      {isSubMenu && (
        <div
          onClick={(e) => {
            e.stopPropagation();
            handleBack();
          }}
          className={`absolute pointer-events-auto cursor-pointer ${
            isClosing ? 'arcane-wheel-close' : ''
          }`}
          style={{
            left: `${clampedX}px`,
            top: `${clampedY}px`,
            width: `${rootGeom.size}px`,
            height: `${rootGeom.size}px`,
            zIndex: 10,
            transform: 'translate3d(-50%, -50%, 0) scale3d(0.97, 0.97, 1)',
            opacity: isClosing ? 0 : 0.38,
            filter: 'blur(3.5px)',
            transition: isReducedMotion
              ? 'none'
              : 'opacity 170ms ease-out, filter 170ms ease-out, transform 170ms ease-out',
          }}
          title="Click blurred main wheel to step back"
        >
          {/* Ambient bloom in Primary Main Wheel Accent */}
          <div
            className="absolute left-1/2 top-1/2 rounded-full pointer-events-none"
            style={{
              width: `${rootGeom.size * 1.12}px`,
              height: `${rootGeom.size * 1.12}px`,
              transform: 'translate3d(-50%, -50%, 0)',
              background: `radial-gradient(circle, ${hexToRgba(
                rootAccent,
                0.24 * ARCANE_CIRCLE_CONFIG.glowIntensity
              )} 0%, ${hexToRgba(
                rootAccent,
                0.08 * ARCANE_CIRCLE_CONFIG.glowIntensity
              )} 54%, ${hexToRgba(theme.bgHex, 0)} 76%)`,
            }}
          />
          <svg
            width={rootGeom.size}
            height={rootGeom.size}
            viewBox={`0 0 ${rootGeom.size} ${rootGeom.size}`}
            className="overflow-visible pointer-events-none"
          >
            <defs>
              <radialGradient id="arcane-bg-disc-grad" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor={hexToRgba(rootDiscCenterBg, 0.92)} />
                <stop offset="60%" stopColor={hexToRgba(theme.surfaceHex, 0.88)} />
                <stop offset="100%" stopColor={hexToRgba(theme.bgHex, 0)} />
              </radialGradient>
              <radialGradient id="arcane-bg-node-glow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor={rootBright} stopOpacity="0.65" />
                <stop offset="100%" stopColor={rootAccent} stopOpacity="0" />
              </radialGradient>
            </defs>
            <circle
              cx={rootGeom.center}
              cy={rootGeom.center}
              r={rootGeom.outerR + 6}
              fill="url(#arcane-bg-disc-grad)"
            />
            {wheelStyle === 'arcana' && (
              <>
                {rootDecoLayout.decoChords.map((ch, idx) => (
                  <line
                    key={`bg-ch-${idx}`}
                    x1={ch.x1a}
                    y1={ch.y1a}
                    x2={ch.x2a}
                    y2={ch.y2a}
                    stroke={hexToRgba(rootSilverEtched, 0.24)}
                    strokeWidth={0.9}
                  />
                ))}
                {rootDecoLayout.decoCircles.map((dc) => (
                  <g key={`bg-dc-${dc.id}`} transform={`translate(${dc.cx}, ${dc.cy})`}>
                    <circle cx={0} cy={0} r={dc.r} fill="none" stroke={hexToRgba(rootSilverEtched, 0.4)} strokeWidth={0.95} />
                    <circle cx={0} cy={0} r={dc.innerRimR} fill="none" stroke={hexToRgba(rootBright, 0.26)} strokeWidth={0.75} />
                  </g>
                ))}
                <circle cx={rootGeom.center} cy={rootGeom.center} r={rootGeom.outerR} fill="none" stroke={hexToRgba(rootSilverEtched, 0.56)} strokeWidth={1.15} />
                <circle cx={rootGeom.center} cy={rootGeom.center} r={rootGeom.outerInnerLineR} fill="none" stroke={hexToRgba(rootRingTint, 0.4)} strokeWidth={0.9} />
                <circle cx={rootGeom.center} cy={rootGeom.center} r={rootGeom.middleOuterR} fill="none" stroke={hexToRgba(rootSilverEtched, 0.36)} strokeWidth={0.95} />
                <circle cx={rootGeom.center} cy={rootGeom.center} r={rootGeom.middleInnerR} fill="none" stroke={hexToRgba(rootRingTint, 0.32)} strokeWidth={0.85} />
                <path d={rootGeom.mandalaSquareA} fill="none" stroke={hexToRgba(rootSilverEtched, 0.3)} strokeWidth={0.9} />
                <path d={rootGeom.mandalaSquareB} fill="none" stroke={hexToRgba(rootBright, 0.4)} strokeWidth={0.9} />
                {rootGeom.ticks.map((t, idx) => (
                  <line
                    key={idx}
                    x1={t.x1}
                    y1={t.y1}
                    x2={t.x2}
                    y2={t.y2}
                    stroke={t.major ? hexToRgba(rootSilverEtched, 0.55) : hexToRgba(rootRingTint, 0.26)}
                    strokeWidth={t.major ? 1.1 : 0.7}
                  />
                ))}
              </>
            )}
            {wheelStyle === 'minimalistic' && (
              <>
                <circle cx={rootGeom.center} cy={rootGeom.center} r={rootGeom.outerR} fill="none" stroke={hexToRgba(rootSilverEtched, 0.48)} strokeWidth={1.1} />
                <circle cx={rootGeom.center} cy={rootGeom.center} r={rootGeom.middleOuterR} fill="none" stroke={hexToRgba(rootRingTint, 0.28)} strokeWidth={0.85} />
              </>
            )}
            {wheelStyle === 'soulslike' && (
              <>
                <path d={rootGeom.gothicThornOuterPath} fill="none" stroke={hexToRgba(rootSilverEtched, 0.54)} strokeWidth={1.0} />
                <circle cx={rootGeom.center} cy={rootGeom.center} r={rootGeom.outerR} fill="none" stroke={hexToRgba(rootSilverEtched, 0.58)} strokeWidth={1.15} />
                <path d={rootGeom.gothicMiddleTracery} fill="none" stroke={hexToRgba(rootRingTint, 0.4)} strokeWidth={0.95} />
                {rootGeom.gothicRoseArches.map((a, idx) => (
                  <path key={idx} d={a} fill="none" stroke={hexToRgba(rootBright, 0.36)} strokeWidth={0.9} />
                ))}
              </>
            )}
            {wheelStyle === 'steampunk' && (
              <>
                {rootDecoLayout.decoCircles.slice(0, 4).map((dc) => (
                  <path
                    key={`bg-gear-${dc.id}`}
                    d={gearCirclePathD(dc.cx, dc.cy, dc.r + 3, dc.r - 1.5, dc.tier === 'major' ? 16 : 12)}
                    fill="none"
                    stroke={hexToRgba(rootSilverEtched, 0.38)}
                    strokeWidth={0.9}
                  />
                ))}
                <path d={rootGeom.gearOuterPath} fill="none" stroke={hexToRgba(rootSilverEtched, 0.58)} strokeWidth={1.1} />
                <path d={rootGeom.gearMiddlePath} fill="none" stroke={hexToRgba(rootBright, 0.42)} strokeWidth={0.95} />
              </>
            )}
            {wheelStyle === 'futuristic' && (
              <>
                {rootGeom.futuristicOuterArcs.map((d, idx) => (
                  <path key={`bg-fa-${idx}`} d={d} fill="none" stroke={hexToRgba(rootBright, 0.56)} strokeWidth={1.2} />
                ))}
                {rootGeom.futuristicMiddleArcs.map((d, idx) => (
                  <path key={`bg-fma-${idx}`} d={d} fill="none" stroke={hexToRgba(rootSilverEtched, 0.4)} strokeWidth={0.95} />
                ))}
                <path d={rootGeom.futuristicInnerOctagon} fill="none" stroke={hexToRgba(rootBright, 0.38)} strokeWidth={0.9} />
              </>
            )}
            {isRootDualRing ? (
              <>
                {rootItems.slice(0, 8).map((item, index) => (
                  <ArcaneSigilNode
                    key={`bg-in-${item.id}`}
                    item={item}
                    index={index}
                    totalSectors={8}
                    innerRadius={rootGeom.hubR}
                    outerRadius={rootGeom.middleOuterR}
                    centerX={rootGeom.center}
                    centerY={rootGeom.center}
                    isHovered={openedRootSlotIndex === index}
                    themeAccent={rootAccent}
                    themeSectorNormal={theme.sectorNormal}
                    themeSectorHover={theme.sectorHover}
                    themeSectorActive={theme.sectorActive}
                    textColor={theme.textHex}
                    showDirectionHints={false}
                    reducedMotion={true}
                    isDualRing={true}
                    ring={0}
                    nodeOrbitRadius={rootGeom.nodeOrbitDualInnerR}
                    nodeRadius={rootNodeR}
                    hubRadius={rootGeom.hubR}
                    arcaneAccent={rootAccent}
                    arcaneBright={rootBright}
                    glowIntensity={0.45}
                    glowGradientId="arcane-bg-node-glow"
                    wheelStyle={wheelStyle}
                    onSelect={() => handleBack()}
                    onHover={() => {}}
                  />
                ))}
                {rootItems.slice(8).map((item, i) => {
                  const slotIdx = 8 + i;
                  return (
                    <ArcaneSigilNode
                      key={`bg-out-${item.id}`}
                      item={item}
                      index={slotIdx}
                      totalSectors={8}
                      innerRadius={rootGeom.middleOuterR}
                      outerRadius={rootGeom.outerR}
                      centerX={rootGeom.center}
                      centerY={rootGeom.center}
                      isHovered={openedRootSlotIndex === slotIdx}
                      themeAccent={rootAccent}
                      themeSectorNormal={theme.sectorNormal}
                      themeSectorHover={theme.sectorHover}
                      themeSectorActive={theme.sectorActive}
                      textColor={theme.textHex}
                      showDirectionHints={false}
                      reducedMotion={true}
                      isDualRing={true}
                      ring={1}
                      nodeOrbitRadius={rootGeom.nodeOrbitDualOuterR}
                      nodeRadius={rootNodeR}
                      hubRadius={rootGeom.hubR}
                      arcaneAccent={rootAccent}
                      arcaneBright={rootBright}
                      glowIntensity={0.45}
                      glowGradientId="arcane-bg-node-glow"
                      wheelStyle={wheelStyle}
                      onSelect={() => handleBack()}
                      onHover={() => {}}
                    />
                  );
                })}
              </>
            ) : (
              rootItems.map((item, index) => (
                <ArcaneSigilNode
                  key={`bg-${item.id}`}
                  item={item}
                  index={index}
                  totalSectors={rootItems.length}
                  innerRadius={rootGeom.hubR}
                  outerRadius={rootGeom.outerR}
                  centerX={rootGeom.center}
                  centerY={rootGeom.center}
                  isHovered={openedRootSlotIndex === index}
                  themeAccent={rootAccent}
                  themeSectorNormal={theme.sectorNormal}
                  themeSectorHover={theme.sectorHover}
                  themeSectorActive={theme.sectorActive}
                  textColor={theme.textHex}
                  showDirectionHints={false}
                  reducedMotion={true}
                  isDualRing={false}
                  nodeOrbitRadius={rootGeom.nodeOrbitSingleR}
                  nodeRadius={rootNodeR}
                  hubRadius={rootGeom.hubR}
                  arcaneAccent={rootAccent}
                  arcaneBright={rootBright}
                  glowIntensity={0.45}
                  glowGradientId="arcane-bg-node-glow"
                  wheelStyle={wheelStyle}
                  onSelect={() => handleBack()}
                  onHover={() => {}}
                />
              ))
            )}
          </svg>
          {/* Blurred background center hub */}
          <div
            className="absolute left-1/2 top-1/2 rounded-full border pointer-events-none flex items-center justify-center"
            style={{
              width: `${rootHubDiameter}px`,
              height: `${rootHubDiameter}px`,
              transform: 'translate3d(-50%, -50%, 0)',
              backgroundColor: theme.hubBg,
              borderColor:
                wheelStyle === 'steampunk' || wheelStyle === 'futuristic'
                  ? hexToRgba(rootBright, 0.22)
                  : hexToRgba(rootBright, 0.44),
            }}
          >
            <ArcaneInnerHubSigil
              size={rootHubDiameter - 2}
              menuState="open"
              wheelStyle={wheelStyle}
              accentColor={rootAccent}
              accentBright={rootBright}
              hoveredAngleDeg={null}
              customLogoUrl={settings.customRadialLogoUrl}
              dimCoreForLabel={false}
              reducedMotion={true}
            />
          </div>
        </div>
      )}

      {/* Floating Active Arcane Circle (centered at cursor on root, or dock epicenter on subfolder) */}
      <div
        key={isSubMenu ? `sub-circle-${menuStack.length}-${Math.round(activeX)}-${Math.round(activeY)}` : 'root-circle'}
        ref={wheelWrapperRef}
        className={`absolute pointer-events-auto ${
          isClosing
            ? 'arcane-wheel-close'
            : isSubMenu
            ? 'radial-subcircle-enter'
            : 'arcane-wheel-open'
        }`}
        style={{
          left: `${activeX}px`,
          top: `${activeY}px`,
          transform: 'translate3d(-50%, -50%, 0)',
          width: `${svgSize}px`,
          height: `${svgSize}px`,
          zIndex: 20,
        }}
      >
        {/* Static pre-rendered outer theme-colored ambient bloom layer (radial-gradient, zero per-frame blur filter) */}
        <div
          className="absolute left-1/2 top-1/2 rounded-full pointer-events-none"
          style={{
            width: `${svgSize * 1.16}px`,
            height: `${svgSize * 1.16}px`,
            transform: 'translate3d(-50%, -50%, 0)',
            background: `radial-gradient(circle, ${hexToRgba(
              activeAccent,
              0.38 * ARCANE_CIRCLE_CONFIG.glowIntensity
            )} 0%, ${hexToRgba(
              activeAccent,
              0.14 * ARCANE_CIRCLE_CONFIG.glowIntensity
            )} 50%, rgba(0, 0, 0, 0) 76%)`,
          }}
        />

        {/* Reduced-frame ripple burst on open / subfolder navigation */}
        {!isReducedMotion && !isClosing && rippleKey > 0 && (
          <div
            key={rippleKey}
            className="absolute left-1/2 top-1/2 rounded-full border radial-ripple-burst"
            style={{
              width: `${geom.outerR * 2}px`,
              height: `${geom.outerR * 2}px`,
              borderColor: hexToRgba(activeBright, 0.72),
            }}
          />
        )}

        {/* Active Arcane Wheel SVG Layer */}
        <div className="w-full h-full">
          <svg
            width={svgSize}
            height={svgSize}
            viewBox={`0 0 ${svgSize} ${svgSize}`}
            className="overflow-visible"
          >
            <defs>
              {/* True OLED pitch-black ambient disc fill for infinite contrast against glowing rings */}
              <radialGradient id="arcane-circle-bg-grad" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor={hexToRgba(discCenterBg, 0.98)} />
                <stop offset="56%" stopColor="rgba(2, 2, 5, 0.96)" />
                <stop offset="89%" stopColor="rgba(0, 0, 0, 0.90)" />
                <stop offset="100%" stopColor="rgba(0, 0, 0, 0)" />
              </radialGradient>

              {/* Subtle OLED pitch-black disc fill for off-center decorative circles */}
              <radialGradient id="arcane-deco-bg-grad" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor={hexToRgba(discCenterBg, 0.94)} />
                <stop offset="72%" stopColor="rgba(0, 0, 0, 0.88)" />
                <stop offset="100%" stopColor="rgba(0, 0, 0, 0)" />
              </radialGradient>

              {/* Pre-rendered vivid OLED hover node aura gradient */}
              <radialGradient id="arcane-node-glow-grad" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor={activeBright} stopOpacity="0.96" />
                <stop offset="38%" stopColor={activeBright} stopOpacity="0.82" />
                <stop offset="56%" stopColor={activeAccent} stopOpacity="0.56" />
                <stop offset="78%" stopColor={activeAccent} stopOpacity="0.24" />
                <stop offset="100%" stopColor={activeAccent} stopOpacity="0" />
              </radialGradient>

              {/* Reusable 24x24 SVG Rune & Alchemical Glyph Pack */}
              {ARCANE_GLYPH_PACK.map((glyph) => (
                <g key={glyph.id} id={glyph.id}>
                  <path
                    d={glyph.path}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.65}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {glyph.dots?.map(([cx, cy], dIdx) => (
                    <circle key={dIdx} cx={cx} cy={cy} r={1.05} fill="currentColor" stroke="none" />
                  ))}
                </g>
              ))}
            </defs>

            {/* Near-black base aura disc */}
            <circle
              cx={svgCenter}
              cy={svgCenter}
              r={geom.outerR + 8}
              fill="url(#arcane-circle-bg-grad)"
              className="pointer-events-none"
            />

            {/* =================================================================
                LAYER 0: STYLE-TAILORED PERIMETER ARCHITECTURE & ORNAMENTS
            ================================================================== */}
            {wheelStyle === 'arcana' && (
              <g
                className={`pointer-events-none ${isClosing ? 'arcane-ring-close' : 'arcane-ring-open-1'}`}
                style={{
                  transformOrigin: `${svgCenter}px ${svgCenter}px`,
                  opacity: isSubMenu ? 0.58 : 0.82,
                }}
              >
                {decoLayout.decoChords.map((chord, idx) => (
                  <g key={`deco-chord-${activeDecoSeed}-${idx}`}>
                    <line x1={chord.x1a} y1={chord.y1a} x2={chord.x2a} y2={chord.y2a} stroke={hexToRgba(silverEtched, 0.34)} strokeWidth={0.95} />
                    <line x1={chord.x1b} y1={chord.y1b} x2={chord.x2b} y2={chord.y2b} stroke={hexToRgba(activeBright, 0.28)} strokeWidth={0.85} />
                    <circle cx={chord.midX} cy={chord.midY} r={2.4} fill="rgba(0, 0, 0, 0.9)" stroke={hexToRgba(activeBright, 0.55)} strokeWidth={0.85} />
                  </g>
                ))}
                {decoLayout.decoCircles.map((dc, idx) => {
                  const isMajor = dc.tier === 'major';
                  return (
                    <g key={`deco-${activeDecoSeed}-${dc.id}`} transform={`translate(${dc.cx}, ${dc.cy})`}>
                      <circle cx={0} cy={0} r={dc.r + (isMajor ? 7 : 4)} fill="url(#arcane-deco-bg-grad)" />
                      <circle cx={0} cy={0} r={dc.r} fill="none" stroke={hexToRgba(activeAccent, isMajor ? 0.24 : 0.18)} strokeWidth={isMajor ? 6 : 4} />
                      <g ref={(el) => { decoOuterRefs.current[idx] = el; }} style={{ transformOrigin: '0px 0px' }}>
                        {dc.lobes.map((lobe, lIdx) => (
                          <g key={`lobe-${lIdx}`}>
                            <circle cx={lobe.x} cy={lobe.y} r={lobe.r} fill="rgba(0, 0, 0, 0.85)" stroke={hexToRgba(silverEtched, 0.56)} strokeWidth={0.9} />
                            <circle cx={lobe.x} cy={lobe.y} r={lobe.r * 0.66} fill="none" stroke={hexToRgba(activeBright, 0.42)} strokeWidth={0.7} />
                          </g>
                        ))}
                        <circle cx={0} cy={0} r={dc.r} fill="none" stroke={hexToRgba(silverEtched, isMajor ? 0.72 : 0.6)} strokeWidth={isMajor ? 1.15 : 0.95} />
                        <circle cx={0} cy={0} r={dc.innerRimR} fill="none" stroke={hexToRgba(activeBright, isMajor ? 0.52 : 0.42)} strokeWidth={0.85} />
                        <circle cx={0} cy={0} r={dc.innerTrackR} fill="none" stroke={hexToRgba(ringTint, 0.36)} strokeWidth={0.75} strokeDasharray={isMajor ? undefined : '2.5 3.5'} />
                        {dc.ticks.map((t, tIdx) => (
                          <line key={tIdx} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} stroke={t.major ? hexToRgba(activeBright, 0.78) : hexToRgba(ringTint, 0.38)} strokeWidth={t.major ? 1.0 : 0.65} />
                        ))}
                        <g style={{ color: hexToRgba(silverEtched, isMajor ? 0.78 : 0.68) }}>
                          {dc.runes.map((rune, rIdx) => (
                            <g key={rIdx} transform={`translate(${rune.x}, ${rune.y}) rotate(${rune.angle}) scale(${rune.scale})`}>
                              <use href={`#${rune.glyphId}`} />
                            </g>
                          ))}
                        </g>
                      </g>
                      <g ref={(el) => { decoInnerRefs.current[idx] = el; }} style={{ transformOrigin: '0px 0px' }}>
                        {dc.innerPolyPaths.map((polyD, pIdx) => (
                          <path key={pIdx} d={polyD} fill="none" stroke={hexToRgba(pIdx === 0 ? activeBright : silverEtched, 0.5)} strokeWidth={0.9} />
                        ))}
                        <circle cx={0} cy={0} r={dc.coreR} fill="rgba(0, 0, 0, 0.88)" stroke={hexToRgba(activeBright, 0.66)} strokeWidth={0.95} />
                        <g transform={`scale(${dc.crestScale})`} style={{ color: hexToRgba(activeHighlight, 0.92) }}>
                          <use href={`#${dc.glyphId}`} />
                        </g>
                      </g>
                    </g>
                  );
                })}
              </g>
            )}

            {wheelStyle === 'steampunk' && (
              <g
                className={`pointer-events-none ${isClosing ? 'arcane-ring-close' : 'arcane-ring-open-1'}`}
                style={{
                  transformOrigin: `${svgCenter}px ${svgCenter}px`,
                  opacity: isSubMenu ? 0.55 : 0.78,
                }}
              >
                {decoLayout.decoChords.map((chord, idx) => (
                  <g key={`gear-rod-${activeDecoSeed}-${idx}`}>
                    <line x1={chord.x1a} y1={chord.y1a} x2={chord.x2a} y2={chord.y2a} stroke={hexToRgba(silverEtched, 0.36)} strokeWidth={1.1} />
                    <line x1={chord.x1b} y1={chord.y1b} x2={chord.x2b} y2={chord.y2b} stroke={hexToRgba(activeBright, 0.28)} strokeWidth={0.9} />
                  </g>
                ))}
                {decoLayout.decoCircles.slice(0, isSubMenu ? 3 : 5).map((dc, idx) => {
                  const isMajor = dc.tier === 'major';
                  const teeth = isMajor ? 18 : 12;
                  const outerGearD = gearCirclePathD(0, 0, dc.r + 3.2, dc.r - 1.4, teeth, 0);
                  const innerPinionD = gearCirclePathD(0, 0, dc.coreR + 2.4, dc.coreR - 1.0, 8, 22.5);
                  return (
                    <g key={`deco-gear-${activeDecoSeed}-${dc.id}`} transform={`translate(${dc.cx}, ${dc.cy})`}>
                      <circle cx={0} cy={0} r={dc.r + 5} fill="url(#arcane-deco-bg-grad)" />
                      <g ref={(el) => { decoOuterRefs.current[idx] = el; }} style={{ transformOrigin: '0px 0px' }}>
                        <path d={outerGearD} fill="rgba(4, 3, 2, 0.86)" stroke={hexToRgba(silverEtched, isMajor ? 0.76 : 0.6)} strokeWidth={1.05} strokeLinejoin="round" />
                        <circle cx={0} cy={0} r={dc.innerRimR * 0.86} fill="none" stroke={hexToRgba(activeBright, 0.48)} strokeWidth={0.85} />
                        {[0, 90, 180, 270].map((deg) => (
                          <line key={deg} x1={0} y1={dc.coreR} x2={0} y2={dc.innerRimR * 0.86} transform={`rotate(${deg})`} stroke={hexToRgba(silverEtched, 0.56)} strokeWidth={1.3} />
                        ))}
                      </g>
                      <g ref={(el) => { decoInnerRefs.current[idx] = el; }} style={{ transformOrigin: '0px 0px' }}>
                        <path d={innerPinionD} fill="rgba(0, 0, 0, 0.9)" stroke={hexToRgba(activeBright, 0.7)} strokeWidth={0.95} strokeLinejoin="round" />
                        <circle cx={0} cy={0} r={2.2} fill={activeHighlight} />
                      </g>
                    </g>
                  );
                })}
              </g>
            )}

            {wheelStyle === 'soulslike' && (
              <g
                className={`pointer-events-none ${isClosing ? 'arcane-ring-close' : 'arcane-ring-open-1'}`}
                style={{
                  transformOrigin: `${svgCenter}px ${svgCenter}px`,
                  opacity: isSubMenu ? 0.52 : 0.76,
                }}
              >
                {[45, 135, 225, 315].map((deg) => {
                  const pt = polarToCartesian(svgCenter, svgCenter, geom.outerR + svgSize * 0.045, deg);
                  return (
                    <g key={`soul-buttress-${deg}`} transform={`translate(${pt.x}, ${pt.y}) rotate(${deg})`}>
                      <path
                        d="M 0 -13 L 7 0 L 0 13 L -7 0 Z"
                        fill="rgba(0, 0, 0, 0.9)"
                        stroke={hexToRgba(silverEtched, 0.65)}
                        strokeWidth={1.05}
                      />
                      <circle cx={0} cy={0} r={2.4} fill={hexToRgba(activeBright, 0.8)} />
                    </g>
                  );
                })}
              </g>
            )}

            {wheelStyle === 'futuristic' && (
              <g
                className={`pointer-events-none ${isClosing ? 'arcane-ring-close' : 'arcane-ring-open-1'}`}
                style={{
                  transformOrigin: `${svgCenter}px ${svgCenter}px`,
                  opacity: isSubMenu ? 0.55 : 0.8,
                }}
              >
                {[45, 135, 225, 315].map((deg) => {
                  const p1 = polarToCartesian(svgCenter, svgCenter, geom.middleOuterR, deg);
                  const p2 = polarToCartesian(svgCenter, svgCenter, geom.outerR + 24, deg);
                  return (
                    <g key={`fut-rail-${deg}`}>
                      <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke={hexToRgba(activeBright, 0.36)} strokeWidth={0.9} strokeDasharray="4 4" />
                      <rect
                        x={p2.x - 2.2}
                        y={p2.y - 2.2}
                        width={4.4}
                        height={4.4}
                        transform={`rotate(${deg + 45}, ${p2.x}, ${p2.y})`}
                        fill="rgba(0,0,0,0.9)"
                        stroke={activeBright}
                        strokeWidth={1}
                      />
                    </g>
                  );
                })}
              </g>
            )}

            {/* =================================================================
                LAYER 1: INNER ARCHITECTURE RING & FLOWING HUB COLLAR
            ================================================================== */}
            <g
              className={isClosing ? 'arcane-ring-close' : 'arcane-ring-open-0'}
              style={{ transformOrigin: `${svgCenter}px ${svgCenter}px` }}
            >
              <circle
                cx={svgCenter}
                cy={svgCenter}
                r={geom.hubCollarR}
                fill="none"
                stroke={activeBright}
                strokeOpacity={wheelStyle === 'minimalistic' ? 0.4 : 0.6}
                strokeWidth={wheelStyle === 'minimalistic' ? 0.95 : 1.15}
                strokeDasharray={wheelStyle === 'minimalistic' ? undefined : wheelStyle === 'futuristic' ? '14 6 3 6' : '10 6 3 5'}
                className={!isReducedMotion && !isClosing && wheelStyle !== 'minimalistic' ? 'arcane-collar-flow pointer-events-none' : 'pointer-events-none'}
              />

              <g
                ref={innerGeomGroupRef}
                style={{ transformOrigin: `${svgCenter}px ${svgCenter}px` }}
                className="pointer-events-none"
              >
                {wheelStyle === 'minimalistic' && (
                  <>
                    <circle cx={svgCenter} cy={svgCenter} r={geom.innerAstrolabeR} fill="none" stroke={hexToRgba(silverEtched, 0.24)} strokeWidth={0.85} />
                    {[0, 90, 180, 270].map((deg) => {
                      const s = polarToCartesian(svgCenter, svgCenter, geom.hubCollarR + 4, deg);
                      const e = polarToCartesian(svgCenter, svgCenter, geom.middleOuterR - 4, deg);
                      return (
                        <line key={deg} x1={s.x} y1={s.y} x2={e.x} y2={e.y} stroke={hexToRgba(silverEtched, 0.16)} strokeWidth={0.75} strokeDasharray="3 5" />
                      );
                    })}
                  </>
                )}

                {wheelStyle === 'soulslike' && (
                  <>
                    <circle cx={svgCenter} cy={svgCenter} r={geom.innerGeomR} fill="none" stroke={hexToRgba(silverEtched, 0.36)} strokeWidth={1.05} />
                    <circle cx={svgCenter} cy={svgCenter} r={geom.innerCoreR} fill="none" stroke={hexToRgba(activeBright, 0.36)} strokeWidth={0.9} strokeDasharray="2 4" />
                    {geom.gothicRoseArches.map((archD, idx) => (
                      <path
                        key={idx}
                        d={archD}
                        fill="none"
                        pathLength={100}
                        stroke={hexToRgba(activeBright, 0.44)}
                        strokeWidth={1.0}
                        className={isClosing ? 'arcane-stroke-close' : 'arcane-stroke-open'}
                      />
                    ))}
                    <path d={geom.mandalaSquareA} fill="none" stroke={hexToRgba(silverEtched, 0.28)} strokeWidth={0.95} />
                    <path d={geom.mandalaSquareB} fill="none" stroke={hexToRgba(activeBright, 0.38)} strokeWidth={0.95} />
                  </>
                )}

                {wheelStyle === 'steampunk' && (
                  <>
                    <path
                      d={geom.gearInnerHubPath}
                      fill="none"
                      stroke={hexToRgba(activeBright, 0.56)}
                      strokeWidth={1.1}
                      strokeLinejoin="round"
                    />
                    <circle cx={svgCenter} cy={svgCenter} r={geom.innerCoreR} fill="none" stroke={hexToRgba(silverEtched, 0.38)} strokeWidth={0.9} />
                    {geom.gearSpokes.map((sp, idx) => (
                      <line key={idx} x1={sp.x1} y1={sp.y1} x2={sp.x2} y2={sp.y2} stroke={hexToRgba(silverEtched, 0.42)} strokeWidth={2.0} strokeLinecap="round" />
                    ))}
                  </>
                )}

                {wheelStyle === 'futuristic' && (
                  <>
                    <path
                      d={geom.futuristicInnerOctagon}
                      fill="none"
                      pathLength={100}
                      stroke={hexToRgba(activeBright, 0.46)}
                      strokeWidth={1.05}
                      className={isClosing ? 'arcane-stroke-close' : 'arcane-stroke-open'}
                    />
                    <circle cx={svgCenter} cy={svgCenter} r={geom.innerCoreR} fill="none" stroke={hexToRgba(silverEtched, 0.34)} strokeWidth={0.85} strokeDasharray="8 4" />
                    {geom.innerConnectorLines.filter((_, i) => i % 2 === 0).map((ln, idx) => (
                      <line key={idx} x1={ln.x1} y1={ln.y1} x2={ln.x2} y2={ln.y2} stroke={hexToRgba(activeBright, 0.24)} strokeWidth={0.85} strokeDasharray="3 3" />
                    ))}
                  </>
                )}

                {wheelStyle === 'arcana' && (
                  <>
                    <circle cx={svgCenter} cy={svgCenter} r={geom.innerGeomR} fill="none" pathLength={100} stroke={hexToRgba(silverEtched, 0.32)} strokeWidth={1} className={isClosing ? 'arcane-stroke-close' : 'arcane-stroke-open'} />
                    <circle cx={svgCenter} cy={svgCenter} r={geom.innerCoreR} fill="none" stroke={hexToRgba(activeBright, 0.34)} strokeWidth={0.9} strokeDasharray="3 4" />
                    <path d={geom.mandalaSquareA} fill="none" pathLength={100} stroke={hexToRgba(silverEtched, 0.32)} strokeWidth={1} className={isClosing ? 'arcane-stroke-close' : 'arcane-stroke-open'} />
                    <path d={geom.mandalaSquareB} fill="none" pathLength={100} stroke={hexToRgba(activeBright, 0.42)} strokeWidth={0.95} className={isClosing ? 'arcane-stroke-close' : 'arcane-stroke-open'} />
                    {geom.mandalaPetalPaths.map((p, idx) => (
                      <path key={idx} d={p} fill="none" pathLength={100} stroke={hexToRgba(ringTint, 0.28)} strokeWidth={0.85} className={isClosing ? 'arcane-stroke-close' : 'arcane-stroke-open'} />
                    ))}
                    {geom.mandalaDiamondPts.map((pt, idx) => (
                      <circle key={`p-${idx}`} cx={pt.x} cy={pt.y} r={1.7} fill={activeBright} opacity={0.78} />
                    ))}
                    {geom.innerConnectorLines.map((ln, idx) => (
                      <line key={idx} x1={ln.x1} y1={ln.y1} x2={ln.x2} y2={ln.y2} stroke={hexToRgba(silverEtched, 0.18)} strokeWidth={0.75} />
                    ))}
                  </>
                )}
              </g>

              {/* Counter-rotating Astrolabe Brackets & Cardinal Spear Finials (Arcana, Soulslike, Futuristic) */}
              <g
                ref={innerAstrolabeGroupRef}
                style={{ transformOrigin: `${svgCenter}px ${svgCenter}px` }}
                className="pointer-events-none"
              >
                {(wheelStyle === 'arcana' || wheelStyle === 'soulslike' || wheelStyle === 'futuristic') &&
                  geom.astrolabeArcs.map((arcD, idx) => (
                    <path
                      key={idx}
                      d={arcD}
                      fill="none"
                      pathLength={100}
                      stroke={hexToRgba(activeBright, wheelStyle === 'futuristic' ? 0.65 : 0.54)}
                      strokeWidth={wheelStyle === 'futuristic' ? 1.35 : 1.15}
                      strokeLinecap={wheelStyle === 'futuristic' ? 'square' : 'round'}
                      className={isClosing ? 'arcane-stroke-close' : 'arcane-stroke-open'}
                    />
                  ))}
                {(wheelStyle === 'arcana' || wheelStyle === 'soulslike') &&
                  geom.astrolabeFinials.map((fin, idx) => (
                    <g key={idx} transform={`translate(${fin.x}, ${fin.y}) rotate(${fin.angle})`}>
                      <path d={fin.path} fill={hexToRgba(discCenterBg, 0.95)} stroke={activeBright} strokeWidth={1.05} />
                    </g>
                  ))}
              </g>
            </g>

            {/* =================================================================
                LAYER 2: MIDDLE RING (Style-Specific Rotating Structural Band)
            ================================================================== */}
            <g
              className={isClosing ? 'arcane-ring-close' : 'arcane-ring-open-1'}
              style={{ transformOrigin: `${svgCenter}px ${svgCenter}px` }}
            >
              <g
                ref={middleRingGroupRef}
                style={{ transformOrigin: `${svgCenter}px ${svgCenter}px` }}
                className="pointer-events-none"
              >
                {wheelStyle === 'minimalistic' && (
                  <circle cx={svgCenter} cy={svgCenter} r={geom.middleOuterR} fill="none" stroke={hexToRgba(silverEtched, 0.34)} strokeWidth={0.95} />
                )}

                {wheelStyle === 'soulslike' && (
                  <>
                    <path d={geom.gothicMiddleTracery} fill="none" stroke={hexToRgba(silverEtched, 0.42)} strokeWidth={1.05} />
                    <circle cx={svgCenter} cy={svgCenter} r={geom.middleOuterR} fill="none" stroke={hexToRgba(silverEtched, 0.38)} strokeWidth={1.0} />
                    <circle cx={svgCenter} cy={svgCenter} r={geom.middleInnerR} fill="none" stroke={hexToRgba(ringTint, 0.36)} strokeWidth={0.95} />
                    {geom.gothicCardinalCrests.map((cr, idx) => (
                      <g key={idx} transform={`translate(${cr.x}, ${cr.y}) rotate(${cr.angle})`}>
                        <path
                          d="M 0 -5 L 3.4 0 L 0 5 L -3.4 0 Z"
                          fill={hexToRgba(discCenterBg, 0.95)}
                          stroke={hexToRgba(activeBright, 0.72)}
                          strokeWidth={0.95}
                        />
                      </g>
                    ))}
                  </>
                )}

                {wheelStyle === 'steampunk' && (
                  <>
                    <path d={geom.gearMiddlePath} fill="none" stroke={hexToRgba(activeBright, 0.56)} strokeWidth={1.15} strokeLinejoin="round" />
                    <circle cx={svgCenter} cy={svgCenter} r={geom.middleInnerR} fill="none" stroke={hexToRgba(silverEtched, 0.44)} strokeWidth={1.0} />
                    <circle cx={svgCenter} cy={svgCenter} r={(geom.middleOuterR + geom.middleInnerR) / 2} fill="none" stroke={hexToRgba(ringTint, 0.28)} strokeWidth={0.8} strokeDasharray="3 4" />
                    {geom.satellites.map((sat, idx) => (
                      <g key={idx} transform={`translate(${sat.x}, ${sat.y})`}>
                        <path
                          d={gearCirclePathD(0, 0, sat.r + 1.5, sat.r - 1.2, 10)}
                          fill={hexToRgba(discCenterBg, 0.96)}
                          stroke={hexToRgba(silverEtched, 0.7)}
                          strokeWidth={1.0}
                          strokeLinejoin="round"
                        />
                        <circle cx={0} cy={0} r={sat.r * 0.42} fill="none" stroke={hexToRgba(activeBright, 0.65)} strokeWidth={0.85} />
                        <circle cx={0} cy={0} r={1.8} fill={activeHighlight} />
                      </g>
                    ))}
                  </>
                )}

                {wheelStyle === 'futuristic' && (
                  <>
                    {geom.futuristicMiddleArcs.map((arcD, idx) => (
                      <path
                        key={idx}
                        d={arcD}
                        fill="none"
                        pathLength={100}
                        stroke={hexToRgba(activeBright, 0.55)}
                        strokeWidth={1.2}
                        className={isClosing ? 'arcane-stroke-close' : 'arcane-stroke-open-delay-1'}
                      />
                    ))}
                    <circle cx={svgCenter} cy={svgCenter} r={geom.middleInnerR} fill="none" stroke={hexToRgba(silverEtched, 0.34)} strokeWidth={0.85} strokeDasharray="6 4 2 4" />
                    {geom.satellites.map((sat, idx) => (
                      <g key={idx} transform={`translate(${sat.x}, ${sat.y})`}>
                        <polygon
                          points={`0,${-sat.r} ${sat.r * 0.86},${-sat.r * 0.5} ${sat.r * 0.86},${sat.r * 0.5} 0,${sat.r} ${-sat.r * 0.86},${sat.r * 0.5} ${-sat.r * 0.86},${-sat.r * 0.5}`}
                          fill={hexToRgba(discCenterBg, 0.94)}
                          stroke={hexToRgba(activeBright, 0.66)}
                          strokeWidth={0.95}
                        />
                        <circle cx={0} cy={0} r={1.8} fill={activeHighlight} />
                      </g>
                    ))}
                  </>
                )}

                {wheelStyle === 'arcana' && (
                  <>
                    <circle cx={svgCenter} cy={svgCenter} r={geom.middleOuterR} fill="none" pathLength={100} stroke={hexToRgba(silverEtched, 0.38)} strokeWidth={1} className={isClosing ? 'arcane-stroke-close' : 'arcane-stroke-open-delay-1'} />
                    <circle cx={svgCenter} cy={svgCenter} r={geom.middleInnerR} fill="none" pathLength={100} stroke={hexToRgba(ringTint, 0.34)} strokeWidth={0.9} className={isClosing ? 'arcane-stroke-close' : 'arcane-stroke-open-delay-1'} />
                    <circle cx={svgCenter} cy={svgCenter} r={(geom.middleOuterR + geom.middleInnerR) / 2} fill="none" stroke={hexToRgba(activeBright, 0.22)} strokeWidth={0.7} strokeDasharray="2 5" />
                    <g style={{ color: hexToRgba(ringTint, 0.62) }}>
                      {geom.middleRunes.map((rune, idx) => (
                        <g
                          key={idx}
                          ref={(el) => {
                            middleRuneRefs.current[idx] = el;
                          }}
                          transform={`translate(${rune.x}, ${rune.y}) rotate(${rune.angle}) scale(${rune.scale})`}
                        >
                          <use href={`#${rune.glyphId}`} />
                        </g>
                      ))}
                    </g>
                    {geom.satellites.map((sat, idx) => (
                      <g key={idx} transform={`translate(${sat.x}, ${sat.y})`}>
                        <circle cx={0} cy={0} r={sat.r} fill={hexToRgba(discCenterBg, 0.94)} stroke={hexToRgba(silverEtched, 0.6)} strokeWidth={1.05} />
                        <circle cx={0} cy={0} r={sat.r - 2.3} fill="none" stroke={hexToRgba(activeBright, 0.45)} strokeWidth={0.7} />
                        <g transform={`rotate(${sat.angle}) scale(${(sat.r * 0.055).toFixed(3)})`} style={{ color: hexToRgba(activeHighlight, 0.84) }}>
                          <use href={`#${sat.glyphId}`} />
                        </g>
                      </g>
                    ))}
                  </>
                )}
              </g>
            </g>

            {/* =================================================================
                LAYER 3: OUTER RING (Bezel, Ticks, Marks & Style Crown)
            ================================================================== */}
            <g
              className={isClosing ? 'arcane-ring-close' : 'arcane-ring-open-2'}
              style={{ transformOrigin: `${svgCenter}px ${svgCenter}px` }}
            >
              <g
                ref={outerRingGroupRef}
                style={{ transformOrigin: `${svgCenter}px ${svgCenter}px` }}
                className="pointer-events-none"
              >
                {wheelStyle === 'minimalistic' && (
                  <>
                    <circle cx={svgCenter} cy={svgCenter} r={geom.outerR} fill="none" pathLength={100} stroke={hexToRgba(silverEtched, 0.68)} strokeWidth={1.25} className={isClosing ? 'arcane-stroke-close' : 'arcane-stroke-open-delay-2'} />
                    <circle cx={svgCenter} cy={svgCenter} r={geom.outerInnerLineR} fill="none" stroke={hexToRgba(ringTint, 0.28)} strokeWidth={0.75} />
                    {geom.ticks.filter((t) => t.major).map((t, idx) => (
                      <line key={idx} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} stroke={hexToRgba(activeBright, 0.72)} strokeWidth={1.05} />
                    ))}
                  </>
                )}

                {wheelStyle === 'soulslike' && (
                  <>
                    <path d={geom.gothicThornOuterPath} fill="none" stroke={hexToRgba(silverEtched, 0.78)} strokeWidth={1.15} strokeLinejoin="miter" />
                    <circle cx={svgCenter} cy={svgCenter} r={geom.outerR} fill="none" pathLength={100} stroke={hexToRgba(silverEtched, 0.74)} strokeWidth={1.45} className={isClosing ? 'arcane-stroke-close' : 'arcane-stroke-open-delay-2'} />
                    <circle cx={svgCenter} cy={svgCenter} r={geom.outerInnerLineR} fill="none" pathLength={100} stroke={hexToRgba(ringTint, 0.56)} strokeWidth={1.0} className={isClosing ? 'arcane-stroke-close' : 'arcane-stroke-open-delay-2'} />
                    {geom.ticks.map((t, idx) => (
                      <line key={idx} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} stroke={t.major ? hexToRgba(activeBright, 0.88) : hexToRgba(ringTint, 0.42)} strokeWidth={t.major ? 1.3 : 0.75} />
                    ))}
                    {geom.romanMarks.map((mark, idx) => (
                      <text
                        key={idx}
                        x={0}
                        y={0}
                        transform={`translate(${mark.x}, ${mark.y}) rotate(${mark.angle})`}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill={hexToRgba(activeBright, 0.92)}
                        fontSize={Math.max(7.6, svgSize * 0.0205)}
                        fontFamily="var(--font-arcane), 'Cinzel', Georgia, serif"
                        fontWeight="700"
                        letterSpacing="0.08em"
                      >
                        {mark.label}
                      </text>
                    ))}
                  </>
                )}

                {wheelStyle === 'steampunk' && (
                  <>
                    <path d={geom.gearOuterPath} fill="none" stroke={hexToRgba(silverEtched, 0.82)} strokeWidth={1.25} strokeLinejoin="round" />
                    <circle cx={svgCenter} cy={svgCenter} r={geom.outerInnerLineR} fill="none" stroke={hexToRgba(ringTint, 0.62)} strokeWidth={1.05} />
                    <circle cx={svgCenter} cy={svgCenter} r={geom.outerRuneR - 6} fill="none" stroke={hexToRgba(activeBright, 0.45)} strokeWidth={0.9} />
                    {geom.ticks.map((t, idx) => (
                      <line key={idx} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} stroke={t.major ? hexToRgba(activeBright, 0.88) : hexToRgba(ringTint, 0.46)} strokeWidth={t.major ? 1.25 : 0.8} />
                    ))}
                    {geom.gearRivets.map((rv, idx) => (
                      <circle key={idx} cx={rv.x} cy={rv.y} r={2.2} fill="rgba(5, 4, 2, 0.95)" stroke={hexToRgba(activeHighlight, 0.88)} strokeWidth={0.95} />
                    ))}
                    {geom.romanMarks.map((mark, idx) => (
                      <text
                        key={idx}
                        x={0}
                        y={0}
                        transform={`translate(${mark.x}, ${mark.y}) rotate(${mark.angle})`}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill={hexToRgba(activeHighlight, 0.86)}
                        fontSize={Math.max(6.8, svgSize * 0.0175)}
                        fontFamily="var(--font-arcane), Georgia, serif"
                        fontWeight="600"
                      >
                        {mark.label}
                      </text>
                    ))}
                  </>
                )}

                {wheelStyle === 'futuristic' && (
                  <>
                    {geom.futuristicOuterArcs.map((arcD, idx) => (
                      <path
                        key={idx}
                        d={arcD}
                        fill="none"
                        pathLength={100}
                        stroke={idx < 4 ? hexToRgba(activeBright, 0.86) : hexToRgba(silverEtched, 0.56)}
                        strokeWidth={idx < 4 ? 1.65 : 1.05}
                        strokeLinecap="square"
                        className={isClosing ? 'arcane-stroke-close' : 'arcane-stroke-open-delay-2'}
                      />
                    ))}
                    {geom.ticks.map((t, idx) => (
                      <line key={idx} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} stroke={t.major ? hexToRgba(activeHighlight, 0.9) : hexToRgba(ringTint, 0.44)} strokeWidth={t.major ? 1.35 : 0.75} />
                    ))}
                    {geom.futuristicBracketMarks.map((mk, idx) => (
                      <text
                        key={idx}
                        x={0}
                        y={0}
                        transform={`translate(${mk.x}, ${mk.y}) rotate(${mk.angle})`}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill={hexToRgba(activeHighlight, 0.92)}
                        fontSize={Math.max(6.6, svgSize * 0.0175)}
                        fontFamily="var(--font-mono), monospace"
                        fontWeight="700"
                        letterSpacing="0.06em"
                      >
                        {mk.label}
                      </text>
                    ))}
                  </>
                )}

                {wheelStyle === 'arcana' && (
                  <>
                    <circle cx={svgCenter} cy={svgCenter} r={geom.outerR} fill="none" pathLength={100} stroke={hexToRgba(silverEtched, 0.72)} strokeWidth={1.3} className={isClosing ? 'arcane-stroke-close' : 'arcane-stroke-open-delay-2'} />
                    <circle cx={svgCenter} cy={svgCenter} r={geom.outerInnerLineR} fill="none" pathLength={100} stroke={hexToRgba(ringTint, 0.56)} strokeWidth={1.0} className={isClosing ? 'arcane-stroke-close' : 'arcane-stroke-open-delay-2'} />
                    <circle cx={svgCenter} cy={svgCenter} r={geom.outerRuneR - 11} fill="none" stroke={hexToRgba(activeBright, 0.42)} strokeWidth={0.85} />
                    {geom.ticks.map((t, idx) => (
                      <line key={idx} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} stroke={t.major ? hexToRgba(activeBright, 0.84) : hexToRgba(ringTint, 0.44)} strokeWidth={t.major ? 1.2 : 0.8} />
                    ))}
                    {geom.romanMarks.map((mark, idx) => (
                      <text
                        key={idx}
                        x={0}
                        y={0}
                        transform={`translate(${mark.x}, ${mark.y}) rotate(${mark.angle})`}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill={hexToRgba(activeBright, 0.9)}
                        fontSize={Math.max(7.2, svgSize * 0.0195)}
                        fontFamily="var(--font-arcane), 'Cinzel', Georgia, serif"
                        fontWeight="600"
                        letterSpacing="0.08em"
                      >
                        {mark.label}
                      </text>
                    ))}
                    <g style={{ color: hexToRgba(silverEtched, 0.82) }}>
                      {geom.outerRunes.map((rune, idx) => (
                        <React.Fragment key={idx}>
                          <g
                            ref={(el) => {
                              outerRuneRefs.current[idx] = el;
                            }}
                            transform={`translate(${rune.x}, ${rune.y}) rotate(${rune.angle}) scale(${rune.scale})`}
                          >
                            <use href={`#${rune.glyphId}`} />
                          </g>
                          {rune.dotX !== undefined && rune.dotY !== undefined && (
                            <circle cx={rune.dotX} cy={rune.dotY} r={1.1} fill={hexToRgba(activeBright, 0.72)} />
                          )}
                        </React.Fragment>
                      ))}
                    </g>
                  </>
                )}
              </g>
            </g>

            {/* Subtle pointer vector line updated directly via ref */}
            {settings.showDirectionLine && (
              <line
                ref={pointerLineRef}
                x1={svgCenter}
                y1={svgCenter}
                x2={svgCenter}
                y2={svgCenter}
                stroke={currentHoveredItem ? activeBright : hexToRgba(silverEtched, 0.38)}
                strokeWidth="1.25"
                strokeDasharray="2 3"
                className="opacity-70 pointer-events-none"
              />
            )}

            {/* =================================================================
                LAYER 4: ANCHORED DATA-DRIVEN SLOT SIGIL NODES
                Positioned cleanly at angle = 360 / count for fast drag-to-select
            ================================================================== */}
            <g
              className={isClosing ? 'arcane-ring-close' : 'arcane-ring-open-nodes'}
              style={{ transformOrigin: `${svgCenter}px ${svgCenter}px` }}
            >
              {isDualRing ? (
                <>
                  {activeItems
                    .map((item, idx) => ({ item, slotIdx: idx }))
                    .sort((a, b) =>
                      a.slotIdx === hoveredIndex ? 1 : b.slotIdx === hoveredIndex ? -1 : a.slotIdx - b.slotIdx
                    )
                    .map(({ item, slotIdx }) => {
                      const isOuter = slotIdx >= 8;
                      const stackInfo = getStackedChildInfo(item);
                      const hasStack = Boolean(
                        (item.type === 'folder' || item.type === 'sub_menu') &&
                          Array.isArray(item.children) &&
                          item.children.length > 0
                      );
                      return (
                        <ArcaneSigilNode
                          key={isOuter ? `outer-${item.id}` : `inner-${item.id}`}
                          item={item}
                          index={slotIdx}
                          totalSectors={8}
                          innerRadius={isOuter ? geom.middleOuterR : geom.hubR}
                          outerRadius={isOuter ? geom.outerR : geom.middleOuterR}
                          centerX={svgCenter}
                          centerY={svgCenter}
                          isHovered={hoveredIndex === slotIdx}
                          themeAccent={activeAccent}
                          themeSectorNormal={activeSectorNormal}
                          themeSectorHover={activeSectorHover}
                          themeSectorActive={activeSectorActive}
                          textColor={theme.textHex}
                          showDirectionHints={settings.showDirectionHints ?? true}
                          reducedMotion={isReducedMotion}
                          isDualRing={true}
                          ring={isOuter ? 1 : 0}
                          nodeOrbitRadius={isOuter ? geom.nodeOrbitDualOuterR : geom.nodeOrbitDualInnerR}
                          nodeRadius={nodeR}
                          hubRadius={geom.hubR}
                          arcaneAccent={activeAccent}
                          arcaneBright={activeBright}
                          glowIntensity={ARCANE_CIRCLE_CONFIG.glowIntensity}
                          glowGradientId="arcane-node-glow-grad"
                          wheelStyle={wheelStyle}
                          stackedChild={stackInfo?.child}
                          stackedIndex={stackInfo?.index}
                          stackedTotal={stackInfo?.total ?? (item.children?.length || 0)}
                          hasStackChildren={hasStack}
                          onSelect={handleSectorSelect}
                          onHover={handleSectorHover}
                        />
                      );
                    })}
                </>
              ) : (
                activeItems
                  .map((item, index) => ({ item, index }))
                  .sort((a, b) =>
                    a.index === hoveredIndex ? 1 : b.index === hoveredIndex ? -1 : a.index - b.index
                  )
                  .map(({ item, index }) => {
                    const stackInfo = getStackedChildInfo(item);
                    const hasStack = Boolean(
                      (item.type === 'folder' || item.type === 'sub_menu') &&
                        Array.isArray(item.children) &&
                        item.children.length > 0
                    );
                    return (
                      <ArcaneSigilNode
                        key={item.id}
                        item={item}
                        index={index}
                        totalSectors={activeItems.length}
                        innerRadius={geom.hubR}
                        outerRadius={geom.outerR}
                        centerX={svgCenter}
                        centerY={svgCenter}
                        isHovered={hoveredIndex === index}
                        themeAccent={activeAccent}
                        themeSectorNormal={activeSectorNormal}
                        themeSectorHover={activeSectorHover}
                        themeSectorActive={activeSectorActive}
                        textColor={theme.textHex}
                        showDirectionHints={settings.showDirectionHints ?? true}
                        reducedMotion={isReducedMotion}
                        isDualRing={false}
                        nodeOrbitRadius={geom.nodeOrbitSingleR}
                        nodeRadius={nodeR}
                        hubRadius={geom.hubR}
                        arcaneAccent={activeAccent}
                        arcaneBright={activeBright}
                        glowIntensity={ARCANE_CIRCLE_CONFIG.glowIntensity}
                        glowGradientId="arcane-node-glow-grad"
                        wheelStyle={wheelStyle}
                        stackedChild={stackInfo?.child}
                        stackedIndex={stackInfo?.index}
                        stackedTotal={stackInfo?.total ?? (item.children?.length || 0)}
                        hasStackChildren={hasStack}
                        onSelect={handleSectorSelect}
                        onHover={handleSectorHover}
                      />
                    );
                  })
              )}
            </g>
          </svg>
        </div>

        {/* Center Hub wrapped in a glowing ring with soft pulse */}
        <div
          className="absolute left-1/2 top-1/2 pointer-events-none"
          style={{
            width: `${hubDiameter + 28}px`,
            height: `${hubDiameter + 28}px`,
            transform: 'translate3d(-50%, -50%, 0)',
          }}
        >
          <div
            className={`w-full h-full rounded-full ${
              !isReducedMotion && !isClosing ? 'arcane-hub-pulse' : ''
            }`}
            style={{
              background: `radial-gradient(circle, ${hexToRgba(
                activeAccent,
                currentHoveredItem ? 0.56 : 0.36
              )} 0%, ${hexToRgba(activeAccent, 0.15)} 55%, ${hexToRgba(theme.bgHex, 0)} 75%)`,
            }}
          />
        </div>

        {/* Center Hub Button + Multi-Layered Animated Alchemical Inner Sigil */}
        <div
          className="absolute rounded-full flex flex-col items-center justify-center cursor-pointer transition-colors duration-150 ease-out border z-10 text-center overflow-visible"
          style={{
            width: `${hubDiameter}px`,
            height: `${hubDiameter}px`,
            left: '50%',
            top: '50%',
            transform: 'translate3d(-50%, -50%, 0)',
            backgroundColor: isSubMenu && isCenterHubHovered
              ? mixHex(theme.surfaceHex, activeAccent, 0.28)
              : activeHubBg,
            borderColor: currentHoveredItem || isCenterHubHovered
              ? activeHighlight
              : isSubMenu
              ? activeBright
              : wheelStyle === 'steampunk' || wheelStyle === 'futuristic'
              ? hexToRgba(activeBright, 0.22)
              : hexToRgba(activeBright, 0.48),
            boxShadow: `0 0 ${isSubMenu && isCenterHubHovered ? 28 : 22}px ${hexToRgba(
              activeAccent,
              currentHoveredItem || isCenterHubHovered ? 0.58 : 0.32
            )}`,
          }}
          onClick={handleBack}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (isSubMenu) {
              handleBack();
            } else {
              close(true);
              onOpenSettings?.();
            }
          }}
          title={
            isSubMenu
              ? `Back to ${menuStack[menuStack.length - 2]?.title || 'Main Radial'}`
              : 'Click hub to close · Click center sigil for Settings'
          }
        >
          {/* Animated Multi-Layered SVG Hub Sigil (accelerates & pulses on hover) */}
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <ArcaneInnerHubSigil
              size={hubDiameter - 2}
              menuState={innerHubState}
              wheelStyle={wheelStyle}
              accentColor={activeAccent}
              accentBright={activeBright}
              hoveredAngleDeg={hoveredAngleDeg}
              customLogoUrl={isSubMenu ? undefined : settings.customRadialLogoUrl}
              dimCoreForLabel={Boolean(currentHoveredItem || isSubMenu)}
              reducedMotion={isReducedMotion}
            />
          </div>

          {displayHoveredItem ? (
            <div className="relative z-10 flex flex-col items-center justify-center text-center px-1.5 select-none">
              <DynamicIcon
                name={displayHoveredItem.icon || (displayHoveredItem.type === 'folder' ? 'Folder' : 'Circle')}
                size={Math.max(13, Math.round(16 * hubScale))}
                className="mb-0.5 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]"
                color={mixHex(activeHighlight, '#ffffff', 0.4)}
              />
              <span
                className="font-bold text-white tracking-tight line-clamp-1"
                style={{
                  fontSize: `${Math.max(9, Math.min(14.5, 10.6 * hubScale)).toFixed(1)}px`,
                  maxWidth: `${Math.round(hubDiameter * 0.84)}px`,
                  textShadow:
                    '0 1px 2px rgba(0,0,0,0.98), 0 0 6px rgba(0,0,0,0.95), 0 0 12px rgba(0,0,0,0.88)',
                }}
              >
                {displayHoveredItem.label}
              </span>
              {hoveredStackedInfo && (
                <span
                  className="font-mono font-bold tabular-nums px-1.5 py-[0.5px] mt-0.5 rounded-full border"
                  style={{
                    fontSize: `${Math.max(7.2, Math.min(10.5, 8.2 * hubScale)).toFixed(1)}px`,
                    color: '#ffffff',
                    backgroundColor: 'rgba(4, 6, 12, 0.86)',
                    borderColor: hexToRgba(activeHighlight, 0.62),
                    textShadow: '0 1px 2px rgba(0,0,0,0.98)',
                  }}
                >
                  {`‹ ${hoveredStackedInfo.index + 1}/${hoveredStackedInfo.total} ›`}
                </span>
              )}
              <span
                className="font-mono font-semibold mt-0.5 flex items-center gap-0.5"
                style={{
                  fontSize: `${Math.max(7.2, Math.min(11, 8.3 * hubScale)).toFixed(1)}px`,
                  color: mixHex(activeHighlight, '#ffffff', 0.65),
                  textShadow:
                    '0 1px 2px rgba(0,0,0,0.98), 0 0 6px rgba(0,0,0,0.95)',
                }}
              >
                <MousePointerClick
                  style={{
                    width: `${Math.max(8, Math.round(9.5 * hubScale))}px`,
                    height: `${Math.max(8, Math.round(9.5 * hubScale))}px`,
                  }}
                  className="inline"
                />{' '}
                {hoveredStackedInfo
                  ? 'Click · Scroll ↕'
                  : pendingFolderIndex === hoveredIndex
                  ? 'Hold · Scroll ↕'
                  : hoveredHasStack
                  ? 'Click · Scroll ↕'
                  : 'Click to open'}
              </span>
            </div>
          ) : isSubMenu ? (
            <div className="relative z-10 flex flex-col items-center justify-center text-white px-1 select-none">
              <div
                className="rounded-full flex items-center justify-center mb-0.5 border transition-transform duration-150"
                style={{
                  width: `${Math.max(18, Math.round(24 * hubScale))}px`,
                  height: `${Math.max(18, Math.round(24 * hubScale))}px`,
                  backgroundColor: hexToRgba(activeAccent, isCenterHubHovered ? 0.45 : 0.28),
                  borderColor: isCenterHubHovered
                    ? '#ffffff'
                    : mixHex(activeHighlight, '#ffffff', 0.42),
                  transform: isCenterHubHovered ? 'scale(1.08)' : 'scale(1)',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.75)',
                }}
              >
                <ArrowLeft
                  style={{
                    width: `${Math.max(10, Math.round(14 * hubScale))}px`,
                    height: `${Math.max(10, Math.round(14 * hubScale))}px`,
                    color: '#ffffff',
                  }}
                />
              </div>
              <span
                className="font-bold text-white tracking-tight line-clamp-1"
                style={{
                  fontSize: `${Math.max(9.2, Math.min(14, 11 * hubScale)).toFixed(1)}px`,
                  maxWidth: `${Math.round(hubDiameter * 0.84)}px`,
                  textShadow:
                    '0 1px 2px rgba(0,0,0,0.98), 0 0 6px rgba(0,0,0,0.95), 0 0 12px rgba(0,0,0,0.9)',
                }}
              >
                {currentLevel.title}
              </span>
              <span
                className="font-mono font-bold uppercase tracking-wider mt-0.5 px-1.5 py-[1px] rounded-full border"
                style={{
                  fontSize: `${Math.max(7.6, Math.min(11, 8.6 * hubScale)).toFixed(1)}px`,
                  color: '#ffffff',
                  backgroundColor: 'rgba(4, 6, 12, 0.82)',
                  borderColor: hexToRgba(activeHighlight, 0.5),
                  textShadow: '0 1px 2px rgba(0,0,0,0.98)',
                }}
              >
                Back
              </span>
            </div>
          ) : (
            <div className="relative z-10 w-full h-full flex flex-col items-center justify-center select-none">
              <span
                className="absolute font-bold tracking-wider uppercase text-white truncate pointer-events-none px-2 py-[1.5px] rounded-full border"
                style={{
                  top: `${Math.max(3, Math.round(hubDiameter * 0.045))}px`,
                  fontSize: `${Math.max(7.8, Math.min(12, 9 * hubScale)).toFixed(1)}px`,
                  maxWidth: `${Math.round(hubDiameter * 0.84)}px`,
                  backgroundColor: 'rgba(4, 6, 12, 0.82)',
                  borderColor: hexToRgba(activeBright, 0.38),
                  textShadow:
                    '0 1px 2px rgba(0,0,0,0.98), 0 0 6px rgba(0,0,0,0.95)',
                }}
              >
                {settings.customRadialName || 'Radial Access'}
              </span>

              {/* Interactive transparent hit-target over the rotating Alchemical Core Sigil */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  close(true);
                  onOpenSettings?.();
                }}
                className="rounded-full bg-transparent transition-all duration-150 hover:scale-105 cursor-pointer z-20"
                style={{
                  width: `${Math.max(24, Math.round(hubDiameter * 0.36))}px`,
                  height: `${Math.max(24, Math.round(hubDiameter * 0.36))}px`,
                  outlineColor: hexToRgba(activeHighlight, 0.55),
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = hexToRgba(activeAccent, 0.22);
                  e.currentTarget.style.boxShadow = `0 0 0 1px ${hexToRgba(activeHighlight, 0.55)}`;
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = 'transparent';
                  e.currentTarget.style.boxShadow = 'none';
                }}
                title="Open User Settings"
                aria-label="Open User Settings"
              />

              <span
                className="absolute font-mono font-bold tabular-nums pointer-events-none px-2 py-[1px] rounded-full border"
                style={{
                  bottom: `${Math.max(3, Math.round(hubDiameter * 0.045))}px`,
                  fontSize: `${Math.max(7.4, Math.min(11, 8.4 * hubScale)).toFixed(1)}px`,
                  color: mixHex(activeHighlight, '#ffffff', 0.65),
                  backgroundColor: 'rgba(4, 6, 12, 0.82)',
                  borderColor: hexToRgba(activeBright, 0.38),
                  textShadow:
                    '0 1px 2px rgba(0,0,0,0.98), 0 0 6px rgba(0,0,0,0.95)',
                }}
              >
                {activeItems.length} slots
              </span>
            </div>
          )}
        </div>

        {/* Bottom guidance label */}
        <div
          className="absolute -bottom-9 left-1/2 -translate-x-1/2 whitespace-nowrap px-3.5 py-1 bg-[#07070c]/90 border rounded-full text-[11px] text-zinc-300 flex items-center gap-2 pointer-events-none select-none"
          style={{ borderColor: hexToRgba(activeAccent, 0.42) }}
        >
          <span className="font-medium text-zinc-200">Hold &amp; Flick, Scroll ↕ Stack, or Click</span>
          <span className="text-zinc-500 font-mono text-[10px]">[Esc]</span>
        </div>
      </div>

      {/* Secondary Description Tooltip (Appears when hovering a slot for > 500ms) */}
      {secondaryTooltip && !isClosing && (
        <div
          className="fixed z-50 pointer-events-none radial-tooltip-enter"
          style={{
            left: `${secondaryTooltip.x}px`,
            top: `${secondaryTooltip.y}px`,
            transform: 'translate3d(-50%, -50%, 0)',
          }}
        >
          <div
            className="bg-[#08070e]/92 border shadow-2xl backdrop-blur-xl rounded-xl p-3.5 max-w-[260px] text-left text-zinc-100 flex flex-col gap-2"
            style={{ borderColor: hexToRgba(activeAccent, 0.5) }}
          >
            <div className="flex items-start gap-2.5">
              <div
                className="w-7 h-7 rounded-lg flex items-center justify-center text-white shrink-0 border"
                style={{
                  backgroundColor: hexToRgba(activeAccent, 0.32),
                  borderColor: hexToRgba(activeBright, 0.45),
                }}
              >
                <DynamicIcon
                  name={
                    secondaryTooltip.item.icon ||
                    (secondaryTooltip.item.type === 'folder' ? 'Folder' : 'FileText')
                  }
                  size={15}
                />
              </div>

              <div className="min-w-0 flex-1">
                <h4 className="font-semibold text-xs text-white break-words leading-tight">
                  {secondaryTooltip.item.label}
                </h4>
                <span className="text-[10px] text-zinc-400 font-mono mt-0.5 block">
                  {secondaryTooltip.stackInfo
                    ? secondaryTooltip.stackInfo
                    : secondaryTooltip.item.type === 'folder'
                    ? `Folder · ${secondaryTooltip.item.children?.length || 0} suboptions`
                    : secondaryTooltip.item.type === 'file'
                    ? 'Custom Document'
                    : secondaryTooltip.item.type === 'tool'
                    ? 'Instant Tool'
                    : secondaryTooltip.item.type === 'add_slot'
                    ? 'Add Sigil Slot'
                    : 'System Command'}
                </span>
              </div>
            </div>

            {secondaryTooltip.item.description && (
              <p className="text-[11px] text-zinc-300 leading-snug border-t border-white/15 pt-2">
                {secondaryTooltip.item.description}
              </p>
            )}

            <div className="flex items-center justify-between pt-1 border-t border-white/10 text-[10px] text-zinc-400 font-mono">
              <span className="flex items-center gap-1 text-zinc-200">
                <MousePointerClick className="w-3 h-3" style={{ color: activeBright }} />
                <span>Click to open</span>
              </span>
              {secondaryTooltip.item.shortcutKey && (
                <span className="bg-white/[0.08] px-1.5 py-0.5 rounded border border-white/20 text-zinc-200">
                  [{secondaryTooltip.item.shortcutKey}]
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Bottom Floating Breadcrumb Bar */}
      <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 pointer-events-none">
        <div
          className="flex items-center gap-3.5 px-4 py-2.5 rounded-xl bg-[#07070c]/90 border shadow-2xl backdrop-blur-xl text-xs text-zinc-200 radial-bar-enter"
          style={{ borderColor: hexToRgba(activeAccent, 0.42) }}
        >
          <div className="flex items-center gap-1.5 font-medium">
            {menuStack.map((level, idx) => (
              <React.Fragment key={idx}>
                {idx > 0 && <ChevronRight className="w-3 h-3 text-zinc-600" />}
                <span
                  className={
                    idx === menuStack.length - 1 ? 'text-white font-semibold' : 'text-zinc-400'
                  }
                >
                  {level.title}
                </span>
              </React.Fragment>
            ))}
          </div>

          <div className="w-px h-3.5 bg-white/15" />

          <div className="text-zinc-300 flex items-center gap-2">
            <MousePointerClick className="w-3.5 h-3.5 shrink-0" style={{ color: activeBright }} />
            {displayHoveredItem ? (
              <span>
                <strong className="text-white">{displayHoveredItem.label}</strong>
                {hoveredStackedInfo
                  ? ` — Stacked ${hoveredStackedInfo.index + 1}/${hoveredStackedInfo.total} · Scroll ↕ or Click to run`
                  : displayHoveredItem.type === 'folder'
                  ? ' — Scroll ↕ to cycle items or Click to open subfolder'
                  : displayHoveredItem.description
                  ? ` — ${displayHoveredItem.description}`
                  : ' — Click to select'}
              </span>
            ) : isSubMenu ? (
              <span className="text-zinc-200">
                Click a sigil to open, or click center hub to go back
              </span>
            ) : (
              <span className="text-zinc-400">
                Click or flick any sigil node to execute
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => close(true)}
            className="pointer-events-auto ml-1 p-1 text-zinc-400 hover:text-white rounded-md hover:bg-white/[0.08] transition-colors cursor-pointer"
            title="Close menu"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
