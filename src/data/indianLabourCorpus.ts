import {
  LegalDocument,
  LegalClaim,
  LegalFinding,
  GraphNode,
  GraphEdge,
  RegulatoryChangeEvent,
  StatutoryObligation,
  TemporalSnapshot,
  MultilingualGazetteItem,
  BenchmarkPair
} from '../types/stasis';

export const INITIAL_DOCUMENTS: LegalDocument[] = [
  {
    id: 'DOC-001',
    title: 'Code on Wages, 2019 (Act No. 29 of 2019)',
    type: 'Act',
    jurisdiction: 'Central',
    authority: 'Ministry of Law and Justice / Ministry of Labour and Employment',
    publicationDate: '2019-08-08',
    commencementDate: '2020-12-18 (Partial) / 2025-04-01 (Full)',
    effectivePeriod: '[2020-12-18, ∞)',
    version: 'v1.0 (Principal Act)',
    checksum: 'sha256:9f86d081884c7d659a2feaa0c55ad015',
    pageCount: 41,
    language: 'English',
    ocrMethod: 'Native Text',
    provisions: [
      {
        id: 'PROV-001-17',
        docId: 'DOC-001',
        section: 'Section 17(1)',
        title: 'Time limit for payment of wages',
        page: 11,
        text: 'The employer shall pay or cause to be paid wages to the employees, engaged on— (i) daily basis, at the end of the shift; (ii) weekly basis, on the last working day of the week; (iii) fortnightly basis, before the end of the second day after the end of the fortnight; (iv) monthly basis, before the expiry of the seventh day of the succeeding month.',
        proviso: 'Provided that where an employee has been removed or dismissed from service, wages payable to him shall be paid within two working days of his removal or dismissal.',
        effectiveFrom: '2025-04-01',
        effectiveUntil: null,
        status: 'In Force'
      },
      {
        id: 'PROV-001-50',
        docId: 'DOC-001',
        section: 'Section 50(1)',
        title: 'Records, returns and notices',
        page: 28,
        text: 'Every employer of an establishment to which this Code applies shall maintain a register containing the details with regard to persons employed, muster roll, wages and such other details in such manner as may be prescribed by the appropriate Government.',
        explanation: 'Explanation.—For the purposes of this sub-section, register may be maintained electronically or otherwise.',
        effectiveFrom: '2025-04-01',
        effectiveUntil: null,
        status: 'In Force'
      },
      {
        id: 'PROV-001-67',
        docId: 'DOC-001',
        section: 'Section 67(1)',
        title: 'Power to make rules',
        page: 37,
        text: 'The appropriate Government may, subject to the condition of previous publication, make rules for carrying out the provisions of this Code.',
        effectiveFrom: '2020-12-18',
        effectiveUntil: null,
        status: 'In Force'
      }
    ]
  },
  {
    id: 'DOC-002',
    title: 'Code on Wages (Central) Rules, 2024',
    type: 'Rule',
    jurisdiction: 'Central',
    authority: 'Ministry of Labour and Employment',
    publicationDate: '2024-01-15',
    commencementDate: '2024-04-01',
    effectivePeriod: '[2024-04-01, 2025-07-31]',
    version: 'v1.0 (Initial Notification)',
    checksum: 'sha256:4b227777d4dd1fc61c6f884f48641d02',
    pageCount: 54,
    language: 'English',
    ocrMethod: 'Native Text',
    provisions: [
      {
        id: 'PROV-002-51',
        docId: 'DOC-002',
        section: 'Rule 51(1)',
        title: 'Annual Unified Return by Establishments',
        page: 34,
        text: 'Every registered establishment to which the Code applies shall submit an annual unified return electronically in Form-IV on the Shram Suvidha Portal within 30 days of the end of the financial year, i.e., on or before the 30th day of April every year.',
        proviso: 'Provided that micro-establishments employing fewer than 10 employees may submit a simplified quarterly declaration in Form-IV-A.',
        effectiveFrom: '2024-04-01',
        effectiveUntil: '2025-07-31',
        status: 'Amended'
      },
      {
        id: 'PROV-002-06',
        docId: 'DOC-002',
        section: 'Rule 6(2)',
        title: 'Normal working day and overtime limit',
        page: 7,
        text: 'The number of hours which shall constitute a normal working day shall be eight hours, exclusive of a rest interval of not less than thirty minutes, and the spread-over of work inclusive of rest intervals shall not exceed ten and a half hours in any day.',
        effectiveFrom: '2024-04-01',
        effectiveUntil: null,
        status: 'In Force'
      }
    ]
  },
  {
    id: 'DOC-003',
    title: 'Code on Wages (Central) Amendment Rules, 2025 (G.S.R. 412(E))',
    type: 'Amendment',
    jurisdiction: 'Central',
    authority: 'Ministry of Labour and Employment',
    publicationDate: '2025-06-10',
    commencementDate: '2025-08-01 (via S.O. 2891(E))',
    effectivePeriod: '[2025-08-01, ∞)',
    version: 'v2.0 (Amended Rule 51)',
    checksum: 'sha256:e29b8b42397e61890123ab78459f11a9',
    pageCount: 6,
    language: 'English',
    ocrMethod: 'Native Text',
    provisions: [
      {
        id: 'PROV-003-02',
        docId: 'DOC-003',
        section: 'Clause 2 (Amending Rule 51(1))',
        title: 'Substitution of return filing deadline',
        page: 2,
        text: 'In the Code on Wages (Central) Rules, 2024, in Rule 51, in sub-rule (1), for the words "within 30 days of the end of the financial year, i.e., on or before the 30th day of April", the words "within 45 days of the end of the financial year, i.e., on or before the 15th day of May" shall be substituted.',
        proviso: 'Provided further that this amendment shall come into force on such date as the Central Government may, by notification in the Official Gazette, appoint.',
        effectiveFrom: '2025-08-01',
        effectiveUntil: null,
        status: 'In Force'
      }
    ]
  },
  {
    id: 'DOC-004',
    title: 'Commencement Notification S.O. 2891(E)',
    type: 'Notification',
    jurisdiction: 'Central',
    authority: 'Ministry of Labour and Employment',
    publicationDate: '2025-07-28',
    commencementDate: '2025-08-01',
    effectivePeriod: '[2025-08-01, ∞)',
    version: 'v1.0',
    checksum: 'sha256:7d865e959b2466918c9863afca942d0f',
    pageCount: 2,
    language: 'English',
    ocrMethod: 'Native Text',
    provisions: [
      {
        id: 'PROV-004-01',
        docId: 'DOC-004',
        section: 'Paragraph 1',
        title: 'Appointment of Effective Date for G.S.R. 412(E)',
        page: 1,
        text: 'In exercise of the powers conferred by sub-rule (2) of Rule 1 of the Code on Wages (Central) Amendment Rules, 2025 (G.S.R. 412(E)), the Central Government hereby appoints the 1st day of August, 2025 as the date on which the provisions of Clause 2 amending Rule 51(1) shall come into force.',
        effectiveFrom: '2025-08-01',
        effectiveUntil: null,
        status: 'In Force'
      }
    ]
  },
  {
    id: 'DOC-005',
    title: 'Departmental Enforcement Circular No. CLC/2025/Ret-09',
    type: 'Circular',
    jurisdiction: 'Central',
    authority: 'Office of the Chief Labour Commissioner (Central)',
    publicationDate: '2025-09-05',
    commencementDate: '2025-09-05',
    effectivePeriod: '[2025-09-05, ∞)',
    version: 'v1.0',
    checksum: 'sha256:1a91d225b5571211912c8899f11a4421',
    pageCount: 4,
    language: 'English',
    ocrMethod: 'Native Text',
    provisions: [
      {
        id: 'PROV-005-03',
        docId: 'DOC-005',
        section: 'Paragraph 3(b)',
        title: 'Inspection trigger for delayed annual returns',
        page: 2,
        text: 'All Regional Labour Commissioners (Central) are hereby directed to initiate automated show-cause notices against any registered establishment under Central sphere jurisdiction that fails to upload the Form-IV annual return within 15 days of the end of the financial year (i.e., by 15th April).',
        effectiveFrom: '2025-09-05',
        effectiveUntil: null,
        status: 'In Force'
      }
    ]
  },
  {
    id: 'DOC-006',
    title: 'Industrial Relations Code, 2020 (Act No. 35 of 2020)',
    type: 'Act',
    jurisdiction: 'Central',
    authority: 'Ministry of Law and Justice / Ministry of Labour and Employment',
    publicationDate: '2020-09-29',
    commencementDate: '2025-04-01 (Chapters I-IX); Section 77(1A) Not Yet In Force',
    effectivePeriod: '[2025-04-01, ∞)',
    version: 'v1.0',
    checksum: 'sha256:6c12889123cc49012f8a12304810abc2',
    pageCount: 64,
    language: 'English',
    ocrMethod: 'Native Text',
    provisions: [
      {
        id: 'PROV-006-28',
        docId: 'DOC-006',
        section: 'Section 28(1)',
        title: 'Preparation of Standing Orders by Industrial Establishments',
        page: 21,
        text: 'The provisions of this Chapter shall apply to every industrial establishment wherein three hundred or more workers, are employed, or were employed on any day of the preceding twelve months, and the employer shall prepare draft standing orders within six months from the date of commencement of this Code.',
        effectiveFrom: '2025-04-01',
        effectiveUntil: null,
        status: 'In Force'
      },
      {
        id: 'PROV-006-77',
        docId: 'DOC-006',
        section: 'Section 77(1)',
        title: 'Application of Chapter X (Special Provisions Relating to Lay-off, Retrenchment and Closure)',
        page: 46,
        text: 'The provisions of this Chapter shall apply to an industrial establishment (not being an establishment of a seasonal character or in which work is performed only intermittently) in which not less than three hundred workers, or such higher number of workers as may be notified by the appropriate Government, were employed on an average per working day in the preceding twelve months.',
        effectiveFrom: '2025-04-01',
        effectiveUntil: null,
        status: 'In Force'
      }
    ]
  },
  {
    id: 'DOC-007',
    title: 'Tamil Nadu Industrial Relations (State Amendment & Rules) Gazette Notification No. II(2)/LE/318/2025',
    type: 'Gazette',
    jurisdiction: 'Tamil Nadu',
    authority: 'Labour Welfare and Skill Development Department, Government of Tamil Nadu',
    publicationDate: '2025-05-12',
    commencementDate: '2025-06-01',
    effectivePeriod: '[2025-06-01, ∞)',
    version: 'v1.0 (Bilingual Tamil/English Gazette)',
    checksum: 'sha256:889123ab7123c908123de45612390fa1',
    pageCount: 18,
    language: 'Tamil',
    ocrMethod: 'PaddleOCR (Scanned Gazette)',
    provisions: [
      {
        id: 'PROV-007-04',
        docId: 'DOC-007',
        section: 'Rule 4(1) / விதி 4(1)',
        title: 'Applicability threshold for Standing Orders in Tamil Nadu',
        page: 5,
        text: 'Notwithstanding the threshold specified for Central establishments, in respect of industrial establishments situated within the State of Tamil Nadu, the employer of every establishment employing one hundred (100) or more workers on any day of the preceding twelve months shall submit draft standing orders electronically within 90 days.',
        originalTextTamil: 'தமிழ்நாடு மாநிலத்திற்குள் அமைந்துள்ள தொழிற்சாலைகள் மற்றும் நிறுவனங்களில், முந்தைய பன்னிரண்டு மாதங்களில் எந்தவொரு நாளிலும் நூறு (100) அல்லது அதற்கு மேற்பட்ட தொழிலாளர்கள் பணிபுரியும் ஒவ்வொரு நிறுவனத்தின் வேலையளிப்பவரும், 90 நாட்களுக்குள் வரைவு நிலையாணைகளை மின்னணு முறையில் சமர்ப்பிக்க வேண்டும்.',
        proviso: 'Provided that IT and ITeS establishments granted conditional exemption under G.O. Ms. No. 78 shall maintain an Internal Grievance Redressal Committee in lieu of certified standing orders until 31st May 2027.',
        effectiveFrom: '2025-06-01',
        effectiveUntil: null,
        status: 'In Force'
      },
      {
        id: 'PROV-007-12',
        docId: 'DOC-007',
        section: 'Rule 12(3) / விதி 12(3)',
        title: 'Maximum Daily Spread-over in Continuous Process Factories',
        page: 11,
        text: 'In continuous process manufacturing establishments located in Tamil Nadu, the daily spread-over of work inclusive of rest intervals may extend up to twelve (12) hours per day, subject to total weekly working hours not exceeding forty-eight (48) hours and payment of overtime wages at twice the ordinary rate of wages.',
        originalTextTamil: 'தமிழ்நாட்டில் அமைந்துள்ள தொடர் உற்பத்தித் தொழிற்சாலைகளில், ஓய்வு இடைவேளை உட்பட ஒரு நாளின் மொத்த வேலைப் பரவல் பன்னிரண்டு (12) மணி நேரம் வரை இருக்கலாம்; ஆனால் வாரத்தின் மொத்த வேலை நேரம் நாற்பத்தெட்டு (48) மணி நேரத்திற்கு மிகாமல் இருக்க வேண்டும்.',
        effectiveFrom: '2025-06-01',
        effectiveUntil: null,
        status: 'In Force'
      }
    ]
  }
];

