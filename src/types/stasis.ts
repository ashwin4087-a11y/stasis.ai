export type WorkspaceSectionId =
  | 'documents'
  | 'research'
  | 'comparison'
  | 'tools'
  | 'system';

export interface LegalDocument {
  id: string;
  title: string;
  type: string;
  domain?: ResearchDomain;
  jurisdiction: string;
  authority: string;
  publicationDate: string | null;
  commencementDate: string | null;
  effectivePeriod: string | null;
  version: string;
  documentFamily?: string | null;
  versionNumber?: number | null;
  totalVersions?: number | null;
  previousVersionId?: string | null;
  checksum: string;
  pageCount: number;
  language: string;
  ocrMethod: string;
  provisions: Provision[];
}

export interface Provision {
  id: string;
  docId: string;
  section: string;
  title: string;
  page: number;
  text: string;
  originalTextTamil?: string;
  proviso?: string;
  explanation?: string;
  effectiveFrom: string;
  effectiveUntil: string | null;
  status: 'In Force' | 'Amended' | 'Not Yet In Force' | 'Superseded' | 'Unknown';
}

export interface LegalClaim {
  id: string;
  subject: string;
  action: string;
  object: string;
  modality: 'mandatory' | 'prohibited' | 'permitted' | 'conditional';
  timeConstraint?: {
    value: number;
    unit: string;
    trigger: string;
  };
  conditions: string[];
  exceptions: string[];
  numericalValues: { label: string; value: number; unit: string }[];
  jurisdiction: string;
  applicableEntities: string[];
  source: {
    documentId: string;
    documentTitle: string;
    version: string;
    section: string;
    page: number;
    text: string;
  };
}

export type SemanticRelationship = 'contradiction' | 'entailment' | 'neutral';
export type LegalRelationship = 'amendment' | 'exception' | 'supersession' | 'repeal' | 'none';
export type FindingOutputLabel =
  | 'Potential contradiction detected'
  | 'Possible contradiction; legal context required'
  | 'No contradiction established'
  | 'Insufficient evidence';

export interface LegalFinding {
  id: string;
  pairId: string;
  outputLabel: FindingOutputLabel;
  semanticLayer: SemanticRelationship;
  legalLayer: LegalRelationship;
  applicabilityLayer: {
    sameSubject: boolean;
    sameJurisdiction: boolean;
    overlappingEffectivePeriod: boolean;
    jurisdictionDetails: string;
    temporalDetails: string;
  };
  documentA: {
    docId: string;
    title: string;
    section: string;
    page: number;
    passage: string;
    effectiveDate: string;
  };
  documentB: {
    docId: string;
    title: string;
    section: string;
    page: number;
    passage: string;
    effectiveDate: string;
  };
  explanation: string;
  uncertaintyNote: string;
  reviewStatus: 'Pending Review' | 'Verified Correct' | 'Flagged Incorrect' | 'Needs Legal Counsel' | 'Insufficient Evidence Confirmed';
  reviewerNotes?: string;
}

export interface GraphNode {
  id: string;
  label: string;
  type: 'Act' | 'Rule' | 'Provision' | 'Notification' | 'Amendment' | 'Authority' | 'Obligation' | 'Exception';
  jurisdiction: string;
  effectiveRange: string;
  citation: string;
  summary: string;
  x: number;
  y: number;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  type: 'authorises' | 'amends' | 'commences' | 'repeals' | 'qualifies' | 'conflicts_with' | 'implements';
  validRange: string;
  provenancePassage: string;
  provenanceDoc: string;
  status: 'human_verified' | 'proposed';
}

export interface RegulatoryChangeEvent {
  id: string;
  instrumentTitle: string;
  instrumentId: string;
  publicationDate: string;
  effectiveDate: string;
  previousInstrumentTitle: string;
  previousSection: string;
  affectedEntities: string[];
  previousRequirement: string;
  newRequirement: string;
  changeCategory: 'Deadline Shift' | 'Threshold Modification' | 'Reporting Format' | 'Commencement Trigger';
  impactSummary: string;
  verbatimDiffOld: string;
  verbatimDiffNew: string;
  pageCitation: number;
}

export interface StatutoryObligation {
  id: string;
  title: string;
  responsibleEntity: string;
  applicabilityThreshold: string;
  deadline: string;
  reportingAuthority: string;
  sourceInstrument: string;
  sourceSection: string;
  page: number;
  verbatimText: string;
  modality: 'mandatory' | 'prohibited' | 'conditional';
  policyComparisonResult?: {
    status: 'Potential Gap Identified' | 'Aligned in Provided Policy' | 'Not Found in Provided Policy';
    policyExcerpt?: string;
    gapExplanation: string;
  };
}

export interface TemporalSnapshot {
  provisionKey: string;
  title: string;
  parentInstrument: string;
  timeline: {
    versionId: string;
    effectiveFrom: string;
    effectiveTo: string | null;
    publicationDate: string;
    commencementDate: string | null;
    triggerInstrument: string;
    eventType: 'Original Enactment' | 'Textual Amendment' | 'Commencement Notification' | 'State Exception';
    consolidatedText: string;
    amendmentInstruction?: string;
    statusOnDate: 'In Force' | 'Not Yet In Force' | 'Superseded';
    citationPage: number;
  }[];
}

export interface MultilingualGazetteItem {
  id: string;
  gazetteNumber: string;
  state: 'Tamil Nadu' | 'Central (Bilingual)';
  publicationDate: string;
  ocrEngine: 'PaddleOCR Layout v2.6 + IndicLegal';
  ocrConfidence: string;
  layoutType: 'Two-Column Gazette Notification' | 'Statutory Schedule Table' | 'Form Annexure IV';
  sectionReference: string;
  page: number;
  originalLanguage: 'Tamil' | 'Hindi';
  originalScriptText: string;
  transliteration: string;
  englishTranslation: string;
  centralCounterpartSection: string;
  centralCounterpartText: string;
  conceptAlignment: 'Substantive Deviation Detected' | 'Conceptual Equivalence' | 'State-Specific Proviso Added';
  comparisonNote: string;
}

export interface BenchmarkPair {
  pairId: string;
  docA: string;
  docB: string;
  sectionA: string;
  sectionB: string;
  goldLabel: 'Direct contradiction' | 'Amendment' | 'Exception' | 'Entailment' | 'Supersession' | 'Unrelated';
  baselineAPred: string;
  baselineBPred: string;
  stasisPred: string;
  inForceTogether: boolean;
  jurisdictionMatch: boolean;
  notes: string;
}

export type ResearchDomain = 'legal' | 'academic';

export interface ResearchCollection {
  id: string;
  name: string;
  domain: ResearchDomain;
  documentIds: string[];
  createdAt: string;
}
