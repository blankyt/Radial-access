import React, { useEffect, useId, useRef } from 'react';
import { hexToRgba, mixHex } from '../../utils/themeConfig';

export type ArcaneInnerHubState =
  | 'opening'
  | 'open'
  | 'hovering'
  | 'pending-folder'
  | 'closing';

export interface ArcaneInnerHubSigilProps {
  /** Overall diameter (px) of the hub SVG */
  size: number;
  /** Current menu state driving rotation velocity and pulse cadence */
  menuState: ArcaneInnerHubState;
  /** Primary arcane accent hex color */
  accentColor?: string;
  /** Bright highlight hex color */
  accentBright?: string;
  /** Angle (degrees, 0 = 12 o'clock, clockwise) of the hovered slot */
  hoveredAngleDeg?: number | null;
  /** Optional custom radial logo image URL framed inside the core */
  customLogoUrl?: string;
  /** Whether center core should dim slightly to foreground hovered item icon/label */
  dimCoreForLabel?: boolean;
  /** Respect reduced motion preference */
  reducedMotion?: boolean;
}

const SPEED_MULTIPLIERS: Record<ArcaneInnerHubState, { spin: number; pulse: number }> = {
  opening: { spin: 1.85, pulse: 1.5 },
  open: { spin: 1.0, pulse: 1.0 },
  hovering: { spin: 2.85, pulse: 2.25 },
  'pending-folder': { spin: 4.1, pulse: 3.1 },
  closing: { spin: 0, pulse: 0 },
};

const RADIAL_ORIGIN_STYLE: React.CSSProperties = {
  transformBox: 'view-box',
  transformOrigin: '0px 0px',
};

function updateElementPlaybackRate(el: SVGElement | null, rate: number, paused: boolean) {
  if (!el || typeof el.getAnimations !== 'function') return;
  const animations = el.getAnimations();
  for (let i = 0; i < animations.length; i++) {
    const anim = animations[i];
    if (paused) {
      if (anim.playState === 'running') {
        anim.pause();
      }
      continue;
    }
    if (anim.playState === 'paused') {
      anim.play();
    }
    if (typeof anim.updatePlaybackRate === 'function') {
      anim.updatePlaybackRate(rate);
    } else {
      anim.playbackRate = rate;
    }
  }
}

/**
 * Multi-layered animated SVG alchemical sigil for the RadialMenuOverlay inner hub.
 * Replaces the static center icon with four counter-rotating concentric geometric layers
 * and a breathing core aura whose angular velocity and pulse smoothly accelerate on hover.
 */