export const INITIAL_CLAIMS: LegalClaim[] = [
  {
    id: 'CLM-101',
    subject: 'registered establishment',
    action: 'submit electronically in Form-IV',
    object: 'annual unified return',
    modality: 'mandatory',
    timeConstraint: {
      value: 30,
      unit: 'days',
      trigger: 'end of financial year (on or before 30th April)'
    },
    conditions: ['Code on Wages applies to establishment'],
    exceptions: ['Micro-establishments employing < 10 employees may submit quarterly Form-IV-A'],
    numericalValues: [
      { label: 'Submission Deadline', value: 30, unit: 'days' },
      { label: 'Micro Exemption Threshold', value: 10, unit: 'employees' }
    ],
    jurisdiction: 'Central (India)',
    applicableEntities: ['registered establishment'],
    source: {
      documentId: 'DOC-002',
      documentTitle: 'Code on Wages (Central) Rules, 2024',
      version: 'v1.0',
      section: 'Rule 51(1)',
      page: 34,
      text: 'Every registered establishment to which the Code applies shall submit an annual unified return electronically in Form-IV on the Shram Suvidha Portal within 30 days of the end of the financial year, i.e., on or before the 30th day of April every year.'
    }
  },
  {
    id: 'CLM-102',
    subject: 'registered establishment',
    action: 'submit electronically in Form-IV',
    object: 'annual unified return',
    modality: 'mandatory',
    timeConstraint: {
      value: 45,
      unit: 'days',
      trigger: 'end of financial year (on or before 15th May)'
    },
    conditions: ['Effective upon appointment by Central Government notification (1st August 2025)'],
    exceptions: ['Micro-establishments employing < 10 employees'],
    numericalValues: [
      { label: 'Amended Submission Deadline', value: 45, unit: 'days' }
    ],
    jurisdiction: 'Central (India)',
    applicableEntities: ['registered establishment'],
    source: {
      documentId: 'DOC-003',
      documentTitle: 'Code on Wages (Central) Amendment Rules, 2025 (G.S.R. 412(E))',
      version: 'v2.0',
      section: 'Clause 2 (Amending Rule 51(1))',
      page: 2,
      text: 'In the Code on Wages (Central) Rules, 2024, in Rule 51, in sub-rule (1), for the words "within 30 days of the end of the financial year, i.e., on or before the 30th day of April", the words "within 45 days of the end of the financial year, i.e., on or before the 15th day of May" shall be substituted.'
    }
  },
  {
    id: 'CLM-103',
    subject: 'Regional Labour Commissioners (Central) / registered establishment',
    action: 'upload Form-IV annual return / initiate automated show-cause notice',
    object: 'Form-IV annual return',
    modality: 'mandatory',
    timeConstraint: {
      value: 15,
      unit: 'days',
      trigger: 'end of financial year (by 15th April)'
    },
    conditions: ['Establishment under Central sphere jurisdiction'],
    exceptions: [],
    numericalValues: [
      { label: 'Enforcement Trigger Deadline', value: 15, unit: 'days' }
    ],
    jurisdiction: 'Central (India)',
    applicableEntities: ['registered establishment', 'Regional Labour Commissioners (Central)'],
    source: {
      documentId: 'DOC-005',
      documentTitle: 'Departmental Enforcement Circular No. CLC/2025/Ret-09',
      version: 'v1.0',
      section: 'Paragraph 3(b)',
      page: 2,
      text: 'All Regional Labour Commissioners (Central) are hereby directed to initiate automated show-cause notices against any registered establishment under Central sphere jurisdiction that fails to upload the Form-IV annual return within 15 days of the end of the financial year (i.e., by 15th April).'
    }
  },
  {
    id: 'CLM-104',
    subject: 'employer of industrial establishment',
    action: 'prepare and submit',
    object: 'draft standing orders',
    modality: 'mandatory',
    timeConstraint: {
      value: 6,
      unit: 'months',
      trigger: 'date of commencement of the Code'
    },
    conditions: ['300 or more workers employed on any day of preceding 12 months'],
    exceptions: [],
    numericalValues: [
      { label: 'Worker Threshold', value: 300, unit: 'workers' },
      { label: 'Preparation Window', value: 6, unit: 'months' }
    ],
    jurisdiction: 'Central (India)',
    applicableEntities: ['industrial establishment (>= 300 workers)'],
    source: {
      documentId: 'DOC-006',
      documentTitle: 'Industrial Relations Code, 2020 (Act No. 35 of 2020)',
      version: 'v1.0',
      section: 'Section 28(1)',
      page: 21,
      text: 'The provisions of this Chapter shall apply to every industrial establishment wherein three hundred or more workers, are employed, or were employed on any day of the preceding twelve months, and the employer shall prepare draft standing orders within six months from the date of commencement of this Code.'
    }
  },
  {
    id: 'CLM-105',
    subject: 'employer of industrial establishment in Tamil Nadu',
    action: 'submit electronically',
    object: 'draft standing orders',
    modality: 'mandatory',
    timeConstraint: {
      value: 90,
      unit: 'days',
      trigger: 'commencement of State Rules or crossing threshold'
    },
    conditions: ['100 or more workers employed on any day of preceding 12 months', 'Situated within State of Tamil Nadu'],
    exceptions: ['IT and ITeS establishments under G.O. Ms. No. 78 maintaining Internal Grievance Redressal Committee until 31st May 2027'],
    numericalValues: [
      { label: 'State Worker Threshold', value: 100, unit: 'workers' },
      { label: 'Submission Deadline', value: 90, unit: 'days' }
    ],
    jurisdiction: 'Tamil Nadu (State)',
    applicableEntities: ['industrial establishment in Tamil Nadu (>= 100 workers)'],
    source: {
      documentId: 'DOC-007',
      documentTitle: 'Tamil Nadu Industrial Relations Gazette Notification No. II(2)/LE/318/2025',
      version: 'v1.0',
      section: 'Rule 4(1) / விதி 4(1)',
      page: 5,
      text: 'Notwithstanding the threshold specified for Central establishments, in respect of industrial establishments situated within the State of Tamil Nadu, the employer of every establishment employing one hundred (100) or more workers on any day of the preceding twelve months shall submit draft standing orders electronically within 90 days.'
    }
  }
];

