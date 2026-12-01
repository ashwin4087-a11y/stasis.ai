import React, { useState, useRef } from 'react';
import {
  INITIAL_DOCUMENTS,
  INITIAL_CLAIMS,
  INITIAL_FINDINGS,
  INITIAL_GRAPH_NODES,
  INITIAL_GRAPH_EDGES,
  INITIAL_REGULATORY_CHANGES,
  INITIAL_OBLIGATIONS,
  INITIAL_TEMPORAL_SNAPSHOTS,
  INITIAL_MULTILINGUAL_ITEMS,
  INITIAL_BENCHMARK_PAIRS,
} from './data/indianLabourCorpus';
import {
  LegalDocument,
  LegalClaim,
  LegalFinding,
  StatutoryObligation,
} from './types/stasis';
import {
  EditorialLandingView,
  WorkspaceSectionId,
} from './components/layout/EditorialLandingView';
import { WorkspaceOverviewView } from './components/WorkspaceOverviewView';
import { ComparisonViewer } from './components/ComparisonViewer';
import { DocumentIntelligenceView } from './components/DocumentIntelligenceView';
import { KnowledgeGraphView } from './components/KnowledgeGraphView';
import { RegulatoryTemporalObligationsView } from './components/RegulatoryTemporalObligationsView';
import { CopilotAndAgentsView } from './components/CopilotAndAgentsView';
import { MultilingualAndBenchmarkView } from './components/MultilingualAndBenchmarkView';
import { ArchitectureBlueprintView } from './components/ArchitectureBlueprintView';
import { IntroExperience } from './components/intro/IntroExperience';
import { gsap, useGSAP } from './animations/gsap/gsapConfig';
import { useMotion } from './providers/MotionProvider';
import { MagneticButton, DecryptedText } from './components/effects/ReactBitsEffects';
import { BrandLogo } from './components/shared/BrandLogo';
import {
  SquaresFour,
  FileText,
  Scales,
  Warning,
  ChatCircleText,
  Graph,
  ClockCounterClockwise,
  ChartBar,
  HardDrives,
  List,
  X,
  ArrowLeft,
} from '@phosphor-icons/react';

