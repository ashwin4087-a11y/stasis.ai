import React, { useCallback, useEffect, useRef, useState } from 'react';
import { gsap } from '../../animations/gsap/gsapConfig';
import { useMotion } from '../../providers/MotionProvider';

export interface IntroExperienceProps {
  onComplete: () => void;
  forcePlay?: boolean;
}

const SESSION_STORAGE_KEY = 'stasis_architecture_of_evidence_intro_seen_v1';

interface DocumentParagraph {
  text?: string;
  before?: string;
  highlight?: string;
  after?: string;
}

interface IntroDocument {
  title: string;
  reference: string;
  paragraphs: DocumentParagraph[];
}

const INTRO_DOCUMENTS: IntroDocument[] = [
  {
    title: 'Fictional Establishments Act, 2023',
    reference: 'Section 12 · Page 5',
    paragraphs: [
      {
        before:
          '12. Register of employees. (1) Every registered establishment shall maintain a ',
        highlight: 'register of employees',
        after: ' in the prescribed form.',
      },
      {
        text: '(2) The register shall be kept at the place of work and produced on demand.',
      },
      { text: '(3) Entries shall be made within seven days.' },
    ],
  },
  {
    title: 'Fictional Return Rules, 2024',
    reference: 'Rule 8 · Page 7',
    paragraphs: [
      {
        before:
          '8. Annual return. (1) A registered establishment shall submit the prescribed return ',
        highlight: 'within 30 days',
        after: ' of the end of the financial year.',
      },
      { text: '(2) The return shall be signed by the employer.' },
      { text: '(3) A copy shall be retained for five years.' },
    ],
  },
  {
    title: 'Fictional Amendment Notification, 2025',
    reference: 'Paragraph 2 · Page 2',
    paragraphs: [
      {
        before: '2. Amendment of Rule 8. In Rule 8, sub rule (1), ',
        highlight: 'for “30 days”, substitute “45 days”',
        after: '.',
      },
      {
        text: '3. Commencement. This notification shall come into force on the date notified.',
      },
    ],
  },
];

