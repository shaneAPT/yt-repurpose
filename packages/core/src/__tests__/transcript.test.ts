import { describe, it, expect, vi, beforeEach } from 'vitest';
import { parseVideoId, sanitizeError } from '../transcript.js';

const mockYoutubeInstance = {
  videos: { list: vi.fn() },
  captions: { list: vi.fn() },
};

vi.mock('googleapis', () => ({
  google: {
    youtube: () => mockYoutubeInstance,
  },
}));

describe('parseVideoId', () => {
  it('parses youtube.com URL', () => {
    expect(parseVideoId('https://youtube.com/watch?v=dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
  });

  it('parses www.youtube.com URL', () => {
    expect(parseVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
  });

  it('parses m.youtube.com URL', () => {
    expect(parseVideoId('https://m.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
  });

  it('parses youtu.be URL', () => {
    expect(parseVideoId('https://youtu.be/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
  });

  it('parses URL with extra params', () => {
    expect(parseVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=30&list=PLtest')).toBe('dQw4w9WgXcQ');
  });

  it('rejects non-YouTube hosts', () => {
    expect(() => parseVideoId('https://evil.com/watch?v=dQw4w9WgXcQ')).toThrow('Only YouTube URLs are supported');
  });

  it('rejects invalid URLs', () => {
    expect(() => parseVideoId('not-a-url')).toThrow('Invalid URL');
  });

  it('rejects URLs with credentials (username)', () => {
    expect(() => parseVideoId('https://user@youtube.com/watch?v=dQw4w9WgXcQ')).toThrow('credentials');
  });

  it('rejects URLs with credentials (password)', () => {
    expect(() => parseVideoId('https://user:pass@youtube.com/watch?v=dQw4w9WgXcQ')).toThrow('credentials');
  });

  it('rejects http:// URLs', () => {
    expect(() => parseVideoId('http://youtube.com/watch?v=dQw4w9WgXcQ')).toThrow('HTTPS');
  });

  it('rejects missing video ID', () => {
    expect(() => parseVideoId('https://youtube.com/watch')).toThrow('Missing video ID');
  });

  it('rejects video IDs with wrong length', () => {
    expect(() => parseVideoId('https://youtube.com/watch?v=short')).toThrow('Invalid video ID format');
  });

  it('rejects video IDs with path traversal', () => {
    expect(() => parseVideoId('https://youtube.com/watch?v=../../../etc')).toThrow('Invalid video ID format');
  });

  it('rejects video IDs with injection chars', () => {
    expect(() => parseVideoId('https://youtube.com/watch?v=abc;DROP+TABL')).toThrow('Invalid video ID format');
  });

  it('accepts IDs with hyphens and underscores', () => {
    expect(parseVideoId('https://youtube.com/watch?v=a-b_c-d_ef1')).toBe('a-b_c-d_ef1');
  });
});

describe('sanitizeError', () => {
  it('redacts Google API keys', () => {
    const key = 'AIzaSyA' + 'a'.repeat(32);
    expect(sanitizeError(`Error with key ${key}`)).toContain('AIza***REDACTED***');
    expect(sanitizeError(`Error with key ${key}`)).not.toContain(key);
  });

  it('redacts OpenAI keys', () => {
    const key = 'sk-' + 'a'.repeat(48);
    expect(sanitizeError(`Error with key ${key}`)).toContain('sk-***REDACTED***');
    expect(sanitizeError(`Error with key ${key}`)).not.toContain(key);
  });

  it('redacts Anthropic keys', () => {
    const key = 'sk-ant-api03-' + 'a'.repeat(40);
    expect(sanitizeError(`Error with key ${key}`)).toContain('sk-ant-***REDACTED***');
    expect(sanitizeError(`Error with key ${key}`)).not.toContain(key);
  });

  it('passes through messages without keys', () => {
    const msg = 'Something went wrong';
    expect(sanitizeError(msg)).toBe(msg);
  });
});

describe('getTranscript', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockYoutubeInstance.videos.list.mockReset();
    mockYoutubeInstance.captions.list.mockReset();
  });

  it('returns transcript from timedtext API', async () => {
    mockYoutubeInstance.videos.list.mockResolvedValue({
      data: { items: [{ snippet: { title: 'Test Video', description: 'desc' } }] },
    });
    mockYoutubeInstance.captions.list.mockResolvedValue({
      data: { items: [{ id: 'cap1', snippet: { language: 'en' } }] },
    });

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({
        events: [{ tStartMs: 0, dDurationMs: 5000, segs: [{ utf8: 'Hello world' }] }],
      }), { status: 200 })
    );

    const { getTranscript } = await import('../transcript.js');
    const result = await getTranscript({
      url: 'https://youtube.com/watch?v=dQw4w9WgXcQ',
      googleApiKey: 'test-key',
    });

    expect(result.title).toBe('Test Video');
    expect(result.fullText).toBe('Hello world');
    expect(fetchSpy).toHaveBeenCalled();
    const calledUrl = fetchSpy.mock.calls[0][0] as string;
    expect(calledUrl).toContain('timedtext');
  });

  it('falls back to SRV format when json3 fails', async () => {
    mockYoutubeInstance.videos.list.mockResolvedValue({
      data: { items: [{ snippet: { title: 'Test', description: '' } }] },
    });
    mockYoutubeInstance.captions.list.mockResolvedValue({
      data: { items: [{ id: 'cap1', snippet: { language: 'en' } }] },
    });

    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('', { status: 404 }))
      .mockResolvedValueOnce(new Response('Fallback text', { status: 200 }));

    const { getTranscript } = await import('../transcript.js');
    const result = await getTranscript({
      url: 'https://youtube.com/watch?v=dQw4w9WgXcQ',
      googleApiKey: 'test-key',
    });

    expect(result.fullText).toBe('Fallback text');
  });

  it('falls back to description when no captions', async () => {
    mockYoutubeInstance.videos.list.mockResolvedValue({
      data: { items: [{ snippet: { title: 'Test', description: 'Video description here' } }] },
    });
    mockYoutubeInstance.captions.list.mockResolvedValue({ data: { items: [] } });

    const { getTranscript } = await import('../transcript.js');
    const result = await getTranscript({
      url: 'https://youtube.com/watch?v=dQw4w9WgXcQ',
      googleApiKey: 'test-key',
    });

    expect(result.fullText).toBe('Video description here');
  });

  it('throws on video not found', async () => {
    mockYoutubeInstance.videos.list.mockResolvedValue({ data: { items: [] } });

    const { getTranscript } = await import('../transcript.js');
    await expect(
      getTranscript({ url: 'https://youtube.com/watch?v=dQw4w9WgXcQ', googleApiKey: 'test-key' })
    ).rejects.toThrow('Video not found');
  });

  it('sanitizes API keys from error messages', async () => {
    const apiKey = 'AIzaSyA' + 'a'.repeat(32);
    mockYoutubeInstance.videos.list.mockRejectedValue(new Error(`Request failed with key ${apiKey}`));

    const { getTranscript } = await import('../transcript.js');
    try {
      await getTranscript({ url: 'https://youtube.com/watch?v=dQw4w9WgXcQ', googleApiKey: apiKey });
      expect.fail('Should have thrown');
    } catch (e) {
      expect((e as Error).message).not.toContain(apiKey);
      expect((e as Error).message).toContain('REDACTED');
    }
  });

  it('uses AbortController for fetch timeouts', async () => {
    mockYoutubeInstance.videos.list.mockResolvedValue({
      data: { items: [{ snippet: { title: 'Test', description: '' } }] },
    });
    mockYoutubeInstance.captions.list.mockResolvedValue({
      data: { items: [{ id: 'cap1', snippet: { language: 'en' } }] },
    });

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({
        events: [{ tStartMs: 0, dDurationMs: 1000, segs: [{ utf8: 'text' }] }],
      }), { status: 200 })
    );

    const { getTranscript } = await import('../transcript.js');
    await getTranscript({
      url: 'https://youtube.com/watch?v=dQw4w9WgXcQ',
      googleApiKey: 'test-key',
    });

    const fetchOptions = fetchSpy.mock.calls[0][1] as RequestInit;
    expect(fetchOptions.signal).toBeDefined();
  });
});
