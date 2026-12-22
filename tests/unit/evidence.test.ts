import { describe, expect, it } from 'vitest';
import { EvidenceTracker, unionBoundingBoxes } from 'document-engine';

describe('EvidenceTracker', () => {
  it('assigns prefixed ids and links each reference to the document', () => {
    const tracker = new EvidenceTracker('doc_1');
    const ref = tracker.add({ source: 'embedded-text', text: 'hi', location: { pageNumber: 1 } });

    expect(ref.id).toMatch(/^ev_/);
    expect(ref.documentId).toBe('doc_1');
    expect(ref.source).toBe('embedded-text');
  });

  it('filters evidence by page number', () => {
    const tracker = new EvidenceTracker('doc_1');
    tracker.add({ source: 'embedded-text', location: { pageNumber: 1 } });
    tracker.add({ source: 'ocr', location: { pageNumber: 2 } });
    tracker.add({ source: 'layout', location: { pageNumber: 2 } });

    expect(tracker.findByPage(1)).toHaveLength(1);
    expect(tracker.findByPage(2)).toHaveLength(2);
    expect(tracker.findByPage(3)).toHaveLength(0);
  });

  it('returns a copy so callers cannot mutate internal state', () => {
    const tracker = new EvidenceTracker('doc_1');
    tracker.add({ source: 'metadata' });

    tracker.list().pop();

    expect(tracker.list()).toHaveLength(1);
  });
});

describe('unionBoundingBoxes', () => {
  it('returns undefined when there are no boxes', () => {
    expect(unionBoundingBoxes([])).toBeUndefined();
  });

  it('computes the box that encloses all inputs', () => {
    expect(
      unionBoundingBoxes([
        { x: 10, y: 10, width: 20, height: 5 },
        { x: 40, y: 30, width: 10, height: 10 },
      ]),
    ).toEqual({ x: 10, y: 10, width: 40, height: 30 });
  });
});
