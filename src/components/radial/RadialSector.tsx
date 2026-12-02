import React from 'react';
import { RadialItem } from '../../types/radial';
import { createSectorPath, polarToCartesian, getAdaptiveSizing } from '../../utils/radialMath';
import { DynamicIcon } from '../common/DynamicIcon';

interface RadialSectorProps {
  item: RadialItem;
  index: number;
  totalSectors: number;
  innerRadius: number;
  outerRadius: number;
  centerX: number;
  centerY: number;
  isHovered: boolean;
  themeAccent: string;
  themeSectorNormal: string;
  themeSectorHover: string;
  themeSectorActive: string;
  showDirectionHints?: boolean;
  reducedMotion?: boolean;
  isDualRing?: boolean;
  ring?: 0 | 1;
  onSelect: (item: RadialItem) => void;
  onHover: (index: number) => void;
}

const RadialSectorBase: React.FC<RadialSectorProps> = ({
  item,
  index,
  totalSectors,
  innerRadius,
  outerRadius,
  centerX,
  centerY,
  isHovered,
  themeAccent,
  themeSectorNormal,
  themeSectorHover,
  showDirectionHints = true,
  reducedMotion = false,
  isDualRing = false,
  ring = 0,
  onSelect,
  onHover,
}) => {
  const sectorsInRing = isDualRing ? 8 : totalSectors;
  const sectorIndexInRing = isDualRing ? index % 8 : index;
  const sectorSpan = 360 / sectorsInRing;

  // Center sector 0 at 12 o'clock (-90 deg in cartesian)
  const startAngle = sectorIndexInRing * sectorSpan - sectorSpan / 2;
  const endAngle = startAngle + sectorSpan;
  const centerAngle = sectorIndexInRing * sectorSpan;

  const { iconSize, fontSize, labelOffset } = getAdaptiveSizing(sectorsInRing, isDualRing, ring);

  // Place icon cleanly above label in screen coordinates so East/West wedges never collide
  const midRadius = (innerRadius + outerRadius) / 2;
  const contentAnchor = polarToCartesian(centerX, centerY, midRadius + (isDualRing ? 1 : 3), centerAngle);
  const verticalGap = isDualRing ? 8 : Math.min(11, Math.max(8, Math.round(labelOffset * 0.72)));
  const iconPos = { x: contentAnchor.x, y: contentAnchor.y - verticalGap };
  const textPos = { x: contentAnchor.x, y: contentAnchor.y + verticalGap };
  const badgePos = polarToCartesian(centerX, centerY, outerRadius - 10, centerAngle + sectorSpan * 0.28);
  const hintPos = polarToCartesian(centerX, centerY, innerRadius + (isDualRing ? 9 : 11), centerAngle);

  // Direction compass label (N, NE, E, SE, S, SW, W, NW)
  const directionLabels = ['N ↑', 'NE ↗', 'E →', 'SE ↘', 'S ↓', 'SW ↙', 'W ←', 'NW ↖'];
  const baseCompass = directionLabels[sectorIndexInRing] || `${Math.round(centerAngle)}°`;
  const directionLabel = isDualRing && ring === 1 ? `${baseCompass.split(' ')[0]}⁺` : baseCompass;

  const pathD = createSectorPath(centerX, centerY, innerRadius, outerRadius, startAngle, endAngle, sectorsInRing);

  // Wedge item accent color or fallback theme accent
  const itemColor = item.color || themeAccent;
  const isFolder = item.type === 'folder' || item.type === 'sub_menu';
  const isAddSlot = item.type === 'add_slot';

  // Smart label truncation based on sector angle
  const maxLabelLength = isDualRing ? 10 : totalSectors > 12 ? 8 : totalSectors > 8 ? 11 : 14;
  const displayLabel = item.shortLabel || item.label;
  const truncatedLabel =
    displayLabel.length > maxLabelLength ? `${displayLabel.slice(0, maxLabelLength - 1)}…` : displayLabel;

  // Directional outward vector for hardware-accelerated GPU lift displacement
  const rad = ((centerAngle - 90) * Math.PI) / 180;
  const liftDistance = isDualRing ? 3.5 : 4.5;
  const liftX = Math.cos(rad) * liftDistance;
  const liftY = Math.sin(rad) * liftDistance;
  const hoverScale = isDualRing ? 1.015 : 1.02;

  return (
    <g
      className={`cursor-pointer select-none ${reducedMotion ? '' : 'transition-transform duration-75 ease-out'}`}
      style={{
        transform: isHovered
          ? `translate3d(${liftX}px, ${liftY}px, 0) scale3d(${hoverScale}, ${hoverScale}, 1)`
          : 'translate3d(0px, 0px, 0) scale3d(1, 1, 1)',
        transformOrigin: `${centerX}px ${centerY}px`,
        willChange: isHovered ? 'transform' : 'auto',
      }}
      onClick={() => onSelect(item)}
      onMouseEnter={() => onHover(index)}
    >
      {/* Sector Arc Background with crisp GPU-friendly fill & stroke */}
      <path
        d={pathD}
        fill={isAddSlot ? 'rgba(20, 25, 40, 0.45)' : isHovered ? themeSectorHover : themeSectorNormal}
        stroke={isAddSlot ? 'rgba(255, 255, 255, 0.25)' : isHovered ? itemColor : 'rgba(255, 255, 255, 0.12)'}
        strokeWidth={isHovered ? 2.25 : isAddSlot ? 1.5 : 1}
        strokeDasharray={isAddSlot ? '4 3' : undefined}
        className={reducedMotion ? '' : 'transition-colors duration-75'}
      />

      {/* Faint Beginner Flick Direction Hint Vector (N, NE, E...) */}
      {showDirectionHints && !isAddSlot && (
        <g transform={`translate(${hintPos.x}, ${hintPos.y})`} className="pointer-events-none select-none opacity-45">
          <text
            x={0}
            y={0}
            textAnchor="middle"
            dominantBaseline="central"
            fill={isHovered ? itemColor : 'rgba(148, 163, 184, 0.7)'}
            fontSize={isDualRing ? '7' : '8'}
            fontFamily="monospace"
            fontWeight="600"
            className="tracking-tighter"
          >
            {item.directionHint || directionLabel}
          </text>
        </g>
      )}

      {/* Sector Icon container */}
      <g transform={`translate(${iconPos.x - iconSize / 2}, ${iconPos.y - iconSize / 2})`}>
        <foreignObject width={iconSize} height={iconSize} className="overflow-visible pointer-events-none">
          <div
            className={`flex items-center justify-center ${reducedMotion ? '' : 'transition-transform duration-75 ease-out'}`}
            style={{
              width: `${iconSize}px`,
              height: `${iconSize}px`,
              color: isHovered ? '#ffffff' : itemColor,
              transform: isHovered && !reducedMotion ? 'scale3d(1.12, 1.12, 1)' : 'scale3d(1, 1, 1)',
              backfaceVisibility: 'hidden',
            }}
          >
            <DynamicIcon name={item.icon || (isFolder ? 'Folder' : 'Circle')} size={iconSize} />
          </div>
        </foreignObject>
      </g>

      {/* Sector Label with crisp contrast on hover */}
      <text
        x={textPos.x}
        y={textPos.y}
        textAnchor="middle"
        dominantBaseline="central"
        fill={isHovered ? '#ffffff' : isAddSlot ? 'rgba(148, 163, 184, 0.8)' : 'rgba(241, 245, 249, 0.85)'}
        fontSize={fontSize}
        fontWeight={isHovered ? '600' : '500'}
        className={`pointer-events-none tracking-tight font-sans ${reducedMotion ? '' : 'transition-colors duration-75'}`}
      >
        {truncatedLabel}
      </text>

      {/* Folder Suboptions Indicator (Little sub-wedge dots) */}
      {isFolder && (
        <g className="pointer-events-none opacity-85">
          <circle cx={iconPos.x - 3} cy={iconPos.y - iconSize / 2 - 2} r={1.4} fill={itemColor} />
          <circle cx={iconPos.x + 3} cy={iconPos.y - iconSize / 2 - 2} r={1.4} fill={itemColor} />
        </g>
      )}

      {/* Shortcut Key Badge */}
      {item.shortcutKey && (
        <g transform={`translate(${badgePos.x}, ${badgePos.y})`}>
          <text
            x={0}
            y={0}
            textAnchor="middle"
            dominantBaseline="central"
            fill={isHovered ? itemColor : 'rgba(148, 163, 184, 0.6)'}
            fontSize={isDualRing ? '7.5' : '8.5'}
            fontFamily="monospace"
            fontWeight="bold"
            className="pointer-events-none select-none"
          >
            {item.shortcutKey}
          </text>
        </g>
      )}
    </g>
  );
};

export const RadialSector = React.memo(RadialSectorBase);

