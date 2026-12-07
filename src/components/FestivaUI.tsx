import React from 'react';
import { AppleMiniPair } from './AppleIllustrations';

export const FESTIVA_COLORS = {
  black: '#1F1112',
  magenta: '#C81E2B',
  magentaHover: '#A11520',
  magentaSoft: '#FDF1F2',
  leafGreen: '#2E7D32',
  leafSoft: '#EDF7EE',
  bg: '#FAF7F5',
  white: '#FFFFFF',
  gray: '#6E5A58',
  border: '#E5D7D3',
  subtle: '#F2EAE7',
} as const;

export const festivaInputClass =
  'w-full min-h-[44px] rounded-xl border border-[#E5D7D3] bg-white px-3.5 text-sm text-[#1F1112] placeholder:text-[#6E5A58] focus:border-[#C81E2B] focus:outline-none transition-colors';

export const festivaSelectClass =
  'w-full min-h-[44px] rounded-xl border border-[#E5D7D3] bg-white px-3.5 text-sm text-[#1F1112] focus:border-[#C81E2B] focus:outline-none transition-colors';

export const festivaTextareaClass =
  'w-full rounded-xl border border-[#E5D7D3] bg-white p-3.5 text-sm text-[#1F1112] placeholder:text-[#6E5A58] focus:border-[#C81E2B] focus:outline-none transition-colors';