export const INITIAL_FINDINGS: LegalFinding[] = [
  {
    id: 'FND-001',
    pairId: 'PAIR-001',
    outputLabel: 'Potential contradiction detected',
    semanticLayer: 'contradiction',
    legalLayer: 'none',
    applicabilityLayer: {
      sameSubject: true,
      sameJurisdiction: true,
      overlappingEffectivePeriod: true,
      jurisdictionDetails: 'Both apply to Central sphere registered establishments across India.',
      temporalDetails: 'Both in force simultaneously from 2025-09-05 onwards (G.S.R. 412(E) commenced 2025-08-01; Circular issued 2025-09-05).'
    },
    documentA: {
      docId: 'DOC-003',
      title: 'Code on Wages (Central) Amendment Rules, 2025 (G.S.R. 412(E))',
      section: 'Clause 2 (Amending Rule 51(1))',
      page: 2,
      passage: 'In the Code on Wages (Central) Rules, 2024, in Rule 51, in sub-rule (1), for the words "within 30 days of the end of the financial year, i.e., on or before the 30th day of April", the words "within 45 days of the end of the financial year, i.e., on or before the 15th day of May" shall be substituted.',
      effectiveDate: '2025-08-01 (via S.O. 2891(E))'
    },
    documentB: {
      docId: 'DOC-005',
      title: 'Departmental Enforcement Circular No. CLC/2025/Ret-09',
      section: 'Paragraph 3(b)',
      page: 2,
      passage: 'All Regional Labour Commissioners (Central) are hereby directed to initiate automated show-cause notices against any registered establishment under Central sphere jurisdiction that fails to upload the Form-IV annual return within 15 days of the end of the financial year (i.e., by 15th April).',
      effectiveDate: '2025-09-05'
    },
    explanation: 'Deterministic rule check flagged incompatible deadline values (45 days / 15th May vs 15 days / 15th April) for the same subject ("registered establishment"), action ("upload Form-IV annual return"), and trigger ("end of financial year"). Furthermore, under Indian administrative law hierarchy, an executive departmental circular (DOC-005) cannot abridge a statutory deadline granted by delegated legislation (G.S.R. 412(E)) already in force since 1st August 2025.',
    uncertaintyNote: 'High confidence textual and temporal conflict. Verify whether any specialized sub-class of establishments is separately governed.',
    reviewStatus: 'Verified Correct',
    reviewerNotes: 'Confirmed genuine conflict: Circular CLC/2025/Ret-09 imposes a 15-day enforcement trigger contradicting the 45-day statutory window in amended Rule 51(1).'
  },
  {
    id: 'FND-002',
    pairId: 'PAIR-002',
    outputLabel: 'No contradiction established',
    semanticLayer: 'contradiction',
    legalLayer: 'amendment',
    applicabilityLayer: {
      sameSubject: true,
      sameJurisdiction: true,
      overlappingEffectivePeriod: false,
      jurisdictionDetails: 'Central sphere establishments.',
      temporalDetails: 'Disjoint effective ranges: Rule 51(1) v1 applied [2024-04-01, 2025-07-31]; Amendment G.S.R. 412(E) applies [2025-08-01, ∞) pursuant to S.O. 2891(E).'
    },
    documentA: {
      docId: 'DOC-002',
      title: 'Code on Wages (Central) Rules, 2024',
      section: 'Rule 51(1)',
      page: 34,
      passage: 'Every registered establishment to which the Code applies shall submit an annual unified return electronically in Form-IV on the Shram Suvidha Portal within 30 days of the end of the financial year, i.e., on or before the 30th day of April every year.',
      effectiveDate: '2024-04-01 to 2025-07-31'
    },
    documentB: {
      docId: 'DOC-003',
      title: 'Code on Wages (Central) Amendment Rules, 2025 (G.S.R. 412(E))',
      section: 'Clause 2 (Amending Rule 51(1))',
      page: 2,
      passage: 'In the Code on Wages (Central) Rules, 2024, in Rule 51, in sub-rule (1), for the words "within 30 days of the end of the financial year, i.e., on or before the 30th day of April", the words "within 45 days of the end of the financial year, i.e., on or before the 15th day of May" shall be substituted.',
      effectiveDate: '2025-08-01 onwards'
    },
    explanation: 'While NLI semantic analysis classifies "within 30 days" and "within 45 days" as incompatible statements, STASIS Layer-2 (Legal Relationship) and Layer-3 (Temporal Context) resolve this as a legitimate textual substitution amendment. Because Commencement Notification S.O. 2891(E) brought Clause 2 into force on 2025-08-01, the versions occupy non-overlapping effective periods. Suppressing false-positive contradiction alert.',
    uncertaintyNote: 'Note: Between publication (2025-06-10) and commencement (2025-08-01), the 30-day rule remained the operative requirement.',
    reviewStatus: 'Verified Correct',
    reviewerNotes: 'Crucial false-positive prevention: Baseline LLM flagged this as a contradiction; STASIS temporal engine properly resolved it as an amendment.'
  },
  {
    id: 'FND-003',
    pairId: 'PAIR-003',
    outputLabel: 'Possible contradiction; legal context required',
    semanticLayer: 'contradiction',
    legalLayer: 'exception',
    applicabilityLayer: {
      sameSubject: true,
      sameJurisdiction: false,
      overlappingEffectivePeriod: true,
      jurisdictionDetails: 'Central sphere (300 workers, 6 months) vs Tamil Nadu State sphere (100 workers, 90 days) with IT/ITeS exemption proviso.',
      temporalDetails: 'Both in force after 2025-06-01.'
    },
    documentA: {
      docId: 'DOC-006',
      title: 'Industrial Relations Code, 2020 (Act No. 35 of 2020)',
      section: 'Section 28(1)',
      page: 21,
      passage: 'The provisions of this Chapter shall apply to every industrial establishment wherein three hundred or more workers, are employed, or were employed on any day of the preceding twelve months, and the employer shall prepare draft standing orders within six months from the date of commencement of this Code.',
      effectiveDate: '2025-04-01'
    },
    documentB: {
      docId: 'DOC-007',
      title: 'Tamil Nadu Industrial Relations Gazette Notification No. II(2)/LE/318/2025',
      section: 'Rule 4(1) / விதி 4(1)',
      page: 5,
      passage: 'Notwithstanding the threshold specified for Central establishments, in respect of industrial establishments situated within the State of Tamil Nadu, the employer of every establishment employing one hundred (100) or more workers on any day of the preceding twelve months shall submit draft standing orders electronically within 90 days.',
      effectiveDate: '2025-06-01'
    },
    explanation: 'Thresholds (300 workers vs 100 workers) and preparation periods (6 months vs 90 days) differ materially. Under Concurrent List (List III) labour jurisdiction, State Rules govern state-sphere establishments in Tamil Nadu while Central rules govern central-sphere undertakings. However, multi-state employers operating in Tamil Nadu face a stricter 100-worker / 90-day requirement unless covered by the IT/ITeS G.O. Ms. No. 78 proviso.',
    uncertaintyNote: 'Requires legal verification of whether the lowered threshold in Tamil Nadu was notified via State Amendment Act with Presidential assent or delegated notification under Section 28(2).',
    reviewStatus: 'Needs Legal Counsel'
  },
  {
    id: 'FND-004',
    pairId: 'PAIR-004',
    outputLabel: 'Possible contradiction; legal context required',
    semanticLayer: 'contradiction',
    legalLayer: 'exception',
    applicabilityLayer: {
      sameSubject: true,
      sameJurisdiction: false,
      overlappingEffectivePeriod: true,
      jurisdictionDetails: 'Central Rules (10.5 hours max daily spread-over) vs Tamil Nadu Continuous Process Factory Rules (12 hours max daily spread-over).',
      temporalDetails: 'Both in force from 2025-06-01.'
    },
    documentA: {
      docId: 'DOC-002',
      title: 'Code on Wages (Central) Rules, 2024',
      section: 'Rule 6(2)',
      page: 7,
      passage: 'The number of hours which shall constitute a normal working day shall be eight hours, exclusive of a rest interval of not less than thirty minutes, and the spread-over of work inclusive of rest intervals shall not exceed ten and a half hours in any day.',
      effectiveDate: '2024-04-01'
    },
    documentB: {
      docId: 'DOC-007',
      title: 'Tamil Nadu Industrial Relations Gazette Notification No. II(2)/LE/318/2025',
      section: 'Rule 12(3) / விதி 12(3)',
      page: 11,
      passage: 'In continuous process manufacturing establishments located in Tamil Nadu, the daily spread-over of work inclusive of rest intervals may extend up to twelve (12) hours per day, subject to total weekly working hours not exceeding forty-eight (48) hours and payment of overtime wages at twice the ordinary rate of wages.',
      effectiveDate: '2025-06-01'
    },
    explanation: 'Rule 6(2) caps daily spread-over at 10.5 hours ("shall not exceed"), whereas Tamil Nadu Rule 12(3) permits up to 12 hours ("may extend up to") for continuous process manufacturing establishments. Modality shift ("shall not" vs "may") combined with sectoral and jurisdictional carving requires compliance verification for factories in Tamil Nadu.',
    uncertaintyNote: 'Applicable only to continuous process manufacturing units in Tamil Nadu; general establishments remain bound by the 10.5-hour cap.',
    reviewStatus: 'Pending Review'
  },
  {
    id: 'FND-005',
    pairId: 'PAIR-005',
    outputLabel: 'Insufficient evidence',
    semanticLayer: 'neutral',
    legalLayer: 'none',
    applicabilityLayer: {
      sameSubject: true,
      sameJurisdiction: true,
      overlappingEffectivePeriod: false,
      jurisdictionDetails: 'Central and State industrial establishments.',
      temporalDetails: 'Commencement date of proposed Section 77(1A) higher threshold notification is absent from corpus.'
    },
    documentA: {
      docId: 'DOC-006',
      title: 'Industrial Relations Code, 2020 (Act No. 35 of 2020)',
      section: 'Section 77(1)',
      page: 46,
      passage: 'The provisions of this Chapter shall apply to an industrial establishment (not being an establishment of a seasonal character or in which work is performed only intermittently) in which not less than three hundred workers, or such higher number of workers as may be notified by the appropriate Government, were employed on an average per working day in the preceding twelve months.',
      effectiveDate: '2025-04-01'
    },
    documentB: {
      docId: 'DOC-007',
      title: 'Tamil Nadu Industrial Relations Gazette Notification No. II(2)/LE/318/2025',
      section: 'Rule 4(1) / விதி 4(1)',
      page: 5,
      passage: 'Notwithstanding the threshold specified for Central establishments, in respect of industrial establishments situated within the State of Tamil Nadu, the employer of every establishment employing one hundred (100) or more workers on any day of the preceding twelve months shall submit draft standing orders electronically within 90 days.',
      effectiveDate: '2025-06-01'
    },
    explanation: 'Abstention triggered under STASIS Step 6 (Abstention Rule): While Section 77(1) mentions "three hundred workers" for Chapter X (Lay-off, Retrenchment and Closure) and Tamil Nadu Rule 4(1) mentions "one hundred workers" for Chapter IV (Standing Orders), they govern distinct statutory chapters and subjects. Furthermore, no notification under Section 77(1) regarding retrenchment thresholds in Tamil Nadu is present in the uploaded corpus.',
    uncertaintyNote: 'STASIS abstains from declaring a conflict when provisions govern distinct legal chapters or lack a connecting notification in the corpus.',
    reviewStatus: 'Insufficient Evidence Confirmed'
  }
];

