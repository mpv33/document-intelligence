import { randomUUID } from "node:crypto";
import type { BoundingBox, EvidenceRef, EvidenceSource, SourceLocation } from "shared-types";

export interface CreateEvidenceInput {
  documentId: string;
  source: EvidenceSource;
  location?: SourceLocation;
  text?: string;
  confidence?: number;
}

export function createEvidenceId(): string {
  return `ev_${randomUUID()}`;
}

export function createEvidence(input: CreateEvidenceInput): EvidenceRef {
  return {
    id: createEvidenceId(),
    documentId: input.documentId,
    source: input.source,
    location: input.location ?? {},
    text: input.text,
    confidence: input.confidence,
  };
}

export function pageLocation(
  pageNumber: number,
  bbox?: BoundingBox,
  extra?: Omit<SourceLocation, "pageNumber" | "bbox">,
): SourceLocation {
  return { pageNumber, bbox, ...extra };
}

export class EvidenceTracker {
  private readonly items: EvidenceRef[] = [];
  constructor(private readonly documentId: string) {}
  add(input: Omit<CreateEvidenceInput, "documentId">): EvidenceRef {
    const evidence = createEvidence({ ...input, documentId: this.documentId });
    this.items.push(evidence);
    return evidence;
  }
  list(): EvidenceRef[] {
    return [...this.items];
  }
  findByPage(pageNumber: number): EvidenceRef[] {
    return this.items.filter((item) => item.location.pageNumber === pageNumber);
  }
}

export function unionBoundingBoxes(boxes: BoundingBox[]): BoundingBox | undefined {
  if (boxes.length === 0) return undefined;
  const minX = Math.min(...boxes.map((box) => box.x));
  const minY = Math.min(...boxes.map((box) => box.y));
  const maxX = Math.max(...boxes.map((box) => box.x + box.width));
  const maxY = Math.max(...boxes.map((box) => box.y + box.height));
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/** Keeps only evidence IDs that exist in the document, deduplicated in order. */
export function filterEvidenceIds(ids: string[], allowed: Set<string>): string[] {
  return Array.from(new Set(ids.filter((id) => allowed.has(id))));
}
