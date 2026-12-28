// Provider adapters. Each takes the same request and returns { text, model, toolsUsed }.
import Anthropic from '@anthropic-ai/sdk';
import { betaZodTool } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { AppError, unavailable } from '../../utils/errors.js';
import { analyseLocally } from './localAnalyst.js';

const MAX_STEPS = 8;
const TIMEOUT_MS = 120e3;
const busy = () => unavailable('NEO AI could not get an answer from its language model. Try again in a moment.', 'AI_UPSTREAM');
const refused = () => new AppError(422, 'AI_REFUSED', 'The language model declined to answer that. Try asking about the city data instead.');

function traced(tools, toolsUsed) {
  return tools.map((tool) => ({
    ...tool,
    run: async (input) => {
      toolsUsed.add(tool.name);
      return JSON.stringify(await tool.run(input));
    },
  }));
}

async function anthropic({ system, messages, tools }) {
  const client = new Anthropic({ apiKey: env.AI_API_KEY, ...(env.AI_BASE_URL && { baseURL: env.AI_BASE_URL }), timeout: TIMEOUT_MS });
  const toolsUsed = new Set();
  try {
    const message = await client.beta.messages.toolRunner({
      model: env.AI_MODEL || 'claude-opus-5-6',
      max_tokens: 16000,
      max_iterations: MAX_STEPS,
      system, messages,
      output_config: { effort: 'medium' },
      // If a safety classifier declines, the API retries on a fallback model inside the same call.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      thread: false, // on a message thread the API may skip the fallback models
      tools: traced(tools, toolsUsed).map((t) => betaZodTool({ name: t.name, description: t.description, inputSchema: t.schema, run: t.run })),
    });
    if (message.stop_reason === 'refusal') throw refused();
    const text = message.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
    if (!text) throw busy();
    return { text, model: message.model, toolsUsed: [...toolsUsed] };
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (error instanceof Anthropic.APIError) logger.warn({ status: error.status, type: error.name }, 'anthropic request failed');
    else logger.error({ err: error }, 'anthropic adapter failed');
    throw busy();
  }
}

async function openai({ system, messages, tools }) {
  const base = (env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
  const toolsUsed = new Set();
  const available = traced(tools, toolsUsed);
  const history = [{ role: 'system', content: system }, ...messages];
  for (let step = 0; step < MAX_STEPS; step++) {
    const response = await fetch(`${base}/chat/completions`, {
      method: 'POST', signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { 'content-type': 'application/json', authorization: `Bearer ${env.AI_API_KEY}` },
      body: JSON.stringify({ model: env.AI_MODEL, messages: history, tools: available.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: z.toJSONSchema(t.schema, { io: 'input' }) } })) }),
    }).catch(() => null);
    if (!response?.ok) {
      logger.warn({ status: response?.status }, 'openai-compatible request failed');
      throw busy();
    }
    const body = await response.json();
    const message = body.choices?.[0]?.message;
    if (!message) throw busy();
    if (message.refusal) throw refused();
    if (!message.tool_calls?.length) return { text: message.content ?? '', model: body.model ?? env.AI_MODEL, toolsUsed: [...toolsUsed] };
    history.push(message);
    history.push(...await Promise.all(message.tool_calls.map(async (call) => {
      const tool = available.find((t) => t.name === call.function.name);
      let content;
      try {
        content = tool ? await tool.run(JSON.parse(call.function.arguments || '{}')) : 'Unknown tool.';
      } catch (error) {
        content = `Error: ${error.message}`;
      }
      return { role: 'tool', tool_call_id: call.id, content };
    })));
  }
  throw busy();
}

export const PROVIDERS = {
  local: { label: 'Rule-based analyst (no language model)', ready: () => true, answer: analyseLocally },
  anthropic: { label: 'Anthropic', ready: () => Boolean(env.AI_API_KEY), answer: anthropic },
  openai: { label: 'OpenAI-compatible', ready: () => Boolean(env.AI_API_KEY && env.AI_MODEL), answer: openai },
};