export const INITIAL_GRAPH_NODES: GraphNode[] = [
  {
    id: 'NODE-ACT-01',
    label: 'Code on Wages, 2019',
    type: 'Act',
    jurisdiction: 'Central',
    effectiveRange: '[2020-12-18, ∞)',
    citation: 'Act No. 29 of 2019',
    summary: 'Principal parliamentary statute consolidating laws relating to wages, bonus, and equal remuneration.',
    x: 160,
    y: 120
  },
  {
    id: 'NODE-PROV-50',
    label: 'Section 50 & 67 (Rule-making & Returns)',
    type: 'Provision',
    jurisdiction: 'Central',
    effectiveRange: '[2020-12-18, ∞)',
    citation: 'Code on Wages, 2019 · Sec 50(1), 67(1) · pp. 28, 37',
    summary: 'Mandates maintenance of registers and empowers appropriate Government to prescribe annual return rules.',
    x: 420,
    y: 120
  },
  {
    id: 'NODE-RULE-51',
    label: 'Central Rules, 2024 — Rule 51(1)',
    type: 'Rule',
    jurisdiction: 'Central',
    effectiveRange: '[2024-04-01, 2025-07-31]',
    citation: 'Code on Wages (Central) Rules, 2024 · Rule 51(1) · p. 34',
    summary: 'Prescribes annual unified return in Form-IV within 30 days of end of financial year (30th April).',
    x: 700,
    y: 120
  },
  {
    id: 'NODE-EXC-MICRO',
    label: 'Proviso: Micro-Establishment (<10 Workers)',
    type: 'Exception',
    jurisdiction: 'Central',
    effectiveRange: '[2024-04-01, ∞)',
    citation: 'Code on Wages (Central) Rules, 2024 · Rule 51(1) Proviso · p. 34',
    summary: 'Exempts establishments employing fewer than 10 workers from full Form-IV, permitting simplified Form-IV-A.',
    x: 960,
    y: 70
  },
  {
    id: 'NODE-AMD-2025',
    label: 'Amendment Rules, 2025 (G.S.R. 412(E))',
    type: 'Amendment',
    jurisdiction: 'Central',
    effectiveRange: 'Published 2025-06-10; Effective [2025-08-01, ∞)',
    citation: 'G.S.R. 412(E) · Clause 2 · p. 2',
    summary: 'Substitutes 30-day Form-IV filing deadline with 45 days (on or before 15th May).',
    x: 700,
    y: 280
  },
  {
    id: 'NODE-NOTIF-2891',
    label: 'Commencement Notification S.O. 2891(E)',
    type: 'Notification',
    jurisdiction: 'Central',
    effectiveRange: '[2025-08-01, ∞)',
    citation: 'S.O. 2891(E) · Para 1 · p. 1',
    summary: 'Appoints 1st August 2025 as the date on which Clause 2 of G.S.R. 412(E) comes into force.',
    x: 420,
    y: 280
  },
  {
    id: 'NODE-CIRC-09',
    label: 'CLC Enforcement Circular Ret-09',
    type: 'Notification',
    jurisdiction: 'Central',
    effectiveRange: '[2025-09-05, ∞)',
    citation: 'Circular No. CLC/2025/Ret-09 · Para 3(b) · p. 2',
    summary: 'Directs automated show-cause notices if Form-IV is not uploaded within 15 days (15th April).',
    x: 960,
    y: 280
  },
  {
    id: 'NODE-ACT-IR',
    label: 'Industrial Relations Code, 2020 — Sec 28(1)',
    type: 'Act',
    jurisdiction: 'Central',
    effectiveRange: '[2025-04-01, ∞)',
    citation: 'Act No. 35 of 2020 · Sec 28(1) · p. 21',
    summary: 'Requires industrial establishments with >= 300 workers to prepare draft standing orders within 6 months.',
    x: 280,
    y: 430
  },
  {
    id: 'NODE-TN-GAZ',
    label: 'Tamil Nadu IR Gazette Rule 4(1)',
    type: 'Rule',
    jurisdiction: 'Tamil Nadu',
    effectiveRange: '[2025-06-01, ∞)',
    citation: 'TN Gazette No. II(2)/LE/318/2025 · Rule 4(1) · p. 5',
    summary: 'Lowers standing orders applicability threshold in Tamil Nadu to >= 100 workers with a 90-day electronic submission deadline.',
    x: 640,
    y: 430
  },
  {
    id: 'NODE-TN-EXC',
    label: 'Proviso: TN IT/ITeS Exemption (G.O. Ms. 78)',
    type: 'Exception',
    jurisdiction: 'Tamil Nadu',
    effectiveRange: '[2025-06-01, 2027-05-31]',
    citation: 'TN Gazette No. II(2)/LE/318/2025 · Rule 4(1) Proviso · p. 5',
    summary: 'Conditional exemption for IT/ITeS units maintaining an Internal Grievance Redressal Committee.',
    x: 960,
    y: 430
  }
];

