import type { AgentWorkflowDefinition } from 'shared-types';

export const BUILTIN_WORKFLOWS: AgentWorkflowDefinition[] = [
  {
    id: 'full-document-audit',
    name: 'Full Document Audit',
    description:
      'Understands the document, runs classification, extraction, and anomaly detection in parallel, checks completeness and consistency, pauses for human approval when high-severity anomalies appear, and compiles final audit findings.',
    version: 1,
    steps: [
      { id: 'understand', name: 'Document Understanding', type: 'agent', agent: 'document_understanding' },
      {
        id: 'parallel_analysis',
        name: 'Parallel Analysis',
        type: 'parallel',
        steps: [
          { id: 'classify', name: 'Classify Document', type: 'agent', agent: 'classification', maxRetries: 1 },
          { id: 'extract', name: 'Extract Key Fields', type: 'agent', agent: 'extraction', maxRetries: 1 },
          { id: 'anomaly', name: 'Anomaly Detection', type: 'agent', agent: 'anomaly', maxRetries: 1 },
        ],
      },
      { id: 'completeness', name: 'Completeness Check', type: 'agent', agent: 'completeness' },
      { id: 'consistency', name: 'Consistency Check', type: 'agent', agent: 'consistency' },
      {
        id: 'risk_gate',
        name: 'High-Severity Risk Gate',
        type: 'condition',
        condition: { path: 'anomaly.hasHighSeverity', equals: true },
        onTrue: [
          {
            id: 'human_approval',
            name: 'Human Risk Approval',
            type: 'checkpoint',
            approvalMessage: 'High-severity anomalies were detected. Approve to finalize audit findings or reject to stop.',
          },
        ],
      },
      { id: 'findings', name: 'Compile Audit Findings', type: 'agent', agent: 'audit_findings' },
    ],
  },
  {
    id: 'quick-triage',
    name: 'Quick Document Triage',
    description: 'Fast sequential workflow that inspects, classifies, and summarizes readiness.',
    version: 1,
    steps: [
      { id: 'understand', name: 'Document Understanding', type: 'agent', agent: 'document_understanding' },
      { id: 'classify', name: 'Classify Document', type: 'agent', agent: 'classification', maxRetries: 1 },
      { id: 'findings', name: 'Compile Triage Summary', type: 'agent', agent: 'audit_findings' },
    ],
  },
  {
    id: 'human-reviewed-extraction',
    name: 'Human-Reviewed Extraction',
    description: 'Extracts structured fields, validates completeness, pauses at a mandatory human checkpoint, and finalizes findings.',
    version: 1,
    steps: [
      { id: 'understand', name: 'Document Understanding', type: 'agent', agent: 'document_understanding' },
      { id: 'extract', name: 'Extract Key Fields', type: 'agent', agent: 'extraction', maxRetries: 1 },
      { id: 'completeness', name: 'Completeness Check', type: 'agent', agent: 'completeness' },
      {
        id: 'human_approval',
        name: 'Review Extracted Fields',
        type: 'checkpoint',
        approvalMessage: 'Please review the extracted fields and completeness score before finalizing.',
      },
      { id: 'findings', name: 'Compile Audit Findings', type: 'agent', agent: 'audit_findings' },
    ],
  },
];

export function getBuiltinWorkflow(id: string): AgentWorkflowDefinition | undefined {
  return BUILTIN_WORKFLOWS.find((w) => w.id === id);
}