export default function App() {
  const [viewMode, setViewMode] = useState<'landing' | 'workspace'>('landing');
  const [activeSection, setActiveSection] =
    useState<WorkspaceSectionId>('overview');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState<boolean>(false);
  const [introKey, setIntroKey] = useState<number>(0);
  const [forceReplayIntro, setForceReplayIntro] = useState<boolean>(false);

  const [documents, setDocuments] =
    useState<LegalDocument[]>(INITIAL_DOCUMENTS);
  const [claims, setClaims] = useState<LegalClaim[]>(INITIAL_CLAIMS);
  const [findings, setFindings] = useState<LegalFinding[]>(INITIAL_FINDINGS);
  const [obligations, setObligations] =
    useState<StatutoryObligation[]>(INITIAL_OBLIGATIONS);

  const { prefersReducedMotion, scrollToTop } = useMotion();
  const mainViewportRef = useRef<HTMLDivElement | null>(null);

  useGSAP(
    () => {
      if (prefersReducedMotion || !mainViewportRef.current) return;
      gsap.fromTo(
        mainViewportRef.current,
        { opacity: 0, y: 12 },
        {
          opacity: 1,
          y: 0,
          duration: 0.5,
          clearProps: 'transform',
        }
      );
    },
    { dependencies: [activeSection, viewMode, prefersReducedMotion] }
  );

  const handleEnterWorkspace = (targetSection?: WorkspaceSectionId) => {
    if (targetSection) {
      setActiveSection(targetSection);
    }
    setViewMode('workspace');
    setMobileSidebarOpen(false);
    scrollToTop();
  };

  const handleSelectWorkspaceSection = (section: WorkspaceSectionId) => {
    setActiveSection(section);
    setMobileSidebarOpen(false);
    scrollToTop();
  };

  const handleUpdateFindingStatus = (
    id: string,
    status: LegalFinding['reviewStatus'],
    notes?: string
  ) => {
    setFindings((prev) =>
      prev.map((f) =>
        f.id === id
          ? { ...f, reviewStatus: status, reviewerNotes: notes ?? f.reviewerNotes }
          : f
      )
    );
  };

  const handleAddClaim = (newClaim: LegalClaim) => {
    setClaims((prev) => [newClaim, ...prev]);
  };

  const handleAddDocument = (newDoc: LegalDocument) => {
    setDocuments((prev) => [
      newDoc,
      ...prev.filter((document) => document.id !== newDoc.id),
    ]);
  };

  const handleUpdateObligationsWithAudit = (
    auditResults: {
      obligationId: string;
      status:
        | 'Potential Gap Identified'
        | 'Aligned in Provided Policy'
        | 'Not Found in Provided Policy';
      policyExcerpt: string;
      gapExplanation: string;
    }[]
  ) => {
    setObligations((prev) =>
      prev.map((obl) => {
        const match = auditResults.find((r) => r.obligationId === obl.id);
        if (!match) return obl;
        return {
          ...obl,
          policyComparisonResult: {
            status: match.status,
            policyExcerpt: match.policyExcerpt,
            gapExplanation: match.gapExplanation,
          },
        };
      })
    );
  };

  const handleReplayIntro = () => {
    scrollToTop();
    setForceReplayIntro(true);
    setIntroKey((prev) => prev + 1);
  };

  if (viewMode === 'landing') {
    return (
      <>
        <IntroExperience
          key={introKey}
          forcePlay={forceReplayIntro}
          onComplete={() => setForceReplayIntro(false)}
        />
        <EditorialLandingView
          onEnterWorkspace={handleEnterWorkspace}
          documentCount={documents.length}
          claimCount={claims.length}
          findingCount={findings.length}
          onReplayIntro={handleReplayIntro}
        />
      </>
    );
  }

  const primaryNavItems: {
    id: WorkspaceSectionId;
    label: string;
    icon: React.FC<{ size?: number; className?: string }>;
    badgeCount?: number;
  }[] = [
    {
      id: 'overview',
      label: 'Workspace overview',
      icon: SquaresFour,
    },
    {
      id: 'documents',
      label: 'Document intelligence',
      icon: FileText,
      badgeCount: documents.length,
    },
    {
      id: 'comparison',
      label: 'Document comparison',
      icon: Scales,
    },
    {
      id: 'findings',
      label: 'Findings explorer',
      icon: Warning,
      badgeCount: findings.length,
    },
    {
      id: 'research',
      label: 'Legal research copilot',
      icon: ChatCircleText,
    },
    {
      id: 'graph',
      label: 'Knowledge graph',
      icon: Graph,
    },
  ];

  const secondaryNavItems: {
    id: WorkspaceSectionId;
    label: string;
    icon: React.FC<{ size?: number; className?: string }>;
  }[] = [
    {
      id: 'temporal_compliance',
      label: 'Regulatory & temporal',
      icon: ClockCounterClockwise,
    },
    {
      id: 'multilingual_benchmark',
      label: 'Benchmark & gazette OCR',
      icon: ChartBar,
    },
    {
      id: 'architecture',
      label: 'Architecture baseline',
      icon: HardDrives,
    },
  ];

  const getSectionLabel = (section: WorkspaceSectionId) => {
    const found =
      primaryNavItems.find((i) => i.id === section) ||
      secondaryNavItems.find((i) => i.id === section);
    return found?.label || 'Workspace';
  };

  return (
    <div className="min-h-screen bg-[var(--surface-page)] text-[var(--text-primary)] flex overflow-x-hidden">
      {/* Skip to content link (B10 requirement) */}
      <a
        href="#workspace-main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:bg-[var(--surface-forest)] focus:text-[var(--text-primary)] focus:py-2 focus:px-3 focus:rounded-lg focus:border focus:border-[var(--action-primary)] button-sm"
      >
        Skip to workspace content
      </a>

      {/* Dashboard Sidebar (Deep Forest Navigation hierarchy with Sand Beige active indicator) */}
      <aside
        aria-label="Workspace navigation"
        className={`fixed inset-y-0 left-0 z-40 w-[264px] bg-[var(--surface-nav)] text-[var(--text-primary)] border-r border-[var(--border-forest)] flex flex-col justify-between transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] lg:static lg:translate-x-0 ${
          mobileSidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="p-6 space-y-6">
          {/* Official BrandLogo Lockup */}
          <div className="flex items-center justify-between pb-4 border-b border-[var(--border-forest)]">
            <div className="space-y-1">
              <BrandLogo
                size="md"
                onClick={() => {
                  setViewMode('landing');
                  scrollToTop();
                }}
                ariaLabel="Return to STASIS.ai landing page"
              />
              <div className="caption-4 font-mono text-[var(--text-secondary)]">
                Legal intelligence engine
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(false)}
              className="lg:hidden p-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--surface-forest)] rounded-lg active:scale-[0.98] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
              aria-label="Close navigation menu"
            >
              <X size={18} />
            </button>
          </div>

          {/* Primary Navigation */}
          <div className="space-y-2">
            <div className="px-2 caption-4 font-mono text-[var(--text-metadata)]">
              PRIMARY RESEARCH
            </div>
            <nav aria-label="Primary modules" className="space-y-1">
              {primaryNavItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => handleSelectWorkspaceSection(item.id)}
                    className={`w-full flex items-center justify-between py-2 px-3 rounded-lg button-xsm active:scale-[0.98] transition-[transform,opacity,background-color,border-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)] ${
                      isActive
                        ? 'bg-[var(--surface-forest)] text-[var(--text-primary)] border border-[var(--border-sand)]/40'
                        : 'text-[var(--text-secondary)]/85 hover:bg-[var(--surface-forest)]/60 hover:text-[var(--text-primary)] border border-transparent'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-1.5 h-1.5 rounded-full transition-colors duration-300 ${
                          isActive ? 'bg-[var(--border-sand)]' : 'bg-transparent'
                        }`}
                      />
                      <Icon
                        size={16}
                        className={
                          isActive
                            ? 'text-[var(--border-sand)]'
                            : 'text-[var(--text-metadata)]'
                        }
                      />
                      <span className="whitespace-nowrap">{item.label}</span>
                    </div>
                    {item.badgeCount !== undefined && (
                      <span className="caption-4 font-mono text-[var(--text-secondary)]">
                        {item.badgeCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Secondary Navigation */}
          <div className="pt-4 border-t border-[var(--border-forest)] space-y-2">
            <div className="px-2 caption-4 font-mono text-[var(--text-metadata)]">
              TEMPORAL & EVALUATION
            </div>
            <nav aria-label="Evaluation modules" className="space-y-1">
              {secondaryNavItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => handleSelectWorkspaceSection(item.id)}
                    className={`w-full flex items-center gap-2 py-2 px-3 rounded-lg button-xsm active:scale-[0.98] transition-[transform,opacity,background-color,border-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)] ${
                      isActive
                        ? 'bg-[var(--surface-forest)] text-[var(--text-primary)] border border-[var(--border-sand)]/40'
                        : 'text-[var(--text-secondary)]/85 hover:bg-[var(--surface-forest)]/60 hover:text-[var(--text-primary)] border border-transparent'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full transition-colors duration-300 ${
                        isActive ? 'bg-[var(--border-sand)]' : 'bg-transparent'
                      }`}
                    />
                    <Icon
                      size={16}
                      className={
                        isActive
                          ? 'text-[var(--border-sand)]'
                          : 'text-[var(--text-metadata)]'
                      }
                    />
                    <span className="whitespace-nowrap">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>
        </div>

        {/* Sidebar Footer: Return to Editorial Landing & Corpus Provenance Status */}
        <div className="p-6 border-t border-[var(--border-forest)] space-y-3 bg-[var(--surface-nav)]">
          <div className="caption-4 font-mono text-[var(--text-secondary)] space-y-1">
            <div className="text-[var(--text-metadata)] font-semibold">
              CORPUS: INDIAN LABOUR LAW
            </div>
            <div>Central & Tamil Nadu sphere</div>
            <div>Illustrative demonstration corpus</div>
          </div>

          <button
            type="button"
            onClick={() => {
              setViewMode('landing');
              scrollToTop();
            }}
            className="w-full py-2 px-3 button-xsm text-[var(--text-secondary)] bg-[var(--surface-forest)] hover:bg-[var(--surface-forest-elevated)] border border-[var(--border-forest)] rounded-lg active:scale-[0.98] transition-[transform,opacity,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--action-primary)]"
          >
            <ArrowLeft size={14} />
            <span>Return to landing page</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area on Approved Dark Background (--surface-page: #181818) */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Document Workspace Top Navigation Bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 px-6 py-3 bg-[var(--surface-nav)]/95 backdrop-blur-md border-b border-[var(--border-forest)]">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              className="lg:hidden p-2 text-[var(--text-primary)] bg-[var(--surface-forest)] border border-[var(--border-forest)] rounded-lg active:scale-[0.98] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
              aria-label="Open navigation menu"
            >
              <List size={16} />
            </button>
            <div className="lg:hidden">
              <BrandLogo
                size="sm"
                onClick={() => handleSelectWorkspaceSection('overview')}
                ariaLabel="Workspace overview"
              />
            </div>
            <div className="hidden sm:flex items-center gap-2 caption-2 font-mono text-[var(--text-secondary)]">
              <span>Workspace</span>
              <span>/</span>
              <span>Indian Labour Codes</span>
              <span>/</span>
              <strong className="text-[var(--text-primary)] font-semibold border-b border-[var(--border-sand)] pb-0.5">
                {getSectionLabel(activeSection)}
              </strong>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline-block caption-2 font-mono text-[var(--text-metadata)]">
              <DecryptedText
                text={`${documents.length} Instruments · ${claims.length} Claims`}
              />
            </span>
            <MagneticButton
              type="button"
              onClick={() => handleSelectWorkspaceSection('comparison')}
              className="button-xsm py-2 px-3 text-[var(--text-primary)] bg-[var(--action-primary)] hover:opacity-90 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              Compare provisions
            </MagneticButton>
          </div>
        </header>

        {/* Active Workspace Screen Viewport */}
        <main
          id="workspace-main-content"
          ref={mainViewportRef}
          className="flex-1 max-w-[1320px] w-full mx-auto px-4 sm:px-6 py-8"
        >
          {activeSection === 'overview' && (
            <WorkspaceOverviewView
              documents={documents}
              claims={claims}
              findings={findings}
              obligations={obligations}
              regulatoryChanges={INITIAL_REGULATORY_CHANGES}
              onNavigate={handleSelectWorkspaceSection}
            />
          )}

          {activeSection === 'documents' && (
            <DocumentIntelligenceView
              documents={documents}
              claims={claims}
              onAddClaim={handleAddClaim}
              onAddDocument={handleAddDocument}
            />
          )}

          {activeSection === 'comparison' && (
            <ComparisonViewer
              findings={findings}
              onUpdateFindingStatus={handleUpdateFindingStatus}
              mode="comparison"
            />
          )}

          {activeSection === 'findings' && (
            <ComparisonViewer
              findings={findings}
              onUpdateFindingStatus={handleUpdateFindingStatus}
              mode="findings"
              onOpenInComparison={() => handleSelectWorkspaceSection('comparison')}
            />
          )}

          {activeSection === 'research' && (
            <CopilotAndAgentsView documents={documents} />
          )}

          {activeSection === 'graph' && (
            <KnowledgeGraphView
              nodes={INITIAL_GRAPH_NODES}
              edges={INITIAL_GRAPH_EDGES}
            />
          )}

          {activeSection === 'temporal_compliance' && (
            <RegulatoryTemporalObligationsView
              regulatoryChanges={INITIAL_REGULATORY_CHANGES}
              obligations={obligations}
              temporalSnapshots={INITIAL_TEMPORAL_SNAPSHOTS}
              onUpdateObligationsWithAudit={handleUpdateObligationsWithAudit}
            />
          )}

          {activeSection === 'multilingual_benchmark' && (
            <MultilingualAndBenchmarkView
              multilingualItems={INITIAL_MULTILINGUAL_ITEMS}
              benchmarkPairs={INITIAL_BENCHMARK_PAIRS}
            />
          )}

          {activeSection === 'architecture' && <ArchitectureBlueprintView />}
        </main>

        {/* Institutional Legal Posture Footer with Official BrandLogo */}
        <footer className="mt-12 border-t border-[var(--border-subtle)] bg-[var(--surface-footer)] px-6 py-4 caption-2 text-[var(--text-secondary)]">
          <div className="max-w-[1320px] mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <BrandLogo
                size="sm"
                onClick={() => {
                  setViewMode('landing');
                  scrollToTop();
                }}
              />
              <span>
                Legal intelligence and regulatory reasoning workspace · Illustrative demonstration corpus
              </span>
            </div>
            <div className="text-[var(--text-muted)]">
              Verification notice: STASIS identifies potential inconsistencies with page cited evidence; it does not determine legal validity or replace professional legal counsel.
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}

