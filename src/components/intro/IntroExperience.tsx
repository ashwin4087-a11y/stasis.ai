import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { gsap } from '../../animations/gsap/gsapConfig';
import { useMotion } from '../../providers/MotionProvider';

export interface IntroExperienceProps {
  onComplete: () => void;
  forcePlay?: boolean;
}

const SESSION_STORAGE_KEY = 'stasis_architecture_of_evidence_intro_seen_v1';

// Pre-allocated math helpers at module scope (Zero GC in render loop)
const _cameraLookAt = new THREE.Vector3(0, 0, 0);

interface DocumentSheetSpec {
  id: string;
  code: string;
  instrumentTitle: string;
  sectionRef: string;
  pageRef: string;
  temporalTag: string;
  lines: string[];
  highlightedLineIndex: number;
  highlightExcerpt: string;
  initialPos: [number, number, number];
  initialRot: [number, number, number];
  convergedPos: [number, number, number];
  convergedRot: [number, number, number];
}

const ARCHIVE_DOCUMENTS: DocumentSheetSpec[] = [
  {
    id: 'DOC-ACT',
    code: 'ACT NO. 29 OF 2019 · CENTRAL SPHERE',
    instrumentTitle: 'The Code on Wages, 2019',
    sectionRef: 'Section 67(1) · Delegated Rulemaking Power',
    pageRef: 'Page 37',
    temporalTag: 'ENACTED 2019-08-08 · IN FORCE',
    lines: [
      'CHAPTER IX · MISCELLANEOUS AND RULEMAKING AUTHORITY',
      '67. (1) The appropriate Government may, subject to the',
      'condition of previous publication, make rules for carrying',
      'out the provisions of this Code and prescribing annual',
      'unified return timelines across registered establishments.',
      '(2) Every rule made by the Central Government under this',
      'Code shall be laid, as soon as may be after it is made,',
      'before each House of Parliament while in session.',
    ],
    highlightedLineIndex: 3,
    highlightExcerpt:
      'Sec. 67(1) · Statutory authority governing prescribed return timelines',
    initialPos: [-1.45, 0.22, -0.55],
    initialRot: [0.06, 0.34, -0.04],
    convergedPos: [-0.92, 0.08, -0.15],
    convergedRot: [0.01, 0.16, 0],
  },
  {
    id: 'DOC-RULE',
    code: 'G.S.R. 412(E) · GAZETTE OF INDIA EXTRAORDINARY',
    instrumentTitle: 'Code on Wages (Central) Amendment Rules, 2025',
    sectionRef: 'Clause 2 · Amending Rule 51(1) Annual Return',
    pageRef: 'Page 2',
    temporalTag: 'PUBLISHED 2025-06-15 · COMMENCED 2025-08-01',
    lines: [
      'MINISTRY OF LABOUR AND EMPLOYMENT NOTIFICATION',
      '1. Short title and commencement.—(1) These rules may be',
      'called the Code on Wages (Central) Amendment Rules, 2025.',
      '2. In the Code on Wages (Central) Rules, 2024, in Rule 51,',
      'in sub-rule (1), for "within 30 days (30th April)", the',
      'words "within 45 days (15th May)" shall be substituted.',
      'Note: Operates prospectively from notified commencement',
      'date under S.O. 2891(E) dated 1st August, 2025.',
    ],
    highlightedLineIndex: 4,
    highlightExcerpt:
      'Rule 51(1) · Substitutes 30-day filing window with 45-day deadline (15 May)',
    initialPos: [0.05, -0.06, 0.15],
    initialRot: [-0.04, -0.08, 0.02],
    convergedPos: [0.0, 0.0, 0.12],
    convergedRot: [0, 0, 0],
  },
  {
    id: 'DOC-CIRCULAR',
    code: 'CIRCULAR NO. CLC/2025/RET-09 · ENFORCEMENT',
    instrumentTitle: 'Departmental Enforcement Directive, 2025',
    sectionRef: 'Paragraph 3(b) · Automated Show-Cause Trigger',
    pageRef: 'Page 2',
    temporalTag: 'ISSUED 2025-09-05 · POTENTIAL CONTRADICTION',
    lines: [
      'OFFICE OF THE CHIEF LABOUR COMMISSIONER (CENTRAL)',
      'Subject: Verification of Form-IV Unified Annual Returns.',
      '3. (a) Regional Labour Commissioners shall audit portal logs.',
      '3. (b) Automated show-cause notices shall issue against any',
      'registered establishment failing to upload Form-IV within',
      '15 days of the financial year end (on or before 15th April).',
      '4. Non-compliance shall be flagged for immediate inspection',
      'notwithstanding pending transitional portal updates.',
    ],
    highlightedLineIndex: 4,
    highlightExcerpt:
      'Para 3(b) · Enforces 15-day trigger (15 April) conflicting with Rule 51(1)',
    initialPos: [1.48, -0.2, -0.45],
    initialRot: [0.05, -0.32, 0.04],
    convergedPos: [0.92, -0.08, -0.15],
    convergedRot: [0.01, -0.16, 0],
  },
];

