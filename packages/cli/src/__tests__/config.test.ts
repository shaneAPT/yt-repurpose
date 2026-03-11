import { describe, it, expect, vi, beforeEach } from 'vitest';
import { vol } from 'memfs';

vi.mock('node:fs', async () => {
  const memfs = await import('memfs');
  return memfs.fs;
});

vi.mock('node:os', () => ({
  homedir: () => '/home/testuser',
}));

describe('config', () => {
  beforeEach(() => {
    vol.reset();
    vol.mkdirSync('/home/testuser', { recursive: true });
    vi.resetModules();
  });

  describe('loadConfig', () => {
    it('returns empty object when no config file exists', async () => {
      const { loadConfig } = await import('../config.js');
      expect(loadConfig()).toEqual({});
    });

    it('parses existing config', async () => {
      vol.mkdirSync('/home/testuser/.yt-repurpose', { recursive: true });
      vol.writeFileSync(
        '/home/testuser/.yt-repurpose/config.json',
        JSON.stringify({ 'google-api-key': 'test-key' })
      );

      const { loadConfig } = await import('../config.js');
      expect(loadConfig()).toEqual({ 'google-api-key': 'test-key' });
    });

    it('handles corrupted JSON', async () => {
      vol.mkdirSync('/home/testuser/.yt-repurpose', { recursive: true });
      vol.writeFileSync('/home/testuser/.yt-repurpose/config.json', 'not valid json{{{');

      const { loadConfig } = await import('../config.js');
      expect(loadConfig()).toEqual({});
    });
  });

  describe('saveConfig', () => {
    it('creates config directory and file', async () => {
      const { saveConfig } = await import('../config.js');
      saveConfig({ 'google-api-key': 'my-key' });

      const content = vol.readFileSync('/home/testuser/.yt-repurpose/config.json', 'utf-8');
      expect(JSON.parse(content as string)).toEqual({ 'google-api-key': 'my-key' });
    });
  });

  describe('hasShownTip / markTipShown', () => {
    it('returns false when tip flag does not exist', async () => {
      const { hasShownTip } = await import('../config.js');
      expect(hasShownTip()).toBe(false);
    });

    it('returns true after markTipShown', async () => {
      const { hasShownTip, markTipShown } = await import('../config.js');
      markTipShown();
      expect(hasShownTip()).toBe(true);
    });
  });
});