export const ArcaneInnerHubSigil: React.FC<ArcaneInnerHubSigilProps> = ({
  size,
  menuState,
  accentColor = '#7b4fb0',
  accentBright = '#c09cf2',
  hoveredAngleDeg = null,
  customLogoUrl,
  dimCoreForLabel = false,
  reducedMotion = false,
}) => {
  const uid = useId().replace(/:/g, '');
  const auraGradId = `arcane-hub-aura-${uid}`;
  const coreClipId = `arcane-hub-core-clip-${uid}`;

  const outerRingRef = useRef<SVGGElement>(null);
  const middleSealRef = useRef<SVGGElement>(null);
  const innerOrbitalRef = useRef<SVGGElement>(null);
  const coreCrossRef = useRef<SVGGElement>(null);
  const pulseLayerRef = useRef<SVGGElement>(null);

  const isHovering = menuState === 'hovering' || menuState === 'pending-folder';
  const isPendingFolder = menuState === 'pending-folder';
  const isClosing = menuState === 'closing';
  const isAnimating = !reducedMotion && !isClosing;

  // Smoothly shift CSS animation playback rates on state change without angle snapping
  useEffect(() => {
    const { spin, pulse } = SPEED_MULTIPLIERS[menuState];
    const shouldPause = reducedMotion || isClosing || spin === 0;

    updateElementPlaybackRate(outerRingRef.current, spin, shouldPause);
    updateElementPlaybackRate(middleSealRef.current, spin, shouldPause);
    updateElementPlaybackRate(innerOrbitalRef.current, spin * 1.12, shouldPause);
    updateElementPlaybackRate(coreCrossRef.current, spin, shouldPause);
    updateElementPlaybackRate(pulseLayerRef.current, pulse, shouldPause);

    const rotLayers = [
      outerRingRef.current,
      middleSealRef.current,
      innerOrbitalRef.current,
      coreCrossRef.current,
      pulseLayerRef.current,
    ];
    for (let i = 0; i < rotLayers.length; i++) {
      const layer = rotLayers[i];
      if (layer) {
        layer.style.willChange = isAnimating ? 'transform, opacity' : 'auto';
      }
    }

    return () => {
      for (let i = 0; i < rotLayers.length; i++) {
        const layer = rotLayers[i];
        if (layer) {
          layer.style.willChange = 'auto';
        }
      }
    };
  }, [menuState, reducedMotion, isClosing, isAnimating]);

  const degreeTicks = React.useMemo(() => {
    const ticks: { x1: number; y1: number; x2: number; y2: number; major: boolean }[] = [];
    for (let i = 0; i < 24; i++) {
      const rad = ((i * 15 - 90) * Math.PI) / 180;
      const major = i % 6 === 0;
      const medium = !major && i % 2 === 0;
      const rOuter = 46.8;
      const rInner = major ? 41.6 : medium ? 43.4 : 44.8;
      ticks.push({
        x1: Number((Math.cos(rad) * rOuter).toFixed(2)),
        y1: Number((Math.sin(rad) * rOuter).toFixed(2)),
        x2: Number((Math.cos(rad) * rInner).toFixed(2)),
        y2: Number((Math.sin(rad) * rInner).toFixed(2)),
        major,
      });
    }
    return ticks;
  }, []);

  const highlightColor = mixHex(accentBright, '#ffffff', 0.44);
  const silverEtched = mixHex('#e2e8f0', accentBright, 0.42);
  const primaryStroke = isHovering ? accentBright : hexToRgba(silverEtched, 0.86);
  const secondaryStroke = isPendingFolder
    ? highlightColor
    : isHovering
    ? accentBright
    : hexToRgba(accentBright, 0.78);
  const ringOpacity = dimCoreForLabel ? 0.85 : 1;

  return (
    <svg
      width={size}
      height={size}
      viewBox="-50 -50 100 100"
      className="pointer-events-none overflow-visible select-none"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={auraGradId} cx="50%" cy="50%" r="50%">
          <stop
            offset="0%"
            stopColor={accentBright}
            stopOpacity={isPendingFolder ? 0.62 : isHovering ? 0.5 : 0.34}
          />
          <stop
            offset="54%"
            stopColor={accentColor}
            stopOpacity={isHovering ? 0.3 : 0.16}
          />
          <stop offset="100%" stopColor={accentColor} stopOpacity="0" />
        </radialGradient>

        {customLogoUrl && (
          <clipPath id={coreClipId}>
            <circle cx="0" cy="0" r="10.5" />
          </clipPath>
        )}
      </defs>

      {/* Breathing Core Aura & Energy Halo */}
      <g
        ref={pulseLayerRef}
        className={isAnimating ? 'arcane-sigil-core-pulse' : undefined}
        style={RADIAL_ORIGIN_STYLE}
      >
        <circle cx="0" cy="0" r="46" fill={`url(#${auraGradId})`} />
        <circle
          cx="0"
          cy="0"
          r="48.2"
          fill="none"
          stroke={secondaryStroke}
          strokeWidth={isHovering ? 1.1 : 0.75}
          strokeOpacity={isHovering ? 0.65 : 0.28}
          strokeDasharray="8 5 2 5"
        />
      </g>

      {/* Layer 1: Outer Alchemical Astrolabe Degree Ring (Clockwise) */}
      <g
        ref={outerRingRef}
        className={isAnimating ? 'arcane-sigil-spin-cw' : undefined}
        style={{ ...RADIAL_ORIGIN_STYLE, opacity: ringOpacity }}
      >
        <circle
          cx="0"
          cy="0"
          r="46.8"
          fill="none"
          stroke={primaryStroke}
          strokeWidth="0.95"
          strokeOpacity={isHovering ? 0.78 : 0.46}
        />
        <circle
          cx="0"
          cy="0"
          r="41.4"
          fill="none"
          stroke={secondaryStroke}
          strokeWidth="0.7"
          strokeOpacity={isHovering ? 0.55 : 0.3}
        />

        {degreeTicks.map((t, idx) => (
          <line
            key={idx}
            x1={t.x1}
            y1={t.y1}
            x2={t.x2}
            y2={t.y2}
            stroke={t.major ? accentBright : primaryStroke}
            strokeWidth={t.major ? 1.1 : 0.65}
            strokeOpacity={t.major ? 0.85 : 0.42}
          />
        ))}

        {/* Diagonal diamond Sol pips at 45°/135°/225°/315° */}
        {[45, 135, 225, 315].map((deg) => (
          <g key={deg} transform={`rotate(${deg}) translate(0, -44.1)`}>
            <path
              d="M 0 -1.9 L 1.5 0 L 0 1.9 L -1.5 0 Z"
              fill={isHovering ? accentBright : silverEtched}
              fillOpacity={isHovering ? 0.92 : 0.68}
            />
          </g>
        ))}
      </g>

      {/* Layer 2: Counter-Rotating Alchemical Hexagram (Ignis △ + Aqua ▽) */}
      <g
        ref={middleSealRef}
        className={isAnimating ? 'arcane-sigil-spin-ccw' : undefined}
        style={{ ...RADIAL_ORIGIN_STYLE, opacity: dimCoreForLabel ? 0.32 : 0.94 }}
      >
        {/* Upward Fire Triangle (Ignis) */}
        <polygon
          points="0,-35.2 30.5,17.6 -30.5,17.6"
          fill="none"
          stroke={primaryStroke}
          strokeWidth="0.95"
          strokeOpacity={isHovering ? 0.85 : 0.5}
          strokeLinejoin="round"
        />
        {/* Inverted Water Triangle (Aqua) */}
        <polygon
          points="0,35.2 30.5,-17.6 -30.5,-17.6"
          fill="none"
          stroke={secondaryStroke}
          strokeWidth="0.95"
          strokeOpacity={isHovering ? 0.88 : 0.54}
          strokeLinejoin="round"
        />
        {/* Inscribed dotted transmutation circle */}
        <circle
          cx="0"
          cy="0"
          r="28.2"
          fill="none"
          stroke={secondaryStroke}
          strokeWidth="0.7"
          strokeDasharray="2.2 3.4"
          strokeOpacity={isHovering ? 0.72 : 0.38}
        />

        {/* 6 Seal Vertex Nodes */}
        {[0, 60, 120, 180, 240, 300].map((deg) => (
          <g key={deg} transform={`rotate(${deg}) translate(0, -35.2)`}>
            <circle
              cx="0"
              cy="0"
              r="1.55"
              fill="rgba(7, 6, 12, 0.95)"
              stroke={deg % 120 === 0 ? primaryStroke : accentBright}
              strokeWidth="0.9"
            />
          </g>
        ))}
      </g>

      {/* Directional Reticle Indicator aligned toward currently hovered slot */}
      {isHovering && hoveredAngleDeg !== null && (
        <g
          transform={`rotate(${hoveredAngleDeg})`}
          style={{
            ...RADIAL_ORIGIN_STYLE,
            transition: reducedMotion ? 'none' : 'transform 130ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
        >
          <path
            d="M -6.5 -47.2 A 47.6 47.6 0 0 1 6.5 -47.2"
            fill="none"
            stroke={highlightColor}
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <polygon
            points="0,-51.2 2.4,-46.4 -2.4,-46.4"
            fill={highlightColor}
          />
        </g>
      )}

      {/* High-contrast OLED black veil when foregrounding hovered item icon/text or subfolder Back hub */}
      {dimCoreForLabel && (
        <circle
          cx="0"
          cy="0"
          r="33"
          fill="rgba(0, 0, 0, 0.9)"
        />
      )}

      {/* Layers 3 & 4: Inner Tri-Prima Orbital Ring & Central Philosopher's Core */}
      <g
        style={{
          opacity: dimCoreForLabel ? 0.11 : 1,
          transition: reducedMotion ? 'none' : 'opacity 140ms ease-out',
        }}
      >
        {/* Layer 3: Tri-Prima Escapement Ring (Clockwise) */}
        <g
          ref={innerOrbitalRef}
          className={isAnimating ? 'arcane-sigil-spin-inner-cw' : undefined}
          style={RADIAL_ORIGIN_STYLE}
        >
          <circle
            cx="0"
            cy="0"
            r="20.6"
            fill="rgba(11, 9, 18, 0.84)"
            stroke={secondaryStroke}
            strokeWidth="1.05"
          />
          <circle
            cx="0"
            cy="0"
            r="16.2"
            fill="none"
            stroke={primaryStroke}
            strokeWidth="0.7"
            strokeOpacity="0.45"
          />

          {/* 8 Escapement Gear-Notch Ticks (nodding cleanly to the interactive Settings core) */}
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
            <line
              key={deg}
              x1="0"
              y1="-16.4"
              x2="0"
              y2="-19.4"
              transform={`rotate(${deg})`}
              stroke={deg % 90 === 0 ? accentBright : primaryStroke}
              strokeWidth={deg % 90 === 0 ? 1.15 : 0.8}
              strokeOpacity="0.75"
            />
          ))}

          {/* 3 Orbiting Tri-Prima Alchemical Nodes (Sol, Luna, Salt) */}
          {[0, 120, 240].map((deg, idx) => (
            <g key={deg} transform={`rotate(${deg}) translate(0, -20.6)`}>
              <circle
                cx="0"
                cy="0"
                r="2.1"
                fill="rgba(7, 6, 12, 0.96)"
                stroke={idx === 0 ? highlightColor : accentBright}
                strokeWidth="0.95"
              />
              <circle cx="0" cy="0" r="0.7" fill={highlightColor} />
            </g>
          ))}
        </g>

        {/* Layer 4: Central Philosopher's Stone Core (Counter-Clockwise) */}
        <g
          ref={coreCrossRef}
          className={isAnimating ? 'arcane-sigil-spin-core-ccw' : undefined}
          style={RADIAL_ORIGIN_STYLE}
        >
          {customLogoUrl ? (
            <>
              <image
                href={customLogoUrl}
                x="-10.5"
                y="-10.5"
                width="21"
                height="21"
                clipPath={`url(#${coreClipId})`}
                preserveAspectRatio="xMidYMid slice"
              />
              <circle
                cx="0"
                cy="0"
                r="10.8"
                fill="none"
                stroke={accentBright}
                strokeWidth="1.05"
              />
            </>
          ) : (
            <>
              {/* Inscribed Alchemical Squared-Circle Emblem */}
              <rect
                x="-7.4"
                y="-7.4"
                width="14.8"
                height="14.8"
                transform="rotate(45)"
                fill="none"
                stroke={primaryStroke}
                strokeWidth="0.95"
                strokeOpacity="0.82"
              />
              <polygon
                points="0,-9.8 8.5,5 -8.5,5"
                fill="none"
                stroke={accentBright}
                strokeWidth="0.85"
                strokeOpacity="0.78"
                strokeLinejoin="round"
              />
              <circle
                cx="0"
                cy="0"
                r="5.2"
                fill={hexToRgba(accentColor, 0.26)}
                stroke={accentBright}
                strokeWidth="1.05"
              />
              {/* Radiant 4-point Core Cross */}
              <path
                d="M -11.5 0 L -5.5 0 M 5.5 0 L 11.5 0 M 0 -11.5 L 0 -5.5 M 0 5.5 L 0 11.5"
                stroke={highlightColor}
                strokeWidth="0.95"
                strokeLinecap="round"
                strokeOpacity="0.88"
              />
              <circle cx="0" cy="0" r="1.85" fill={highlightColor} />
            </>
          )}
        </g>
      </g>
    </svg>
  );
};
