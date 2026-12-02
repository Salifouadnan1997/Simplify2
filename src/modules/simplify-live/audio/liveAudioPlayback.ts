/**
 * Simplify Live — Ordered Queued Audio Playback Controller with Earphone Sink Routing, Barge-In & Pause/Resume
 */

import i18n from '../../../i18n';
import {
  applyPreferredSinkToAudioElement,
  type PlaybackIssueCode,
} from './liveBrowserSpeechSynthesis';

export class LiveAudioPlayer {
  private currentAudio: HTMLAudioElement | null = null;
  private currentObjectUrl: string | null = null;
  private lastPlayedBlob: Blob | null = null;
  private playbackWatchdogTimer: ReturnType<typeof setTimeout> | null = null;
  private queue: Array<{
    blob: Blob;
    rememberForReplay: boolean;
    resolve: () => void;
    reject: (err: Error) => void;
  }> = [];
  private draining = false;
  private pausedQueue = false;
  private isPlayingNow = false;
  private listeners = new Set<(playing: boolean) => void>();
  private issueListeners = new Set<(issue: PlaybackIssueCode, message: string) => void>();

  public onPlaybackStateChange(listener: (playing: boolean) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public onPlaybackIssue(
    listener: (issue: PlaybackIssueCode, message: string) => void
  ): () => void {
    this.issueListeners.add(listener);
    return () => {
      this.issueListeners.delete(listener);
    };
  }

  private notifyIssue(issue: PlaybackIssueCode, message: string): void {
    for (const listener of this.issueListeners) {
      try {
        listener(issue, message);
      } catch {}
    }
  }

  private notifyState(playing: boolean): void {
    this.isPlayingNow = playing;
    for (const listener of this.listeners) {
      try {
        listener(playing);
      } catch {}
    }
  }

  public isPlaying(): boolean {
    return this.isPlayingNow;
  }

  public hasLastAudio(): boolean {
    return Boolean(this.lastPlayedBlob && this.lastPlayedBlob.size > 0);
  }

  public pause(): void {
    this.pausedQueue = true;
    if (this.currentAudio) {
      try {
        this.currentAudio.pause();
      } catch {}
    }
    this.notifyState(false);
  }

  public resume(): void {
    this.pausedQueue = false;
    if (this.currentAudio) {
      this.notifyState(true);
      void this.currentAudio.play().catch(() => {});
      return;
    }
    void this.drainQueue();
  }

  private stopCurrentOnly(): void {
    if (this.playbackWatchdogTimer) {
      clearTimeout(this.playbackWatchdogTimer);
      this.playbackWatchdogTimer = null;
    }
    if (this.currentAudio) {
      try {
        this.currentAudio.pause();
        this.currentAudio.currentTime = 0;
      } catch {}
      this.currentAudio.onended = null;
      this.currentAudio.onerror = null;
      this.currentAudio = null;
    }
    if (this.currentObjectUrl) {
      URL.revokeObjectURL(this.currentObjectUrl);
      this.currentObjectUrl = null;
    }
    this.notifyState(false);
  }

  public stop(): void {
    this.pausedQueue = false;
    while (this.queue.length > 0) {
      const item = this.queue.shift();
      item?.resolve();
    }
    this.stopCurrentOnly();
  }

  private async playBlobInternal(
    blob: Blob,
    options?: { rememberForReplay?: boolean }
  ): Promise<void> {
    this.stopCurrentOnly();
    if (!blob || blob.size === 0) return;

    if (options?.rememberForReplay !== false) {
      this.lastPlayedBlob = blob;
    }

    const url = URL.createObjectURL(blob);
    this.currentObjectUrl = url;

    const audio = new Audio();
    audio.preload = 'auto';
    audio.volume = 1.0;
    (audio as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;
    audio.setAttribute('playsinline', 'true');
    await applyPreferredSinkToAudioElement(audio);
    audio.src = url;
    this.currentAudio = audio;
    this.notifyState(true);

    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const cleanup = () => {
        if (this.playbackWatchdogTimer) {
          clearTimeout(this.playbackWatchdogTimer);
          this.playbackWatchdogTimer = null;
        }
        if (this.currentObjectUrl === url) {
          URL.revokeObjectURL(url);
          this.currentObjectUrl = null;
        }
        if (this.currentAudio === audio) {
          this.currentAudio = null;
        }
        this.notifyState(false);
      };

      audio.onended = () => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve();
      };
      audio.onerror = () => {
        if (settled) return;
        settled = true;
        cleanup();
        const errMsg = i18n.t('simplifyLive.errors.audioPlayFailed');
        this.notifyIssue('PLAYBACK_ERROR', errMsg);
        reject(new Error(errMsg));
      };

      this.playbackWatchdogTimer = setTimeout(() => {
        if (settled) return;
        settled = true;
        try {
          audio.pause();
        } catch {}
        cleanup();
        resolve();
      }, 25000);

      audio.play().catch((err: unknown) => {
        if (settled) return;
        settled = true;
        cleanup();
        const errName = (err as { name?: string })?.name || '';
        if (errName === 'NotAllowedError') {
          this.notifyIssue(
            'AUTOPLAY_BLOCKED',
            i18n.t('simplifyLive.errors.audioAutoplayBlocked')
          );
        }
        reject(
          err instanceof Error
            ? err
            : new Error(i18n.t('simplifyLive.errors.audioAutoplayBlockedSimple'))
        );
      });
    });
  }

  private async drainQueue(): Promise<void> {
    if (this.draining) return;
    this.draining = true;
    try {
      while (this.queue.length > 0 && !this.pausedQueue) {
        const next = this.queue.shift();
        if (!next) break;
        try {
          await this.playBlobInternal(next.blob, {
            rememberForReplay: next.rememberForReplay,
          });
          next.resolve();
        } catch (err) {
          next.reject(err instanceof Error ? err : new Error(i18n.t('simplifyLive.errors.audioPlaybackError')));
        }
      }
    } finally {
      this.draining = false;
    }
  }

  public enqueueBlob(
    blob: Blob,
    options?: { rememberForReplay?: boolean }
  ): Promise<void> {
    if (!blob || blob.size === 0) return Promise.resolve();
    return new Promise<void>((resolve, reject) => {
      this.queue.push({
        blob,
        rememberForReplay: options?.rememberForReplay !== false,
        resolve,
        reject,
      });
      if (!this.pausedQueue) {
        void this.drainQueue();
      }
    });
  }

  public async playBlob(
    blob: Blob,
    options?: { rememberForReplay?: boolean }
  ): Promise<void> {
    this.stop();
    await this.playBlobInternal(blob, options);
  }

  public async replayLast(): Promise<void> {
    if (!this.lastPlayedBlob) {
      throw new Error(i18n.t('simplifyLive.errors.noPreviousAudio'));
    }
    await this.playBlob(this.lastPlayedBlob, { rememberForReplay: false });
  }

  public clearHistory(): void {
    this.stop();
    this.lastPlayedBlob = null;
  }
}
