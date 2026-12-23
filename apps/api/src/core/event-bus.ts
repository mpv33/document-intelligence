import { randomUUID } from 'node:crypto';
import type { PlatformEvent, PlatformEventType } from 'shared-types';
import { logger } from './logger';

/** Anything that wants to be told about platform events (webhooks, metrics, tests). */
export interface EventSink {
  publish(type: PlatformEventType, data: Record<string, unknown>): void;
}

type Listener = (event: PlatformEvent) => void;

/**
 * In-process event bus. Services publish after state changes are saved; listeners run
 * asynchronously so a slow webhook never blocks document processing or an HTTP response.
 */
export class EventBus implements EventSink {
  private readonly listeners = new Set<Listener>();

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  publish(type: PlatformEventType, data: Record<string, unknown>): void {
    const event: PlatformEvent = { id: `evt_${randomUUID()}`, type, createdAt: new Date().toISOString(), data };
    logger.info('platform_event', { eventId: event.id, type });
    for (const listener of this.listeners) {
      setImmediate(() => {
        try {
          listener(event);
        } catch (error) {
          logger.error('platform_event_listener_failed', { eventId: event.id, type, error });
        }
      });
    }
  }
}
