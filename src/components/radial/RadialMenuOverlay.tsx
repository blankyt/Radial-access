import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { RadialItem, RadialSettings } from '../../types/radial';
import { hitTest, polarToCartesian } from '../../utils/radialMath';
import { getCachedArcaneGeometry, ARCANE_GLYPH_PACK } from '../../utils/arcaneGeometry';
import { soundManager } from '../../utils/audio';
import { THEME_CONFIG, hexToRgba, mixHex } from '../../utils/themeConfig';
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
  glowIntensity: 0.82,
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
  const [menuStack, setMenuStack] = useState<MenuStackEntry[]>([
    { title: settings.customRadialName || 'Radial Access', icon: 'Compass', items },
  ]);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [pendingFolderIndex, setPendingFolderIndex] = useState<number | null>(null);
  const [secondaryTooltip, setSecondaryTooltip] = useState<SecondaryTooltipData | null>(null);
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

  const rafIdRef = useRef<number | null>(null);
  const ringAnglesRef = useRef({ outer: 0, middle: 0, inner: 0, astrolabe: 0 });
  const hoveredIndexRef = useRef<number | null>(null);
  const prevHoveredIndexRef = useRef<number | null>(null);

  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const subfolderHoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lifecycleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clickGuardTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const submenuCooldownUntilRef = useRef<number>(0);
  const ignoreNextClickRef = useRef<boolean>(false);

  const isReducedMotion = Boolean(settings.reducedMotion) || osReducedMotion;
  const isMounted = lifecyclePhase !== 'closed';

  // Keep refs synced
  hoveredIndexRef.current = hoveredIndex;
  lifecyclePhaseRef.current = lifecyclePhase;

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
      },
    ]);
  }, [items, settings.customRadialName, settings.customRadialLogoIcon]);

  const currentLevel = menuStack[menuStack.length - 1] || { title: 'Menu', items };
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
  const theme = THEME_CONFIG[settings.theme] || THEME_CONFIG.obsidian;
  const activeAccent =
    settings.theme === 'obsidian'
      ? ARCANE_CIRCLE_CONFIG.accentColor
      : settings.theme === 'monolith'
      ? '#d4d4d8'
      : theme.accent || ARCANE_CIRCLE_CONFIG.accentColor;
  const activeBright =
    settings.theme === 'obsidian'
      ? ARCANE_CIRCLE_CONFIG.accentBright
      : settings.theme === 'monolith'
      ? '#ffffff'
      : mixHex(activeAccent, '#ffffff', 0.34);
  const activeHighlight = mixHex(activeBright, '#ffffff', 0.58);
  const silverEtched = mixHex('#e2e8f0', activeBright, 0.24);
  const ringTint = mixHex('#e2e8f0', activeBright, 0.62);
  const discCenterBg = mixHex('#08080c', activeAccent, 0.14);

  // Responsive & single-size scaling
  const isDualRing =
    settings.layoutMode === 'dual' ||
    (settings.layoutMode === 'auto' && activeItems.length >= 13) ||
    activeItems.length > 12;

  const viewportMin =
    typeof window !== 'undefined' ? Math.min(window.innerWidth, window.innerHeight) : 900;
  const baseCircleSize =
    sizeOverride ??
    Math.round(
      Math.max(
        330,
        Math.min(
          isDualRing
            ? (settings.outerRadius || 142) * 3.32
            : (settings.outerRadius || 142) * 2.92,
          viewportMin - 36,
          isDualRing ? 520 : 460
        )
      )
    );

  // Pre-computed cached static geometry (zero re-computation on reopen)
  const geom = useMemo(() => getCachedArcaneGeometry(baseCircleSize), [baseCircleSize]);
  const svgSize = geom.size;
  const svgCenter = geom.center;

  // Clamp center position so the full magic circle never clips offscreen
  const margin = Math.min(svgSize / 2 + 12, Math.max(40, viewportMin / 2 - 8));
  const clampedX =
    typeof window !== 'undefined'
      ? Math.min(Math.max(position.x, margin), Math.max(margin, window.innerWidth - margin))
      : position.x;
  const clampedY =
    typeof window !== 'undefined'
      ? Math.min(Math.max(position.y, margin), Math.max(margin, window.innerHeight - margin))
      : position.y;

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
    outerRuneRefs.current.forEach((el) => el?.removeAttribute('opacity'));
    middleRuneRefs.current.forEach((el) => el?.removeAttribute('opacity'));

    prevHoveredIndexRef.current = null;
    hoveredIndexRef.current = null;
  }, []);

  // Explicit open() lifecycle method
  const open = useCallback(() => {
    dispose();
    isClosingRef.current = false;
    setHoveredIndex(null);
    setPendingFolderIndex(null);
    setSecondaryTooltip(null);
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
  }, [dispose, isReducedMotion]);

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

      setSecondaryTooltip(null);
      setPendingFolderIndex(null);
      setHoveredIndex(null);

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

  // Reset hover/pointer vector when submenu stack changes while open
  useEffect(() => {
    if (!isMounted || lifecyclePhase === 'closing') return;
    setHoveredIndex(null);
    setPendingFolderIndex(null);
    setSecondaryTooltip(null);
    setRippleKey((k) => k + 1);
    if (pointerLineRef.current) {
      pointerLineRef.current.setAttribute('x2', String(svgCenter));
      pointerLineRef.current.setAttribute('y2', String(svgCenter));
    }
  }, [menuStack.length, svgCenter, isMounted, lifecyclePhase]);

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
      return;
    }

    // Apply will-change ONLY while open and actively animating
    if (wheelWrapperRef.current) wheelWrapperRef.current.style.willChange = 'transform, opacity';
    if (outerRingGroupRef.current) outerRingGroupRef.current.style.willChange = 'transform';
    if (middleRingGroupRef.current) middleRingGroupRef.current.style.willChange = 'transform';
    if (innerGeomGroupRef.current) innerGeomGroupRef.current.style.willChange = 'transform';
    if (innerAstrolabeGroupRef.current) innerAstrolabeGroupRef.current.style.willChange = 'transform';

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
    };
  }, [isMounted, lifecyclePhase, isReducedMotion, isDualRing, activeItems.length, geom]);

  // Audio tick on sector hover change
  useEffect(() => {
    if (hoveredIndex !== null && hoveredIndex !== prevHoveredIndexRef.current) {
      soundManager.playHoverTick(hoveredIndex);
    }
    prevHoveredIndexRef.current = hoveredIndex;
  }, [hoveredIndex]);

  // 500ms Hover Timer for Secondary Tooltip with full item description
  useEffect(() => {
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    setSecondaryTooltip(null);

    if (!isMounted || lifecyclePhase === 'closing') return;

    if (hoveredIndex !== null && activeItems[hoveredIndex]) {
      const targetItem = activeItems[hoveredIndex];
      const targetIdx = hoveredIndex;

      hoverTimerRef.current = setTimeout(() => {
        let centerAngle = 0;
        let tooltipRadius = geom.outerR + 28;

        if (isDualRing) {
          const ring = targetIdx >= 8 ? 1 : 0;
          const s = targetIdx % 8;
          centerAngle = s * 45;
          tooltipRadius = ring === 0 ? geom.nodeOrbitDualInnerR + 48 : geom.outerR + 30;
        } else {
          const sectorSpan = 360 / Math.max(1, activeItems.length);
          centerAngle = targetIdx * sectorSpan;
          tooltipRadius = geom.outerR + 28;
        }

        const rawPoint = polarToCartesian(clampedX, clampedY, tooltipRadius, centerAngle);
        const tooltipX = Math.min(Math.max(rawPoint.x, 140), window.innerWidth - 140);
        const tooltipY = Math.min(Math.max(rawPoint.y, 60), window.innerHeight - 60);

        setSecondaryTooltip({
          item: targetItem,
          x: tooltipX,
          y: tooltipY,
          angle: centerAngle,
        });
      }, 500);
    }

    return () => {
      if (hoverTimerRef.current) {
        clearTimeout(hoverTimerRef.current);
        hoverTimerRef.current = null;
      }
    };
  }, [hoveredIndex, activeItems, clampedX, clampedY, isDualRing, isMounted, lifecyclePhase, geom]);

  // Handle item activation
  const handleItemClick = useCallback(
    (item: RadialItem, fromSectorClick: boolean = false) => {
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

      if (item.type === 'add_slot') {
        soundManager.playActionChime(true);
        if (onAddSlotRequest) {
          close(true);
          onAddSlotRequest();
        }
        return;
      }

      if ((item.type === 'folder' || item.type === 'sub_menu') && item.children && item.children.length > 0) {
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
          },
        ]);
        setHoveredIndex(null);
      } else if (item.type === 'folder' && (!item.children || item.children.length === 0)) {
        submenuCooldownUntilRef.current = Date.now() + 260;
        ignoreNextClickRef.current = true;
        soundManager.playActionChime(true);
        setMenuStack((prev) => [
          ...prev,
          {
            title: item.label,
            icon: item.icon || 'Folder',
            color: item.color,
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
    [onSelectItem, close, onAddSlotRequest]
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
      setMenuStack((prev) => prev.slice(0, prev.length - 1));
      setHoveredIndex(null);
    } else {
      soundManager.playCloseSound();
      close(true);
    }
  }, [isSubMenu, close]);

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
      const targetItem = activeItems[hoveredIndex];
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
    settings.hoverToOpenSubfolder,
    settings.subfolderHoverDelayMs,
    handleItemClick,
  ]);

  // Track pointer ONLY on the mounted overlay (zero listeners attached when closed)
  const handleMouseMove = useCallback(
    (e: React.MouseEvent) => {
      if (lifecyclePhaseRef.current === 'closing') return;
      const dx = e.clientX - clampedX;
      const dy = e.clientY - clampedY;

      if (pointerLineRef.current) {
        const dist = Math.hypot(dx, dy);
        const maxLen = geom.nodeOrbitSingleR * 0.92;
        const scale = dist > maxLen && dist > 0 ? maxLen / dist : 0.72;
        pointerLineRef.current.setAttribute('x2', String(svgCenter + dx * scale));
        pointerLineRef.current.setAttribute('y2', String(svgCenter + dy * scale));
      }

      const deadzoneR = Math.min(geom.hubR, settings.centerDeadzone || geom.hubR);
      const newHover = hitTest(
        dx,
        dy,
        activeItems.length,
        hoveredIndex,
        isDualRing ? 'dual' : 'single',
        settings.holdToFlickMode ?? true,
        deadzoneR
      );
      if (newHover !== hoveredIndex) {
        setHoveredIndex(newHover);
      }
    },
    [
      clampedX,
      clampedY,
      geom.nodeOrbitSingleR,
      geom.hubR,
      svgCenter,
      activeItems.length,
      hoveredIndex,
      isDualRing,
      settings.holdToFlickMode,
      settings.centerDeadzone,
    ]
  );

  const handleSectorSelect = useCallback(
    (item: RadialItem) => {
      handleItemClick(item, true);
    },
    [handleItemClick]
  );

  const handleSectorHover = useCallback((idx: number) => {
    if (lifecyclePhaseRef.current === 'closing') return;
    setHoveredIndex((prev) => (prev === idx ? prev : idx));
  }, []);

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
  const isClosing = lifecyclePhase === 'closing';
  const nodeR = isDualRing
    ? 17
    : activeItems.length > 10
    ? Math.max(17, Math.round(svgSize * 0.046))
    : Math.max(20, Math.round(svgSize * 0.054));
  const hubDiameter = Math.round(geom.hubR * 2);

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
      {/* Near-black atmospheric backdrop */}
      <div
        className={`absolute inset-0 bg-[#040407]/68 ${
          isClosing ? 'arcane-backdrop-close' : 'arcane-backdrop-open'
        }`}
        onClick={() => close(true)}
      />

      {/* Floating Arcane Circle centered at cursor */}
      <div
        ref={wheelWrapperRef}
        className={`absolute pointer-events-auto ${
          isClosing ? 'arcane-wheel-close' : 'arcane-wheel-open'
        }`}
        style={{
          left: `${clampedX}px`,
          top: `${clampedY}px`,
          transform: 'translate3d(-50%, -50%, 0)',
          width: `${svgSize}px`,
          height: `${svgSize}px`,
        }}
      >
        {/* Static pre-rendered outer theme-colored ambient bloom layer (radial-gradient, zero per-frame blur filter) */}
        <div
          className="absolute left-1/2 top-1/2 rounded-full pointer-events-none"
          style={{
            width: `${svgSize * 1.14}px`,
            height: `${svgSize * 1.14}px`,
            transform: 'translate3d(-50%, -50%, 0)',
            background: `radial-gradient(circle, ${hexToRgba(
              activeAccent,
              0.28 * ARCANE_CIRCLE_CONFIG.glowIntensity
            )} 0%, ${hexToRgba(
              activeAccent,
              0.09 * ARCANE_CIRCLE_CONFIG.glowIntensity
            )} 52%, rgba(5, 5, 8, 0) 76%)`,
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
              borderColor: hexToRgba(activeBright, 0.58),
            }}
          />
        )}

        {/* Submenu GPU transition layer */}
        <div
          key={`level-${menuStack.length}`}
          className="w-full h-full radial-submenu-enter"
        >
          <svg
            width={svgSize}
            height={svgSize}
            viewBox={`0 0 ${svgSize} ${svgSize}`}
            className="overflow-visible"
          >
            <defs>
              {/* Pre-rendered soft ambient disc fill tinted cleanly by active theme */}
              <radialGradient id="arcane-circle-bg-grad" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor={hexToRgba(discCenterBg, 0.92)} />
                <stop offset="58%" stopColor="rgba(7, 7, 11, 0.88)" />
                <stop offset="90%" stopColor="rgba(5, 5, 8, 0.72)" />
                <stop offset="100%" stopColor="rgba(5, 5, 8, 0)" />
              </radialGradient>

              {/* Pre-rendered hover node glow gradient (zero expensive blur filters) */}
              <radialGradient id="arcane-node-glow-grad" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor={activeBright} stopOpacity="0.65" />
                <stop offset="45%" stopColor={activeAccent} stopOpacity="0.32" />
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
                LAYER 1: ANIMATED CENTER SACRED MANDALA + ASTROLABE + FLOWING COLLAR
                Replaces static center star with counter-rotating geometry layers
            ================================================================== */}
            <g
              className={isClosing ? 'arcane-ring-close' : 'arcane-ring-open-0'}
              style={{ transformOrigin: `${svgCenter}px ${svgCenter}px` }}
            >
              {/* Flowing energy collar ring directly framing the center hub */}
              <circle
                cx={svgCenter}
                cy={svgCenter}
                r={geom.hubCollarR}
                fill="none"
                stroke={activeBright}
                strokeOpacity={0.6}
                strokeWidth={1.15}
                strokeDasharray="10 6 3 5"
                className={!isReducedMotion && !isClosing ? 'arcane-collar-flow pointer-events-none' : 'pointer-events-none'}
              />

              {/* Clockwise Sacred Octagram & Vesica Lotus Petals */}
              <g
                ref={innerGeomGroupRef}
                style={{ transformOrigin: `${svgCenter}px ${svgCenter}px` }}
                className="pointer-events-none"
              >
                <circle
                  cx={svgCenter}
                  cy={svgCenter}
                  r={geom.innerGeomR}
                  fill="none"
                  pathLength={100}
                  stroke={hexToRgba(silverEtched, 0.32)}
                  strokeWidth={1}
                  className={isClosing ? 'arcane-stroke-close' : 'arcane-stroke-open'}
                />
                <circle
                  cx={svgCenter}
                  cy={svgCenter}
                  r={geom.innerCoreR}
                  fill="none"
                  stroke={hexToRgba(activeBright, 0.34)}
                  strokeWidth={0.9}
                  strokeDasharray="3 4"
                />
                {/* Interlocking rotated squares forming 8-pointed sacred octagram */}
                <path
                  d={geom.mandalaSquareA}
                  fill="none"
                  pathLength={100}
                  stroke={hexToRgba(silverEtched, 0.32)}
                  strokeWidth={1}
                  className={isClosing ? 'arcane-stroke-close' : 'arcane-stroke-open'}
                />
                <path
                  d={geom.mandalaSquareB}
                  fill="none"
                  pathLength={100}
                  stroke={hexToRgba(activeBright, 0.42)}
                  strokeWidth={0.95}
                  className={isClosing ? 'arcane-stroke-close' : 'arcane-stroke-open'}
                />
                {/* 8 Curved Vesica Lotus Petal Arcs */}
                {geom.mandalaPetalPaths.map((p, idx) => (
                  <path
                    key={idx}
                    d={p}
                    fill="none"
                    pathLength={100}
                    stroke={hexToRgba(ringTint, 0.28)}
                    strokeWidth={0.85}
                    className={isClosing ? 'arcane-stroke-close' : 'arcane-stroke-open'}
                  />
                ))}
                {/* Vertex anchor pips + thin radial chords */}
                {geom.mandalaDiamondPts.map((pt, idx) => (
                  <circle
                    key={`p-${idx}`}
                    cx={pt.x}
                    cy={pt.y}
                    r={1.7}
                    fill={activeBright}
                    opacity={0.78}
                  />
                ))}
                {geom.innerConnectorLines.map((ln, idx) => (
                  <line
                    key={idx}
                    x1={ln.x1}
                    y1={ln.y1}
                    x2={ln.x2}
                    y2={ln.y2}
                    stroke={hexToRgba(silverEtched, 0.18)}
                    strokeWidth={0.75}
                  />
                ))}
              </g>

              {/* Counter-rotating Astrolabe Brackets & Cardinal Spear Finials */}
              <g
                ref={innerAstrolabeGroupRef}
                style={{ transformOrigin: `${svgCenter}px ${svgCenter}px` }}
                className="pointer-events-none"
              >
                {geom.astrolabeArcs.map((arcD, idx) => (
                  <path
                    key={idx}
                    d={arcD}
                    fill="none"
                    pathLength={100}
                    stroke={hexToRgba(activeBright, 0.54)}
                    strokeWidth={1.15}
                    strokeLinecap="round"
                    className={isClosing ? 'arcane-stroke-close' : 'arcane-stroke-open'}
                  />
                ))}
                {geom.astrolabeFinials.map((fin, idx) => (
                  <g
                    key={idx}
                    transform={`translate(${fin.x}, ${fin.y}) rotate(${fin.angle})`}
                  >
                    <path
                      d={fin.path}
                      fill={hexToRgba(discCenterBg, 0.95)}
                      stroke={activeBright}
                      strokeWidth={1.05}
                    />
                  </g>
                ))}
              </g>
            </g>

            {/* =================================================================
                LAYER 2: MIDDLE RING (SVG Glyph Pack + 6 Satellite Sigil Circles)
                Rotates counter-clockwise at a distinct speed as a single GPU layer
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
                <circle
                  cx={svgCenter}
                  cy={svgCenter}
                  r={geom.middleOuterR}
                  fill="none"
                  pathLength={100}
                  stroke={hexToRgba(silverEtched, 0.38)}
                  strokeWidth={1}
                  className={isClosing ? 'arcane-stroke-close' : 'arcane-stroke-open-delay-1'}
                />
                <circle
                  cx={svgCenter}
                  cy={svgCenter}
                  r={geom.middleInnerR}
                  fill="none"
                  pathLength={100}
                  stroke={hexToRgba(ringTint, 0.34)}
                  strokeWidth={0.9}
                  className={isClosing ? 'arcane-stroke-close' : 'arcane-stroke-open-delay-1'}
                />
                <circle
                  cx={svgCenter}
                  cy={svgCenter}
                  r={(geom.middleOuterR + geom.middleInnerR) / 2}
                  fill="none"
                  stroke={hexToRgba(activeBright, 0.22)}
                  strokeWidth={0.7}
                  strokeDasharray="2 5"
                />

                {/* Middle Ring Alchemical / Runic Glyphs from <defs> pack */}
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

                {/* Small Satellite Sigil Circles around Middle Ring */}
                {geom.satellites.map((sat, idx) => (
                  <g key={idx} transform={`translate(${sat.x}, ${sat.y})`}>
                    <circle
                      cx={0}
                      cy={0}
                      r={sat.r}
                      fill={hexToRgba(discCenterBg, 0.94)}
                      stroke={hexToRgba(silverEtched, 0.6)}
                      strokeWidth={1.05}
                    />
                    <circle
                      cx={0}
                      cy={0}
                      r={sat.r - 2.3}
                      fill="none"
                      stroke={hexToRgba(activeBright, 0.45)}
                      strokeWidth={0.7}
                    />
                    <g
                      transform={`rotate(${sat.angle}) scale(${(sat.r * 0.055).toFixed(3)})`}
                      style={{ color: hexToRgba(activeHighlight, 0.84) }}
                    >
                      <use href={`#${sat.glyphId}`} />
                    </g>
                  </g>
                ))}
              </g>
            </g>

            {/* =================================================================
                LAYER 3: OUTER RING (Double Hairline, Ticks, Cinzel Roman Marks & Elder Futhark Pack)
                Rotates slowly clockwise as a single GPU layer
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
                {/* Thin Double Outer Lines */}
                <circle
                  cx={svgCenter}
                  cy={svgCenter}
                  r={geom.outerR}
                  fill="none"
                  pathLength={100}
                  stroke={hexToRgba(silverEtched, 0.58)}
                  strokeWidth={1.2}
                  className={isClosing ? 'arcane-stroke-close' : 'arcane-stroke-open-delay-2'}
                />
                <circle
                  cx={svgCenter}
                  cy={svgCenter}
                  r={geom.outerInnerLineR}
                  fill="none"
                  pathLength={100}
                  stroke={hexToRgba(ringTint, 0.42)}
                  strokeWidth={0.95}
                  className={isClosing ? 'arcane-stroke-close' : 'arcane-stroke-open-delay-2'}
                />
                <circle
                  cx={svgCenter}
                  cy={svgCenter}
                  r={geom.outerRuneR - 11}
                  fill="none"
                  stroke={hexToRgba(activeBright, 0.28)}
                  strokeWidth={0.8}
                />

                {/* Circumferential Degree Tick Marks */}
                {geom.ticks.map((t, idx) => (
                  <line
                    key={idx}
                    x1={t.x1}
                    y1={t.y1}
                    x2={t.x2}
                    y2={t.y2}
                    stroke={t.major ? hexToRgba(silverEtched, 0.66) : hexToRgba(ringTint, 0.32)}
                    strokeWidth={t.major ? 1.15 : 0.75}
                  />
                ))}

                {/* Cinzel Roman-Numeral-Style Marks around Outer Ring */}
                {geom.romanMarks.map((mark, idx) => (
                  <text
                    key={idx}
                    x={0}
                    y={0}
                    transform={`translate(${mark.x}, ${mark.y}) rotate(${mark.angle})`}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={hexToRgba(activeBright, 0.76)}
                    fontSize={Math.max(7.2, svgSize * 0.0195)}
                    fontFamily="var(--font-arcane), 'Cinzel', Georgia, serif"
                    fontWeight="600"
                    letterSpacing="0.08em"
                  >
                    {mark.label}
                  </text>
                ))}

                {/* Sharp Elder Futhark Runic Ring instanced from SVG Glyph Pack */}
                <g style={{ color: hexToRgba(silverEtched, 0.68) }}>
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
                        <circle
                          cx={rune.dotX}
                          cy={rune.dotY}
                          r={1.05}
                          fill={hexToRgba(activeBright, 0.56)}
                        />
                      )}
                    </React.Fragment>
                  ))}
                </g>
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
                  {activeItems.slice(0, 8).map((item, index) => (
                    <ArcaneSigilNode
                      key={`inner-${item.id}`}
                      item={item}
                      index={index}
                      totalSectors={8}
                      innerRadius={geom.hubR}
                      outerRadius={geom.middleOuterR}
                      centerX={svgCenter}
                      centerY={svgCenter}
                      isHovered={hoveredIndex === index}
                      themeAccent={activeAccent}
                      themeSectorNormal={theme.sectorNormal}
                      themeSectorHover={theme.sectorHover}
                      themeSectorActive={theme.sectorActive}
                      showDirectionHints={settings.showDirectionHints ?? true}
                      reducedMotion={isReducedMotion}
                      isDualRing={true}
                      ring={0}
                      nodeOrbitRadius={geom.nodeOrbitDualInnerR}
                      nodeRadius={nodeR}
                      hubRadius={geom.hubR}
                      arcaneAccent={activeAccent}
                      arcaneBright={activeBright}
                      glowIntensity={ARCANE_CIRCLE_CONFIG.glowIntensity}
                      glowGradientId="arcane-node-glow-grad"
                      onSelect={handleSectorSelect}
                      onHover={handleSectorHover}
                    />
                  ))}
                  {activeItems.slice(8).map((item, i) => {
                    const slotIdx = 8 + i;
                    return (
                      <ArcaneSigilNode
                        key={`outer-${item.id}`}
                        item={item}
                        index={slotIdx}
                        totalSectors={8}
                        innerRadius={geom.middleOuterR}
                        outerRadius={geom.outerR}
                        centerX={svgCenter}
                        centerY={svgCenter}
                        isHovered={hoveredIndex === slotIdx}
                        themeAccent={activeAccent}
                        themeSectorNormal={theme.sectorNormal}
                        themeSectorHover={theme.sectorHover}
                        themeSectorActive={theme.sectorActive}
                        showDirectionHints={settings.showDirectionHints ?? true}
                        reducedMotion={isReducedMotion}
                        isDualRing={true}
                        ring={1}
                        nodeOrbitRadius={geom.nodeOrbitDualOuterR}
                        nodeRadius={nodeR}
                        hubRadius={geom.hubR}
                        arcaneAccent={activeAccent}
                        arcaneBright={activeBright}
                        glowIntensity={ARCANE_CIRCLE_CONFIG.glowIntensity}
                        glowGradientId="arcane-node-glow-grad"
                        onSelect={handleSectorSelect}
                        onHover={handleSectorHover}
                      />
                    );
                  })}
                </>
              ) : (
                activeItems.map((item, index) => (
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
                    themeSectorNormal={theme.sectorNormal}
                    themeSectorHover={theme.sectorHover}
                    themeSectorActive={theme.sectorActive}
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
                    onSelect={handleSectorSelect}
                    onHover={handleSectorHover}
                  />
                ))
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
              )} 0%, ${hexToRgba(activeAccent, 0.15)} 55%, rgba(5, 5, 8, 0) 75%)`,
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
            backgroundColor: theme.hubBg || 'rgba(7, 6, 12, 0.94)',
            borderColor: currentHoveredItem
              ? activeBright
              : isSubMenu
              ? hexToRgba(activeBright, 0.7)
              : hexToRgba(activeBright, 0.48),
            boxShadow: `0 0 22px ${hexToRgba(
              activeAccent,
              currentHoveredItem ? 0.48 : 0.28
            )}`,
          }}
          onClick={handleBack}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            close(true);
            onOpenSettings?.();
          }}
          title={
            isSubMenu
              ? 'Click to go back to parent menu'
              : 'Click hub to close · Click center sigil for Settings'
          }
        >
          {/* Animated Multi-Layered SVG Alchemical Sigil (accelerates & pulses on hover) */}
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <ArcaneInnerHubSigil
              size={hubDiameter - 2}
              menuState={innerHubState}
              accentColor={activeAccent}
              accentBright={activeBright}
              hoveredAngleDeg={hoveredAngleDeg}
              customLogoUrl={settings.customRadialLogoUrl}
              dimCoreForLabel={Boolean(currentHoveredItem || isSubMenu)}
              reducedMotion={isReducedMotion}
            />
          </div>

          {currentHoveredItem ? (
            <div className="relative z-10 flex flex-col items-center justify-center text-center px-1.5 select-none">
              <DynamicIcon
                name={currentHoveredItem.icon || (currentHoveredItem.type === 'folder' ? 'Folder' : 'Circle')}
                className="w-4 h-4 mb-0.5"
                color={activeBright}
              />
              <span className="text-[10px] font-semibold text-white tracking-tight line-clamp-1 max-w-[78px] drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                {currentHoveredItem.label}
              </span>
              <span
                className="text-[8px] font-mono mt-0.5 flex items-center gap-0.5 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]"
                style={{ color: hexToRgba(activeHighlight, 0.88) }}
              >
                <MousePointerClick className="w-2.5 h-2.5 inline" />{' '}
                {pendingFolderIndex === hoveredIndex ? 'Hold to open...' : 'Click to open'}
              </span>
            </div>
          ) : isSubMenu ? (
            <div className="relative z-10 flex flex-col items-center justify-center text-zinc-200 hover:text-white px-1">
              <ArrowLeft className="w-4 h-4 mb-0.5" style={{ color: activeHighlight }} />
              <span className="text-[10px] font-semibold tracking-tight line-clamp-1 max-w-[76px] drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                {currentLevel.title}
              </span>
              <span className="text-[8px] text-zinc-300 font-mono drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
                {activeItems.length} slots · [Back]
              </span>
            </div>
          ) : (
            <div className="relative z-10 w-full h-full flex flex-col items-center justify-center select-none">
              <span className="absolute top-2 text-[7.5px] font-semibold tracking-wider uppercase text-zinc-200/90 max-w-[66px] truncate pointer-events-none drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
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
                className="w-10 h-10 rounded-full bg-transparent transition-all duration-150 hover:scale-105 cursor-pointer z-20"
                style={{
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
                className="absolute bottom-1.5 text-[7.5px] font-mono tabular-nums pointer-events-none drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]"
                style={{ color: hexToRgba(activeHighlight, 0.86) }}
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
          <span className="font-medium text-zinc-200">Hold &amp; Flick or Click Node</span>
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
                  {secondaryTooltip.item.type === 'folder'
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
            {currentHoveredItem ? (
              <span>
                <strong className="text-white">{currentHoveredItem.label}</strong>
                {currentHoveredItem.type === 'folder'
                  ? ' — Click to open folder suboptions'
                  : currentHoveredItem.description
                  ? ` — ${currentHoveredItem.description}`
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