export const IntroExperience: React.FC<IntroExperienceProps> = ({
  onComplete,
  forcePlay = false,
}) => {
  const { prefersReducedMotion } = useMotion();
  const [shouldRender, setShouldRender] = useState<boolean>(() => {
    if (forcePlay) return true;
    try {
      return sessionStorage.getItem(SESSION_STORAGE_KEY) !== 'true';
    } catch {
      return true;
    }
  });
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' &&
    window.matchMedia('(max-width: 767px)').matches
  );
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const beamRef = useRef<HTMLDivElement | null>(null);
  const scanRef = useRef<HTMLDivElement | null>(null);
  const linesRef = useRef<SVGSVGElement | null>(null);
  const logoRef = useRef<HTMLImageElement | null>(null);
  const taglineRef = useRef<HTMLParagraphElement | null>(null);
  const skipButtonRef = useRef<HTMLButtonElement | null>(null);
  const cardRefs = useRef<(HTMLElement | null)[]>([]);
  const highlightRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const landingHeroContentRef = useRef<HTMLElement[]>([]);
  const timelineRef = useRef<gsap.core.Timeline | null>(null);
  const skipTweenRef = useRef<gsap.core.Tween | null>(null);
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const finalizeIntro = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    if (landingHeroContentRef.current.length > 0) {
      gsap.set(landingHeroContentRef.current, {
        clearProps: 'opacity,transform',
      });
    }
    landingHeroContentRef.current = [];
    try {
      sessionStorage.setItem(SESSION_STORAGE_KEY, 'true');
    } catch {
      // Storage can be unavailable in private or embedded browsing contexts.
    }
    setShouldRender(false);
    onCompleteRef.current();
  }, []);

  const skipIntro = useCallback(() => {
    if (!shouldRender) return;
    timelineRef.current?.kill();
    timelineRef.current = null;
    if (landingHeroContentRef.current.length > 0) {
      gsap.set(landingHeroContentRef.current, {
        clearProps: 'opacity,transform',
      });
    }
    landingHeroContentRef.current = [];
    const root = containerRef.current;
    if (!root) {
      finalizeIntro();
      return;
    }
    skipTweenRef.current?.kill();
    skipTweenRef.current = gsap.to(root, {
      opacity: 0,
      duration: 0.25,
      ease: 'power2.inOut',
      onComplete: finalizeIntro,
    });
  }, [finalizeIntro, shouldRender]);

  useEffect(() => {
    const mobileQuery = window.matchMedia('(max-width: 767px)');
    const updateViewport = (event: MediaQueryListEvent) =>
      setIsMobileViewport(event.matches);
    setIsMobileViewport(mobileQuery.matches);
    mobileQuery.addEventListener('change', updateViewport);
    return () => mobileQuery.removeEventListener('change', updateViewport);
  }, []);

  useEffect(() => {
    if (!shouldRender) return;
    const previousOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    const previouslyFocused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    skipButtonRef.current?.focus({ preventScroll: true });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        skipIntro();
      } else if (event.key === 'Tab') {
        event.preventDefault();
        skipButtonRef.current?.focus({ preventScroll: true });
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.documentElement.style.overflow = previousOverflow;
      previouslyFocused?.focus({ preventScroll: true });
    };
  }, [shouldRender, skipIntro]);

  useEffect(() => {
    if (!shouldRender) {
      if (!completedRef.current) {
        completedRef.current = true;
        onCompleteRef.current();
      }
      return;
    }
    if (prefersReducedMotion) finalizeIntro();
  }, [shouldRender, prefersReducedMotion, finalizeIntro]);

  useEffect(() => {
    if (!shouldRender || prefersReducedMotion) return;
    const root = containerRef.current;
    const logo = logoRef.current;
    let cancelled = false;
    let timeline: gsap.core.Timeline | null = null;
    let paths: SVGPathElement[] = [];

    const cleanup = () => {
      cancelled = true;
      timeline?.kill();
      skipTweenRef.current?.kill();
      if (timelineRef.current === timeline) timelineRef.current = null;
      paths.forEach((path) => path.remove());
    };

    const buildTimeline = () => {
      if (cancelled) return;
      const stage = stageRef.current;
      const beam = beamRef.current;
      const scan = scanRef.current;
      const svg = linesRef.current;
      const tagline = taglineRef.current;
      const cards = cardRefs.current.slice(0, INTRO_DOCUMENTS.length);
      const highlights = highlightRefs.current.slice(0, INTRO_DOCUMENTS.length);
      const landingHeroContent = Array.from(
        document.querySelectorAll('#hero > div > *')
      ).filter((element): element is HTMLElement => element instanceof HTMLElement);

      if (
        !root ||
        !stage ||
        !beam ||
        !scan ||
        !svg ||
        !logo ||
        !tagline ||
        cards.some((card) => !card) ||
        highlights.some((highlight) => !highlight)
      ) {
        console.error('STASIS intro could not initialize its scene elements.');
        finalizeIntro();
        return;
      }

      try {
        const mobile = isMobileViewport;
        const stageWidth = mobile
          ? Math.max(240, Math.min(window.innerWidth - 32, 440))
          : 960;
        const stageHeight = mobile
          ? Math.min(480, Math.max(360, window.innerHeight - 160))
          : 480;
        const cardWidth = mobile
          ? Math.min(260, Math.max(220, stageWidth - 96))
          : 260;
        const cardHeight = mobile ? 316 : 340;
        const scales = mobile ? [0.84, 0.9, 0.84] : [0.94, 1, 0.94];
        const offset = mobile
          ? (stageWidth - cardWidth * scales[0]) / 2
          : 310;
        const positions: [number, number][] = mobile
          ? [
              [-offset, -8],
              [0, -14],
              [offset, 8],
            ]
          : [
              [-220, 18],
              [0, -14],
              [220, 22],
            ];
        const rotationY = [16, 0, -16];

        gsap.set(root, { opacity: 1 });
        Object.assign(stage.style, {
          width: `${stageWidth}px`,
          height: `${stageHeight}px`,
          marginLeft: `${-stageWidth / 2}px`,
          marginTop: `${-stageHeight / 2}px`,
        });
        svg.setAttribute('viewBox', `0 0 ${stageWidth} ${stageHeight}`);
        gsap.set(stage, {
          scale: mobile ? 1 : Math.min(1, window.innerWidth / 1000),
          transformPerspective: 1200,
        });
        gsap.set(cards, {
          width: `${cardWidth}px`,
          height: `${cardHeight}px`,
          marginLeft: `${-cardWidth / 2}px`,
          marginTop: `${-cardHeight / 2}px`,
          x: (index) => positions[index][0],
          y: (index) => positions[index][1] + 50,
          scale: (index) => scales[index],
          opacity: 0,
          rotationY: (index) => rotationY[index],
          transformPerspective: 1200,
        });
        gsap.set(highlights, {
          backgroundColor: 'rgba(197,174,131,0)',
        });
        gsap.set(logo, {
          opacity: 0,
          x: logo.offsetWidth * 0.39,
          clipPath: 'inset(0 78% 0 0)',
        });
        gsap.set(tagline, { opacity: 0, y: 8 });

        landingHeroContentRef.current = landingHeroContent;
        gsap.set(landingHeroContent, { opacity: 0, y: 18 });

        const lineReveal = { value: 0 };
        const convergence = { value: 0 };
        const pointFor = (index: number): [number, number] => {
          const highlight = highlights[index];
          const card = cards[index];
          if (!highlight || !card) {
            throw new Error('Intro evidence highlight is missing.');
          }
          const x = Number(gsap.getProperty(card, 'x')) || 0;
          const y = Number(gsap.getProperty(card, 'y')) || 0;
          const scale = Number(gsap.getProperty(card, 'scale')) || scales[index];
          return [
            stageWidth / 2 +
              x +
              (highlight.offsetLeft +
                highlight.offsetWidth / 2 -
                cardWidth / 2) *
                scale,
            stageHeight / 2 +
              y +
              (highlight.offsetTop +
                highlight.offsetHeight / 2 -
                cardHeight / 2) *
                scale,
          ];
        };
        const svgNamespace = 'http://www.w3.org/2000/svg';
        paths = [0, 1].map(() => {
          const path = document.createElementNS(svgNamespace, 'path');
          path.setAttribute('fill', 'none');
          path.setAttribute('stroke', '#C5AE83');
          path.setAttribute('stroke-width', mobile ? '1.4' : '1');
          svg.appendChild(path);
          return path;
        });
        const drawEvidenceConnections = () => {
          const center: [number, number] = [stageWidth / 2, stageHeight / 2];
          paths.forEach((path, index) => {
            const start = pointFor(index);
            const passageEnd = pointFor(index + 1);
            const end: [number, number] = [
              passageEnd[0] +
                (center[0] - passageEnd[0]) * convergence.value,
              passageEnd[1] +
                (center[1] - passageEnd[1]) * convergence.value,
            ];
            const controlOffset = Math.abs(end[0] - start[0]) * 0.45;
            path.setAttribute(
              'd',
              `M${start[0]} ${start[1]} C${start[0] + controlOffset} ${start[1]} ${end[0] - controlOffset} ${end[1]} ${end[0]} ${end[1]}`
            );
            const length = path.getTotalLength();
            path.style.strokeDasharray = `${length}`;
            path.style.strokeDashoffset = `${
              length * (1 - lineReveal.value)
            }`;
          });
        };
        drawEvidenceConnections();

        const scanDistance = mobile ? stageWidth * 0.62 : 520;
        timeline = gsap.timeline({ onComplete: finalizeIntro });
        timelineRef.current = timeline;
        timeline
          .to(beam, { opacity: 1, duration: 0.55, ease: 'power2.out' }, 0)
          .to(
            beam,
            { opacity: 0.24, duration: 0.6, ease: 'power2.inOut' },
            0.5
          )
          .to(
            cards,
            {
              opacity: 1,
              y: (index) => positions[index][1],
              rotationY: 0,
              duration: 0.65,
              ease: 'expo.out',
              stagger: 0.1,
            },
            0.05
          )
          .fromTo(
            scan,
            { x: -scanDistance, opacity: 0 },
            {
              x: scanDistance,
              opacity: 1,
              duration: 0.7,
              ease: 'power2.inOut',
            },
            0.58
          )
          .to(scan, { opacity: 0, duration: 0.2 }, 1.15)
          .to(
            highlights,
            {
              backgroundColor: 'rgba(197,174,131,0.5)',
              duration: 0.3,
              stagger: 0.12,
            },
            0.72
          )
          .to(
            lineReveal,
            {
              value: 1,
              duration: 0.55,
              ease: 'power2.inOut',
              onUpdate: drawEvidenceConnections,
            },
            0.82
          )
          .to(
            cards,
            {
              x: (index) => positions[index][0] * 0.55,
              y: (index) => positions[index][1] * 0.45,
              scale: (index) => scales[index] * 0.91,
              opacity: 0.78,
              duration: 0.9,
              ease: 'power3.inOut',
              stagger: 0.03,
              onUpdate: drawEvidenceConnections,
            },
            1.25
          )
          .to(
            convergence,
            {
              value: 1,
              duration: 0.85,
              ease: 'power2.inOut',
              onUpdate: drawEvidenceConnections,
            },
            1.3
          )
          .to(logo, { opacity: 1, duration: 0.35, ease: 'power2.out' }, 1.72)
          .to(
            logo,
            {
              x: 0,
              clipPath: 'inset(0 0% 0 0)',
              duration: 0.38,
              ease: 'expo.out',
            },
            2.02
          )
          .fromTo(
            tagline,
            { opacity: 0, y: 8 },
            { opacity: 1, y: 0, duration: 0.35, ease: 'power2.out' },
            2.05
          )
          .to(
            cards,
            { opacity: 0.16, scale: 0.78, duration: 0.65, ease: 'power2.inOut' },
            2.25
          )
          .to(paths, { opacity: 0.35, duration: 0.55, ease: 'power2.inOut' }, 2.35)
          .to(beam, { opacity: 0, duration: 0.5, ease: 'power2.inOut' }, 2.4)
          .to(
            landingHeroContent,
            {
              opacity: 1,
              y: 0,
              duration: 0.6,
              stagger: 0.05,
              ease: 'power3.out',
              clearProps: 'opacity,transform',
            },
            2.25
          )
          .to(
            root,
            { opacity: 0, duration: 0.4, ease: 'power2.inOut' },
            2.5
          );
      } catch (error) {
        console.error(
          'STASIS intro animation initialization failed; revealing the landing page.',
          error
        );
        finalizeIntro();
      }
    };

    if (!root || !logo) {
      finalizeIntro();
      return;
    }

    const handleLogoError = () => {
      console.error(
        'STASIS intro could not load the official logo asset; revealing the landing page.'
      );
      finalizeIntro();
    };
    const handleLogoLoad = () => {
      const decoded =
        typeof logo.decode === 'function'
          ? logo.decode().catch((error: unknown) => {
              console.warn('STASIS logo decode failed; using the loaded image.', error);
            })
          : Promise.resolve();
      void decoded.then(buildTimeline);
    };

    if (logo.complete) {
      if (logo.naturalWidth === 0) {
        handleLogoError();
      } else {
        handleLogoLoad();
      }
    } else {
      logo.addEventListener('load', handleLogoLoad, { once: true });
      logo.addEventListener('error', handleLogoError, { once: true });
    }

    return () => {
      cleanup();
      logo.removeEventListener('load', handleLogoLoad);
      logo.removeEventListener('error', handleLogoError);
    };
  }, [
    shouldRender,
    prefersReducedMotion,
    isMobileViewport,
    finalizeIntro,
  ]);

  if (!shouldRender) return null;

  const stageWidth = isMobileViewport
    ? Math.max(240, Math.min(window.innerWidth - 32, 440))
    : 960;
  const stageHeight = isMobileViewport
    ? Math.min(480, Math.max(360, window.innerHeight - 160))
    : 480;

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-label="STASIS.ai opening brand sequence: The Architecture of Evidence"
      className="fixed inset-0 overflow-hidden select-none"
      style={{
        zIndex: 200,
        backgroundColor: 'var(--stasis-dark-forest)',
      }}
    >
      <div
        ref={beamRef}
        aria-hidden="true"
        className="pointer-events-none absolute opacity-0"
        style={{
          top: '-20%',
          left: '30%',
          width: '55%',
          height: '140%',
          transform: 'rotate(18deg)',
          background:
            'linear-gradient(to right, transparent, rgba(197,174,131,.09), transparent)',
        }}
      />

      <div
        ref={stageRef}
        aria-hidden="true"
        className="absolute left-1/2 top-1/2"
        style={{
          width: `${stageWidth}px`,
          height: `${stageHeight}px`,
          marginLeft: `${-stageWidth / 2}px`,
          marginTop: `${-stageHeight / 2}px`,
        }}
      >
        {INTRO_DOCUMENTS.map((document, index) => (
          <article
            key={document.title}
            ref={(element) => {
              cardRefs.current[index] = element;
            }}
            className="absolute left-1/2 top-1/2 overflow-hidden rounded-[4px] border border-[#172F27]/15 p-6 font-sans text-xs leading-4 text-[#1C2A23] opacity-0"
            style={{
              backgroundColor: '#E9DFC9',
              backgroundImage:
                'repeating-linear-gradient(0deg, rgba(97,75,43,.018) 0px, rgba(97,75,43,.018) 1px, transparent 1px, transparent 4px)',
              boxShadow:
                '0 32px 64px rgba(0,0,0,.55), 0 2px 0 rgba(255,255,255,.25) inset',
              backfaceVisibility: 'hidden',
            }}
          >
            <p className="mb-3 font-semibold text-[#365B49]">
              {document.title}
            </p>
            <p className="mb-3 border-b border-[#172F27]/25 pb-3 font-medium text-[#6B6A5C]">
              {document.reference}
            </p>
            {document.paragraphs.map((paragraph, paragraphIndex) => (
              <p className="mb-3" key={`${document.title}-${paragraphIndex}`}>
                {paragraph.text ? (
                  paragraph.text
                ) : (
                  <>
                    {paragraph.before}
                    <span
                      ref={(element) => {
                        if (paragraph.highlight) {
                          highlightRefs.current[index] = element;
                        }
                      }}
                      className="inline-block rounded-[2px] px-0.5"
                      style={{
                        backgroundColor: 'rgba(197,174,131,0)',
                      }}
                    >
                      {paragraph.highlight}
                    </span>
                    {paragraph.after}
                  </>
                )}
              </p>
            ))}
            <p className="absolute bottom-4 left-6 font-mono text-[9px] tracking-wide text-[#365B49]/75">
              FICTIONAL SPECIMEN · {String(index + 1).padStart(2, '0')}
            </p>
          </article>
        ))}
        <svg
          ref={linesRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
          preserveAspectRatio="none"
        />
        <div
          ref={scanRef}
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-[-10%] h-[120%] w-[2px] opacity-0"
          style={{
            background:
              'linear-gradient(to bottom, transparent, #C5AE83, transparent)',
            boxShadow: '0 0 70px rgba(197,174,131,.12)',
          }}
        />
      </div>

      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-6">
        <img
          ref={logoRef}
          src="/assets/stasis-logo.png"
          alt="STASIS.ai"
          className="h-auto opacity-0"
          style={{ width: 'min(560px, 80vw)' }}
          draggable={false}
        />
        <p
          ref={taglineRef}
          className="m-0 text-center font-sans text-lg font-medium leading-7 text-[#9BA58A] opacity-0"
        >
          Find what doesn&apos;t add up.
        </p>
      </div>

      <button
        ref={skipButtonRef}
        type="button"
        onClick={skipIntro}
        className="absolute right-6 z-10 rounded-lg border border-[#E9DFC9]/25 bg-transparent px-3 py-2 font-sans text-xs font-semibold leading-4 text-[#E9DFC9] opacity-70 transition-opacity duration-300 hover:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C5AE83]"
        style={{
          bottom: 'calc(24px + env(safe-area-inset-bottom, 0px))',
        }}
        aria-label="Skip opening brand sequence"
      >
        Skip intro
      </button>
    </div>
  );
};