/**
 * Generates a high-resolution editorial legal document texture on warm ivory paper (#E9DFC9 / #F6F2E9)
 * with realistic subtle paper grain, section numbering, page markers, and champagne highlight band.
 */
function createLegalDocumentTexture(
  spec: DocumentSheetSpec,
  maxAnisotropy: number,
  isMobile: boolean
): THREE.CanvasTexture {
  const width = isMobile ? 768 : 1024;
  const height = isMobile ? 1024 : 1365;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const scale = width / 1024;
    ctx.scale(scale, scale);

    // Warm Ivory archival paper surface (#E9DFC9 to #F6F2E9 subtle gradient)
    const bgGrad = ctx.createLinearGradient(0, 0, 1024, 1365);
    bgGrad.addColorStop(0, '#F3EDE0');
    bgGrad.addColorStop(0.5, '#E9DFC9');
    bgGrad.addColorStop(1, '#DED2B8');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, 1024, 1365);

    // Subtle archival border frame
    ctx.strokeStyle = 'rgba(23, 47, 39, 0.22)';
    ctx.lineWidth = 2;
    ctx.strokeRect(44, 44, 1024 - 88, 1365 - 88);

    // Inner hairline rule
    ctx.strokeStyle = 'rgba(54, 91, 73, 0.16)';
    ctx.lineWidth = 1;
    ctx.strokeRect(54, 54, 1024 - 108, 1365 - 108);

    // Top metadata header bar
    ctx.fillStyle = '#172F27';
    ctx.font = '600 20px "IBM Plex Mono", monospace';
    ctx.fillText(spec.code, 84, 112);

    ctx.fillStyle = '#365B49';
    ctx.font = '500 20px "IBM Plex Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(spec.pageRef.toUpperCase(), 1024 - 84, 112);
    ctx.textAlign = 'left';

    // Header divider line
    ctx.strokeStyle = 'rgba(23, 47, 39, 0.28)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(84, 138);
    ctx.lineTo(1024 - 84, 138);
    ctx.stroke();

    // Instrument Title (Editorial Serif)
    ctx.fillStyle = '#111411';
    ctx.font = '600 42px "Cormorant Garamond", Georgia, serif';
    ctx.fillText(spec.instrumentTitle, 84, 206);

    // Section & Temporal Metadata
    ctx.fillStyle = '#365B49';
    ctx.font = '500 22px "IBM Plex Mono", monospace';
    ctx.fillText(spec.sectionRef, 84, 250);

    // Temporal badge strip (unboxed editorial rule)
    ctx.fillStyle = 'rgba(197, 174, 131, 0.22)';
    ctx.fillRect(84, 276, 1024 - 168, 40);
    ctx.fillStyle = '#172F27';
    ctx.font = '600 18px "IBM Plex Mono", monospace';
    ctx.fillText(`TEMPORAL SCOPE · ${spec.temporalTag}`, 100, 302);

    // Left vertical margin rule (classic statutory gazette layout)
    ctx.strokeStyle = 'rgba(54, 91, 73, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(138, 350);
    ctx.lineTo(138, 1180);
    ctx.stroke();

    // Statutory body lines
    const startY = 405;
    const lineHeight = 82;

    spec.lines.forEach((line, idx) => {
      const y = startY + idx * lineHeight;

      // Paragraph line number in margin
      ctx.fillStyle = 'rgba(23, 47, 39, 0.45)';
      ctx.font = '500 17px "IBM Plex Mono", monospace';
      ctx.fillText(`0${idx + 1}`, 88, y - 4);

      // Highlighted evidence passage background
      if (idx === spec.highlightedLineIndex || idx === spec.highlightedLineIndex + 1) {
        ctx.fillStyle = 'rgba(197, 174, 131, 0.34)';
        ctx.fillRect(154, y - 42, 1024 - 238, 62);

        // Left champagne evidence marker bar
        ctx.fillStyle = '#C5AE83';
        ctx.fillRect(154, y - 42, 6, 62);
      }

      ctx.fillStyle =
        idx === 0
          ? '#365B49'
          : idx === spec.highlightedLineIndex || idx === spec.highlightedLineIndex + 1
          ? '#111411'
          : 'rgba(17, 20, 17, 0.82)';

      ctx.font =
        idx === 0
          ? '600 20px "IBM Plex Mono", monospace'
          : idx === spec.highlightedLineIndex || idx === spec.highlightedLineIndex + 1
          ? '600 27px "Source Serif 4", Georgia, serif'
          : '400 26px "Source Serif 4", Georgia, serif';

      ctx.fillText(line, 174, y);
    });

    // Bottom Provenance Footer Seal
    ctx.strokeStyle = 'rgba(23, 47, 39, 0.24)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(84, 1210);
    ctx.lineTo(1024 - 84, 1210);
    ctx.stroke();

    ctx.fillStyle = '#172F27';
    ctx.font = '600 18px "IBM Plex Mono", monospace';
    ctx.fillText(`VERBATIM ARCHIVE RECORD · ${spec.id}`, 84, 1252);

    ctx.fillStyle = '#365B49';
    ctx.font = '400 18px "IBM Plex Mono", monospace';
    ctx.fillText(spec.highlightExcerpt, 84, 1286);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Optional restrained procedural Web Audio soundscape (muted by default).
 * Zero external audio file dependencies.
 */
