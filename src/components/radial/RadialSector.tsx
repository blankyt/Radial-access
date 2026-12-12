import React from 'react';
import { RadialItem, RadialWheelStyle } from '../../types/radial';
import { polarToCartesian } from '../../utils/radialMath';
import { chamferedOctagonPathD, gearCirclePathD } from '../../utils/arcaneGeometry';
import { hexToRgba, mixHex, normalizeWheelStyle } from '../../utils/themeConfig';
import { DynamicIcon } from '../common/DynamicIcon';

export interface RadialSectorProps {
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
  textColor?: string;
  showDirectionHints?: boolean;
  reducedMotion?: boolean;
  isDualRing?: boolean;
  ring?: 0 | 1;
  /** Arcane sigil layout overrides */
  nodeOrbitRadius?: number;
  nodeRadius?: number;
  hubRadius?: number;
  arcaneAccent?: string;
  arcaneBright?: string;
  glowIntensity?: number;
  glowGradientId?: string;
  /** Visual architecture style */
  wheelStyle?: RadialWheelStyle;
  /** RDR-style stacked slot preview props */
  stackedChild?: RadialItem;
  stackedIndex?: number;
  stackedTotal?: number;
  hasStackChildren?: boolean;
  onSelect: (item: RadialItem, forceSubfolder?: boolean) => void;
  onHover: (index: number) => void;
}

