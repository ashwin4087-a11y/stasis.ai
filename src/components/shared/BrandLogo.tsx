import React from 'react';

export interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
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
  onClick,
  className = '',
  ariaLabel = 'STASIS.ai home',
}) => {
  const imageElement = (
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
