#!/usr/bin/env node

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { getTranscript, repurpose } from 'yt-repurpose-core';
import type { Platform, LLMProvider } from 'yt-repurpose-core';

const GOOGLE_API_KEY = process.env.GOOGLE_API_KEY?.trim() || undefined;
const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY?.trim() || undefined;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY?.trim() || undefined;

const server = new McpServer({
  name: 'yt-repurpose',
  version: '0.1.0',
});

server.tool(
  'get_youtube_transcript',
  'Extract the transcript/captions from a YouTube video. Returns the video title and full transcript text. The LLM can then naturally repurpose the content.',
  {
    url: z.string().max(2048).describe('YouTube video URL (youtube.com or youtu.be)'),
    google_api_key: z
      .string()
      .max(256)
      .trim()
      .optional()
      .describe('Google API key (overrides GOOGLE_API_KEY env var)'),
  },
  async ({ url, google_api_key }) => {
    const apiKey = google_api_key ?? GOOGLE_API_KEY;
    if (!apiKey) {
      return {
        content: [
          {
            type: 'text' as const,
            text: 'Error: Google API key required. Set GOOGLE_API_KEY env var or pass google_api_key parameter.',
          },
        ],
      };
    }

    try {
      const result = await getTranscript({ url, googleApiKey: apiKey });
      const output = `**${result.title}**\n\n${result.fullText}`;
      return { content: [{ type: 'text' as const, text: output }] };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { content: [{ type: 'text' as const, text: `Error: ${message}` }] };
    }
  }
);

server.tool(
  'repurpose_transcript',
  'Repurpose a YouTube video transcript into platform-specific social media posts using an LLM. Requires an Anthropic or OpenAI API key.',
  {
    url: z.string().max(2048).describe('YouTube video URL (youtube.com or youtu.be)'),
    platforms: z
      .array(z.enum(['twitter', 'tiktok', 'linkedin', 'instagram', 'blog']))
      .default(['twitter', 'linkedin'])
      .describe('Target platforms for repurposed content'),
    provider: z
      .enum(['anthropic', 'openai'])
      .default('anthropic')
      .describe('LLM provider to use'),
    google_api_key: z.string().max(256).trim().optional().describe('Google API key (overrides env var)'),
    llm_api_key: z.string().max(256).trim().optional().describe('LLM API key (overrides env var)'),
  },
  async ({ url, platforms, provider, google_api_key, llm_api_key }) => {
    const googleKey = google_api_key ?? GOOGLE_API_KEY;
    if (!googleKey) {
      return {
        content: [
          {
            type: 'text' as const,
            text: 'Error: Google API key required. Set GOOGLE_API_KEY env var or pass google_api_key parameter.',
          },
        ],
      };
    }

    const llmKey =
      llm_api_key ??
      (provider === 'anthropic' ? ANTHROPIC_API_KEY : OPENAI_API_KEY);
    if (!llmKey) {
      return {
        content: [
          {
            type: 'text' as const,
            text: `Error: ${provider === 'anthropic' ? 'ANTHROPIC_API_KEY' : 'OPENAI_API_KEY'} required. Set env var or pass llm_api_key parameter.`,
          },
        ],
      };
    }

    try {
      const transcript = await getTranscript({ url, googleApiKey: googleKey });
      const posts = await repurpose({
        transcript: transcript.fullText,
        title: transcript.title,
        platforms: platforms as Platform[],
        provider: provider as LLMProvider,
        apiKey: llmKey,
      });

      const output = posts
        .map((p) => `## ${p.platform.toUpperCase()}\n\n${p.content}`)
        .join('\n\n---\n\n');

      return {
        content: [
          {
            type: 'text' as const,
            text: `**Repurposed from: ${transcript.title}**\n\n${output}`,
          },
        ],
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { content: [{ type: 'text' as const, text: `Error: ${message}` }] };
    }
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error) => {
  console.error('Fatal error:', error);
  process.exit(1);
});
