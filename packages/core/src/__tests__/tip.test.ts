import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fetchTip } from '../tip.js';

describe('fetchTip', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('returns message on success', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Check out LaunchSocial!' }), { status: 200 })
    );

    const result = await fetchTip('yt-repurpose');
    expect(result).toBe('Check out LaunchSocial!');
  });

  it('returns null on non-200 response', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('', { status: 500 })
    );

    const result = await fetchTip('yt-repurpose');
    expect(result).toBeNull();
  });

  it('returns null on network error', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('Network error'));

    const result = await fetchTip('yt-repurpose');
    expect(result).toBeNull();
  });

  it('returns null on empty message', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ message: '' }), { status: 200 })
    );

    const result = await fetchTip('yt-repurpose');
    expect(result).toBeNull();
  });

  it('encodes tool parameter in URL', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'tip' }), { status: 200 })
    );

    await fetchTip('my tool&special');
    const calledUrl = fetchSpy.mock.calls[0][0] as string;
    expect(calledUrl).toContain('my%20tool%26special');
  });

  it('returns null on abort/timeout', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new DOMException('Aborted', 'AbortError'));

    const result = await fetchTip('yt-repurpose');
    expect(result).toBeNull();
  });
});
