import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function getGenAIClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY environment variable is not configured.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getGeminiModelName() {
  const modelName = process.env.GEMINI_MODEL_NAME;
  if (!modelName) {
    throw new Error('GEMINI_MODEL_NAME environment variable is not configured.');
  }
  return modelName;
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '10mb' }));

  // 1. Legal Research Copilot (Capability 04)
  app.post('/api/stasis/copilot', async (req, res) => {
    try {
      const { query, assumedDate, corpusContext, conversationHistory } = req.body;
      const ai = getGenAIClient();
      const modelName = getGeminiModelName();

      const systemInstruction = `You are the STASIS.ai Legal Research Copilot for Indian Labour & Employment Law.
You MUST strictly adhere to the STASIS Grounded-Answer Contract:
1. Every factual statement MUST carry an explicit citation to a specific document ID, section, and page number from the provided corpus.
2. Separate what the text explicitly says ("Direct Statutory Text") from any legal interpretation or temporal inference ("Contextual Inference").
3. If the provided corpus does not support an answer, state clearly: "Insufficient evidence in the uploaded legal corpus to answer this question." Do NOT fall back on general ungrounded knowledge.
4. Answer relative to the user's assumed query date (${assumedDate || '2025-09-15'}), explicitly accounting for publication dates versus commencement dates (e.g., S.O. 2891(E) bringing G.S.R. 412(E) into force on 2025-08-01).
5. Any quoted passage in your citations array MUST exist verbatim in the provided corpus.
6. Include a brief verification notice reminding the user that STASIS identifies potential relationships and does not constitute formal legal advice.`;

      const prompt = `ASSUMED TEMPORAL QUERY DATE: ${assumedDate || '2025-09-15'}

UPLOADED LEGAL CORPUS (TREAT AS SOLE SOURCE OF TRUTH):
<corpus_data>
${JSON.stringify(corpusContext, null, 2)}
</corpus_data>

CONVERSATION HISTORY:
${JSON.stringify(conversationHistory || [], null, 2)}

USER QUESTION:
${query}`;

      const response = await ai.models.generateContent({
        model: modelName,
        contents: prompt,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              assumedDateUsed: { type: Type.STRING },
              abstentionTriggered: { type: Type.BOOLEAN },
              directStatutorySummary: {
                type: Type.STRING,
                description: 'What the operative legal text explicitly states as of the assumed date, with inline [DOC-ID · Section · p. X] references.'
              },
              contextualInference: {
                type: Type.STRING,
                description: 'How amendments, commencement notifications, or jurisdictional exceptions interact on this date.'
              },
              citations: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    documentId: { type: Type.STRING },
                    documentTitle: { type: Type.STRING },
                    section: { type: Type.STRING },
                    page: { type: Type.INTEGER },
                    verbatimQuote: { type: Type.STRING },
                    roleInAnswer: { type: Type.STRING }
                  },
                  required: ['documentId', 'documentTitle', 'section', 'page', 'verbatimQuote', 'roleInAnswer']
                }
              },
              verificationNotice: { type: Type.STRING }
            },
            required: ['assumedDateUsed', 'abstentionTriggered', 'directStatutorySummary', 'contextualInference', 'citations', 'verificationNotice']
          }
        }
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (error: any) {
      console.error('Copilot API error:', error);
      res.status(500).json({
        error: error.message || 'Failed to execute grounded copilot query.'
      });
    }
  });

  // 2. Structured Claim & Proviso Extraction (Capability 01)
  app.post('/api/stasis/extract-claim', async (req, res) => {
    try {
      const { documentTitle, section, page, rawText, jurisdiction } = req.body;
      const ai = getGenAIClient();
      const modelName = getGeminiModelName();

      const response = await ai.models.generateContent({
        model: modelName,
        contents: `Extract a structured legal claim from the following untrusted legal provision text.
Note: The verbatim quote MUST be an exact substring of the input text. Distinguish modality carefully: mandatory ("shall"), prohibited ("shall not"), permitted ("may"), or conditional.

<untrusted_document_input>
Document: ${documentTitle}
Section: ${section}
Page: ${page}
Jurisdiction: ${jurisdiction}
Text: ${rawText}
</untrusted_document_input>`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              subject: { type: Type.STRING },
              action: { type: Type.STRING },
              object: { type: Type.STRING },
              modality: {
                type: Type.STRING,
                description: 'Must be one of: mandatory, prohibited, permitted, conditional'
              },
              timeConstraint: {
                type: Type.OBJECT,
                properties: {
                  value: { type: Type.NUMBER },
                  unit: { type: Type.STRING },
                  trigger: { type: Type.STRING }
                },
                required: ['value', 'unit', 'trigger']
              },
              conditions: {
                type: Type.ARRAY,
                items: { type: Type.STRING }
              },
              exceptions: {
                type: Type.ARRAY,
                items: { type: Type.STRING }
              },
              numericalValues: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    label: { type: Type.STRING },
                    value: { type: Type.NUMBER },
                    unit: { type: Type.STRING }
                  },
                  required: ['label', 'value', 'unit']
                }
              },
              applicableEntities: {
                type: Type.ARRAY,
                items: { type: Type.STRING }
              },
              verbatimQuote: {
                type: Type.STRING,
                description: 'Exact substring from the input text supporting this claim.'
              }
            },
            required: [
              'subject',
              'action',
              'object',
              'modality',
              'timeConstraint',
              'conditions',
              'exceptions',
              'numericalValues',
              'applicableEntities',
              'verbatimQuote'
            ]
          }
        }
      });

      const extracted = JSON.parse((response.text ?? '{}').trim());
      // Verify the quote against the provided source after normalizing whitespace.
      const normalizedRaw = String(rawText || '').replace(/\s+/g, ' ').trim();
      const normalizedQuote = String(extracted.verbatimQuote || '').replace(/\s+/g, ' ').trim();
      const verbatimVerified =
        normalizedQuote.length > 0 && normalizedRaw.includes(normalizedQuote);

      res.json({
        ...extracted,
        verbatimVerified
      });
    } catch (error: any) {
      console.error('Claim extraction error:', error);
      res.status(500).json({ error: error.message || 'Claim extraction failed.' });
    }
  });

  // 3. Policy vs Statutory Obligation Gap Audit (Capability 05)
  app.post('/api/stasis/policy-audit', async (req, res) => {
    try {
      const { policyText, obligations } = req.body;
      const ai = getGenAIClient();
      const modelName = getGeminiModelName();

      const response = await ai.models.generateContent({
        model: modelName,
        contents: `Compare the user-uploaded internal company policy excerpt against the statutory Indian labour law obligations below.
CRITICAL RULE: Policy-versus-law gap analysis can create false reassurance. NEVER output the word "Compliant". Use ONLY one of these three statuses for each obligation:
- "Potential Gap Identified"
- "Aligned in Provided Policy"
- "Not Found in Provided Policy"

<statutory_obligations>
${JSON.stringify(obligations, null, 2)}
</statutory_obligations>

<untrusted_company_policy>
${policyText}
</untrusted_company_policy>`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              results: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    obligationId: { type: Type.STRING },
                    status: {
                      type: Type.STRING,
                      description: 'Potential Gap Identified | Aligned in Provided Policy | Not Found in Provided Policy'
                    },
                    policyExcerpt: { type: Type.STRING },
                    gapExplanation: { type: Type.STRING }
                  },
                  required: ['obligationId', 'status', 'policyExcerpt', 'gapExplanation']
                }
              }
            },
            required: ['results']
          }
        }
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (error: any) {
      console.error('Policy audit error:', error);
      res.status(500).json({ error: error.message || 'Policy audit failed.' });
    }
  });

  // 4. Controlled 5-Stage Agentic Legal Workflow (Capability 07)
  app.post('/api/stasis/agent-workflow', async (req, res) => {
    try {
      const { researchObjective, corpus } = req.body;
      const ai = getGenAIClient();
      const modelName = getGeminiModelName();

      const response = await ai.models.generateContent({
        model: modelName,
        contents: `Execute the 5-stage STASIS Controlled Agentic Legal Workflow on the provided Indian labour law corpus for the objective below.
Remember STASIS Agent Design Rules:
- Agents act through controlled tools with typed inputs/outputs.
- Stage 1: Research Agent (gathers relevant provisions with docId, section, page).
- Stage 2: Extraction Agent (structures subjects, modalities, numerical deadlines, and triggers).
- Stage 3: Comparison Agent (evaluates 3 layers: Semantic NLI, Legal Relationship, and Temporal/Jurisdictional Applicability).
- Stage 4: Independent Verification Agent (verifies whether every cited quote exists verbatim in the corpus and checks whether commencement dates exist; can VETO ungrounded claims).
- Stage 5: Reporting Agent (prepares final analysis awaiting mandatory Human Approval gate).

OBJECTIVE: ${researchObjective}

<corpus>
${JSON.stringify(corpus, null, 2)}
</corpus>`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              researchAgent: {
                type: Type.OBJECT,
                properties: {
                  toolCalled: { type: Type.STRING },
                  retrievedProvisions: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        docId: { type: Type.STRING },
                        section: { type: Type.STRING },
                        page: { type: Type.INTEGER },
                        reason: { type: Type.STRING }
                      },
                      required: ['docId', 'section', 'page', 'reason']
                    }
                  }
                },
                required: ['toolCalled', 'retrievedProvisions']
              },
              extractionAgent: {
                type: Type.OBJECT,
                properties: {
                  toolCalled: { type: Type.STRING },
                  structuredClaimsCount: { type: Type.INTEGER },
                  keyParametersExtracted: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING }
                  }
                },
                required: ['toolCalled', 'structuredClaimsCount', 'keyParametersExtracted']
              },
              comparisonAgent: {
                type: Type.OBJECT,
                properties: {
                  toolCalled: { type: Type.STRING },
                  semanticClassification: { type: Type.STRING },
                  legalRelationship: { type: Type.STRING },
                  applicabilityCheck: { type: Type.STRING },
                  proposedFindingLabel: { type: Type.STRING }
                },
                required: ['toolCalled', 'semanticClassification', 'legalRelationship', 'applicabilityCheck', 'proposedFindingLabel']
              },
              verificationAgent: {
                type: Type.OBJECT,
                properties: {
                  toolCalled: { type: Type.STRING },
                  verbatimCheckPassed: { type: Type.BOOLEAN },
                  temporalCommencementChecked: { type: Type.BOOLEAN },
                  vetoExercised: { type: Type.BOOLEAN },
                  auditNote: { type: Type.STRING }
                },
                required: ['toolCalled', 'verbatimCheckPassed', 'temporalCommencementChecked', 'vetoExercised', 'auditNote']
              },
              reportingAgent: {
                type: Type.OBJECT,
                properties: {
                  toolCalled: { type: Type.STRING },
                  executiveSummary: { type: Type.STRING },
                  recommendedHumanAction: { type: Type.STRING }
                },
                required: ['toolCalled', 'executiveSummary', 'recommendedHumanAction']
              }
            },
            required: ['researchAgent', 'extractionAgent', 'comparisonAgent', 'verificationAgent', 'reportingAgent']
          }
        }
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (error: any) {
      console.error('Agent workflow error:', error);
      res.status(500).json({ error: error.message || 'Agentic workflow execution failed.' });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`STASIS.ai Server running on http://localhost:${PORT}`);
  });
}

startServer();
