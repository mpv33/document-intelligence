import { apiConfig } from '../config';

/**
 * Minimal structured logger. Writes one JSON object per line.
 * Level defaults to `apiConfig.logLevel` (debug | info | warn | error | silent).
 */
const LEVELS = { debug: 10, info: 20, warn: 30, error: 40, silent: 100 } as const;
type Level = keyof typeof LEVELS;
type LogFields = Record<string, unknown>;

function threshold(): number {
  const configured = (process.env.LOG_LEVEL ?? apiConfig.logLevel).toLowerCase();
  return configured in LEVELS ? LEVELS[configured as Level] : LEVELS.info;
}

function serialize(fields: LogFields): LogFields {
  return Object.fromEntries(
    Object.entries(fields).map(([key, value]) => [
      key,
      value instanceof Error ? { name: value.name, message: value.message, stack: value.stack } : value,
    ]),
  );
}

function write(level: Exclude<Level, 'silent'>, message: string, fields: LogFields = {}): void {
  if (LEVELS[level] < threshold()) {
    return;
  }
  const line = JSON.stringify({ time: new Date().toISOString(), level, message, ...serialize(fields) });
  if (level === 'warn' || level === 'error') {
    console.error(line);
  } else {
    console.log(line);
  }
}

export const logger = {
  debug: (message: string, fields?: LogFields) => write('debug', message, fields),
  info: (message: string, fields?: LogFields) => write('info', message, fields),
  warn: (message: string, fields?: LogFields) => write('warn', message, fields),
  error: (message: string, fields?: LogFields) => write('error', message, fields),
};
