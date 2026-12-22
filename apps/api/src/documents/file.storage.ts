import { GridFSBucket, type Db } from 'mongodb';

export interface StoredOriginal {
  buffer: Buffer;
  filename: string;
  mimeType: string;
}

/** Keeps the exact uploaded bytes so they can be opened, downloaded, or verified later. */
export interface OriginalFileStorage {
  put(id: string, file: StoredOriginal): Promise<void>;
  get(id: string): Promise<StoredOriginal | undefined>;
  delete(id: string): Promise<void>;
}

const BUCKET_NAME = 'originals';

/** Stores originals in MongoDB GridFS, so no local disk folder is needed. */
export class GridFsFileStorage implements OriginalFileStorage {
  private readonly bucket: GridFSBucket;

  constructor(db: Db) {
    this.bucket = new GridFSBucket(db, { bucketName: BUCKET_NAME });
  }

  async put(id: string, file: StoredOriginal): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      const upload = this.bucket.openUploadStream(id, {
        metadata: { filename: file.filename, mimeType: file.mimeType },
      });
      upload.once('error', reject);
      upload.once('finish', () => resolve());
      upload.end(file.buffer);
    });
  }

  async get(id: string): Promise<StoredOriginal | undefined> {
    const [info] = await this.bucket.find({ filename: id }).sort({ uploadDate: -1 }).limit(1).toArray();
    if (!info) return undefined;

    const chunks: Buffer[] = [];
    await new Promise<void>((resolve, reject) => {
      this.bucket
        .openDownloadStream(info._id)
        .on('data', (chunk: Buffer) => chunks.push(chunk))
        .once('error', reject)
        .once('end', () => resolve());
    });

    const metadata = (info.metadata ?? {}) as { filename?: string; mimeType?: string };
    return {
      buffer: Buffer.concat(chunks),
      filename: metadata.filename ?? id,
      mimeType: metadata.mimeType ?? 'application/octet-stream',
    };
  }

  async delete(id: string): Promise<void> {
    const files = await this.bucket.find({ filename: id }).toArray();
    await Promise.all(files.map((file) => this.bucket.delete(file._id)));
  }
}
