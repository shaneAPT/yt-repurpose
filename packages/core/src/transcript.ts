import { google } from 'googleapis';
import type { TranscriptOptions, TranscriptResult, TranscriptSegment } from './types.js';

const ALLOWED_HOSTS = ['www.youtube.com', 'youtube.com', 'm.youtube.com', 'youtu.be'];

export function parseVideoId(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`Invalid URL: ${url}`);
  }

  if (!ALLOWED_HOSTS.includes(parsed.hostname)) {
    throw new Error(`Only YouTube URLs are supported. Got: ${parsed.hostname}`);
  }

  if (parsed.hostname === 'youtu.be') {
    const id = parsed.pathname.slice(1);
    if (!id) throw new Error('Missing video ID in youtu.be URL');
    return id;
  }

  const id = parsed.searchParams.get('v');
  if (!id) throw new Error('Missing video ID (v= parameter) in YouTube URL');
  return id;
}

export async function getTranscript(options: TranscriptOptions): Promise<TranscriptResult> {
  const videoId = parseVideoId(options.url);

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
  const timedTextUrl = `https://www.youtube.com/api/timedtext?v=${videoId}&lang=${caption.snippet?.language ?? 'en'}&fmt=json3`;

  const response = await fetch(timedTextUrl);

  if (!response.ok) {
    // Fall back to SRV format (plain text)
    const srvUrl = `https://www.youtube.com/api/timedtext?v=${videoId}&lang=${caption.snippet?.language ?? 'en'}`;
    const srvResponse = await fetch(srvUrl);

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
}
