import React, { createContext, useContext } from 'react';
import { useReducedMotion } from '../hooks/useReducedMotion';

interface MotionContextValue {
  prefersReducedMotion: boolean;
  scrollToTop: () => void;
}

const MotionContext = createContext<MotionContextValue>({
  prefersReducedMotion: false,
  scrollToTop: () => {
    if (typeof window !== 'undefined') window.scrollTo({ top: 0 });
  },
});

export const useMotion = () => useContext(MotionContext);

export const MotionProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const prefersReducedMotion = useReducedMotion();

  const scrollToTop = () => {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  return (
    <MotionContext.Provider
      value={{
        prefersReducedMotion,
        scrollToTop,
      }}
    >
      {children}
    </MotionContext.Provider>
  );
};
