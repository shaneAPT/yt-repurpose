import { google } from 'googleapis';
import type { TranscriptOptions, TranscriptResult, TranscriptSegment } from './types.js';

const ALLOWED_HOSTS = ['www.youtube.com', 'youtube.com', 'm.youtube.com', 'youtu.be'];
const VIDEO_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;

/** Redact API key patterns from error messages */
export function sanitizeError(message: string): string {
  // Redact Google API keys (AIza...), OpenAI keys (sk-...), Anthropic keys (sk-ant-...)
  return message.replace(/AIza[A-Za-z0-9_-]{35}/g, 'AIza***REDACTED***')
    .replace(/sk-ant-[A-Za-z0-9_-]+/g, 'sk-ant-***REDACTED***')
    .replace(/sk-[A-Za-z0-9_-]{20,}/g, 'sk-***REDACTED***');
}

export function parseVideoId(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`Invalid URL: ${url}`);
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('Only HTTPS YouTube URLs are supported');
  }

  if (parsed.username || parsed.password) {
    throw new Error('URLs with credentials are not allowed');
  }

  if (!ALLOWED_HOSTS.includes(parsed.hostname)) {
    throw new Error(`Only YouTube URLs are supported. Got: ${parsed.hostname}`);
  }

  let id: string | null;
  if (parsed.hostname === 'youtu.be') {
    id = parsed.pathname.slice(1).split('/')[0] || null;
  } else {
    id = parsed.searchParams.get('v');
  }

  if (!id) throw new Error('Missing video ID in YouTube URL');

  if (!VIDEO_ID_REGEX.test(id)) {
    throw new Error('Invalid video ID format');
  }

  return id;
}

export async function getTranscript(options: TranscriptOptions): Promise<TranscriptResult> {
  const videoId = parseVideoId(options.url);

  try {
  const youtube = google.youtube({
    version: 'v3',
    auth: options.googleApiKey,
  });

  // Get video details
  const videoResponse = await youtube.videos.list({
    part: ['snippet'],
    id: [videoId],
  });

  const video = videoResponse.data.items?.[0];
  if (!video) throw new Error(`Video not found: ${videoId}`);

  const title = video.snippet?.title ?? 'Untitled';

  // List available captions
  const captionsResponse = await youtube.captions.list({
    part: ['snippet'],
    videoId,
  });

  const captions = captionsResponse.data.items ?? [];

  // Prefer English captions, then any available
  const englishCaption = captions.find(
    (c) => c.snippet?.language === 'en' || c.snippet?.language?.startsWith('en')
  );
  const caption = englishCaption ?? captions[0];

  if (!caption?.id) {
    // No captions available, fall back to description
    const description = video.snippet?.description ?? '';
    if (!description) {
      throw new Error(
        'No captions or description available for this video. The video may not have subtitles enabled.'
      );
    }

    return {
      title,
      transcript: [{ text: description, start: 0, duration: 0 }],
      fullText: description,
    };
  }

  // Download caption track
  // Note: captions.download requires OAuth2 with the video owner's credentials.
  // For public videos, we use the timedtext API directly instead.
  const lang = caption.snippet?.language ?? 'en';
  const timedTextParams = new URLSearchParams({ v: videoId, lang, fmt: 'json3' });
  const timedTextUrl = `https://www.youtube.com/api/timedtext?${timedTextParams}`;

  const controller1 = new AbortController();
  const timeout1 = setTimeout(() => controller1.abort(), 10000);
  const response = await fetch(timedTextUrl, { signal: controller1.signal });
  clearTimeout(timeout1);

  if (!response.ok) {
    // Fall back to SRV format (plain text)
    const srvParams = new URLSearchParams({ v: videoId, lang });
    const srvUrl = `https://www.youtube.com/api/timedtext?${srvParams}`;
    const controller2 = new AbortController();
    const timeout2 = setTimeout(() => controller2.abort(), 10000);
    const srvResponse = await fetch(srvUrl, { signal: controller2.signal });
    clearTimeout(timeout2);

    if (!srvResponse.ok) {
      throw new Error('Failed to download captions. The video may require authentication.');
    }

    const text = await srvResponse.text();
    return {
      title,
      transcript: [{ text, start: 0, duration: 0 }],
      fullText: text,
    };
  }

  const data = await response.json() as { events?: Array<{ tStartMs?: number; dDurationMs?: number; segs?: Array<{ utf8?: string }> }> };
  const segments: TranscriptSegment[] = [];

  for (const event of data.events ?? []) {
    const text = (event.segs ?? []).map((s) => s.utf8 ?? '').join('');
    if (text.trim()) {
      segments.push({
        text: text.trim(),
        start: (event.tStartMs ?? 0) / 1000,
        duration: (event.dDurationMs ?? 0) / 1000,
      });
    }
  }

  if (segments.length === 0) {
    throw new Error('Captions track was empty. Try a different video.');
  }

  const fullText = segments.map((s) => s.text).join(' ');

  return { title, transcript: segments, fullText };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(sanitizeError(message));
  }
}
