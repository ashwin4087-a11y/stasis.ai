import React, { useEffect, useState, useRef } from 'react';
import { gsap, useGSAP } from '../../animations/gsap/gsapConfig';
import { useReducedMotion } from '../../hooks/useReducedMotion';

/**
 * 1. Split Editorial Text Reveal (B7 base curve: 500ms, transform + opacity only)
 */
interface BlurTextRevealProps {
  text: string;
  className?: string;
  as?: 'h1' | 'h2' | 'h3' | 'p' | 'span';
  delay?: number;
}

export const BlurTextReveal: React.FC<BlurTextRevealProps> = ({
  text,
  className = '',
  as: Tag = 'h1',
  delay = 0,
}) => {
  const containerRef = useRef<HTMLElement | null>(null);
  const prefersReducedMotion = useReducedMotion();
  const words = text.split(' ');

  useGSAP(
    () => {
      if (prefersReducedMotion || !containerRef.current) return;
      const wordSpans = containerRef.current.querySelectorAll('.rb-word');
      gsap.fromTo(
        wordSpans,
        {
          opacity: 0,
          y: 12,
        },
        {
          opacity: 1,
          y: 0,
          duration: 0.5,
          stagger: 0.04,
          delay,
          clearProps: 'transform',
        }
      );
    },
    { scope: containerRef, dependencies: [text, prefersReducedMotion] }
  );

  return (
    <Tag ref={containerRef as any} className={className}>
      {words.map((word, idx) => (
        <span key={`${word}-${idx}`} className="rb-word inline-block mr-[0.26em] last:mr-0">
          {word}
        </span>
      ))}
    </Tag>
  );
};

/**
 * 2. DecryptedText for citations & identifiers
 */
interface DecryptedTextProps {
  text: string;
  className?: string;
  speed?: number;
  animateOnHover?: boolean;
}

const LEGAL_CIPHER_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789§·/()';

export const DecryptedText: React.FC<DecryptedTextProps> = ({
  text,
  className = '',
  speed = 24,
  animateOnHover = true,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [displayText, setDisplayText] = useState<string>(text);
  const intervalRef = useRef<number | null>(null);

  const triggerDecryption = () => {
    if (prefersReducedMotion) {
      setDisplayText(text);
      return;
    }

    if (intervalRef.current) {
      window.clearInterval(intervalRef.current);
    }

    let iteration = 0;
    intervalRef.current = window.setInterval(() => {
      setDisplayText(
        text
          .split('')
          .map((char, index) => {
            if (char === ' ') return ' ';
            if (index < iteration) {
              return text[index];
            }
            return LEGAL_CIPHER_CHARS[Math.floor(Math.random() * LEGAL_CIPHER_CHARS.length)];
          })
          .join('')
      );

      iteration += 1.5;
      if (iteration >= text.length) {
        if (intervalRef.current) window.clearInterval(intervalRef.current);
        setDisplayText(text);
      }
    }, speed);
  };

  useEffect(() => {
    triggerDecryption();
    return () => {
      if (intervalRef.current) window.clearInterval(intervalRef.current);
    };
  }, [text, prefersReducedMotion]);

  return (
    <span
      onMouseEnter={animateOnHover ? triggerDecryption : undefined}
      className={`inline-block font-mono tabular-nums ${className}`}
    >
      {displayText}
    </span>
  );
};

/**
 * 3. CountUpTabular
 */
interface CountUpTabularProps {
  end: number;
  decimals?: number;
  suffix?: string;
  prefix?: string;
  duration?: number;
  className?: string;
}

export const CountUpTabular: React.FC<CountUpTabularProps> = ({
  end,
  decimals = 0,
  suffix = '',
  prefix = '',
  duration = 0.5,
  className = '',
}) => {
  const prefersReducedMotion = useReducedMotion();
  const spanRef = useRef<HTMLSpanElement | null>(null);

  useGSAP(
    () => {
      if (!spanRef.current) return;
      if (prefersReducedMotion) {
        spanRef.current.textContent = `${prefix}${end.toFixed(decimals)}${suffix}`;
        return;
      }

      const counter = { val: 0 };
      gsap.to(counter, {
        val: end,
        duration,
        onUpdate: () => {
          if (spanRef.current) {
            spanRef.current.textContent = `${prefix}${counter.val.toFixed(decimals)}${suffix}`;
          }
        },
      });
    },
    { dependencies: [end, decimals, suffix, prefix, prefersReducedMotion] }
  );

  return (
    <span ref={spanRef} className={`tabular-nums ${className}`}>
      {prefix}
      {end.toFixed(decimals)}
      {suffix}
    </span>
  );
};

/**
 * 4. Flat Surface Container (No radial spotlight gradient per B4; B7 cubic-bezier transitions only)
 */
interface SpotlightSurfaceProps extends React.HTMLAttributes<HTMLElement> {
  as?: 'div' | 'button';
  children: React.ReactNode;
  className?: string;
  type?: 'button' | 'submit' | 'reset';
}

export const SpotlightSurface: React.FC<SpotlightSurfaceProps> = ({
  as: Tag = 'div',
  children,
  className = '',
  ...rest
}) => {
  return (
    <Tag
      className={`relative overflow-hidden transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${className}`}
      {...(rest as any)}
    >
      <span className="relative z-10 block h-full">{children}</span>
    </Tag>
  );
};

/**
 * 5. Primary Action Button (B2 py-2 px-3, B7 300ms cubic-bezier, B9 active:scale-[0.98] & focus ring)
 */
interface MagneticButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  children: React.ReactNode;
}

export const MagneticButton: React.FC<MagneticButtonProps> = ({
  children,
  className = '',
  ...rest
}) => {
  return (
    <button
      className={`active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
};
