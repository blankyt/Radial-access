import React, { useEffect, useState, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { RadialItem, RadialSettings } from '../../types/radial';
import {
  DEAD_ZONE,
  INNER_MIN,
  INNER_MAX,
  OUTER_MAX,
  hitTest,
  ringRadius,
  sectorIndex,
  getPointerPolar,
  getSectorIndexForAngle,
  polarToCartesian,
} from '../../utils/radialMath';
import { soundManager } from '../../utils/audio';
import { THEME_CONFIG } from '../../utils/themeConfig';
import { RadialSector } from './RadialSector';
import { DynamicIcon } from '../common/DynamicIcon';
import { X, ArrowLeft, ChevronRight, MousePointerClick, Folder, FileText, Settings } from 'lucide-react';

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
  const [pointerCoord, setPointerCoord] = useState<{ x: number; y: number } | null>(null);
  const [secondaryTooltip, setSecondaryTooltip] = useState<SecondaryTooltipData | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const prevHoveredIndexRef = useRef<number | null>(null);
  const hoverTimerRef = useRef<NodeJS.Timeout | null>(null);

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
  const deadZoneRadius = settings.centerDeadzone || DEAD_ZONE; // 28 px
  const innerRingMinR = 46;
  const innerRingMaxR = 126; // boundary at INNER_MAX = 130
  const outerRingMinR = 132;
  const outerRingMaxR = OUTER_MAX; // 210 px

  // Single ring dimensions
  const singleOuterRadius =
    activeItems.length > 8
      ? ringRadius(activeItems.length, 48)
      : settings.outerRadius || 170;
  const singleInnerRadius = settings.innerRadius || 62;

  const dynamicRadius = isDualRing ? outerRingMaxR : singleOuterRadius;
  const dynamicInnerRadius = isDualRing ? innerRingMinR : singleInnerRadius;

  // Reset state on open / sub-menu change
  useEffect(() => {
    if (isOpen) {
      setHoveredIndex(null);
      setSecondaryTooltip(null);
      setPointerCoord({ x: clampedX, y: clampedY });
      if (hoverTimerRef.current) {
        clearTimeout(hoverTimerRef.current);
      }
    }
  }, [isOpen, clampedX, clampedY, menuStack.length]);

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

  // Handle item activation — ONLY ON CLICK!
  const handleItemClick = useCallback(
    (item: RadialItem) => {
      // Clear tooltip on click
      setSecondaryTooltip(null);
      if (hoverTimerRef.current) {
        clearTimeout(hoverTimerRef.current);
      }

      if (item.type === 'add_slot') {
        soundManager.playActionChime(true);
        if (onAddSlotRequest) {
          onClose();
          onAddSlotRequest();
        }
        return;
      }

      // If item is a folder or sub-menu with children, drill down to its suboptions on click!
      if ((item.type === 'folder' || item.type === 'sub_menu') && item.children && item.children.length > 0) {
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
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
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

  // Track mouse coordinates for angle and distance relative to center
  const handleMouseMove = useCallback(
    (e: React.MouseEvent) => {
      const dx = e.clientX - clampedX;
      const dy = e.clientY - clampedY;
      setPointerCoord({ x: e.clientX, y: e.clientY });

      // Hit-testing using radial distance thresholds:
      // dist < DEAD_ZONE: hub area
      // Single-ring: 4..12 slots with dynamically scaled radius
      // Dual-ring: 13..16 slots (inner ring < 130px, outer ring >= 130px) with radial hysteresis & fallback
      const newHover = hitTest(
        dx,
        dy,
        activeItems.length,
        hoveredIndex,
        isDualRing ? 'dual' : 'single',
        settings.holdToFlickMode ?? true
      );
      setHoveredIndex(newHover);
    },
    [clampedX, clampedY, activeItems.length, hoveredIndex, isDualRing, settings.holdToFlickMode]
  );

  // Hold-to-flick marking menu: releasing mouse button outside deadzone fires hovered item!
  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement> | React.MouseEvent<HTMLDivElement>) => {
      if (settings.holdToFlickMode && hoveredIndex !== null && activeItems[hoveredIndex]) {
        e.preventDefault();
        e.stopPropagation();
        const selected = activeItems[hoveredIndex];
        handleItemClick(selected);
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
  const svgSize = (dynamicRadius + 28) * 2;
  const svgCenter = svgSize / 2;

  return (
    <AnimatePresence>
      <div
        ref={containerRef}
        className="fixed inset-0 z-50 overflow-hidden select-none"
        role="menu"
        aria-label={currentLevel.title || 'Radial Menu'}
        onMouseMove={handleMouseMove}
        onPointerUp={handlePointerUp}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        {/* Backdrop overlay */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: settings.reducedMotion ? 0 : 0.12 }}
          className="absolute inset-0 bg-black/45 backdrop-blur-[2px]"
          onClick={onClose}
        />

        {/* Floating Radial Wheel centered EXACTLY at cursor position */}
        <motion.div
          initial={settings.reducedMotion ? { opacity: 1 } : { scale: 0.6, opacity: 0 }}
          animate={settings.reducedMotion ? { opacity: 1 } : { scale: 1, opacity: 1 }}
          exit={settings.reducedMotion ? { opacity: 0 } : { scale: 0.65, opacity: 0 }}
          transition={settings.reducedMotion ? { duration: 0 } : { type: 'spring', damping: 26, stiffness: 380 }}
          className="absolute pointer-events-auto"
          style={{
            left: `${clampedX}px`,
            top: `${clampedY}px`,
            transform: 'translate(-50%, -50%)',
            width: `${svgSize}px`,
            height: `${svgSize}px`,
          }}
        >
          {/* SVG Canvas for Wheel Slices */}
          <svg
            width={svgSize}
            height={svgSize}
            viewBox={`0 0 ${svgSize} ${svgSize}`}
            className="overflow-visible filter drop-shadow-2xl"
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

            {/* Direction pointer laser line (clamped inside outer wheel rim) */}
            {settings.showDirectionLine && pointerCoord && (() => {
              const dx = pointerCoord.x - clampedX;
              const dy = pointerCoord.y - clampedY;
              const dist = Math.hypot(dx, dy);
              const maxLen = dynamicRadius * 0.92;
              const scale = dist > maxLen && dist > 0 ? maxLen / dist : 0.72;
              return (
                <line
                  x1={svgCenter}
                  y1={svgCenter}
                  x2={svgCenter + dx * scale}
                  y2={svgCenter + dy * scale}
                  stroke={currentHoveredItem?.color || theme.accent}
                  strokeWidth="2"
                  strokeDasharray="2 3"
                  className="opacity-75 pointer-events-none"
                />
              );
            })()}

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
                    reducedMotion={settings.reducedMotion ?? false}
                    isDualRing={true}
                    ring={0}
                    onSelect={() => handleItemClick(item)}
                    onHover={() => setHoveredIndex(index)}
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
                      reducedMotion={settings.reducedMotion ?? false}
                      isDualRing={true}
                      ring={1}
                      onSelect={() => handleItemClick(item)}
                      onHover={() => setHoveredIndex(slotIdx)}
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
                  reducedMotion={settings.reducedMotion ?? false}
                  isDualRing={false}
                  onSelect={() => handleItemClick(item)}
                  onHover={() => setHoveredIndex(index)}
                />
              ))
            )}
          </svg>


          {/* Center Hub Button */}
          <div
            className="absolute rounded-full flex flex-col items-center justify-center cursor-pointer transition-all duration-150 border z-10 shadow-lg text-center"
            style={{
              width: `${isDualRing ? 84 : dynamicInnerRadius * 1.85}px`,
              height: `${isDualRing ? 84 : dynamicInnerRadius * 1.85}px`,
              left: '50%',
              top: '50%',
              transform: 'translate(-50%, -50%)',
              backgroundColor: theme.hubBg,
              borderColor: currentHoveredItem?.color || (isSubMenu ? '#38bdf8' : 'rgba(255, 255, 255, 0.18)'),
              boxShadow: currentHoveredItem
                ? `0 0 16px ${currentHoveredItem.color}55`
                : isSubMenu
                ? '0 0 16px rgba(56, 189, 248, 0.3)'
                : '0 4px 20px rgba(0,0,0,0.5)',
            }}
            onClick={handleBack}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onClose();
              onOpenSettings?.();
            }}
            title={isSubMenu ? 'Click to go back to parent menu' : 'Click to close · Right-click for Settings'}
          >
            {currentHoveredItem ? (
              <div className="flex flex-col items-center justify-center text-center px-1.5 select-none animate-in fade-in zoom-in duration-100">
                <DynamicIcon
                  name={currentHoveredItem.icon || (currentHoveredItem.type === 'folder' ? 'Folder' : 'Circle')}
                  className="w-4 h-4 mb-0.5"
                  color={currentHoveredItem.color || theme.accent}
                />
                <span className="text-[10px] font-semibold text-white tracking-tight line-clamp-1 max-w-[80px]">
                  {currentHoveredItem.label}
                </span>
                <span className="text-[8px] text-slate-400 font-mono mt-0.5 flex items-center gap-0.5">
                  <MousePointerClick className="w-2.5 h-2.5 inline" /> Click to open
                </span>
              </div>
            ) : isSubMenu ? (
              <div className="flex flex-col items-center justify-center text-sky-300 hover:text-white px-1">
                <ArrowLeft className="w-4 h-4 mb-0.5 text-sky-400" />
                <span className="text-[10px] font-semibold tracking-tight line-clamp-1 max-w-[78px]">
                  {currentLevel.title}
                </span>
                <span className="text-[8px] text-slate-400 font-mono">
                  {activeItems.length} options · [Back]
                </span>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center text-slate-400 hover:text-white px-1">
                {settings.customRadialLogoUrl ? (
                  <img
                    src={settings.customRadialLogoUrl}
                    alt="radial logo"
                    className="w-5 h-5 rounded-full object-cover mb-0.5 border border-white/20 shadow-sm"
                  />
                ) : (
                  <DynamicIcon
                    name={settings.customRadialLogoIcon || 'Compass'}
                    className="w-5 h-5 text-sky-400 mb-0.5 animate-spin-slow"
                  />
                )}
                <span className="text-[10px] font-bold tracking-tight text-white line-clamp-1 max-w-[80px]">
                  {settings.customRadialName || 'Radial Access'}
                </span>
                <span className="text-[8px] text-slate-400 font-mono mt-0.5 flex items-center gap-1">
                  <span>{activeItems.length} slots</span>
                  <span>·</span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onClose();
                      onOpenSettings?.();
                    }}
                    className="hover:text-sky-300 underline flex items-center gap-0.5 text-[8px]"
                    title="User Settings (Ctrl+, or S)"
                  >
                    <Settings className="w-2.5 h-2.5 inline" />
                    <span>Settings</span>
                  </button>
                </span>
              </div>
            )}
          </div>

          {/* Faint Marking Menu & Flick gesture guidance badge */}
          <div className="absolute -bottom-9 left-1/2 -translate-x-1/2 whitespace-nowrap px-3 py-1 bg-slate-950/90 backdrop-blur-md border border-slate-800/80 rounded-full text-[10px] text-slate-300 flex items-center gap-1.5 shadow-xl pointer-events-none select-none">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="font-medium">Hold & Flick to Release · Or Click Slot</span>
            <span className="text-slate-500 font-mono text-[9px]">[Esc to Cancel]</span>
          </div>
        </motion.div>


        {/* Secondary Description Tooltip (Appears when hovering a slot for > 500ms) */}
        <AnimatePresence>
          {secondaryTooltip && (
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 4 }}
              transition={{ duration: 0.15 }}
              className="fixed z-50 pointer-events-none"
              style={{
                left: `${secondaryTooltip.x}px`,
                top: `${secondaryTooltip.y}px`,
                transform: 'translate(-50%, -50%)',
              }}
            >
              <div className="bg-slate-900/95 border border-slate-700/90 shadow-2xl backdrop-blur-md rounded-xl p-3.5 max-w-[260px] text-left text-slate-100 flex flex-col gap-2">
                {/* Header: Icon + Full Name */}
                <div className="flex items-start gap-2.5">
                  <div
                    className="w-7 h-7 rounded-lg flex items-center justify-center text-white shrink-0 shadow-sm"
                    style={{ backgroundColor: secondaryTooltip.item.color || theme.accent }}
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
                    <h4 className="font-bold text-xs text-white break-words leading-tight">
                      {secondaryTooltip.item.label}
                    </h4>
                    <span className="text-[10px] text-sky-400 font-mono mt-0.5 block">
                      {secondaryTooltip.item.type === 'folder'
                        ? `📁 Folder · ${secondaryTooltip.item.children?.length || 0} suboptions`
                        : secondaryTooltip.item.type === 'file'
                        ? '📄 Custom Document'
                        : secondaryTooltip.item.type === 'tool'
                        ? '🛠️ Instant Tool'
                        : secondaryTooltip.item.type === 'add_slot'
                        ? '+ Add Wedge'
                        : '⚡ System Command'}
                    </span>
                  </div>
                </div>

                {/* Full Description & File Identifier Details */}
                {secondaryTooltip.item.description && (
                  <p className="text-[11px] text-slate-300 leading-snug border-t border-slate-800/80 pt-2">
                    {secondaryTooltip.item.description}
                  </p>
                )}

                {/* Shortcut & Click Cue */}
                <div className="flex items-center justify-between pt-1 border-t border-slate-800/60 text-[10px] text-slate-400 font-mono">
                  <span className="flex items-center gap-1 text-sky-300">
                    <MousePointerClick className="w-3 h-3 text-sky-400" />
                    <span>Click to open</span>
                  </span>
                  {secondaryTooltip.item.shortcutKey && (
                    <span className="bg-slate-800 px-1.5 py-0.2 rounded border border-slate-700 text-slate-300">
                      Key [{secondaryTooltip.item.shortcutKey}]
                    </span>
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Bottom Floating Info Pill with Breadcrumbs */}
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 pointer-events-none">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex items-center gap-3 px-4 py-2 rounded-xl bg-slate-900/95 border border-slate-700/80 shadow-2xl backdrop-blur-md text-xs text-slate-200"
          >
            {/* Breadcrumb Trail */}
            <div className="flex items-center gap-1.5 font-medium">
              {menuStack.map((level, idx) => (
                <React.Fragment key={idx}>
                  {idx > 0 && <ChevronRight className="w-3 h-3 text-slate-600" />}
                  <span
                    className={
                      idx === menuStack.length - 1 ? 'text-sky-400 font-semibold' : 'text-slate-400'
                    }
                  >
                    {level.title}
                  </span>
                </React.Fragment>
              ))}
            </div>

            <div className="w-px h-3.5 bg-slate-700" />

            <div className="text-slate-300 flex items-center gap-2">
              <MousePointerClick className="w-3.5 h-3.5 text-sky-400 shrink-0" />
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
                <span className="text-sky-300">
                  Click a file to open, or click center hub to go back
                </span>
              ) : (
                <span className="text-slate-400">
                  Hover for 500ms to preview details · <strong>Click any slot to select/open</strong>
                </span>
              )}
            </div>

            <button
              onClick={onClose}
              className="pointer-events-auto ml-2 p-1 text-slate-400 hover:text-white rounded-md hover:bg-slate-800 transition-colors"
              title="Close menu"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        </div>
      </div>
    </AnimatePresence>
  );
};