export const INITIAL_GRAPH_EDGES: GraphEdge[] = [
  {
    id: 'EDGE-01',
    source: 'NODE-ACT-01',
    target: 'NODE-PROV-50',
    type: 'authorises',
    validRange: '[2020-12-18, ∞)',
    provenancePassage: 'The appropriate Government may, subject to the condition of previous publication, make rules for carrying out the provisions of this Code.',
    provenanceDoc: 'DOC-001 · Section 67(1) · p. 37',
    status: 'human_verified'
  },
  {
    id: 'EDGE-02',
    source: 'NODE-PROV-50',
    target: 'NODE-RULE-51',
    type: 'implements',
    validRange: '[2024-04-01, ∞)',
    provenancePassage: 'Every registered establishment to which the Code applies shall submit an annual unified return electronically in Form-IV...',
    provenanceDoc: 'DOC-002 · Rule 51(1) · p. 34',
    status: 'human_verified'
  },
  {
    id: 'EDGE-03',
    source: 'NODE-EXC-MICRO',
    target: 'NODE-RULE-51',
    type: 'qualifies',
    validRange: '[2024-04-01, ∞)',
    provenancePassage: 'Provided that micro-establishments employing fewer than 10 employees may submit a simplified quarterly declaration in Form-IV-A.',
    provenanceDoc: 'DOC-002 · Rule 51(1) Proviso · p. 34',
    status: 'human_verified'
  },
  {
    id: 'EDGE-04',
    source: 'NODE-AMD-2025',
    target: 'NODE-RULE-51',
    type: 'amends',
    validRange: '[2025-08-01, ∞)',
    provenancePassage: 'In Rule 51, in sub-rule (1), for the words "within 30 days...", the words "within 45 days..." shall be substituted.',
    provenanceDoc: 'DOC-003 · Clause 2 · p. 2',
    status: 'human_verified'
  },
  {
    id: 'EDGE-05',
    source: 'NODE-NOTIF-2891',
    target: 'NODE-AMD-2025',
    type: 'commences',
    validRange: '[2025-08-01, ∞)',
    provenancePassage: 'The Central Government hereby appoints the 1st day of August, 2025 as the date on which the provisions of Clause 2 amending Rule 51(1) shall come into force.',
    provenanceDoc: 'DOC-004 · Paragraph 1 · p. 1',
    status: 'human_verified'
  },
  {
    id: 'EDGE-06',
    source: 'NODE-CIRC-09',
    target: 'NODE-AMD-2025',
    type: 'conflicts_with',
    validRange: '[2025-09-05, ∞)',
    provenancePassage: 'Initiate automated show-cause notices against any registered establishment... that fails to upload the Form-IV annual return within 15 days of the end of the financial year.',
    provenanceDoc: 'DOC-005 · Paragraph 3(b) · p. 2',
    status: 'human_verified'
  },
  {
    id: 'EDGE-07',
    source: 'NODE-TN-GAZ',
    target: 'NODE-ACT-IR',
    type: 'qualifies',
    validRange: '[2025-06-01, ∞)',
    provenancePassage: 'Notwithstanding the threshold specified for Central establishments, in respect of industrial establishments situated within the State of Tamil Nadu... employing one hundred (100) or more workers...',
    provenanceDoc: 'DOC-007 · Rule 4(1) · p. 5',
    status: 'human_verified'
  },
  {
    id: 'EDGE-08',
    source: 'NODE-TN-EXC',
    target: 'NODE-TN-GAZ',
    type: 'qualifies',
    validRange: '[2025-06-01, 2027-05-31]',
    provenancePassage: 'Provided that IT and ITeS establishments granted conditional exemption under G.O. Ms. No. 78 shall maintain an Internal Grievance Redressal Committee in lieu of certified standing orders until 31st May 2027.',
    provenanceDoc: 'DOC-007 · Rule 4(1) Proviso · p. 5',
    status: 'human_verified'
  }
];

