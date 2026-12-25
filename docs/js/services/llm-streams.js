import { LLMError } from './llm-error.js';

// Both SSE providers send one JSON value per data line. Ollama uses NDJSON.
// Network chunks can split UTF-8 characters and the last record can lack a newline.
async function* jsonRecords(body, sse) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split('\n');
      buffer = done ? '' : lines.pop() || '';
      for (const line of lines) {
        if (sse && !line.startsWith('data:')) continue;
        const json = (sse ? line.slice(5) : line).trim();
        if (!json || json === '[DONE]') continue;
        let record;
        try {
          record = JSON.parse(json);
        } catch {
          // A malformed line should not discard subsequent records.
          continue;
        }
        if (record?.error || record?.type === 'error') {
          throw new LLMError('provider', record.error?.message || 'Provider reported a stream error.');
        }
        if (record && typeof record === 'object') yield record;
      }
      if (done) break;
    }
  } finally {
    reader.releaseLock();
  }
}

export async function parseGeminiSSE(body, onThinkingChunk) {
  let fullText = '';
  let finishReason = null;
  for await (const chunk of jsonRecords(body, true)) {
    const candidate = chunk.candidates?.[0];
    if (candidate?.finishReason) finishReason = candidate.finishReason;
    const parts = candidate?.content?.parts;
    if (!Array.isArray(parts)) continue;
    for (const part of parts) {
      if (typeof part?.text !== 'string') continue;
      if (part.thought === true) onThinkingChunk?.(part.text);
      else fullText += part.text;
    }
  }
  if (!fullText.trim() && finishReason === 'MAX_TOKENS') {
    throw new LLMError('empty', 'Gemini reached maxOutputTokens during reasoning without producing an answer.');
  }

  return fullText;
}

export async function parseAnthropicSSE(body, onThinkingChunk) {
  let fullText = '';
  for await (const event of jsonRecords(body, true)) {
    if (event.type !== 'content_block_delta') continue;
    const delta = event.delta;
    if (delta?.type === 'thinking_delta') onThinkingChunk?.(delta.thinking || '');
    else if (delta?.type === 'text_delta') fullText += delta.text || '';
  }
  return fullText;
}

export async function parseOllamaStream(body, isChatEndpoint, onThinkingChunk) {
  let fullText = '';
  let insideThink = false;
  let tagBuffer = '';
  for await (const chunk of jsonRecords(body, false)) {
    const token = isChatEndpoint ? chunk.message?.content : chunk.response;
    if (!token || typeof token !== 'string') continue;
    const result = processOllamaToken(token, insideThink, tagBuffer, onThinkingChunk);
    insideThink = result.insideThink;
    tagBuffer = result.tagBuffer;
    fullText += result.text;
  }
  // An incomplete closing tag belongs to the reasoning, never to the answer.
  return insideThink ? fullText : fullText + tagBuffer;
}

/**
 * Process a single Ollama token through the <think> tag state machine.
 * Handles tag boundaries that may span across token boundaries.
 * @param {string} token
 * @param {boolean} insideThink
 * @param {string} tagBuffer - partial tag match buffer
 * @param {Function|undefined} onThinkingChunk
 * @returns {{ text: string, insideThink: boolean, tagBuffer: string }}
 */
export function processOllamaToken(token, insideThink, tagBuffer, onThinkingChunk) {
  let text = '';
  let remaining = tagBuffer + token;
  tagBuffer = '';

  while (remaining) {
    const tag = insideThink ? '</think>' : '<think>';
    const index = remaining.indexOf(tag);
    const end = index < 0 ? remaining.length - partialTagMatch(remaining, tag) : index;
    const content = remaining.slice(0, end);
    if (!insideThink) text += content;
    else if (content) onThinkingChunk?.(content);

    if (index < 0) {
      tagBuffer = remaining.slice(end);
      break;
    }
    remaining = remaining.slice(index + tag.length);
    insideThink = !insideThink;
  }
  return { text, insideThink, tagBuffer };
}

/**
 * Check if the end of text is a partial match for the beginning of tag.
 * Returns the length of the partial match (0 if none).
 * @param {string} text
 * @param {string} tag
 * @returns {number}
 */
export function partialTagMatch(text, tag) {
  const maxLen = Math.min(text.length, tag.length - 1);
  for (let len = maxLen; len > 0; len--) {
    if (text.endsWith(tag.slice(0, len))) {
      return len;
    }
  }
  return 0;
}
