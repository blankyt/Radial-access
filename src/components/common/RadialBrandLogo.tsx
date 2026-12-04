import React, { useState } from 'react';
import brandLogoImg from '../../assets/images/radial_access_logo_1796338582090.jpg';

interface RadialBrandLogoProps {
  customLogoUrl?: string;
  size?: number;
  className?: string;
  alt?: string;
}

const RadialBrandLogoFallback: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    viewBox="0 0 128 128"
    fill="none"
    className={`w-full h-full ${className}`}
    aria-hidden="true"
  >
    <circle cx="64" cy="64" r="60" fill="#07070c" />
    <circle cx="64" cy="64" r="54" stroke="#d4d4d8" strokeWidth="7" />
    <g stroke="#09090b" strokeWidth="2">
      <line x1="64" y1="6" x2="64" y2="14" />
      <line x1="64" y1="114" x2="64" y2="122" />
      <line x1="6" y1="64" x2="14" y2="64" />
      <line x1="114" y1="64" x2="122" y2="64" />
      <line x1="23" y1="23" x2="29" y2="29" />
      <line x1="99" y1="99" x2="105" y2="105" />
      <line x1="105" y1="23" x2="99" y2="29" />
      <line x1="29" y1="99" x2="23" y2="105" />
    </g>
    <path
      d="M64 26 L94 43.5 L94 84.5 L64 102 L34 84.5 L34 43.5 Z"
      stroke="#a855f7"
      strokeWidth="4"
      strokeLinejoin="round"
    />
    <polygon
      points="64,32 70,58 96,64 70,70 64,96 58,70 32,64 58,58"
      fill="#c09cf2"
    />
  </svg>
);

export const RadialBrandLogo: React.FC<RadialBrandLogoProps> = ({
  customLogoUrl,
  size = 32,
  className = '',
  alt = 'Radial Access emblem',
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const src = customLogoUrl || brandLogoImg;

  return (
    <span
      className={`inline-flex items-center justify-center rounded-full overflow-hidden bg-[#06060b] shrink-0 select-none ${className}`}
      style={{ width: size, height: size }}
    >
      {imgFailed ? (
        <RadialBrandLogoFallback />
      ) : (
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className={`w-full h-full object-cover ${customLogoUrl ? '' : 'scale-[1.18]'}`}
        />
      )}
    </span>
  );
};
