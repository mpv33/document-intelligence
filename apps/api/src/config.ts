import { DEFAULT_ENGINE_CONFIG } from 'shared-types';

export const apiConfig = {
  port: Number(process.env.PORT ?? 3001),
  maxSizeBytes: Number(process.env.MAX_FILE_SIZE_BYTES ?? DEFAULT_ENGINE_CONFIG.maxSizeBytes),
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  ocrEnabled: process.env.OCR_ENABLED !== 'false',
  mongoUri: process.env.MONGO_URI ?? process.env.DATABASE_URL ?? '',
};
