import React, { useEffect, useState, useRef, useCallback } from 'react';
import { RadialItem, RadialSettings } from '../../types/radial';
import {
  DEAD_ZONE,
  OUTER_MAX,
  hitTest,
  ringRadius,
  polarToCartesian,
} from '../../utils/radialMath';
import { soundManager } from '../../utils/audio';
import { THEME_CONFIG } from '../../utils/themeConfig';
import { RadialSector } from './RadialSector';
import { DynamicIcon } from '../common/DynamicIcon';
import { X, ArrowLeft, ChevronRight, MousePointerClick, Settings } from 'lucide-react';

interface RadialMenuOverlayProps {
  isOpen: boolean;
  position: { x: number; y: number };
  items: RadialItem[];
  settings: RadialSettings;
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

export const RadialMenuOverlay: React.FC<RadialMenuOverlayProps> = ({
  isOpen,
  position,
  items,
  settings,
  onClose,
  onSelectItem,
  onAddSlotRequest,
  onOpenSettings,
}) => {
  const [menuStack, setMenuStack] = useState<MenuStackEntry[]>([
    { title: settings.customRadialName || 'Radial Access', icon: 'Compass', items },
  ]);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [pendingFolderIndex, setPendingFolderIndex] = useState<number | null>(null);
  const [secondaryTooltip, setSecondaryTooltip] = useState<SecondaryTooltipData | null>(null);
  const [rippleKey, setRippleKey] = useState<number>(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const pointerLineRef = useRef<SVGLineElement>(null);
  const prevHoveredIndexRef = useRef<number | null>(null);
  const hoverTimerRef = useRef<NodeJS.Timeout | null>(null);
  const subfolderHoverTimerRef = useRef<NodeJS.Timeout | null>(null);
  const submenuCooldownUntilRef = useRef<number>(0);
  const ignoreNextClickRef = useRef<boolean>(false);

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

  // Add the "+ Add Slot" wedge if setting is active and we are at root, or if requested
  const activeItems = React.useMemo(() => {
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

  // Center radial wheel EXACTLY at cursor position
  const safeMargin = 40;
  const clampedX = Math.min(Math.max(position.x, safeMargin), window.innerWidth - safeMargin);
  const clampedY = Math.min(Math.max(position.y, safeMargin), window.innerHeight - safeMargin);

  // Dynamic layout decision:
  // 4 to 8: Single ring
  // 9 to 12: Single ring with scaled larger radius (>=48px targets)
  // 13 to 16: Two concentric rings (8 inner + up to 8 outer, fixed 45° angular slices)
  const isDualRing =
    settings.layoutMode === 'dual' ||
    (settings.layoutMode === 'auto' && activeItems.length >= 13) ||
    activeItems.length > 12;

  // Concentric radial thresholds (in px)
  const innerRingMinR = 46;
  const innerRingMaxR = 126; // boundary at INNER_MAX = 130
  const outerRingMinR = 132;
  const outerRingMaxR = OUTER_MAX; // 210 px

  // Single ring dimensions (preserve generous leaf thickness even at 9-12 slots)
  const baseOuter = settings.outerRadius || 142;
  const singleOuterRadius =
    activeItems.length > 8
      ? Math.max(baseOuter, ringRadius(activeItems.length, 54))
      : baseOuter;
  const singleInnerRadius = Math.min(settings.innerRadius || 48, singleOuterRadius - 68);

  const dynamicRadius = isDualRing ? outerRingMaxR : singleOuterRadius;
  const dynamicInnerRadius = isDualRing ? innerRingMinR : singleInnerRadius;
  const svgSize = (dynamicRadius + 28) * 2;
  const svgCenter = svgSize / 2;

  // Reset state on open / sub-menu change (ripple triggers ONLY after explicit click or confirmed dwell)
  useEffect(() => {
    if (isOpen) {
      setHoveredIndex(null);
      setPendingFolderIndex(null);
      setSecondaryTooltip(null);
      setRippleKey((k) => k + 1);
      if (pointerLineRef.current) {
        pointerLineRef.current.setAttribute('x2', String(svgCenter));
        pointerLineRef.current.setAttribute('y2', String(svgCenter));
      }
      if (hoverTimerRef.current) {
        clearTimeout(hoverTimerRef.current);
      }
      if (subfolderHoverTimerRef.current) {
        clearTimeout(subfolderHoverTimerRef.current);
        subfolderHoverTimerRef.current = null;
      }
    }
  }, [isOpen, clampedX, clampedY, menuStack.length, svgCenter]);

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

    if (hoveredIndex !== null && activeItems[hoveredIndex]) {
      const targetItem = activeItems[hoveredIndex];
      const targetIdx = hoveredIndex;

      // Start 500ms delay timer
      hoverTimerRef.current = setTimeout(() => {
        let centerAngle = 0;
        let tooltipRadius = dynamicRadius + 32;

        if (isDualRing) {
          const ring = targetIdx >= 8 ? 1 : 0;
          const s = targetIdx % 8;
          centerAngle = s * 45;
          tooltipRadius = ring === 0 ? innerRingMaxR + 18 : outerRingMaxR + 28;
        } else {
          const sectorSpan = 360 / activeItems.length;
          centerAngle = targetIdx * sectorSpan;
          tooltipRadius = dynamicRadius + 32;
        }

        // Position tooltip just outside outer arc of hovered slot
        const rawPoint = polarToCartesian(clampedX, clampedY, tooltipRadius, centerAngle);
        // Clamp to screen bounds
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
      }
    };
  }, [hoveredIndex, activeItems, clampedX, clampedY, dynamicRadius, isDualRing, innerRingMaxR, outerRingMaxR]);

  // Handle item activation (guarded against pointerup+click double-fire into subfolders)
  const handleItemClick = useCallback(
    (item: RadialItem, fromSectorClick: boolean = false) => {
      if (Date.now() < submenuCooldownUntilRef.current) {
        return;
      }
      if (fromSectorClick && ignoreNextClickRef.current) {
        ignoreNextClickRef.current = false;
        return;
      }

      // Clear tooltip on click
      setSecondaryTooltip(null);
      if (hoverTimerRef.current) {
        clearTimeout(hoverTimerRef.current);
      }
      if (subfolderHoverTimerRef.current) {
        clearTimeout(subfolderHoverTimerRef.current);
        subfolderHoverTimerRef.current = null;
      }
      setPendingFolderIndex(null);

      if (item.type === 'add_slot') {
        soundManager.playActionChime(true);
        if (onAddSlotRequest) {
          onClose();
          onAddSlotRequest();
        }
        return;
      }

      // If item is a folder or sub-menu with children, drill down to its suboptions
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
        // Empty folder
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
                color: item.color || '#38bdf8',
                type: 'add_slot',
                description: `Add custom file or tool to ${item.label}`,
              },
            ],
          },
        ]);
        setHoveredIndex(null);
      } else {
        // Leaf action (File, Tool, Command, Text Action)
        soundManager.playActionChime(true);
        onSelectItem(item);
        onClose();
      }
    },
    [onSelectItem, onClose, onAddSlotRequest]
  );

  const handleBack = useCallback(() => {
    setSecondaryTooltip(null);
    setPendingFolderIndex(null);
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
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
      onClose();
    }
  }, [isSubMenu, onClose]);

  // Debounced Hover-to-Open Subfolder: waits until dwell delay elapses before entering & triggering ripple
  useEffect(() => {
    if (subfolderHoverTimerRef.current) {
      clearTimeout(subfolderHoverTimerRef.current);
      subfolderHoverTimerRef.current = null;
    }
    setPendingFolderIndex(null);

    if (!isOpen || settings.hoverToOpenSubfolder === false) {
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
    isOpen,
    hoveredIndex,
    activeItems,
    settings.hoverToOpenSubfolder,
    settings.subfolderHoverDelayMs,
    handleItemClick,
  ]);

  // Track mouse coordinates via direct SVG line DOM mutation (zero React re-render per pixel)
  const handleMouseMove = useCallback(
    (e: React.MouseEvent) => {
      const dx = e.clientX - clampedX;
      const dy = e.clientY - clampedY;

      if (pointerLineRef.current) {
        const dist = Math.hypot(dx, dy);
        const maxLen = dynamicRadius * 0.92;
        const scale = dist > maxLen && dist > 0 ? maxLen / dist : 0.72;
        pointerLineRef.current.setAttribute('x2', String(svgCenter + dx * scale));
        pointerLineRef.current.setAttribute('y2', String(svgCenter + dy * scale));
      }

      // Hit-testing using radial distance thresholds with hysteresis
      const newHover = hitTest(
        dx,
        dy,
        activeItems.length,
        hoveredIndex,
        isDualRing ? 'dual' : 'single',
        settings.holdToFlickMode ?? true
      );
      if (newHover !== hoveredIndex) {
        setHoveredIndex(newHover);
      }
    },
    [clampedX, clampedY, dynamicRadius, svgCenter, activeItems.length, hoveredIndex, isDualRing, settings.holdToFlickMode]
  );

  const handleSectorSelect = useCallback(
    (item: RadialItem) => {
      handleItemClick(item, true);
    },
    [handleItemClick]
  );

  const handleSectorHover = useCallback((idx: number) => {
    setHoveredIndex((prev) => (prev === idx ? prev : idx));
  }, []);

  // Hold-to-flick marking menu: releasing mouse button outside deadzone fires hovered item once
  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement> | React.MouseEvent<HTMLDivElement>) => {
      if (Date.now() < submenuCooldownUntilRef.current) {
        return;
      }
      if (settings.holdToFlickMode && hoveredIndex !== null && activeItems[hoveredIndex]) {
        e.preventDefault();
        e.stopPropagation();
        ignoreNextClickRef.current = true;
        setTimeout(() => {
          ignoreNextClickRef.current = false;
        }, 60);
        const selected = activeItems[hoveredIndex];
        handleItemClick(selected, false);
      }
    },
    [settings.holdToFlickMode, hoveredIndex, activeItems, handleItemClick]
  );

  // Keyboard navigation & accessibility
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        soundManager.playCloseSound();
        onClose();
        return;
      }
      if (e.key === 'Backspace' && isSubMenu) {
        e.preventDefault();
        handleBack();
        return;
      }

      // Enter / Space executes current hovered item
      if (e.key === 'Enter' || (e.key === ' ' && hoveredIndex !== null)) {
        e.preventDefault();
        if (hoveredIndex !== null && activeItems[hoveredIndex]) {
          handleItemClick(activeItems[hoveredIndex]);
        }
        return;
      }

      // Tab key: in dual ring, toggles between Inner ring (s) and Outer ring (s + 8)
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

      // Arrow key navigation to select sector by compass direction
      const isCurrentOuter = hoveredIndex !== null && hoveredIndex >= 8;
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHoveredIndex(isDualRing && isCurrentOuter && 8 < activeItems.length ? 8 : 0); // North (0°)
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (isDualRing) {
          setHoveredIndex(isCurrentOuter && 10 < activeItems.length ? 10 : 2); // East (90°)
        } else {
          const eastIdx = Math.round(activeItems.length * 0.25) % activeItems.length;
          setHoveredIndex(eastIdx); // East
        }
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (isDualRing) {
          setHoveredIndex(isCurrentOuter && 12 < activeItems.length ? 12 : 4); // South (180°)
        } else {
          const southIdx = Math.round(activeItems.length * 0.5) % activeItems.length;
          setHoveredIndex(southIdx); // South
        }
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (isDualRing) {
          setHoveredIndex(isCurrentOuter && 14 < activeItems.length ? 14 : 6); // West (270°)
        } else {
          const westIdx = Math.round(activeItems.length * 0.75) % activeItems.length;
          setHoveredIndex(westIdx); // West
        }
        return;
      }

      // Quick access to Settings (Ctrl+, or S)
      if (
        (e.key === ',' && (e.ctrlKey || e.metaKey)) ||
        (e.key.toLowerCase() === 's' && !e.ctrlKey && !e.metaKey && !e.altKey && !activeItems.some(it => it.shortcutKey?.toUpperCase() === 'S'))
      ) {
        e.preventDefault();
        soundManager.playCloseSound();
        onClose();
        onOpenSettings?.();
        return;
      }

      // Match custom item shortcut key (e.g. Q, W, E, 1, 2, etc.)
      const pressedUpper = e.key.toUpperCase();
      const matchedItem = activeItems.find(
        (it) => it.shortcutKey && it.shortcutKey.toUpperCase() === pressedUpper
      );
      if (matchedItem) {
        e.preventDefault();
        handleItemClick(matchedItem);
        return;
      }

      // Check number keys 1-9 or Numpad keys 1-9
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
  }, [isOpen, activeItems, hoveredIndex, handleItemClick, handleBack, onClose, onOpenSettings, isSubMenu, isDualRing]);


  if (!isOpen) return null;

  const currentHoveredItem = hoveredIndex !== null ? activeItems[hoveredIndex] : null;
  const reducedMotion = Boolean(settings.reducedMotion);

  return (
    <div
      ref={containerRef}
      className={`fixed inset-0 z-50 overflow-hidden select-none ${reducedMotion ? 'radial-reduced-motion' : ''}`}
      role="menu"
      aria-label={currentLevel.title || 'Radial Menu'}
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
      {/* Hardware-accelerated backdrop overlay */}
      <div
        className="absolute inset-0 bg-black/45 radial-backdrop-enter"
        onClick={onClose}
      />

      {/* Floating Radial Wheel centered EXACTLY at cursor position (GPU-composited transform + opacity) */}
      <div
        className="absolute pointer-events-auto radial-wheel-enter"
        style={{
          left: `${clampedX}px`,
          top: `${clampedY}px`,
          transform: 'translate3d(-50%, -50%, 0)',
          width: `${svgSize}px`,
          height: `${svgSize}px`,
        }}
      >
        {/* Static GPU-backed ambient wheel shadow layer (avoids expensive SVG filter re-rasterization) */}
        <div
          className="absolute left-1/2 top-1/2 rounded-full pointer-events-none"
          style={{
            width: `${dynamicRadius * 2}px`,
            height: `${dynamicRadius * 2}px`,
            transform: 'translate3d(-50%, -50%, 0)',
            boxShadow: '0 24px 70px rgba(0, 0, 0, 0.78)',
          }}
        />

        {/* Reduced-frame 3-step ripple burst on open / subfolder drilldown */}
        {!reducedMotion && rippleKey > 0 && (
          <div
            key={rippleKey}
            className="absolute left-1/2 top-1/2 rounded-full border border-white/45 radial-ripple-burst"
            style={{
              width: `${dynamicRadius * 2}px`,
              height: `${dynamicRadius * 2}px`,
            }}
          />
        )}

        {/* Submenu GPU transition layer */}
        <div
          key={`level-${menuStack.length}`}
          className="w-full h-full radial-submenu-enter"
        >
          {/* SVG Canvas for Wheel Slices */}
          <svg
            width={svgSize}
            height={svgSize}
            viewBox={`0 0 ${svgSize} ${svgSize}`}
            className="overflow-visible"
          >
            {/* Subtle background radar circles */}
            <circle
              cx={svgCenter}
              cy={svgCenter}
              r={dynamicRadius}
              fill="rgba(10, 15, 26, 0.45)"
              stroke="rgba(255, 255, 255, 0.08)"
              strokeWidth="1"
            />
            <circle
              cx={svgCenter}
              cy={svgCenter}
              r={dynamicInnerRadius}
              fill="none"
              stroke="rgba(255, 255, 255, 0.08)"
              strokeWidth="1"
              strokeDasharray="3 3"
            />

            {/* Direction pointer vector line updated directly via ref */}
            {settings.showDirectionLine && (
              <line
                ref={pointerLineRef}
                x1={svgCenter}
                y1={svgCenter}
                x2={svgCenter}
                y2={svgCenter}
                stroke={currentHoveredItem?.color || theme.accent}
                strokeWidth="2"
                strokeDasharray="2 3"
                className="opacity-75 pointer-events-none"
              />
            )}

            {/* Radial Sectors */}
            {isDualRing ? (
              <>
                {/* Concentric boundary between inner & outer rings */}
                <circle
                  cx={svgCenter}
                  cy={svgCenter}
                  r={129}
                  fill="none"
                  stroke="rgba(255, 255, 255, 0.16)"
                  strokeWidth="1.5"
                  strokeDasharray="4 4"
                />

                {/* Inner Ring: 8 Sectors, 45° each (Slots 0 to 7) */}
                {activeItems.slice(0, 8).map((item, index) => (
                  <RadialSector
                    key={`inner-${item.id}`}
                    item={item}
                    index={index}
                    totalSectors={8}
                    innerRadius={innerRingMinR}
                    outerRadius={innerRingMaxR}
                    centerX={svgCenter}
                    centerY={svgCenter}
                    isHovered={hoveredIndex === index}
                    themeAccent={theme.accent}
                    themeSectorNormal={theme.sectorNormal}
                    themeSectorHover={theme.sectorHover}
                    themeSectorActive={theme.sectorActive}
                    showDirectionHints={settings.showDirectionHints ?? true}
                    reducedMotion={reducedMotion}
                    isDualRing={true}
                    ring={0}
                    onSelect={handleSectorSelect}
                    onHover={handleSectorHover}
                  />
                ))}

                {/* Outer Ring: Slots 8 to activeItems.length - 1, 45° each radially aligned */}
                {activeItems.slice(8).map((item, i) => {
                  const slotIdx = 8 + i;
                  return (
                    <RadialSector
                      key={`outer-${item.id}`}
                      item={item}
                      index={slotIdx}
                      totalSectors={8}
                      innerRadius={outerRingMinR}
                      outerRadius={outerRingMaxR}
                      centerX={svgCenter}
                      centerY={svgCenter}
                      isHovered={hoveredIndex === slotIdx}
                      themeAccent={theme.accent}
                      themeSectorNormal={theme.sectorNormal}
                      themeSectorHover={theme.sectorHover}
                      themeSectorActive={theme.sectorActive}
                      showDirectionHints={settings.showDirectionHints ?? true}
                      reducedMotion={reducedMotion}
                      isDualRing={true}
                      ring={1}
                      onSelect={handleSectorSelect}
                      onHover={handleSectorHover}
                    />
                  );
                })}
              </>
            ) : (
              activeItems.map((item, index) => (
                <RadialSector
                  key={item.id}
                  item={item}
                  index={index}
                  totalSectors={activeItems.length}
                  innerRadius={dynamicInnerRadius}
                  outerRadius={dynamicRadius}
                  centerX={svgCenter}
                  centerY={svgCenter}
                  isHovered={hoveredIndex === index}
                  themeAccent={theme.accent}
                  themeSectorNormal={theme.sectorNormal}
                  themeSectorHover={theme.sectorHover}
                  themeSectorActive={theme.sectorActive}
                  showDirectionHints={settings.showDirectionHints ?? true}
                  reducedMotion={reducedMotion}
                  isDualRing={false}
                  onSelect={handleSectorSelect}
                  onHover={handleSectorHover}
                />
              ))
            )}
          </svg>
        </div>

        {/* Center Hub Button + Smaller Inner Settings Circle */}
        <div
          className="absolute rounded-full flex flex-col items-center justify-center cursor-pointer transition-transform duration-75 ease-out border backdrop-blur-2xl z-10 shadow-2xl text-center radial-gpu-layer"
          style={{
            width: `${isDualRing ? 84 : dynamicInnerRadius * 1.85}px`,
            height: `${isDualRing ? 84 : dynamicInnerRadius * 1.85}px`,
            left: '50%',
            top: '50%',
            transform: 'translate3d(-50%, -50%, 0)',
            backgroundColor: theme.hubBg,
            borderColor: currentHoveredItem?.color || (isSubMenu ? 'rgba(255,255,255,0.55)' : 'rgba(255, 255, 255, 0.25)'),
            boxShadow: '0 12px 40px rgba(0,0,0,0.75)',
          }}
          onClick={handleBack}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onClose();
            onOpenSettings?.();
          }}
          title={isSubMenu ? 'Click to go back to parent menu' : 'Click outer ring to close · Click center circle for Settings'}
        >
          {currentHoveredItem ? (
            <div className="flex flex-col items-center justify-center text-center px-1.5 select-none">
              <DynamicIcon
                name={currentHoveredItem.icon || (currentHoveredItem.type === 'folder' ? 'Folder' : 'Circle')}
                className="w-4 h-4 mb-0.5"
                color={currentHoveredItem.color || theme.accent}
              />
              <span className="text-[10px] font-semibold text-white tracking-tight line-clamp-1 max-w-[80px]">
                {currentHoveredItem.label}
              </span>
              <span className="text-[8px] text-zinc-400 font-mono mt-0.5 flex items-center gap-0.5">
                <MousePointerClick className="w-2.5 h-2.5 inline" />{' '}
                {pendingFolderIndex === hoveredIndex
                  ? 'Hold to open...'
                  : 'Click to open'}
              </span>
            </div>
          ) : isSubMenu ? (
            <div className="flex flex-col items-center justify-center text-zinc-200 hover:text-white px-1">
              <ArrowLeft className="w-4 h-4 mb-0.5 text-white" />
              <span className="text-[10px] font-semibold tracking-tight line-clamp-1 max-w-[78px]">
                {currentLevel.title}
              </span>
              <span className="text-[8px] text-zinc-400 font-mono">
                {activeItems.length} options · [Back]
              </span>
            </div>
          ) : (
            <div className="relative w-full h-full flex flex-col items-center justify-center select-none">
              {/* Top subtle wheel label inside outer hub */}
              <span className="absolute top-2 text-[7.5px] font-semibold tracking-wider uppercase text-zinc-400/90 max-w-[58px] truncate pointer-events-none">
                {settings.customRadialName || 'Radial'}
              </span>

              {/* Smaller concentric Settings circle in the dead center */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onClose();
                  onOpenSettings?.();
                }}
                className="w-8 h-8 rounded-full bg-white/[0.08] hover:bg-white/[0.20] border border-white/30 hover:border-white/75 flex items-center justify-center text-zinc-200 hover:text-white transition-all duration-100 hover:scale-105 shadow-[0_0_16px_rgba(0,0,0,0.6)] cursor-pointer z-20"
                title="Open User Settings"
                aria-label="Open User Settings"
              >
                {settings.customRadialLogoUrl ? (
                  <img
                    src={settings.customRadialLogoUrl}
                    alt="Settings"
                    className="w-5 h-5 rounded-full object-cover"
                  />
                ) : (
                  <Settings className="w-3.5 h-3.5" />
                )}
              </button>

              {/* Bottom subtle slot count hint */}
              <span className="absolute bottom-1.5 text-[7px] font-mono text-zinc-500 pointer-events-none">
                {activeItems.length} slots
              </span>
            </div>
          )}
        </div>

        {/* Guidance Pill */}
        <div className="absolute -bottom-10 left-1/2 -translate-x-1/2 whitespace-nowrap px-3.5 py-1.5 bg-neutral-950/85 backdrop-blur-2xl border border-white/20 rounded-full text-[11px] text-zinc-300 flex items-center gap-2 shadow-2xl pointer-events-none select-none">
          <span className="font-medium text-zinc-200">Hold &amp; Flick or Click Slot</span>
          <span className="text-zinc-500 font-mono text-[10px]">[Esc]</span>
        </div>
      </div>

      {/* Secondary Description Tooltip (Appears when hovering a slot for > 500ms) */}
      {secondaryTooltip && (
        <div
          className="fixed z-50 pointer-events-none radial-tooltip-enter"
          style={{
            left: `${secondaryTooltip.x}px`,
            top: `${secondaryTooltip.y}px`,
            transform: 'translate3d(-50%, -50%, 0)',
          }}
        >
          <div className="bg-neutral-950/88 border border-white/25 shadow-2xl backdrop-blur-2xl rounded-xl p-3.5 max-w-[260px] text-left text-zinc-100 flex flex-col gap-2">
            <div className="flex items-start gap-2.5">
              <div
                className="w-7 h-7 rounded-lg flex items-center justify-center text-neutral-950 shrink-0 border border-white/20"
                style={{ backgroundColor: secondaryTooltip.item.color || '#f4f4f5' }}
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
                    ? 'Add Wedge'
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
                <MousePointerClick className="w-3 h-3 text-white" />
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
        <div className="flex items-center gap-3.5 px-4 py-2.5 rounded-xl bg-neutral-950/85 border border-white/20 shadow-2xl backdrop-blur-2xl text-xs text-zinc-200 radial-bar-enter">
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
            <MousePointerClick className="w-3.5 h-3.5 text-white shrink-0" />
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
                Click an item to open, or click center hub to go back
              </span>
            ) : (
              <span className="text-zinc-400">
                Click or flick any slot to execute
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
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
