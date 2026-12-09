import React from 'react';

interface FestivaMarkProps {
  className?: string;
}

export const FestivaMarkSVG: React.FC<FestivaMarkProps> = ({ className = 'h-7 w-7' }) => (
  <svg
    viewBox="0 0 512 512"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <rect x="24" y="24" width="464" height="464" rx="112" fill="#1F1112" />
    <rect x="24" y="24" width="464" height="464" rx="112" stroke="#2E7D32" strokeWidth="18" />
    <path
      d="M168 136H346V194H228V242H316V298H228V386H168V136Z"
      fill="#FAF7F5"
    />
    <circle cx="332" cy="346" r="44" fill="#C81E2B" stroke="#E8B968" strokeWidth="14" />
  </svg>
);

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
  const markClass =
    size === 'sm' ? 'h-6 w-6' : size === 'lg' ? 'h-9 w-9' : 'h-7 w-7';

  return (
    <span className="inline-flex flex-col leading-none whitespace-nowrap shrink-0 select-none">
      <span className="inline-flex items-center gap-1.5">
        <FestivaMarkSVG className={`${markClass} shrink-0`} />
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
      className={`inline-flex items-center justify-center border border-[#E5D7D3] bg-[#FDF1F2] shrink-0 select-none ${sizeClass} ${radiusClass} ${className}`}
    >
      <FestivaMarkSVG className={iconSizeClass} />
    </div>
  );
};