export const INITIAL_REGULATORY_CHANGES: RegulatoryChangeEvent[] = [
  {
    id: 'CHG-2025-01',
    instrumentTitle: 'Code on Wages (Central) Amendment Rules, 2025 (G.S.R. 412(E)) read with S.O. 2891(E)',
    instrumentId: 'DOC-003 / DOC-004',
    publicationDate: '2025-06-10',
    effectiveDate: '2025-08-01',
    previousInstrumentTitle: 'Code on Wages (Central) Rules, 2024',
    previousSection: 'Rule 51(1)',
    affectedEntities: ['All Central-sphere Registered Establishments (>= 10 employees)'],
    previousRequirement: 'Submit Annual Unified Return (Form-IV) on Shram Suvidha Portal within 30 days of financial year-end (by 30th April).',
    newRequirement: 'Submit Annual Unified Return (Form-IV) on Shram Suvidha Portal within 45 days of financial year-end (by 15th May).',
    changeCategory: 'Deadline Shift',
    impactSummary: 'Extends statutory annual return filing window by 15 calendar days beginning 1st August 2025. Note: Departmental Circular CLC/2025/Ret-09 dated 2025-09-05 erroneously references a 15-day window and has been flagged as a potential conflict.',
    verbatimDiffOld: 'within 30 days of the end of the financial year, i.e., on or before the 30th day of April every year',
    verbatimDiffNew: 'within 45 days of the end of the financial year, i.e., on or before the 15th day of May every year',
    pageCitation: 2
  },
  {
    id: 'CHG-2025-02',
    instrumentTitle: 'Tamil Nadu Industrial Relations Gazette Notification No. II(2)/LE/318/2025',
    instrumentId: 'DOC-007',
    publicationDate: '2025-05-12',
    effectiveDate: '2025-06-01',
    previousInstrumentTitle: 'Industrial Relations Code, 2020 (Central Baseline)',
    previousSection: 'Section 28(1)',
    affectedEntities: ['Industrial Establishments situated in Tamil Nadu employing 100 to 299 workers'],
    previousRequirement: 'Standing orders mandatory only for industrial establishments employing >= 300 workers, prepared within 6 months.',
    newRequirement: 'Standing orders mandatory for industrial establishments in Tamil Nadu employing >= 100 workers, submitted electronically within 90 days.',
    changeCategory: 'Threshold Modification',
    impactSummary: 'Brings mid-sized Tamil Nadu industrial establishments (100–299 workers) into mandatory Standing Orders compliance and compresses the preparation window from 6 months to 90 days. IT/ITeS units remain conditionally exempt until 31st May 2027 if an Internal Grievance Redressal Committee is constituted.',
    verbatimDiffOld: 'wherein three hundred or more workers, are employed... prepare draft standing orders within six months',
    verbatimDiffNew: 'employing one hundred (100) or more workers... submit draft standing orders electronically within 90 days',
    pageCitation: 5
  },
  {
    id: 'CHG-2025-03',
    instrumentTitle: 'Departmental Enforcement Circular No. CLC/2025/Ret-09',
    instrumentId: 'DOC-005',
    publicationDate: '2025-09-05',
    effectiveDate: '2025-09-05',
    previousInstrumentTitle: 'Code on Wages (Central) Amendment Rules, 2025 (G.S.R. 412(E))',
    previousSection: 'Rule 51(1) as amended',
    affectedEntities: ['Central-sphere Registered Establishments', 'Regional Labour Commissioners (Central)'],
    previousRequirement: 'Statutory deadline of 45 days (15th May) under amended Rule 51(1).',
    newRequirement: 'Automated show-cause notices triggered if Form-IV is not uploaded within 15 days (15th April).',
    changeCategory: 'Deadline Shift',
    impactSummary: 'Potential ultra vires administrative contradiction: Circular directs enforcement trigger 30 days prior to the statutory deadline established by G.S.R. 412(E).',
    verbatimDiffOld: 'within 45 days of the end of the financial year, i.e., on or before the 15th day of May',
    verbatimDiffNew: 'fails to upload the Form-IV annual return within 15 days of the end of the financial year (i.e., by 15th April)',
    pageCitation: 2
  }
];

export const INITIAL_OBLIGATIONS: StatutoryObligation[] = [
  {
    id: 'OBL-01',
    title: 'Monthly Wage Disbursement Cutoff',
    responsibleEntity: 'Every Employer',
    applicabilityThreshold: 'All employees engaged on monthly basis',
    deadline: 'Before expiry of 7th day of succeeding month',
    reportingAuthority: 'Inspector-cum-Facilitator',
    sourceInstrument: 'Code on Wages, 2019 (DOC-001)',
    sourceSection: 'Section 17(1)(iv)',
    page: 11,
    verbatimText: 'The employer shall pay or cause to be paid wages to the employees, engaged on... (iv) monthly basis, before the expiry of the seventh day of the succeeding month.',
    modality: 'mandatory',
    policyComparisonResult: {
      status: 'Potential Gap Identified',
      policyExcerpt: 'Clause 4.2 (Payroll Policy): Monthly salaries for permanent staff shall be processed and credited on or before the 10th calendar day of the following month.',
      gapExplanation: 'Company payroll policy permits disbursement up to the 10th day of the succeeding month, which exceeds the statutory ceiling of the 7th day under Section 17(1)(iv) of the Code on Wages, 2019 by 3 days.'
    }
  },
  {
    id: 'OBL-02',
    title: 'Full & Final Settlement upon Dismissal or Removal',
    responsibleEntity: 'Every Employer',
    applicabilityThreshold: 'Any employee removed or dismissed from service',
    deadline: 'Within 2 working days of removal or dismissal',
    reportingAuthority: 'Appropriate Government / Labour Authority',
    sourceInstrument: 'Code on Wages, 2019 (DOC-001)',
    sourceSection: 'Section 17(1) Proviso',
    page: 11,
    verbatimText: 'Provided that where an employee has been removed or dismissed from service, wages payable to him shall be paid within two working days of his removal or dismissal.',
    modality: 'mandatory',
    policyComparisonResult: {
      status: 'Potential Gap Identified',
      policyExcerpt: 'Clause 9.4 (Exit & Separation Policy): In cases of disciplinary termination or dismissal, full and final wage settlement will be processed in the next monthly payroll cycle (within 30-45 days).',
      gapExplanation: 'Company policy defers final wage payment upon termination to the next monthly cycle (30–45 days), directly conflicting with the mandatory 2-working-day proviso in Section 17(1).'
    }
  },
  {
    id: 'OBL-03',
    title: 'Annual Unified Return Filing (Form-IV)',
    responsibleEntity: 'Registered Establishment',
    applicabilityThreshold: 'Establishments employing >= 10 employees (Central Sphere)',
    deadline: 'Within 45 days of financial year-end (15th May) [Effective 2025-08-01]',
    reportingAuthority: 'Shram Suvidha Portal / Ministry of Labour',
    sourceInstrument: 'Code on Wages (Central) Amendment Rules, 2025 (DOC-003)',
    sourceSection: 'Rule 51(1) as amended by Clause 2',
    page: 2,
    verbatimText: 'Every registered establishment to which the Code applies shall submit an annual unified return electronically in Form-IV on the Shram Suvidha Portal within 45 days of the end of the financial year, i.e., on or before the 15th day of May every year.',
    modality: 'mandatory',
    policyComparisonResult: {
      status: 'Aligned in Provided Policy',
      policyExcerpt: 'Clause 11.1 (Statutory Filings): The Compliance Officer shall file the consolidated annual labour return on the Shram Suvidha portal no later than April 25th each year.',
      gapExplanation: 'Internal policy deadline (April 25th) falls safely within both the original 30-day statutory deadline (April 30th) and the amended 45-day deadline (May 15th), though it remains after the disputed April 15th circular date.'
    }
  },
  {
    id: 'OBL-04',
    title: 'Electronic Submission of Draft Standing Orders (Tamil Nadu)',
    responsibleEntity: 'Employer of Industrial Establishment in Tamil Nadu',
    applicabilityThreshold: '>= 100 workers employed on any day of preceding 12 months',
    deadline: 'Within 90 days of commencement / applicability',
    reportingAuthority: 'Certifying Officer, Labour Department, Tamil Nadu',
    sourceInstrument: 'Tamil Nadu IR Gazette Notification (DOC-007)',
    sourceSection: 'Rule 4(1) / விதி 4(1)',
    page: 5,
    verbatimText: 'In respect of industrial establishments situated within the State of Tamil Nadu, the employer of every establishment employing one hundred (100) or more workers on any day of the preceding twelve months shall submit draft standing orders electronically within 90 days.',
    modality: 'mandatory',
    policyComparisonResult: {
      status: 'Not Found in Provided Policy',
      policyExcerpt: 'Clause 2.1 (Industrial Relations): Standing orders shall be prepared for any manufacturing facility once headcount reaches 300 workers.',
      gapExplanation: 'Company policy tracks only the Central threshold of 300 workers and omits the 100-worker threshold and 90-day timeline applicable to establishments in Tamil Nadu under Rule 4(1).'
    }
  }
];