interface FestivaCardProps extends React.HTMLAttributes<HTMLDivElement> {
  hoverable?: boolean;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

export const FestivaCard: React.FC<FestivaCardProps> = ({
  hoverable = false,
  padding = 'md',
  className = '',
  children,
  ...rest
}) => {
  const padClass =
    padding === 'none'
      ? ''
      : padding === 'sm'
        ? 'p-4'
        : padding === 'lg'
          ? 'p-6 sm:p-7'
          : 'p-5';

  return (
    <div
      className={`${hoverable ? 'festiva-card-hover' : 'festiva-card'} rounded-3xl ${padClass} ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
};

interface FestivaHighlightSectionProps {
  kicker?: string;
  title: string;
  subtitle?: string;
  rightBadge?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}

export const FestivaHighlightSection: React.FC<FestivaHighlightSectionProps> = ({
  kicker,
  title,
  subtitle,
  rightBadge,
  children,
  className = '',
}) => {
  return (
    <section
      className={`relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#A61722] via-[#88111A] to-[#560A10] text-white shadow-[0_16px_34px_rgba(126,15,24,0.22)] ${className}`}
    >
      {/* Green leaf crown strip right at the top */}
      <div className="h-2 w-full festiva-leaf-ribbon" aria-hidden="true" />

      <div className="relative p-6 sm:p-7">
        {/* Drawn apples ornament on desktop */}
        <div className="pointer-events-none hidden sm:block absolute right-5 bottom-4 opacity-95">
          <AppleMiniPair className="h-14 w-20 drop-shadow-md" />
        </div>

        {(kicker || rightBadge) && (
          <div className="flex flex-wrap items-center justify-between gap-2 pr-16 sm:pr-24">
            {kicker && (
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#C8E6C9]">
                {kicker}
              </p>
            )}
            {rightBadge}
          </div>
        )}
        <h2 className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white leading-[1.14] pr-0 sm:pr-24">
          {title}
        </h2>
        {subtitle && (
          <p className="mt-2 text-xs sm:text-sm text-[#FDE8EA] leading-relaxed max-w-2xl sm:pr-20">
            {subtitle}
          </p>
        )}
        {children && <div className="mt-5 relative z-10">{children}</div>}
      </div>
    </section>
  );
};

interface FestivaButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'dark' | 'ghost' | 'danger' | 'leaf';
  size?: 'sm' | 'md' | 'lg';
}

export const FestivaButton: React.FC<FestivaButtonProps> = ({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  type = 'button',
  ...rest
}) => {
  const sizeClass =
    size === 'sm'
      ? 'min-h-[38px] rounded-xl px-3.5 py-1.5 text-xs'
      : size === 'lg'
        ? 'min-h-[50px] rounded-2xl px-7 py-3 text-sm'
        : 'min-h-[44px] rounded-2xl px-5 py-2.5 text-xs sm:text-sm';

  const variantClass =
    variant === 'primary'
      ? 'bg-[#C81E2B] text-white hover:bg-[#A11520] font-bold shadow-xs'
      : variant === 'secondary'
        ? 'border-[1.5px] border-[#C81E2B] bg-white text-[#9E1420] hover:bg-[#C81E2B] hover:text-white font-bold'
        : variant === 'dark'
          ? 'bg-[#2E7D32] text-white hover:bg-[#1B5E20] font-bold shadow-xs'
          : variant === 'leaf'
            ? 'bg-[#2E7D32] text-white hover:bg-[#1B5E20] font-bold shadow-xs'
            : variant === 'danger'
              ? 'border border-red-200 bg-red-50 text-red-800 hover:bg-red-100 font-semibold'
              : 'border border-[#E5D7D3] bg-white text-[#1F1112] hover:bg-[#FDF1F2] font-semibold';

  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-55 whitespace-nowrap ${sizeClass} ${variantClass} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
};

interface FestivaSectionHeaderProps {
  kicker?: string;
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}

export const FestivaSectionHeader: React.FC<FestivaSectionHeaderProps> = ({
  kicker,
  title,
  subtitle,
  action,
}) => {
  return (
    <div className="border-t-4 border-[#2E7D32] rounded-t-2xl bg-white/80 px-4 sm:px-5 pt-4 pb-5 border-b border-x border-[#E5D7D3] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
      <div>
        {kicker && (
          <p className="text-xs font-bold uppercase tracking-[0.08em] text-[#2E7D32]">
            {kicker}
          </p>
        )}
        <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-[#1F1112]">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-1 text-xs sm:text-sm text-[#6E5A58] max-w-2xl">
            {subtitle}
          </p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
};

export type StatusTone = 'neutral' | 'magenta' | 'dark' | 'success' | 'warning' | 'danger';

const STATUS_TONE_CLASSES: Record<StatusTone, string> = {
  neutral: 'border-[#E5D7D3] bg-[#FAF7F5] text-[#6E5A58]',
  magenta: 'border-[#C81E2B]/30 bg-[#FDF1F2] text-[#A11520]',
  dark: 'border-[#7E0F18] bg-[#7E0F18] text-white',
  success: 'border-[#B9DFBC] bg-[#EDF7EE] text-[#1B5E20]',
  warning: 'border-amber-200 bg-amber-50 text-amber-800',
  danger: 'border-red-200 bg-red-50 text-red-800',
};

export const FestivaStatusBadge: React.FC<{
  tone?: StatusTone;
  children: React.ReactNode;
  className?: string;
}> = ({ tone = 'neutral', children, className = '' }) => {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${STATUS_TONE_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
};

export const FestivaStatCard: React.FC<{
  label: string;
  value: string | number;
  icon?: React.ReactNode;
  hint?: string;
  valueTone?: 'default' | 'magenta' | 'success' | 'warning';
}> = ({ label, value, icon, hint, valueTone = 'default' }) => {
  const toneClass =
    valueTone === 'magenta'
      ? 'text-[#C81E2B]'
      : valueTone === 'success'
        ? 'text-[#2E7D32]'
        : valueTone === 'warning'
          ? 'text-amber-700'
          : 'text-[#1F1112]';

  return (
    <div className="festiva-card overflow-hidden rounded-2xl">
      <div className="h-1 w-full bg-[#2E7D32]" aria-hidden="true" />
      <div className="p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-medium text-[#6E5A58] truncate">{label}</p>
          {icon}
        </div>
        <p className={`mt-2 font-mono text-xl sm:text-2xl font-bold tabular-nums truncate ${toneClass}`}>
          {value}
        </p>
        {hint && <p className="mt-0.5 text-[11px] font-semibold text-[#C81E2B]">{hint}</p>}
      </div>
    </div>
  );
};
