import type {
  DetectedFileType,
  FileValidationConfig,
  IngestedFile,
  ProcessingError,
} from 'shared-types';
import { DEFAULT_ENGINE_CONFIG } from 'shared-types';

export interface ValidationResult {
  ok: boolean;
  errors: ProcessingError[];
}

export function validateIngestedFile(
  file: IngestedFile,
  detected: DetectedFileType,
  config: FileValidationConfig = {
    maxSizeBytes: DEFAULT_ENGINE_CONFIG.maxSizeBytes,
    allowedMimeTypes: DEFAULT_ENGINE_CONFIG.allowedMimeTypes,
  },
): ValidationResult {
  const errors: ProcessingError[] = [];

  if (!file.buffer || file.buffer.length === 0) {
    errors.push({
      code: 'EMPTY_FILE',
      message: 'The uploaded file is empty.',
      stage: 'validation',
      recoverable: false,
    });
  }

  if (file.buffer.length > config.maxSizeBytes) {
    errors.push({
      code: 'FILE_TOO_LARGE',
      message: `File exceeds the configured size limit of ${config.maxSizeBytes} bytes.`,
      stage: 'validation',
      recoverable: false,
    });
  }

  if (!detected.supported || !config.allowedMimeTypes.includes(detected.mimeType as never)) {
    errors.push({
      code: 'UNSUPPORTED_FILE_TYPE',
      message: `Unsupported file type: ${detected.mimeType}.`,
      stage: 'validation',
      recoverable: false,
    });
  }

  return { ok: errors.length === 0, errors };
}