export const INITIAL_TEMPORAL_SNAPSHOTS: TemporalSnapshot[] = [
  {
    provisionKey: 'CW-RULE-51-1',
    title: 'Rule 51(1) — Annual Unified Return Filing Deadline',
    parentInstrument: 'Code on Wages (Central) Rules, 2024',
    timeline: [
      {
        versionId: 'v1.0 (Original Rule)',
        effectiveFrom: '2024-04-01',
        effectiveTo: '2025-07-31',
        publicationDate: '2024-01-15',
        commencementDate: '2024-04-01',
        triggerInstrument: 'Code on Wages (Central) Rules, 2024 (DOC-002)',
        eventType: 'Original Enactment',
        consolidatedText: 'Every registered establishment to which the Code applies shall submit an annual unified return electronically in Form-IV on the Shram Suvidha Portal within 30 days of the end of the financial year, i.e., on or before the 30th day of April every year. Provided that micro-establishments employing fewer than 10 employees may submit a simplified quarterly declaration in Form-IV-A.',
        statusOnDate: 'In Force',
        citationPage: 34
      },
      {
        versionId: 'v2.0-dormant (Published, Awaiting Commencement)',
        effectiveFrom: '2025-06-10',
        effectiveTo: '2025-07-31',
        publicationDate: '2025-06-10',
        commencementDate: null,
        triggerInstrument: 'Code on Wages (Central) Amendment Rules, 2025 — G.S.R. 412(E) (DOC-003)',
        eventType: 'Textual Amendment',
        amendmentInstruction: 'For the words "within 30 days of the end of the financial year, i.e., on or before the 30th day of April", substitute "within 45 days of the end of the financial year, i.e., on or before the 15th day of May". Subject to appointment of effective date via Official Gazette notification.',
        consolidatedText: '[OPERATIVE TEXT REMAINS v1.0 (30 DAYS / 30TH APRIL)] — Amendment G.S.R. 412(E) was published on 2025-06-10, but under its proviso, Clause 2 had not yet been brought into force during this interval.',
        statusOnDate: 'Not Yet In Force',
        citationPage: 2
      },
      {
        versionId: 'v2.0-active (Commenced via S.O. 2891(E))',
        effectiveFrom: '2025-08-01',
        effectiveTo: null,
        publicationDate: '2025-07-28',
        commencementDate: '2025-08-01',
        triggerInstrument: 'Commencement Notification S.O. 2891(E) (DOC-004)',
        eventType: 'Commencement Notification',
        amendmentInstruction: 'Central Government appoints 1st August 2025 as the effective date for Clause 2 of G.S.R. 412(E).',
        consolidatedText: 'Every registered establishment to which the Code applies shall submit an annual unified return electronically in Form-IV on the Shram Suvidha Portal within 45 days of the end of the financial year, i.e., on or before the 15th day of May every year. Provided that micro-establishments employing fewer than 10 employees may submit a simplified quarterly declaration in Form-IV-A.',
        statusOnDate: 'In Force',
        citationPage: 1
      }
    ]
  },
  {
    provisionKey: 'IR-SEC-28-1',
    title: 'Section 28(1) / Rule 4(1) — Standing Orders Worker Threshold',
    parentInstrument: 'Industrial Relations Code, 2020 & State Rules',
    timeline: [
      {
        versionId: 'v1.0 (Central Enactment)',
        effectiveFrom: '2025-04-01',
        effectiveTo: null,
        publicationDate: '2020-09-29',
        commencementDate: '2025-04-01',
        triggerInstrument: 'Industrial Relations Code, 2020 (DOC-006)',
        eventType: 'Original Enactment',
        consolidatedText: 'The provisions of this Chapter shall apply to every industrial establishment wherein three hundred or more workers, are employed, or were employed on any day of the preceding twelve months, and the employer shall prepare draft standing orders within six months from the date of commencement of this Code.',
        statusOnDate: 'In Force',
        citationPage: 21
      },
      {
        versionId: 'v1.1-TN (Tamil Nadu State Carve-out)',
        effectiveFrom: '2025-06-01',
        effectiveTo: null,
        publicationDate: '2025-05-12',
        commencementDate: '2025-06-01',
        triggerInstrument: 'Tamil Nadu Gazette Notification No. II(2)/LE/318/2025 (DOC-007)',
        eventType: 'State Exception',
        amendmentInstruction: 'State-level notification applicable to industrial establishments situated within Tamil Nadu lowering threshold to 100 workers and timeline to 90 days.',
        consolidatedText: 'In respect of industrial establishments situated within the State of Tamil Nadu, the employer of every establishment employing one hundred (100) or more workers on any day of the preceding twelve months shall submit draft standing orders electronically within 90 days. Provided that IT and ITeS establishments granted conditional exemption under G.O. Ms. No. 78 shall maintain an Internal Grievance Redressal Committee in lieu of certified standing orders until 31st May 2027.',
        statusOnDate: 'In Force',
        citationPage: 5
      }
    ]
  }
];