const ArcaneSigilNodeBase: React.FC<RadialSectorProps> = ({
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
  textColor = '#f1f5f9',
  showDirectionHints = true,
  reducedMotion = false,
  isDualRing = false,
  ring = 0,
  nodeOrbitRadius,
  nodeRadius,
  hubRadius,
  arcaneAccent = '#7b4fb0',
  arcaneBright,
  glowIntensity = 0.72,
  glowGradientId = 'arcane-node-glow-grad',
  wheelStyle = 'arcana',
  stackedChild,
  stackedIndex,
  stackedTotal = 0,
  hasStackChildren = false,
  onSelect,
  onHover,
}) => {
  const styleId = normalizeWheelStyle(wheelStyle);
  const sectorsInRing = isDualRing ? 8 : Math.max(1, totalSectors);
  const sectorIndexInRing = isDualRing ? index % 8 : index;
  const sectorSpan = 360 / sectorsInRing;

  // Slot 0 anchored at 12 o'clock (0 deg), equidistant around the circle (angle = 360 / count)
  const centerAngle = sectorIndexInRing * sectorSpan;

  const orbitR =
    nodeOrbitRadius ??
    (isDualRing
      ? (innerRadius + outerRadius) / 2
      : innerRadius + (outerRadius - innerRadius) * 0.56);

  const rNode =
    nodeRadius ??
    (isDualRing ? (ring === 0 ? 17 : 19) : totalSectors > 10 ? 19 : 22);

  const hubR = hubRadius ?? Math.max(36, innerRadius * 0.88);
  const nodePos = polarToCartesian(centerX, centerY, orbitR, centerAngle);

  const isStackActive = Boolean(stackedChild && typeof stackedIndex === 'number' && stackedTotal > 0);
  const displayItem = isStackActive && stackedChild ? stackedChild : item;

  const isFolder = item.type === 'folder' || item.type === 'sub_menu';
  const isDisplayFolder = displayItem.type === 'folder' || displayItem.type === 'sub_menu';
  const isAddSlot = displayItem.type === 'add_slot';

  // Primary theme-colored arcane highlight, keeping crisp OLED rim contrast
  const activeAccent = arcaneAccent || themeAccent || '#7b4fb0';
  const activeBright = arcaneBright || mixHex(activeAccent, '#ffffff', 0.18);
  const activeHighlight = mixHex(activeBright, '#ffffff', 0.44);
  const brightSilver = mixHex(textColor, activeBright, 0.42);
  const idleStroke = isAddSlot ? hexToRgba(brightSilver, 0.5) : hexToRgba(brightSilver, 0.74);

  // Label sizing & truncation
  const maxLabelLength = isDualRing ? 9 : totalSectors > 10 ? 10 : 12;
  const displayLabel = (displayItem.shortLabel || displayItem.label).replace(/^📁\s*/, '');
  const truncatedLabel =
    displayLabel.length > maxLabelLength ? `${displayLabel.slice(0, maxLabelLength - 1)}…` : displayLabel;

  const iconSize = Math.max(11, Math.round(rNode * 0.86));
  const labelFontSize = Number(
    Math.max(7.8, Math.min(13.5, rNode * (isDualRing ? 0.49 : totalSectors > 10 ? 0.47 : 0.46))).toFixed(1)
  );
  const labelYOffset = rNode + Math.max(6.5, rNode * 0.45);
  const innerRingR = Math.max(4, rNode - Math.max(2.6, rNode * 0.17));

  // Hub-to-Node beam geometry (draws from hub outer rim to node inner rim on hover)
  const beamStart = polarToCartesian(centerX, centerY, hubR + 3, centerAngle);
  const beamEnd = polarToCartesian(centerX, centerY, Math.max(hubR + 10, orbitR - rNode * 1.15), centerAngle);
  const midBeamR = (hubR + 3 + (orbitR - rNode * 1.15)) / 2;
  const arcCtrlA = polarToCartesian(centerX, centerY, midBeamR, centerAngle + 8);
  const arcCtrlB = polarToCartesian(centerX, centerY, midBeamR, centerAngle - 8);

  // Subtle shortcut badge tucked at top-right of the sigil circle
  const badgeOffset = rNode * 0.78;
  const badgeRadius = Math.max(4.6, Math.min(8.5, rNode * 0.28));
  const badgeFontSize = Number(Math.max(5.8, Math.min(9.8, rNode * 0.34)).toFixed(1));
  const hintFontSize = Number(Math.max(5.8, Math.min(9.5, rNode * 0.32)).toFixed(1));
  const hintYOffset = -(rNode + Math.max(4.5, rNode * 0.27));
  const compassHints = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const hintText = isDualRing
    ? `${compassHints[sectorIndexInRing] || ''}${ring === 1 ? '+' : ''}`
    : compassHints[Math.round((centerAngle / 45) % 8)] || '';

  // RDR stack rim pips when folder has children
  const stackPipCount = hasStackChildren ? Math.min(7, stackedTotal || (item.children?.length ?? 0)) : 0;
  const mappedActivePip =
    isStackActive && stackPipCount > 0 && stackedTotal > 0
      ? Math.min(stackPipCount - 1, Math.floor((stackedIndex! / stackedTotal) * stackPipCount))
      : -1;

  return (
    <g>
      {/* Hub-to-Node Arcane Conduit Beam & Harmonic Arc (active on hover/selection) */}
      {isHovered && (
        <g className="pointer-events-none">
          {/* Soft wide theme aura line (no blur filter, pure translucent stroke) */}
          <line
            x1={beamStart.x}
            y1={beamStart.y}
            x2={beamEnd.x}
            y2={beamEnd.y}
            stroke={activeAccent}
            strokeOpacity={0.54 * glowIntensity}
            strokeWidth={5.5}
            strokeLinecap="round"
          />
          {/* Crisp core beam drawing from hub to hovered node */}
          <line
            x1={beamStart.x}
            y1={beamStart.y}
            x2={beamEnd.x}
            y2={beamEnd.y}
            pathLength={100}
            stroke={activeHighlight}
            strokeWidth={1.75}
            strokeLinecap="round"
            className={reducedMotion ? '' : 'arcane-beam-draw'}
          />
          {/* Twin harmonic arcs for Arcana / Soulslike */}
          {(styleId === 'arcana' || styleId === 'soulslike') && (
            <>
              <path
                d={`M ${beamStart.x} ${beamStart.y} Q ${arcCtrlA.x} ${arcCtrlA.y} ${beamEnd.x} ${beamEnd.y}`}
                fill="none"
                pathLength={100}
                stroke={activeBright}
                strokeOpacity={0.86}
                strokeWidth={0.95}
                className={reducedMotion ? '' : 'arcane-beam-draw'}
              />
              <path
                d={`M ${beamStart.x} ${beamStart.y} Q ${arcCtrlB.x} ${arcCtrlB.y} ${beamEnd.x} ${beamEnd.y}`}
                fill="none"
                pathLength={100}
                stroke={activeAccent}
                strokeOpacity={0.68}
                strokeWidth={0.8}
                className={reducedMotion ? '' : 'arcane-beam-draw'}
              />
            </>
          )}
        </g>
      )}

      {/* Anchored Sigil Node Group (centered at nodePos, scales cleanly to ~1.15x on hover) */}
      <g
        transform={`translate(${nodePos.x}, ${nodePos.y})`}
        className="cursor-pointer select-none"
        onClick={(e) => {
          e.stopPropagation();
          onSelect(item, e.shiftKey);
        }}
        onMouseEnter={() => onHover(index)}
      >
        <g
          className={reducedMotion ? '' : 'transition-transform duration-150 ease-[cubic-bezier(0.16,1,0.3,1)]'}
          style={{
            transform: isHovered ? 'scale3d(1.15, 1.15, 1)' : 'scale3d(1, 1, 1)',
            transformOrigin: '0px 0px',
            willChange: isHovered && !reducedMotion ? 'transform' : 'auto',
          }}
        >
          {/* Pre-rendered Radial-Gradient Aura Layer (peaks right outside node rim & feathers softly outward) */}
          <circle
            cx={0}
            cy={0}
            r={rNode * 2.55}
            fill={`url(#${glowGradientId})`}
            opacity={isHovered ? glowIntensity : 0}
            className={`pointer-events-none ${reducedMotion ? '' : 'transition-opacity duration-150 ease-[cubic-bezier(0.16,1,0.3,1)]'}`}
          />

          {/* Soft Luminous Outer Aura Halo Hugging the Hovered Rim */}
          <circle
            cx={0}
            cy={0}
            r={rNode + Math.max(2.2, rNode * 0.13)}
            fill="none"
            stroke={activeBright}
            strokeOpacity={isHovered ? 0.62 : 0}
            strokeWidth={Math.max(3.6, rNode * 0.26)}
            className={`pointer-events-none ${reducedMotion ? '' : 'transition-opacity duration-150 ease-[cubic-bezier(0.16,1,0.3,1)]'}`}
          />

          {/* Hit target cushion */}
          <circle cx={0} cy={0} r={rNode + 6} fill="transparent" />

          {/* Style-specific Outer Node Frame */}
          {styleId === 'futuristic' ? (
            <>
              <path
                d={chamferedOctagonPathD(0, 0, rNode * 1.04, 22.5)}
                fill={isHovered ? themeSectorHover || 'rgba(18, 8, 28, 0.98)' : themeSectorNormal || 'rgba(3, 3, 6, 0.97)'}
                stroke={isHovered ? mixHex(activeBright, '#ffffff', 0.28) : idleStroke}
                strokeWidth={isHovered ? 2.15 : isAddSlot ? 1.1 : 1.3}
                strokeDasharray={isAddSlot && !isHovered ? '3.5 2.5' : undefined}
                className={reducedMotion ? '' : 'transition-[fill,stroke,stroke-width] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)]'}
              />
              <path
                d={chamferedOctagonPathD(0, 0, innerRingR * 1.02, 22.5)}
                fill={activeAccent}
                fillOpacity={isHovered ? 0.2 : 0.04}
                stroke={isHovered ? activeBright : hexToRgba(activeBright, 0.36)}
                strokeWidth={isHovered ? 0.95 : 0.7}
                className="pointer-events-none"
              />
              {/* 4 Corner HUD Target Lock-on Brackets */}
              {[0, 90, 180, 270].map((deg) => {
                const br = rNode + 2.4;
                return (
                  <path
                    key={deg}
                    d={`M ${-br * 0.36} ${-br} L ${-br} ${-br} L ${-br} ${-br * 0.36}`}
                    transform={`rotate(${deg})`}
                    fill="none"
                    stroke={isHovered ? activeHighlight : hexToRgba(activeBright, 0.5)}
                    strokeWidth={isHovered ? 1.4 : 0.9}
                    strokeLinecap="square"
                    className="pointer-events-none"
                  />
                );
              })}
            </>
          ) : styleId === 'steampunk' ? (
            <>
              {/* Notched Clockwork Cog Bezel */}
              <path
                d={gearCirclePathD(0, 0, rNode + 2.2, rNode - 0.6, 12, 15)}
                fill={isHovered ? themeSectorHover || 'rgba(18, 8, 28, 0.98)' : themeSectorNormal || 'rgba(3, 3, 6, 0.97)'}
                stroke={isHovered ? mixHex(activeBright, '#ffffff', 0.28) : idleStroke}
                strokeWidth={isHovered ? 1.85 : isAddSlot ? 1.05 : 1.25}
                strokeLinejoin="round"
                className={reducedMotion ? '' : 'transition-[fill,stroke,stroke-width] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)]'}
              />
              <circle
                cx={0}
                cy={0}
                r={Math.max(2, rNode - 2.4)}
                fill={activeAccent}
                fillOpacity={isHovered ? 0.22 : 0.05}
                stroke={isHovered ? activeBright : hexToRgba(activeBright, 0.44)}
                strokeWidth={0.95}
                className="pointer-events-none"
              />
              {/* 4 Diagonal Brass Rivet Studs */}
              {[45, 135, 225, 315].map((deg) => {
                const rad = (deg * Math.PI) / 180;
                const rr = rNode - 1.6;
                return (
                  <circle
                    key={deg}
                    cx={Math.cos(rad) * rr}
                    cy={Math.sin(rad) * rr}
                    r={Math.max(0.95, rNode * 0.055)}
                    fill={isHovered ? activeHighlight : brightSilver}
                    opacity={isHovered ? 0.95 : 0.72}
                    className="pointer-events-none"
                  />
                );
              })}
            </>
          ) : styleId === 'minimalistic' ? (
            <>
              <circle
                cx={0}
                cy={0}
                r={rNode}
                fill={isHovered ? themeSectorHover || 'rgba(18, 8, 28, 0.98)' : themeSectorNormal || 'rgba(3, 3, 6, 0.97)'}
                stroke={isHovered ? mixHex(activeBright, '#ffffff', 0.28) : idleStroke}
                strokeWidth={isHovered ? 2.0 : isAddSlot ? 1.0 : 1.15}
                strokeDasharray={isAddSlot && !isHovered ? '3.5 2.5' : undefined}
                className={reducedMotion ? '' : 'transition-[fill,stroke,stroke-width] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)]'}
              />
              <circle
                cx={0}
                cy={0}
                r={Math.max(2, rNode - 1.5)}
                fill={activeAccent}
                fillOpacity={isHovered ? 0.18 : 0.025}
                className="pointer-events-none"
              />
            </>
          ) : styleId === 'soulslike' ? (
            <>
              <circle
                cx={0}
                cy={0}
                r={rNode}
                fill={isHovered ? themeSectorHover || 'rgba(18, 8, 28, 0.98)' : themeSectorNormal || 'rgba(3, 3, 6, 0.97)'}
                stroke={isHovered ? mixHex(activeBright, '#ffffff', 0.28) : idleStroke}
                strokeWidth={isHovered ? 2.25 : isAddSlot ? 1.1 : 1.4}
                strokeDasharray={isAddSlot && !isHovered ? '3.5 2.5' : undefined}
                className={reducedMotion ? '' : 'transition-[fill,stroke,stroke-width] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)]'}
              />
              <circle
                cx={0}
                cy={0}
                r={Math.max(2, rNode - 1.5)}
                fill={activeAccent}
                fillOpacity={isHovered ? 0.22 : 0.04}
                className="pointer-events-none"
              />
              <circle
                cx={0}
                cy={0}
                r={innerRingR}
                fill="none"
                stroke={isHovered ? activeBright : hexToRgba(activeBright, 0.42)}
                strokeWidth={0.95}
              />
              {/* 4 Gothic Cardinal Diamond Spurs */}
              {[0, 90, 180, 270].map((deg) => (
                <path
                  key={deg}
                  d={`M 0 ${-(rNode + 3.8)} L 2.2 ${-rNode} L 0 ${-(rNode - 2.6)} L -2.2 ${-rNode} Z`}
                  transform={`rotate(${deg})`}
                  fill="rgba(4, 4, 8, 0.96)"
                  stroke={isHovered ? activeHighlight : hexToRgba(brightSilver, 0.72)}
                  strokeWidth={0.95}
                  className="pointer-events-none"
                />
              ))}
            </>
          ) : (
            <>
              {/* Arcana: Outer Sigil Circle + Dashed Inner Border + Engraved Cardinal Marks */}
              <circle
                cx={0}
                cy={0}
                r={rNode}
                fill={isHovered ? themeSectorHover || 'rgba(18, 8, 28, 0.98)' : themeSectorNormal || 'rgba(3, 3, 6, 0.97)'}
                stroke={isHovered ? mixHex(activeBright, '#ffffff', 0.28) : idleStroke}
                strokeWidth={isHovered ? 2.25 : isAddSlot ? 1.1 : 1.3}
                strokeDasharray={isAddSlot && !isHovered ? '3.5 2.5' : undefined}
                className={reducedMotion ? '' : 'transition-[fill,stroke,stroke-width] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)]'}
              />
              <circle
                cx={0}
                cy={0}
                r={Math.max(2, rNode - 1.5)}
                fill={activeAccent}
                fillOpacity={isHovered ? 0.22 : 0.04}
                className="pointer-events-none"
              />
              <circle
                cx={0}
                cy={0}
                r={innerRingR}
                fill="none"
                stroke={isHovered ? activeBright : hexToRgba(activeBright, 0.34)}
                strokeWidth={isHovered ? 1.05 : 0.85}
                strokeDasharray="2.4 2.2"
              />
              <line x1={0} y1={-(rNode + 1.5)} x2={0} y2={-(rNode - 2.2)} stroke={isHovered ? activeHighlight : hexToRgba(brightSilver, 0.48)} strokeWidth={1} />
              <line x1={0} y1={rNode - 2.2} x2={0} y2={rNode + 1.5} stroke={isHovered ? activeHighlight : hexToRgba(brightSilver, 0.48)} strokeWidth={1} />
              <line x1={-(rNode + 1.5)} y1={0} x2={-(rNode - 2.2)} y2={0} stroke={isHovered ? activeHighlight : hexToRgba(brightSilver, 0.48)} strokeWidth={1} />
              <line x1={rNode - 2.2} y1={0} x2={rNode + 1.5} y2={0} stroke={isHovered ? activeHighlight : hexToRgba(brightSilver, 0.48)} strokeWidth={1} />
            </>
          )}

          {/* Folder orbital pips on top-left rim (idle/folder mode) */}
          {isFolder && !isStackActive && (
            <g className="pointer-events-none">
              <circle cx={-rNode * 0.72} cy={-rNode * 0.72} r={Math.max(1.5, rNode * 0.09)} fill={isHovered ? activeHighlight : activeAccent} />
              <circle cx={-rNode * 0.5} cy={-rNode * 0.88} r={Math.max(1.0, rNode * 0.06)} fill={isHovered ? activeHighlight : brightSilver} opacity={0.8} />
            </g>
          )}

          {/* RDR Stacked Item Pager Arc Pips & Flanking Chevrons */}
          {hasStackChildren && stackPipCount > 1 && isStackActive && (
            <g className="pointer-events-none">
              {Array.from({ length: stackPipCount }).map((_, pipIdx) => {
                const spreadDeg = Math.min(96, (stackPipCount - 1) * 18);
                const pipDeg = stackPipCount === 1 ? 0 : -spreadDeg / 2 + (pipIdx / (stackPipCount - 1)) * spreadDeg;
                const pipRad = ((pipDeg - 90) * Math.PI) / 180;
                const pipR = rNode + 4.3;
                const px = Math.cos(pipRad) * pipR;
                const py = Math.sin(pipRad) * pipR;
                const isActivePip = pipIdx === mappedActivePip;
                return (
                  <circle
                    key={pipIdx}
                    cx={px}
                    cy={py}
                    r={isActivePip ? Math.max(1.8, rNode * 0.095) : Math.max(1.1, rNode * 0.058)}
                    fill={isActivePip ? '#ffffff' : hexToRgba(activeBright, 0.45)}
                    stroke={isActivePip ? activeAccent : 'none'}
                    strokeWidth={isActivePip ? 0.7 : 0}
                  />
                );
              })}
              {/* Flanking RDR left/right cycle chevrons */}
              <path
                d={`M ${-(rNode + 3.2)} -3.2 L ${-(rNode + 6.4)} 0 L ${-(rNode + 3.2)} 3.2`}
                fill="none"
                stroke={isHovered ? activeHighlight : hexToRgba(activeBright, 0.78)}
                strokeWidth={1.35}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d={`M ${rNode + 3.2} -3.2 L ${rNode + 6.4} 0 L ${rNode + 3.2} 3.2`}
                fill="none"
                stroke={isHovered ? activeHighlight : hexToRgba(activeBright, 0.78)}
                strokeWidth={1.35}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>
          )}

          {/* Slot Icon centered cleanly inside the Sigil Node */}
          <g transform={`translate(${-iconSize / 2}, ${-iconSize / 2})`}>
            <foreignObject width={iconSize} height={iconSize} className="overflow-visible pointer-events-none">
              <div
                className="flex items-center justify-center"
                style={{
                  width: `${iconSize}px`,
                  height: `${iconSize}px`,
                  color: isHovered ? '#ffffff' : isAddSlot ? '#94a3b8' : brightSilver,
                }}
              >
                <DynamicIcon name={displayItem.icon || (isDisplayFolder ? 'Folder' : 'Circle')} size={iconSize} />
              </div>
            </foreignObject>
          </g>

          {/* Shortcut Key Micro-Rune Badge */}
          {displayItem.shortcutKey && (
            <g transform={`translate(${badgeOffset}, ${-badgeOffset})`} className="pointer-events-none">
              <circle
                cx={0}
                cy={0}
                r={badgeRadius}
                fill="rgba(6, 6, 10, 0.94)"
                stroke={isHovered ? activeBright : hexToRgba(brightSilver, 0.36)}
                strokeWidth={0.8}
              />
              <text
                x={0}
                y={0.4}
                textAnchor="middle"
                dominantBaseline="central"
                fill={isHovered ? activeHighlight : hexToRgba(brightSilver, 0.82)}
                fontSize={badgeFontSize}
                fontFamily="var(--font-mono), monospace"
                fontWeight="700"
              >
                {displayItem.shortcutKey}
              </text>
            </g>
          )}

          {/* Top micro-badge: active RDR stack index capsule (e.g. 2/4), or subtle direction hint */}
          {isStackActive ? (
            <g transform={`translate(0, ${hintYOffset - 4.2})`} className="pointer-events-none">
              <rect
                x={-Math.max(13, rNode * 0.62)}
                y={-Math.max(5.5, badgeFontSize * 0.75)}
                width={Math.max(26, rNode * 1.24)}
                height={Math.max(11, badgeFontSize * 1.5)}
                rx={Math.max(5.5, badgeFontSize * 0.75)}
                fill="rgba(4, 6, 12, 0.92)"
                stroke={isHovered ? activeHighlight : hexToRgba(activeBright, 0.65)}
                strokeWidth={0.85}
              />
              <text
                x={0}
                y={0.4}
                textAnchor="middle"
                dominantBaseline="central"
                fill="#ffffff"
                fontSize={Math.max(6.2, hintFontSize)}
                fontFamily="var(--font-mono), monospace"
                fontWeight="700"
              >
                {`${stackedIndex! + 1}/${stackedTotal}`}
              </text>
            </g>
          ) : (
            showDirectionHints &&
            !isAddSlot &&
            hintText &&
            !isDualRing && (
              <text
                x={0}
                y={hintYOffset}
                textAnchor="middle"
                dominantBaseline="central"
                fill={isHovered ? activeHighlight : 'rgba(203, 213, 225, 0.44)'}
                fontSize={hintFontSize}
                fontFamily="var(--font-mono), monospace"
                fontWeight="600"
                style={{ paintOrder: 'stroke', stroke: 'rgba(5,5,9,0.9)', strokeWidth: 2.5 }}
                className="pointer-events-none select-none"
              >
                {hasStackChildren && isHovered ? `↕ ${item.children?.length}` : hintText}
              </text>
            )
          )}

          {/* Slot Label cleanly beneath the node with dark contrast halo */}
          <text
            x={0}
            y={labelYOffset}
            textAnchor="middle"
            dominantBaseline="central"
            fill={isHovered ? '#ffffff' : isAddSlot ? 'rgba(203, 213, 225, 0.8)' : hexToRgba(textColor, 0.94)}
            fontSize={labelFontSize}
            fontWeight={isHovered ? '600' : '500'}
            letterSpacing="0.01em"
            style={{
              paintOrder: 'stroke',
              stroke: 'rgba(5, 5, 9, 0.95)',
              strokeWidth: 3.8,
              strokeLinejoin: 'round',
            }}
            className="pointer-events-none font-sans select-none"
          >
            {truncatedLabel}
          </text>
        </g>
      </g>
    </g>
  );
};

export const RadialSector = React.memo(ArcaneSigilNodeBase);
export const ArcaneSigilNode = RadialSector;
