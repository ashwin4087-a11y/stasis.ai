import React from 'react';

export interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  tone?: 'dark' | 'light';
  onClick?: () => void;
  className?: string;
  ariaLabel?: string;
}

const SIZE_CLASSES: Record<NonNullable<BrandLogoProps['size']>, string> = {
  sm: 'h-6 w-auto object-contain',
  md: 'h-8 w-auto object-contain',
  lg: 'h-10 w-auto object-contain',
  xl: 'h-12 w-auto object-contain',
};

/**
 * Official STASIS.ai BrandLogo component.
 * Uses the exact supplied PNG asset at /assets/stasis-logo.png with object-contain,
 * preserving original proportions, symbol geometry, typography, and transparent background.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 'md',
  tone = 'dark',
  onClick,
  className = '',
  ariaLabel = 'STASIS.ai home',
}) => {
  const markSize = size === 'sm' ? 18 : size === 'lg' ? 28 : size === 'xl' ? 32 : 22;
  const imageElement =
    tone === 'light' ? (
      <span className="inline-flex items-center gap-2 select-none">
        <BrandMark size={markSize} />
        <span className="title-3 font-semibold tracking-tight text-[var(--text-primary)]">
          STASIS.ai
        </span>
      </span>
    ) : (
      <img
        src="/assets/stasis-logo.png"
        alt="STASIS.ai"
        className={`${SIZE_CLASSES[size]} select-none`}
        draggable={false}
      />
    );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={ariaLabel}
        className={`inline-flex items-center shrink-0 cursor-pointer active:scale-[0.98] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)] rounded-md ${className}`}
      >
        {imageElement}
      </button>
    );
  }

  return (
    <div className={`inline-flex items-center shrink-0 ${className}`}>
      {imageElement}
    </div>
  );
};

/**
 * Compact square split-folio emblem mark matching the STASIS.ai brand mark
 * without repeating the horizontal wordmark text inside conversation turns.
 */
export const BrandMark: React.FC<{ size?: number; className?: string }> = ({
  size = 24,
  className = '',
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 36 36"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    className={`shrink-0 select-none ${className}`}
  >
    <path
      d="M4 9C4 6.23858 6.23858 4 9 4H16.5V30H9C6.23858 30 4 27.7614 4 25V9Z"
      fill="#244C40"
    />
    <rect x="7.2" y="9.5" width="6.8" height="2.1" rx="1.05" fill="#F5F1E8" />
    <rect x="7.2" y="14.2" width="6.8" height="2.1" rx="1.05" fill="#F5F1E8" />
    <rect x="7.2" y="18.9" width="6.8" height="2.1" rx="1.05" fill="#F5F1E8" />
    <rect x="7.2" y="23.6" width="6.8" height="2.1" rx="1.05" fill="#F5F1E8" />
    <path
      d="M19.5 6.5H27C29.7614 6.5 32 8.73858 32 11.5V27.5C32 30.2614 29.7614 32.5 27 32.5H19.5V6.5Z"
      fill="#E8DDC5"
    />
    <rect x="22" y="11.5" width="6.8" height="2.1" rx="1.05" fill="#29362F" />
    <rect x="22" y="16.2" width="6.8" height="2.1" rx="1.05" fill="#29362F" />
    <rect x="22" y="20.9" width="6.8" height="2.1" rx="1.05" fill="#29362F" />
    <rect x="22" y="25.6" width="6.8" height="2.1" rx="1.05" fill="#29362F" />
    <circle cx="18" cy="18.5" r="2.75" fill="#C49A6C" />
  </svg>
);
