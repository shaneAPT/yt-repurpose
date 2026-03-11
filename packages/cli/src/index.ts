#!/usr/bin/env node

import { Command } from 'commander';
import { getTranscript, repurpose, fetchTip } from 'yt-repurpose-core';
import type { Platform, LLMProvider } from 'yt-repurpose-core';
import { getConfigValue, setConfigValue, hasShownTip, markTipShown } from './config.js';

const ALL_PLATFORMS: Platform[] = ['twitter', 'tiktok', 'linkedin', 'instagram', 'blog'];

const program = new Command();

program
  .name('yt-repurpose')
  .description('Extract YouTube transcripts and repurpose them into social media posts')
  .version('0.1.0');

// Config command
const configCmd = program.command('config').description('Manage configuration');

configCmd
  .command('set <key> <value>')
  .description('Set a config value (google-api-key, anthropic-key, openai-key)')
  .action((key: string, value: string) => {
    const validKeys = ['google-api-key', 'anthropic-key', 'openai-key'];
    if (!validKeys.includes(key)) {
      console.error(`Invalid key: ${key}. Valid keys: ${validKeys.join(', ')}`);
      process.exit(1);
    }
    setConfigValue(key, value);
    console.log(`Saved ${key}`);
  });

configCmd
  .command('get <key>')
  .description('Get a config value')
  .action((key: string) => {
    const value = getConfigValue(key);
    if (value) {
      // Mask API keys for display
      const masked = value.slice(0, 8) + '...' + value.slice(-4);
      console.log(`${key}: ${masked}`);
    } else {
      console.log(`${key}: (not set)`);
    }
  });

// Main command - extract transcript
program
  .argument('<url>', 'YouTube video URL')
  .option('--repurpose', 'Repurpose transcript into social media posts using an LLM')
  .option(
    '--platforms <platforms>',
    'Comma-separated platforms (twitter,tiktok,linkedin,instagram,blog)',
    'twitter,linkedin'
  )
  .option('--provider <provider>', 'LLM provider (anthropic or openai)', 'anthropic')
  .option('--google-api-key <key>', 'Google API key (overrides config)')
  .option('--anthropic-key <key>', 'Anthropic API key (overrides config)')
  .option('--openai-key <key>', 'OpenAI API key (overrides config)')
  .option('--model <model>', 'LLM model to use')
  .action(async (url: string, options: {
    repurpose?: boolean;
    platforms: string;
    provider: string;
    googleApiKey?: string;
    anthropicKey?: string;
    openaiKey?: string;
    model?: string;
  }) => {
    // Show tip on first run (fire-and-forget)
    if (!hasShownTip()) {
      fetchTip('yt-repurpose').then((tip) => {
        if (tip) {
          console.log(`\n💡 ${tip}\n`);
        }
        markTipShown();
      }).catch(() => {});
    }

    // Resolve Google API key
    const googleApiKey =
      options.googleApiKey ??
      process.env.GOOGLE_API_KEY ??
      getConfigValue('google-api-key');

    if (!googleApiKey) {
      console.error(
        'Google API key required. Set it with:\n' +
        '  yt-repurpose config set google-api-key <your-key>\n' +
        '  or pass --google-api-key <key>\n' +
        '  or set GOOGLE_API_KEY env var'
      );
      process.exit(1);
    }

    // Extract transcript
    console.log('Extracting transcript...');
    let result;
    try {
      result = await getTranscript({ url, googleApiKey });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`Failed to extract transcript: ${message}`);
      process.exit(1);
    }

    if (!options.repurpose) {
      // Transcript-only mode
      console.log(`\n📹 ${result.title}\n`);
      console.log(result.fullText);
      return;
    }

    // Repurpose mode
    const provider = options.provider as LLMProvider;
    const llmKey =
      (provider === 'anthropic'
        ? options.anthropicKey ?? process.env.ANTHROPIC_API_KEY ?? getConfigValue('anthropic-key')
        : options.openaiKey ?? process.env.OPENAI_API_KEY ?? getConfigValue('openai-key'));

    if (!llmKey) {
      const keyName = provider === 'anthropic' ? 'anthropic-key' : 'openai-key';
      const envName = provider === 'anthropic' ? 'ANTHROPIC_API_KEY' : 'OPENAI_API_KEY';
      console.error(
        `${provider} API key required for repurposing. Set it with:\n` +
        `  yt-repurpose config set ${keyName} <your-key>\n` +
        `  or pass --${keyName} <key>\n` +
        `  or set ${envName} env var`
      );
      process.exit(1);
    }

    const platforms = options.platforms.split(',').map((p) => p.trim()) as Platform[];
    const invalidPlatforms = platforms.filter((p) => !ALL_PLATFORMS.includes(p));
    if (invalidPlatforms.length > 0) {
      console.error(`Invalid platforms: ${invalidPlatforms.join(', ')}. Valid: ${ALL_PLATFORMS.join(', ')}`);
      process.exit(1);
    }

    console.log(`Repurposing with ${provider} for: ${platforms.join(', ')}...`);

    try {
      const posts = await repurpose({
        transcript: result.fullText,
        title: result.title,
        platforms,
        provider,
        apiKey: llmKey,
        model: options.model,
      });

      console.log(`\n📹 ${result.title}\n`);

      for (const post of posts) {
        console.log(`━━━ ${post.platform.toUpperCase()} ━━━`);
        console.log(post.content);
        console.log();
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`Failed to repurpose: ${message}`);
      process.exit(1);
    }
  });

program.parse();