function triggerRestrainedChime(ctx: AudioContext, freq: number, duration: number) {
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, ctx.currentTime);

    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.035, ctx.currentTime + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  } catch {
    // Ignore audio context restrictions if blocked
  }
}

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
  const [soundEnabled, setSoundEnabled] = useState<boolean>(false);
  const [activePhaseLabel, setActivePhaseLabel] = useState<string>(
    '01 · ARCHIVE RETRIEVAL'
  );

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const scanBeamRef = useRef<HTMLDivElement | null>(null);
  const brandStageRef = useRef<HTMLDivElement | null>(null);
  const logoSymbolRef = useRef<HTMLDivElement | null>(null);
  const taglineRef = useRef<HTMLDivElement | null>(null);
  const evidenceMetaRef = useRef<HTMLDivElement | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const completedRef = useRef<boolean>(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const finalizeIntro = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    try {
      sessionStorage.setItem(SESSION_STORAGE_KEY, 'true');
    } catch {
      // ignore storage errors
    }
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      audioCtxRef.current.close().catch(() => {});
    }
    setShouldRender(false);
    onCompleteRef.current();
  }, []);

  // Keyboard Escape to skip immediately
  useEffect(() => {
    if (!shouldRender) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        finalizeIntro();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [shouldRender, finalizeIntro]);

  // If already seen in this session, notify parent immediately
  useEffect(() => {
    if (!shouldRender) {
      onCompleteRef.current();
    }
  }, [shouldRender]);

  // Reduced-motion static fallback (respects prefers-reduced-motion)
  useEffect(() => {
    if (!shouldRender || !prefersReducedMotion) return;
    const timer = window.setTimeout(() => {
      finalizeIntro();
    }, 950);
    return () => window.clearTimeout(timer);
  }, [shouldRender, prefersReducedMotion, finalizeIntro]);

  // Main Three.js + GSAP 2.9-second (2900ms) Architecture of Evidence sequence
  useEffect(() => {
    if (!shouldRender || prefersReducedMotion) return;
    const mountEl = canvasMountRef.current;
    const rootEl = containerRef.current;
    if (!mountEl || !rootEl) {
      finalizeIntro();
      return;
    }

    let renderer: THREE.WebGLRenderer | null = null;
    let pmremGenerator: THREE.PMREMGenerator | null = null;
    let envMapTexture: THREE.Texture | null = null;
    let frameId = 0;
    let isDisposed = false;

    const disposableGeometries: THREE.BufferGeometry[] = [];
    const disposableMaterials: THREE.Material[] = [];
    const disposableTextures: THREE.Texture[] = [];

    try {
      // Detect software WebGL from GPU renderer string per Three.js skill guidelines
      const isSoftwareGl = (() => {
        const probeCanvas = document.createElement('canvas');
        const gl = probeCanvas.getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      })();

      const isMobile = window.innerWidth < 768;

      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl && !isMobile,
        alpha: true,
        powerPreference: 'high-performance',
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      renderer.setPixelRatio(
        isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, isMobile ? 1.5 : 2)
      );
      renderer.setSize(window.innerWidth, window.innerHeight);
      renderer.shadowMap.enabled = !isSoftwareGl && !isMobile;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      mountEl.innerHTML = '';
      mountEl.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      // Start in Obsidian (#111411) and transition to Deep Forest (#172F27)
      const bgColor = new THREE.Color('#111411');
      scene.background = bgColor;
      scene.fog = new THREE.FogExp2('#111411', 0.16);

      // Studio environment reflection via RoomEnvironment
      pmremGenerator = new THREE.PMREMGenerator(renderer);
      envMapTexture = pmremGenerator.fromScene(
        new RoomEnvironment(),
        0.04
      ).texture;
      scene.environment = envMapTexture;

      const camera = new THREE.PerspectiveCamera(
        38,
        window.innerWidth / Math.max(window.innerHeight, 1),
        0.1,
        50
      );
      camera.position.set(0, 0.08, isMobile ? 4.4 : 3.45);
      _cameraLookAt.set(0, 0, 0);
      camera.lookAt(_cameraLookAt);

      // 3-Point Architectural Lighting Rig
      // 1. Cool Deep Forest / Sage Hemisphere Fill
      const hemiLight = new THREE.HemisphereLight('#E9DFC9', '#172F27', 0.55);
      hemiLight.position.set(0, 6, 0);
      scene.add(hemiLight);

      // 2. Dramatic Directional Warm Champagne Key Light
      const keyLight = new THREE.DirectionalLight('#F6F2E9', 0.1);
      keyLight.position.set(2.6, 3.2, 3.4);
      if (!isSoftwareGl && !isMobile) {
        keyLight.castShadow = true;
        keyLight.shadow.mapSize.width = 1024;
        keyLight.shadow.mapSize.height = 1024;
        keyLight.shadow.camera.near = 0.5;
        keyLight.shadow.camera.far = 15;
        const d = 3.2;
        keyLight.shadow.camera.left = -d;
        keyLight.shadow.camera.right = d;
        keyLight.shadow.camera.top = d;
        keyLight.shadow.camera.bottom = -d;
        keyLight.shadow.bias = -0.0005;
        keyLight.shadow.normalBias = 0.02;
      }
      scene.add(keyLight);

      // 3. Antique Champagne Scanning Point Light (#C5AE83)
      const scanLight = new THREE.PointLight('#C5AE83', 0, 4.5, 2);
      scanLight.position.set(-1.6, 0.55, 1.1);
      scene.add(scanLight);

      // 4. Emerald Rim Backlight (#365B49)
      const rimLight = new THREE.DirectionalLight('#365B49', 0.85);
      rimLight.position.set(-2.5, -1.8, -2.2);
      scene.add(rimLight);

      const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

      // Build 3 Composite Legal Document Folios (each a 5-part THREE.Group)
      const archiveGroup = new THREE.Group();
      scene.add(archiveGroup);

      const docGroups: THREE.Group[] = [];
      const highlightBarMaterials: THREE.MeshStandardMaterial[] = [];
      const docPaperMaterials: THREE.MeshStandardMaterial[] = [];

      const sheetWidth = 1.18;
      const sheetHeight = 1.56;
      const sheetDepth = 0.016;

      const paperGeo = new THREE.BoxGeometry(sheetWidth, sheetHeight, sheetDepth);
      const spineGeo = new THREE.BoxGeometry(0.035, sheetHeight + 0.01, sheetDepth + 0.006);
      const highlightPlaneGeo = new THREE.PlaneGeometry(sheetWidth * 0.82, 0.14);
      const indexTabGeo = new THREE.BoxGeometry(0.18, 0.045, 0.012);
      const anchorNodeGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.012, 24);
      disposableGeometries.push(
        paperGeo,
        spineGeo,
        highlightPlaneGeo,
        indexTabGeo,
        anchorNodeGeo
      );

      const spineMat = new THREE.MeshStandardMaterial({
        color: '#172F27',
        roughness: 0.42,
        metalness: 0.18,
        transparent: true,
        opacity: 0,
      });
      const tabMat = new THREE.MeshStandardMaterial({
        color: '#C5AE83',
        roughness: 0.25,
        metalness: 0.78,
        transparent: true,
        opacity: 0,
      });
      disposableMaterials.push(spineMat, tabMat);

      ARCHIVE_DOCUMENTS.forEach((spec, index) => {
        const folioGroup = new THREE.Group();
        folioGroup.position.set(
          spec.initialPos[0],
          spec.initialPos[1] - 0.18,
          spec.initialPos[2] - 0.35
        );
        folioGroup.rotation.set(
          spec.initialRot[0],
          spec.initialRot[1],
          spec.initialRot[2]
        );

        const docTexture = createLegalDocumentTexture(
          spec,
          maxAnisotropy,
          isMobile
        );
        disposableTextures.push(docTexture);

        // Part 1: Primary Warm Ivory Archival Paper Slab
        const paperMat = new THREE.MeshStandardMaterial({
          map: docTexture,
          color: '#F6F2E9',
          roughness: 0.68,
          metalness: 0.04,
          transparent: true,
          opacity: 0,
        });
        disposableMaterials.push(paperMat);
        docPaperMaterials.push(paperMat);

        const paperMesh = new THREE.Mesh(paperGeo, paperMat);
        paperMesh.castShadow = !isSoftwareGl && !isMobile;
        paperMesh.receiveShadow = !isSoftwareGl && !isMobile;
        folioGroup.add(paperMesh);

        // Part 2: Deep Forest Bound Archival Spine (#172F27)
        const spineMesh = new THREE.Mesh(spineGeo, spineMat);
        spineMesh.position.set(-sheetWidth / 2 - 0.012, 0, 0);
        folioGroup.add(spineMesh);

        // Part 3: Brushed Antique Champagne Folio Index Tab (#C5AE83)
        const tabMesh = new THREE.Mesh(indexTabGeo, tabMat);
        tabMesh.position.set(
          sheetWidth / 2 - 0.14,
          sheetHeight / 2 + 0.018,
          0
        );
        folioGroup.add(tabMesh);

        // Part 4: Raised Champagne Evidence Passage Highlight Overlay
        const highlightMat = new THREE.MeshStandardMaterial({
          color: '#C5AE83',
          emissive: new THREE.Color('#C5AE83'),
          emissiveIntensity: 0.45,
          roughness: 0.28,
          metalness: 0.65,
          transparent: true,
          opacity: 0,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        });
        disposableMaterials.push(highlightMat);
        highlightBarMaterials.push(highlightMat);

        const highlightMesh = new THREE.Mesh(highlightPlaneGeo, highlightMat);
        const yOffset = 0.06 - index * 0.04;
        highlightMesh.position.set(0.03, yOffset, sheetDepth / 2 + 0.003);
        folioGroup.add(highlightMesh);

        // Part 5: Metallic Champagne Provenance Anchor Pin
        const pinMesh = new THREE.Mesh(anchorNodeGeo, highlightMat);
        pinMesh.rotation.x = Math.PI / 2;
        pinMesh.position.set(
          index === 0 ? sheetWidth * 0.36 : index === 2 ? -sheetWidth * 0.36 : 0,
          yOffset,
          sheetDepth / 2 + 0.008
        );
        folioGroup.add(pinMesh);

        archiveGroup.add(folioGroup);
        docGroups.push(folioGroup);
      });

      // Evidence Connecting Filaments (linking passages across separate documents)
      const connectionGroup = new THREE.Group();
      scene.add(connectionGroup);

      const curveLeftToCenter = new THREE.CubicBezierCurve3(
        new THREE.Vector3(-0.62, 0.12, -0.05),
        new THREE.Vector3(-0.34, 0.24, 0.22),
        new THREE.Vector3(-0.18, 0.14, 0.25),
        new THREE.Vector3(-0.04, 0.02, 0.15)
      );
      const curveCenterToRight = new THREE.CubicBezierCurve3(
        new THREE.Vector3(0.04, 0.02, 0.15),
        new THREE.Vector3(0.22, -0.14, 0.25),
        new THREE.Vector3(0.38, -0.2, 0.2),
        new THREE.Vector3(0.62, -0.06, -0.05)
      );
      const curveArcTop = new THREE.CubicBezierCurve3(
        new THREE.Vector3(-0.62, 0.12, -0.05),
        new THREE.Vector3(-0.25, 0.42, 0.18),
        new THREE.Vector3(0.25, 0.42, 0.18),
        new THREE.Vector3(0.62, -0.06, -0.05)
      );

      const tubeGeo1 = new THREE.TubeGeometry(curveLeftToCenter, 36, 0.0045, 8, false);
      const tubeGeo2 = new THREE.TubeGeometry(curveCenterToRight, 36, 0.0045, 8, false);
      const tubeGeo3 = new THREE.TubeGeometry(curveArcTop, 44, 0.003, 8, false);
      disposableGeometries.push(tubeGeo1, tubeGeo2, tubeGeo3);

      const champagneLineMat = new THREE.MeshStandardMaterial({
        color: '#C5AE83',
        emissive: new THREE.Color('#C5AE83'),
        emissiveIntensity: 0.55,
        roughness: 0.22,
        metalness: 0.85,
        transparent: true,
        opacity: 0,
      });
      const emeraldLineMat = new THREE.MeshStandardMaterial({
        color: '#365B49',
        emissive: new THREE.Color('#365B49'),
        emissiveIntensity: 0.4,
        roughness: 0.35,
        metalness: 0.5,
        transparent: true,
        opacity: 0,
      });
      disposableMaterials.push(champagneLineMat, emeraldLineMat);

      const filament1 = new THREE.Mesh(tubeGeo1, champagneLineMat);
      const filament2 = new THREE.Mesh(tubeGeo2, champagneLineMat);
      const filament3 = new THREE.Mesh(tubeGeo3, emeraldLineMat);
      connectionGroup.add(filament1, filament2, filament3);

      // Central Architectural Convergence Ring around the STASIS symbol
      const ringGeo = new THREE.RingGeometry(0.56, 0.572, 64);
      const outerRingGeo = new THREE.RingGeometry(0.76, 0.766, 64);
      disposableGeometries.push(ringGeo, outerRingGeo);

      const ringMat = new THREE.MeshBasicMaterial({
        color: '#C5AE83',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
      });
      const outerRingMat = new THREE.MeshBasicMaterial({
        color: '#365B49',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
      });
      disposableMaterials.push(ringMat, outerRingMat);

      const innerRingMesh = new THREE.Mesh(ringGeo, ringMat);
      innerRingMesh.position.set(0, 0.04, 0.26);
      const outerRingMesh = new THREE.Mesh(outerRingGeo, outerRingMat);
      outerRingMesh.position.set(0, 0.04, 0.22);
      scene.add(innerRingMesh, outerRingMesh);

      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }

      // Render loop with mandatory software-WebGL fenceSync guard
      const afterDraw = (cb: () => void) => {
        if (!renderer || isDisposed) return;
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (!gl || typeof gl.fenceSync !== 'function') {
          frameId = window.setTimeout(cb, 80);
          return;
        }
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (isDisposed) return;
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      };

      const tick = () => {
        if (isDisposed || !renderer) return;
        camera.lookAt(_cameraLookAt);
        renderer.render(scene, camera);
        if (isSoftwareGl) {
          afterDraw(tick);
        } else {
          frameId = window.requestAnimationFrame(tick);
        }
      };
      tick();

      // Resize handler
      const handleResize = () => {
        if (!renderer || isDisposed) return;
        camera.aspect = window.innerWidth / Math.max(window.innerHeight, 1);
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
      };
      window.addEventListener('resize', handleResize);

      // =========================================================================
      // GSAP MASTER TIMELINE — 2.9 SECONDS (2900 ms)
      // DOCUMENTS (0-650ms) -> DISCOVERY (650-1350ms) -> CONVERGENCE (1350-2100ms)
      // -> BRAND REVEAL (2100-2500ms) -> SEAMLESS TRANSITION (2500-2900ms)
      // =========================================================================
      const tl = gsap.timeline({
        defaults: { ease: 'power3.inOut' },
        onComplete: () => {
          finalizeIntro();
        },
      });

      // -------------------------------------------------------------------------
      // SCENE A — THE ARCHIVE (0.00s – 0.65s)
      // Directional warm beam reveals overlapping ivory legal documents
      // -------------------------------------------------------------------------
      tl.to(
        keyLight,
        {
          intensity: 2.35,
          duration: 0.62,
          ease: 'power2.out',
        },
        0
      );

      tl.to(
        [...docPaperMaterials, spineMat, tabMat],
        {
          opacity: 1,
          duration: 0.55,
          stagger: 0.06,
          ease: 'power2.out',
        },
        0.04
      );

      docGroups.forEach((group, idx) => {
        const spec = ARCHIVE_DOCUMENTS[idx];
        tl.to(
          group.position,
          {
            x: spec.initialPos[0],
            y: spec.initialPos[1],
            z: spec.initialPos[2],
            duration: 0.65,
            ease: 'power3.out',
          },
          idx * 0.06
        );
      });

      tl.to(
        camera.position,
        {
          z: isMobile ? 3.9 : 3.05,
          y: 0.04,
          duration: 0.65,
          ease: 'power2.out',
        },
        0
      );

      // -------------------------------------------------------------------------
      // SCENE B — THE DISCOVERY (0.65s – 1.35s)
      // Antique champagne light scan travels across documents; passages & links emerge
      // -------------------------------------------------------------------------
      tl.call(
        () => {
          setActivePhaseLabel('02 · EVIDENCE DISCOVERY & TEMPORAL LINKAGE');
          if (audioCtxRef.current) {
            triggerRestrainedChime(audioCtxRef.current, 440, 0.45);
          }
        },
        [],
        0.65
      );

      tl.to(
        scanLight,
        {
          intensity: 3.4,
          duration: 0.2,
          ease: 'power2.out',
        },
        0.65
      );

      tl.to(
        scanLight.position,
        {
          x: 1.65,
          y: -0.15,
          z: 1.2,
          duration: 0.68,
          ease: 'power2.inOut',
        },
        0.65
      );

      if (scanBeamRef.current) {
        tl.fromTo(
          scanBeamRef.current,
          { opacity: 0, xPercent: -55 },
          {
            opacity: 0.85,
            xPercent: 55,
            duration: 0.68,
            ease: 'power2.inOut',
          },
          0.65
        );
        tl.to(
          scanBeamRef.current,
          {
            opacity: 0,
            duration: 0.2,
          },
          1.25
        );
      }

      // Highlighted statutory passages illuminate in sequence
      tl.to(
        highlightBarMaterials,
        {
          opacity: 0.92,
          duration: 0.35,
          stagger: 0.1,
          ease: 'power2.out',
        },
        0.74
      );

      // Fine champagne & emerald connecting filaments link the provisions
      tl.to(
        [champagneLineMat, emeraldLineMat],
        {
          opacity: 0.9,
          duration: 0.42,
          stagger: 0.08,
          ease: 'power2.out',
        },
        0.88
      );

      if (evidenceMetaRef.current) {
        tl.fromTo(
          evidenceMetaRef.current,
          { opacity: 0, y: 8 },
          { opacity: 1, y: 0, duration: 0.38, ease: 'power2.out' },
          0.82
        );
      }

      // -------------------------------------------------------------------------
      // SCENE C — THE CONVERGENCE (1.35s – 2.10s)
      // Evidence structures align symmetrically around the untouched STASIS logo
      // -------------------------------------------------------------------------
      tl.call(
        () => {
          setActivePhaseLabel('03 · ARCHITECTURAL CONVERGENCE');
          if (audioCtxRef.current) {
            triggerRestrainedChime(audioCtxRef.current, 528, 0.55);
          }
        },
        [],
        1.35
      );

      docGroups.forEach((group, idx) => {
        const spec = ARCHIVE_DOCUMENTS[idx];
        tl.to(
          group.position,
          {
            x: spec.convergedPos[0],
            y: spec.convergedPos[1],
            z: spec.convergedPos[2],
            duration: 0.72,
            ease: 'power3.inOut',
          },
          1.35
        );
        tl.to(
          group.rotation,
          {
            x: spec.convergedRot[0],
            y: spec.convergedRot[1],
            z: spec.convergedRot[2],
            duration: 0.72,
            ease: 'power3.inOut',
          },
          1.35
        );
      });

      // Architectural rings frame the central focal axis
      tl.to(
        [ringMat, outerRingMat],
        {
          opacity: 0.48,
          duration: 0.55,
          ease: 'power2.out',
        },
        1.45
      );

      // Documents soften in opacity as the official STASIS symbol emerges untouched at center
      tl.to(
        docPaperMaterials,
        {
          opacity: 0.28,
          duration: 0.55,
          ease: 'power2.inOut',
        },
        1.55
      );

      // Background shifts smoothly from Obsidian (#111411) toward Deep Forest (#172F27)
      const targetForest = new THREE.Color('#172F27');
      tl.to(
        bgColor,
        {
          r: targetForest.r,
          g: targetForest.g,
          b: targetForest.b,
          duration: 0.85,
          ease: 'power2.inOut',
        },
        1.45
      );

      if (brandStageRef.current && logoSymbolRef.current) {
        tl.fromTo(
          brandStageRef.current,
          { opacity: 0 },
          { opacity: 1, duration: 0.45, ease: 'power2.out' },
          1.52
        );
        tl.fromTo(
          logoSymbolRef.current,
          { opacity: 0, y: 10 },
          { opacity: 1, y: 0, duration: 0.55, ease: 'power3.out' },
          1.55
        );
      }

      // -------------------------------------------------------------------------
      // SCENE D — BRAND REVEAL (2.10s – 2.50s)
      // Official STASIS.ai lockup + tagline "Find what doesn't add up."
      // -------------------------------------------------------------------------
      tl.call(
        () => {
          setActivePhaseLabel('04 · STASIS.AI LEGAL INTELLIGENCE');
          if (audioCtxRef.current) {
            triggerRestrainedChime(audioCtxRef.current, 660, 0.65);
          }
        },
        [],
        2.1
      );

      if (taglineRef.current) {
        tl.fromTo(
          taglineRef.current,
          { opacity: 0, y: 8 },
          { opacity: 1, y: 0, duration: 0.38, ease: 'power2.out' },
          2.1
        );
      }

      if (evidenceMetaRef.current) {
        tl.to(
          evidenceMetaRef.current,
          { opacity: 0, duration: 0.28, ease: 'power2.in' },
          2.15
        );
      }

      // -------------------------------------------------------------------------
      // SCENE E — TRANSITION INTO THE WEBSITE (2.50s – 2.90s)
      // Document structures recede into Deep Forest (#172F27) and dissolve seamlessly
      // -------------------------------------------------------------------------
      tl.to(
        camera.position,
        {
          z: isMobile ? 3.2 : 2.45,
          duration: 0.4,
          ease: 'power2.in',
        },
        2.5
      );

      tl.to(
        [
          ...docPaperMaterials,
          ...highlightBarMaterials,
          spineMat,
          tabMat,
          champagneLineMat,
          emeraldLineMat,
          ringMat,
          outerRingMat,
        ],
        {
          opacity: 0,
          duration: 0.32,
          ease: 'power2.in',
        },
        2.5
      );

      tl.to(
        rootEl,
        {
          opacity: 0,
          duration: 0.38,
          ease: 'power2.inOut',
        },
        2.52
      );

      return () => {
        isDisposed = true;
        window.removeEventListener('resize', handleResize);
        tl.kill();
        window.cancelAnimationFrame(frameId);
        window.clearTimeout(frameId);

        disposableGeometries.forEach((g) => g.dispose());
        disposableMaterials.forEach((m) => m.dispose());
        disposableTextures.forEach((t) => t.dispose());
        if (envMapTexture) envMapTexture.dispose();
        if (pmremGenerator) pmremGenerator.dispose();
        if (renderer) {
          renderer.dispose();
          if (renderer.domElement && renderer.domElement.parentNode) {
            renderer.domElement.parentNode.removeChild(renderer.domElement);
          }
        }
      };
    } catch {
      // Never block the landing page if WebGL initialization fails
      finalizeIntro();
      return;
    }
  }, [shouldRender, prefersReducedMotion, finalizeIntro]);

  const handleToggleSound = () => {
    if (!soundEnabled) {
      try {
        const AudioCtx =
          window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx && !audioCtxRef.current) {
          audioCtxRef.current = new AudioCtx();
        }
        if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
          audioCtxRef.current.resume();
        }
        if (audioCtxRef.current) {
          triggerRestrainedChime(audioCtxRef.current, 528, 0.4);
        }
      } catch {
        // ignore audio errors
      }
      setSoundEnabled(true);
    } else {
      setSoundEnabled(false);
    }
  };

  if (!shouldRender) {
    return null;
  }

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-label="STASIS.ai opening brand sequence: The Architecture of Evidence"
      className="fixed inset-0 z-50 overflow-hidden select-none"
      style={{
        background:
          'radial-gradient(circle at 50% 45%, #172F27 0%, #111411 78%)',
      }}
    >
      {/* Dedicated Three.js WebGL Mount Container (Zero backdrop-filter over canvas) */}
      <div
        ref={canvasMountRef}
        className="absolute inset-0 w-full h-full pointer-events-none"
        aria-hidden="true"
      />

      {/* Subtle Champagne Directional Scan Line Overlay (Scene B: 650-1350ms) */}
      <div
        ref={scanBeamRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-1/2 w-[320px] -translate-x-1/2 opacity-0"
        style={{
          background:
            'linear-gradient(90deg, rgba(197,174,131,0) 0%, rgba(197,174,131,0.18) 50%, rgba(197,174,131,0) 100%)',
        }}
      />

      {/* Top Architectural Frame Header (No pills, no pulsing dots) */}
      <div className="pointer-events-none absolute top-0 inset-x-0 px-6 sm:px-12 py-6 flex items-center justify-between text-xs font-mono tracking-wider text-[#9BA58A]">
        <span>THE ARCHITECTURE OF EVIDENCE</span>
        <span className="hidden sm:inline text-[#E9DFC9]/80">
          {activePhaseLabel}
        </span>
        <span>INDIAN STATUTORY CORPUS</span>
      </div>

      {/* Scene B/C Evidence Retrieval Telemetry Sub-Caption */}
      <div
        ref={evidenceMetaRef}
        aria-hidden="true"
        className="pointer-events-none absolute bottom-24 inset-x-0 flex flex-col items-center justify-center text-center px-6 opacity-0"
      >
        <div className="font-mono text-xs tracking-widest text-[#C5AE83] uppercase">
          Code on Wages, 2019 (Sec. 67) · Amendment Rules G.S.R. 412(E) (Rule 51) · S.O. 2891(E)
        </div>
        <div className="mt-1 font-mono text-xs text-[#E9DFC9]/75">
          Temporal applicability verified: 2025-08-01 commencement · Cross-instrument conflict isolated
        </div>
      </div>

      {/* Scene C & D — Central Brand Reveal Stage (Official Untouched STASIS.ai Asset) */}
      <div
        ref={brandStageRef}
        className={`pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 ${
          prefersReducedMotion ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <div
          ref={logoSymbolRef}
          className="flex flex-col items-center justify-center px-8 py-7 rounded-2xl border border-[#C5AE83]/25 bg-[#172F27]/90 shadow-2xl"
        >
          {/* Official untouched STASIS.ai logo asset (/assets/stasis-logo.png) */}
          <img
            src="/assets/stasis-logo.png"
            alt="STASIS.ai"
            className="h-12 sm:h-16 w-auto object-contain select-none"
            draggable={false}
          />

          <div
            ref={taglineRef}
            className={`mt-4 flex flex-col items-center text-center ${
              prefersReducedMotion ? 'opacity-100' : 'opacity-0'
            }`}
          >
            <div className="w-16 h-[1px] bg-[#C5AE83]/50 mb-3" />
            <p className="font-serif text-xl sm:text-2xl tracking-wide text-[#E9DFC9]">
              Find what doesn&apos;t add up.
            </p>
            <span className="mt-1.5 font-mono text-[11px] tracking-widest text-[#9BA58A] uppercase">
              Evidence-backed statutory &amp; temporal legal intelligence
            </span>
          </div>
        </div>
      </div>

      {/* Unified Bottom Control Bar (Audio Toggle + Skip Intro) — Solid surface, no backdrop-filter over WebGL */}
      <div className="absolute bottom-6 inset-x-0 px-6 sm:px-12 flex items-center justify-between z-20">
        <button
          type="button"
          onClick={handleToggleSound}
          className="py-2 px-3.5 text-xs font-mono text-[#E9DFC9] bg-[#172F27] hover:bg-[#365B49] border border-[#365B49] rounded-lg transition-colors duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C5AE83]"
          aria-label={soundEnabled ? 'Mute intro soundscape' : 'Enable intro soundscape'}
        >
          {soundEnabled ? 'Sound: On' : 'Sound: Muted'}
        </button>

        <button
          type="button"
          onClick={finalizeIntro}
          className="py-2 px-4 text-xs font-mono text-[#E9DFC9] bg-[#172F27] hover:bg-[#365B49] border border-[#C5AE83]/40 rounded-lg transition-colors duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C5AE83]"
          aria-label="Skip opening brand sequence"
        >
          Skip intro · Esc
        </button>
      </div>
    </div>
  );
};
