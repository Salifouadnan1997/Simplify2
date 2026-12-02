/**
 * Simplify Live — Client Engine Contracts (ASR, MT, TTS, Pipeline)
 */

import type { EngineProcessingTarget } from '../types/liveTypes';

export class LiveEngineError extends Error {
  public readonly code: string;
  public readonly statusCode: number;

  constructor(code: string, message: string, statusCode = 500) {
    super(message);
    this.name = 'LiveEngineError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

export interface AsrResult {
  text: string;
  language: string;
  durationMs: number;
  modelId: string;
  license: string;
  engineTarget: EngineProcessingTarget;
}

export interface MtResult {
  translatedText: string;
  cleanedSourceText?: string;
  sourceLang: string;
  targetLang: string;
  durationMs: number;
  modelId: string;
  license: string;
  engineTarget: EngineProcessingTarget;
}

export interface TtsResult {
  audioBlob: Blob;
  componentId: string;
  license: string;
  engineTarget: EngineProcessingTarget;
}

export interface LiveAsrProvider {
  readonly target: EngineProcessingTarget;
  transcribe(params: {
    audioBlob: Blob;
    sourceLang: string;
    modelId?: string;
    signal?: AbortSignal;
  }): Promise<AsrResult>;
}

export interface LiveMtProvider {
  readonly target: EngineProcessingTarget;
  translate(params: {
    text: string;
    sourceLang: string;
    targetLang: string;
    modelId?: string;
    signal?: AbortSignal;
  }): Promise<MtResult>;
}

export interface LiveTtsProvider {
  readonly target: EngineProcessingTarget;
  synthesize(params: {
    text: string;
    lang: string;
    voiceComponentId?: string;
    signal?: AbortSignal;
  }): Promise<TtsResult>;
}

export interface UtteranceInterpretationResult {
  asr: AsrResult;
  mt: MtResult;
  tts: TtsResult | null;
  ttsSkippedReason: string | null;
}