export const INITIAL_MULTILINGUAL_ITEMS: MultilingualGazetteItem[] = [
  {
    id: 'ML-001',
    gazetteNumber: 'TN Gazette Extraordinary No. II(2)/LE/318/2025',
    state: 'Tamil Nadu',
    publicationDate: '2025-05-12',
    ocrEngine: 'PaddleOCR Layout v2.6 + IndicLegal',
    ocrConfidence: '99.2% character accuracy · Bilingual 2-Column Layout Verified',
    layoutType: 'Two-Column Gazette Notification',
    sectionReference: 'Rule 4(1) / விதி 4(1)',
    page: 5,
    originalLanguage: 'Tamil',
    originalScriptText: 'தமிழ்நாடு மாநிலத்திற்குள் அமைந்துள்ள தொழிற்சாலைகள் மற்றும் நிறுவனங்களில், முந்தைய பன்னிரண்டு மாதங்களில் எந்தவொரு நாளிலும் நூறு (100) அல்லது அதற்கு மேற்பட்ட தொழிலாளர்கள் பணிபுரியும் ஒவ்வொரு நிறுவனத்தின் வேலையளிப்பவரும், 90 நாட்களுக்குள் வரைவு நிலையாணைகளை மின்னணு முறையில் சமர்ப்பிக்க வேண்டும்.',
    transliteration: 'Tamiḻnāṭu mānilattiṟkuḷ amaintuḷḷa toḻiṟcālaikaḷ maṟṟum niṟuvaṉaṅkaḷil, muntaiya paṉṉiraṇṭu mātaṅkaḷil entavoru nāḷilum nūṟu (100) allatu ataṟku mēṟpaṭṭa toḻilāḷarkaḷ paṇipuriyum ovvoru niṟuvaṉattiṉ vēlaiyaḷippavarum, 90 nāṭkaḷukkuḷ varaivu nilaiyāṇaikaḷai miṉṉaṇu muṟaiyil camarppikka vēṇṭum.',
    englishTranslation: 'In factories and establishments situated within the State of Tamil Nadu, the employer of every establishment in which one hundred (100) or more workers are employed on any day in the preceding twelve months shall submit draft standing orders electronically within 90 days.',
    centralCounterpartSection: 'Industrial Relations Code, 2020 — Section 28(1)',
    centralCounterpartText: 'The provisions of this Chapter shall apply to every industrial establishment wherein three hundred or more workers, are employed, or were employed on any day of the preceding twelve months, and the employer shall prepare draft standing orders within six months from the date of commencement of this Code.',
    conceptAlignment: 'Substantive Deviation Detected',
    comparisonNote: 'Cross-language concept alignment maps "வரைவு நிலையாணைகள்" (varaivu nilaiyāṇaikaḷ) to "draft standing orders" and "வேலையளிப்பவர்" (vēlaiyaḷippavar) to "employer". However, numerical and temporal parameters diverge: Tamil Nadu mandates 100 workers ("நூறு (100)") and 90 days ("90 நாட்களுக்குள்") versus Central Section 28(1) requiring 300 workers and 6 months.'
  },
  {
    id: 'ML-002',
    gazetteNumber: 'TN Gazette Extraordinary No. II(2)/LE/318/2025',
    state: 'Tamil Nadu',
    publicationDate: '2025-05-12',
    ocrEngine: 'PaddleOCR Layout v2.6 + IndicLegal',
    ocrConfidence: '98.8% character accuracy · Schedule Table Extracted',
    layoutType: 'Statutory Schedule Table',
    sectionReference: 'Rule 12(3) / விதி 12(3)',
    page: 11,
    originalLanguage: 'Tamil',
    originalScriptText: 'தமிழ்நாட்டில் அமைந்துள்ள தொடர் உற்பத்தித் தொழிற்சாலைகளில், ஓய்வு இடைவேளை உட்பட ஒரு நாளின் மொத்த வேலைப் பரவல் பன்னிரண்டு (12) மணி நேரம் வரை இருக்கலாம்; ஆனால் வாரத்தின் மொத்த வேலை நேரம் நாற்பத்தெட்டு (48) மணி நேரத்திற்கு மிகாமல் இருக்க வேண்டும்.',
    transliteration: 'Tamiḻnāṭṭil amaintuḷḷa toṭar uṟpattit toḻiṟcālaikaḷil, ōyvu iṭaivēḷai uṭpaṭa oru nāḷiṉ motta vēlaip paraval paṉṉiraṇṭu (12) maṇi nēram varai irukkalām; āṉāl vārattiṉ motta vēlai nēram nāṟpatteṭṭu (48) maṇi nērattiṟku mikāmal irukka vēṇṭum.',
    englishTranslation: 'In continuous process factories located in Tamil Nadu, the total daily spread-over of work including rest intervals may extend up to twelve (12) hours; however, the total weekly working hours shall not exceed forty-eight (48) hours.',
    centralCounterpartSection: 'Code on Wages (Central) Rules, 2024 — Rule 6(2)',
    centralCounterpartText: 'The number of hours which shall constitute a normal working day shall be eight hours, exclusive of a rest interval of not less than thirty minutes, and the spread-over of work inclusive of rest intervals shall not exceed ten and a half hours in any day.',
    conceptAlignment: 'State-Specific Proviso Added',
    comparisonNote: 'Legal term "மொத்த வேலைப் பரவல்" (motta vēlaip paraval) aligns with "spread-over of work". Tamil Nadu carves out a permissive 12-hour daily spread-over ("இருக்கலாம்" / may extend) for continuous process factories ("தொடர் உற்பத்தித் தொழிற்சாலைகளில்") compared to the Central 10.5-hour cap.'
  }
];

export const INITIAL_BENCHMARK_PAIRS: BenchmarkPair[] = [
  {
    pairId: 'PAIR-001',
    docA: 'DOC-003 (Amendment Rules 2025)',
    docB: 'DOC-005 (CLC Circular Ret-09)',
    sectionA: 'Clause 2 (Rule 51(1))',
    sectionB: 'Paragraph 3(b)',
    goldLabel: 'Direct contradiction',
    baselineAPred: 'Direct contradiction',
    baselineBPred: 'Direct contradiction',
    stasisPred: 'Direct contradiction',
    inForceTogether: true,
    jurisdictionMatch: true,
    notes: '45-day statutory deadline vs 15-day circular enforcement trigger; both active after 2025-09-05.'
  },
  {
    pairId: 'PAIR-002',
    docA: 'DOC-002 (Central Rules 2024)',
    docB: 'DOC-003 (Amendment Rules 2025)',
    sectionA: 'Rule 51(1)',
    sectionB: 'Clause 2',
    goldLabel: 'Amendment',
    baselineAPred: 'Direct contradiction',
    baselineBPred: 'Direct contradiction',
    stasisPred: 'Amendment',
    inForceTogether: false,
    jurisdictionMatch: true,
    notes: 'Baselines A & B false positive: flagged 30 days vs 45 days as conflict without recognizing substitution amendment and disjoint effective ranges.'
  },
  {
    pairId: 'PAIR-003',
    docA: 'DOC-006 (IR Code 2020)',
    docB: 'DOC-007 (TN IR Gazette 2025)',
    sectionA: 'Section 28(1)',
    sectionB: 'Rule 4(1)',
    goldLabel: 'Exception',
    baselineAPred: 'Direct contradiction',
    baselineBPred: 'Direct contradiction',
    stasisPred: 'Exception',
    inForceTogether: true,
    jurisdictionMatch: false,
    notes: 'State-level 100-worker threshold & IT/ITeS proviso vs Central 300-worker baseline.'
  },
  {
    pairId: 'PAIR-004',
    docA: 'DOC-002 (Central Rules 2024)',
    docB: 'DOC-007 (TN IR Gazette 2025)',
    sectionA: 'Rule 6(2)',
    sectionB: 'Rule 12(3)',
    goldLabel: 'Exception',
    baselineAPred: 'Direct contradiction',
    baselineBPred: 'Exception',
    stasisPred: 'Exception',
    inForceTogether: true,
    jurisdictionMatch: false,
    notes: '10.5h general spread-over vs 12h continuous-process factory exception in Tamil Nadu.'
  },
  {
    pairId: 'PAIR-005',
    docA: 'DOC-006 (IR Code 2020)',
    docB: 'DOC-007 (TN IR Gazette 2025)',
    sectionA: 'Section 77(1)',
    sectionB: 'Rule 4(1)',
    goldLabel: 'Unrelated',
    baselineAPred: 'Direct contradiction',
    baselineBPred: 'Direct contradiction',
    stasisPred: 'Unrelated',
    inForceTogether: true,
    jurisdictionMatch: false,
    notes: 'Baseline A & B false positive due to high vector similarity on "three hundred workers" vs "one hundred workers", ignoring that Sec 77 is Chapter X (Retrenchment) while Rule 4 is Standing Orders.'
  },
  {
    pairId: 'PAIR-006',
    docA: 'DOC-001 (Code on Wages 2019)',
    docB: 'DOC-002 (Central Rules 2024)',
    sectionA: 'Section 50(1)',
    sectionB: 'Rule 51(1)',
    goldLabel: 'Entailment',
    baselineAPred: 'Entailment',
    baselineBPred: 'Entailment',
    stasisPred: 'Entailment',
    inForceTogether: true,
    jurisdictionMatch: true,
    notes: 'Delegated rule implementing parent statutory mandate for electronic registers and returns.'
  }
];
