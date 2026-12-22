import { createWorker, type Worker } from 'tesseract.js';
import type { BoundingBox, OcrResult, TextItem } from 'shared-types';

export interface OcrEngine {
  recognize(image: Buffer, language?: string): Promise<OcrResult>;
  terminate(): Promise<void>;
}

function toBbox(box?: {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}): BoundingBox | undefined {
  if (!box) {
    return undefined;
  }
  return {
    x: box.x0,
    y: box.y0,
    width: Math.max(0, box.x1 - box.x0),
    height: Math.max(0, box.y1 - box.y0),
  };
}

export class TesseractOcrEngine implements OcrEngine {
  private worker: Worker | undefined;
  private language: string | undefined;

  async recognize(image: Buffer, language = 'eng'): Promise<OcrResult> {
    const worker = await this.getWorker(language);
    const result = await worker.recognize(image);
    const items: TextItem[] = (result.data.words ?? []).map((word) => ({
      text: word.text,
      bbox: toBbox(word.bbox),
      fontSize: word.bbox ? Math.max(0, word.bbox.y1 - word.bbox.y0) : undefined,
    }));

    return {
      text: (result.data.text ?? '').trim(),
      confidence: result.data.confidence ?? 0,
      items,
    };
  }

  async terminate(): Promise<void> {
    if (this.worker) {
      await this.worker.terminate();
      this.worker = undefined;
      this.language = undefined;
    }
  }

  private async getWorker(language: string): Promise<Worker> {
    if (this.worker && this.language === language) {
      return this.worker;
    }
    if (this.worker) {
      await this.worker.terminate();
    }
    this.worker = await createWorker(language);
    this.language = language;
    return this.worker;
  }
}

export function createOcrEngine(): OcrEngine {
  return new TesseractOcrEngine();
}
