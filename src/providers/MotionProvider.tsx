import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type Lenis from 'lenis';
import { createLenisInstance, LenisController } from '../animations/lenis/lenisConfig';
import { useReducedMotion } from '../hooks/useReducedMotion';

interface MotionContextValue {
  prefersReducedMotion: boolean;
  scrollToTop: () => void;
  lenis: Lenis | null;
  setSmoothScrollEnabled: (enabled: boolean) => void;
}

const MotionContext = createContext<MotionContextValue>({
  prefersReducedMotion: false,
  scrollToTop: () => {
    if (typeof window !== 'undefined') window.scrollTo({ top: 0 });
  },
  lenis: null,
  setSmoothScrollEnabled: () => {},
});

export const useMotion = () => useContext(MotionContext);

export const MotionProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const controllerRef = useRef<LenisController | null>(null);
  const [lenisInstance, setLenisInstance] = useState<Lenis | null>(null);
  const [smoothScrollEnabled, setSmoothScrollEnabledState] = useState<boolean>(false);

  const setSmoothScrollEnabled = useCallback((enabled: boolean) => {
    setSmoothScrollEnabledState(enabled);
  }, []);

  useEffect(() => {
    if (!smoothScrollEnabled || prefersReducedMotion) {
      if (controllerRef.current) {
        controllerRef.current.destroy();
        controllerRef.current = null;
        setLenisInstance(null);
      }
      return;
    }

    const controller = createLenisInstance();
    controllerRef.current = controller;
    setLenisInstance(controller.lenis);

    return () => {
      controller.destroy();
      controllerRef.current = null;
      setLenisInstance(null);
    };
  }, [smoothScrollEnabled, prefersReducedMotion]);

  const scrollToTop = useCallback(() => {
    if (controllerRef.current && !prefersReducedMotion) {
      controllerRef.current.lenis.scrollTo(0, { duration: 0.65 });
    } else if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [prefersReducedMotion]);

  return (
    <MotionContext.Provider
      value={{
        prefersReducedMotion,
        scrollToTop,
        lenis: lenisInstance,
        setSmoothScrollEnabled,
      }}
    >
      {children}
    </MotionContext.Provider>
  );
};
