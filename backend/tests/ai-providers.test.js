import { createServer } from 'node:http';
import { afterAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

// A local server that speaks each provider's wire format, so the adapters are tested without a key or a network.
const calls = [];
let script = [];
const server = createServer((req, res) => {
  let text = '';
  req.on('data', (d) => { text += d; });
  req.on('end', () => {
    calls.push({ path: req.url, headers: req.headers, body: JSON.parse(text) });
    const { status = 200, body } = script.shift();
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  });
});
await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
const base = `http://127.0.0.1:${server.address().port}`;
Object.assign(process.env, { AI_API_KEY: 'test-key', AI_MODEL: 'test-model', AI_BASE_URL: base });
const { PROVIDERS } = await import('../src/modules/ai/providers.js');
afterAll(() => server.close());

const tool = { name: 'get_speed', description: 'Speed', schema: z.object({ road: z.string() }), run: async ({ road }) => ({ road, speed: 31 }) };
const request = { system: 'Be brief.', messages: [{ role: 'user', content: 'Speed on RD-001?' }], tools: [tool] };
const reset = (...steps) => { calls.length = 0; script = steps; };

describe('anthropic adapter', () => {
  const message = (stop_reason, content) => ({ body: { id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-6', content, stop_reason, usage: { input_tokens: 1, output_tokens: 1 } } });
  it('runs tools and returns the final text', async () => {
    reset(message('tool_use', [{ type: 'tool_use', id: 't1', name: 'get_speed', input: { road: 'RD-001' } }]), message('end_turn', [{ type: 'text', text: '31 km/h' }]));
    expect(await PROVIDERS.anthropic.answer(request)).toEqual({ text: '31 km/h', model: 'claude-opus-5-6', toolsUsed: ['get_speed'] });
    expect(calls[0].headers.authorization).toBe('Bearer test-key');
    expect(calls[0].body).toMatchObject({ system: 'Be brief.', fallbacks: 'default' });
    expect(calls[1].body.messages).toHaveLength(3); // the whole conversation, not a message thread
    expect(JSON.stringify(calls[1].body.messages.at(-1))).toContain('31');
  });
  it('explains a refusal and hides upstream errors', async () => {
    reset(message('refusal', []));
    await expect(PROVIDERS.anthropic.answer(request)).rejects.toMatchObject({ code: 'AI_REFUSED' });
    reset({ status: 401, body: { type: 'error', error: { type: 'authentication_error', message: 'bad key test-key' } } });
    await expect(PROVIDERS.anthropic.answer(request)).rejects.toMatchObject({ code: 'AI_UPSTREAM', message: expect.not.stringContaining('test-key') });
  });
});

describe('openai-compatible adapter', () => {
  it('runs tools, reports bad tool input back and returns the text', async () => {
    const callTool = (args) => ({ body: { model: 'm', choices: [{ message: { role: 'assistant', content: null, tool_calls: [{ id: 'c', type: 'function', function: { name: 'get_speed', arguments: args } }] } }] } });
    reset(callTool('{bad'), callTool('{"road":"RD-001"}'), { body: { model: 'm', choices: [{ message: { role: 'assistant', content: '31 km/h' } }] } });
    expect(await PROVIDERS.openai.answer(request)).toMatchObject({ text: '31 km/h', toolsUsed: ['get_speed'] });
    expect(calls[1].body.messages.at(-1).content).toMatch(/^Error/);
    expect(calls[2].body.messages.at(-1).content).toContain('31');
  });
});
