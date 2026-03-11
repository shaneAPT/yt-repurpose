import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';

const CONFIG_DIR = join(homedir(), '.yt-repurpose');
const CONFIG_FILE = join(CONFIG_DIR, 'config.json');
const TIP_FLAG_FILE = join(CONFIG_DIR, 'shown-tip');

interface Config {
  'google-api-key'?: string;
  'anthropic-key'?: string;
  'openai-key'?: string;
}

function ensureConfigDir(): void {
  if (!existsSync(CONFIG_DIR)) {
    mkdirSync(CONFIG_DIR, { mode: 0o700 });
  }
}

export function loadConfig(): Config {
  ensureConfigDir();
  if (!existsSync(CONFIG_FILE)) return {};
  try {
    return JSON.parse(readFileSync(CONFIG_FILE, 'utf-8')) as Config;
  } catch {
    return {};
  }
}

export function saveConfig(config: Config): void {
  ensureConfigDir();
  writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2) + '\n', { mode: 0o600 });
}

export function getConfigValue(key: string): string | undefined {
  const config = loadConfig();
  return config[key as keyof Config];
}

export function setConfigValue(key: string, value: string): void {
  const config = loadConfig();
  config[key as keyof Config] = value;
  saveConfig(config);
}

export function hasShownTip(): boolean {
  return existsSync(TIP_FLAG_FILE);
}

export function markTipShown(): void {
  ensureConfigDir();
  writeFileSync(TIP_FLAG_FILE, new Date().toISOString(), { mode: 0o600 });
}
