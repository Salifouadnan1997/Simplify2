/**
 * Simplify Studio Documentaire — Real-Time Job Event Bus (SSE)
 *
 * Broadcasts incremental job progress, step transitions, and freshly drafted sections
 * to authenticated SSE subscribers without requiring external Redis infrastructure.
 */

import { EventEmitter } from 'events';

export interface StudioJobStreamEvent {
  type: 'snapshot' | 'step' | 'section' | 'done' | 'error' | 'heartbeat';
  jobId: string;
  projectId: string;
  timestamp: string;
  payload: Record<string, unknown>;
}

class StudioJobEventBus {
  private emitter = new EventEmitter();

  constructor() {
    this.emitter.setMaxListeners(200);
  }

  private channel(jobId: string): string {
    return `studio_job:${jobId}`;
  }

  emitEvent(event: StudioJobStreamEvent): void {
    this.emitter.emit(this.channel(event.jobId), event);
  }

  subscribe(jobId: string, listener: (event: StudioJobStreamEvent) => void): () => void {
    const ch = this.channel(jobId);
    this.emitter.on(ch, listener);
    return () => {
      this.emitter.off(ch, listener);
    };
  }
}

export const studioJobEventBus = new StudioJobEventBus();
