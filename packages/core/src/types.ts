export interface TranscriptSegment {
  text: string;
  start: number;
  duration: number;
}

export interface TranscriptResult {
  title: string;
  transcript: TranscriptSegment[];
  fullText: string;
}

export type Platform = 'twitter' | 'tiktok' | 'linkedin' | 'instagram' | 'blog';

export interface RepurposedPost {
  platform: Platform;
  content: string;
}

export type LLMProvider = 'anthropic' | 'openai';

export interface RepurposeOptions {
  transcript: string;
  title: string;
  platforms: Platform[];
  provider: LLMProvider;
  apiKey: string;
  model?: string;
}

export interface TranscriptOptions {
  url: string;
  googleApiKey: string;
}
