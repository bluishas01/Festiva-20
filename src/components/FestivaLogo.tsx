import React from 'react';
import { AppleMarkSVG } from './AppleIllustrations';

interface FestivaLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  inverted?: boolean;
}

export const FestivaLogo: React.FC<FestivaLogoProps> = ({
  size = 'md',
  showTagline = false,
  inverted = false,
}) => {
  const wordmarkClass =
    size === 'sm' ? 'text-xl' : size === 'lg' ? 'text-3xl' : 'text-2xl';
  const appleClass =
    size === 'sm' ? 'h-6 w-6' : size === 'lg' ? 'h-9 w-9' : 'h-7 w-7';

  return (
    <span className="inline-flex flex-col leading-none whitespace-nowrap shrink-0 select-none">
      <span className="inline-flex items-center gap-1.5">
        <AppleMarkSVG className={`${appleClass} shrink-0`} />
        <span
          className={`font-display ${wordmarkClass} font-extrabold tracking-[0.06em] ${
            inverted ? 'text-white' : 'text-[#1F1112]'
          }`}
        >
          <span className={inverted ? 'text-[#FCD5D8]' : 'text-[#C81E2B]'}>F</span>
          <span>ESTIVA</span>
        </span>
      </span>
      {showTagline && (
        <span
          className={`mt-1 text-[11px] font-medium tracking-normal ${
            inverted ? 'text-white/80' : 'text-[#6E5A58]'
          }`}
        >
          Todo para tu evento, sin complicarte.
        </span>
      )}
    </span>
  );
};

interface FestivaMonogramProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  shape?: 'square' | 'circle';
  className?: string;
}

export const FestivaMonogram: React.FC<FestivaMonogramProps> = ({
  size = 'md',
  shape = 'square',
  className = '',
}) => {
  const sizeClass =
    size === 'sm'
      ? 'h-10 w-10'
      : size === 'lg'
        ? 'h-16 w-16'
        : size === 'xl'
          ? 'h-20 w-20'
          : 'h-14 w-14';

  const iconSizeClass =
    size === 'sm'
      ? 'h-6 w-6'
      : size === 'lg'
        ? 'h-10 w-10'
        : size === 'xl'
          ? 'h-12 w-12'
          : 'h-8 w-8';

  const radiusClass =
    shape === 'circle'
      ? 'rounded-full'
      : size === 'sm'
        ? 'rounded-xl'
        : 'rounded-2xl';

  return (
    <div
      aria-hidden="true"
      className={`inline-flex items-center justify-center border border-[#B9DFBC] bg-[#EDF7EE] shrink-0 select-none ${sizeClass} ${radiusClass} ${className}`}
    >
      <AppleMarkSVG className={iconSizeClass} />
    </div>
  );
};
