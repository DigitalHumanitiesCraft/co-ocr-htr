import { describe, it, expect, vi, afterEach } from 'vitest';
import { llmService, LLMService } from '../js/services/llm.js';
import {
    parseGeminiSSE, parseAnthropicSSE, parseOllamaStream, processOllamaToken, partialTagMatch
} from '../js/services/llm-streams.js';

/**
 * Helper: create a ReadableStream from an array of string chunks
 */
function createStream(chunks) {
    const encoder = new TextEncoder();
    let index = 0;
    return new ReadableStream({
        pull(controller) {
            if (index < chunks.length) {
                controller.enqueue(encoder.encode(chunks[index]));
                index++;
            } else {
                controller.close();
            }
        }
    });
}

describe('Gemini SSE Parser (parseGeminiSSE)', () => {
    it('should extract text parts and ignore thinking parts', async () => {
        const sseData = [
            'data: {"candidates":[{"content":{"parts":[{"thought":true,"text":"Let me analyze..."}]}}]}\n\n',
            'data: {"candidates":[{"content":{"parts":[{"thought":true,"text":"The text appears to be..."}]}}]}\n\n',
            'data: {"candidates":[{"content":{"parts":[{"text":"Line 1: Hallo Welt"}]}}]}\n\n',
            'data: {"candidates":[{"content":{"parts":[{"text":"\\nLine 2: Guten Tag"}]}}]}\n\n'
        ];

        const thinkingChunks = [];
        const stream = createStream(sseData);
        const result = await parseGeminiSSE(stream, (text) => thinkingChunks.push(text));

        expect(result).toBe('Line 1: Hallo Welt\nLine 2: Guten Tag');
        expect(thinkingChunks).toEqual(['Let me analyze...', 'The text appears to be...']);
    });

    it('should handle mixed thinking and text parts in one chunk', async () => {
        const sseData = [
            'data: {"candidates":[{"content":{"parts":[{"thought":true,"text":"thinking"},{"text":"response"}]}}]}\n\n'
        ];

        const thinkingChunks = [];
        const stream = createStream(sseData);
        const result = await parseGeminiSSE(stream, (text) => thinkingChunks.push(text));

        expect(result).toBe('response');
        expect(thinkingChunks).toEqual(['thinking']);
    });

    it('should handle [DONE] marker', async () => {
        const sseData = [
            'data: {"candidates":[{"content":{"parts":[{"text":"Hello"}]}}]}\n\n',
            'data: [DONE]\n\n'
        ];

        const stream = createStream(sseData);
        const result = await parseGeminiSSE(stream, undefined);

        expect(result).toBe('Hello');
    });

    it('should skip malformed JSON chunks', async () => {
        const sseData = [
            'data: {"candidates":[{"content":{"parts":[{"text":"Good"}]}}]}\n\n',
            'data: {invalid json}\n\n',
            'data: {"candidates":[{"content":{"parts":[{"text":" text"}]}}]}\n\n'
        ];

        const stream = createStream(sseData);
        const result = await parseGeminiSSE(stream, undefined);

        expect(result).toBe('Good text');
    });

    it('should handle empty stream', async () => {
        const stream = createStream([]);
        const result = await parseGeminiSSE(stream, undefined);

        expect(result).toBe('');
    });

    it('should work without thinking callback', async () => {
        const sseData = [
            'data: {"candidates":[{"content":{"parts":[{"thought":true,"text":"thinking"}]}}]}\n\n',
            'data: {"candidates":[{"content":{"parts":[{"text":"response"}]}}]}\n\n'
        ];

        const stream = createStream(sseData);
        const result = await parseGeminiSSE(stream, undefined);

        expect(result).toBe('response');
    });

    it('should handle partial SSE lines split across chunks', async () => {
        // The SSE data line is split across two chunks
        const sseData = [
            'data: {"candidates":[{"content":{"parts"',
            ':[{"text":"Hello World"}]}}]}\n\n'
        ];

        const stream = createStream(sseData);
        const result = await parseGeminiSSE(stream, undefined);

        expect(result).toBe('Hello World');
    });
});

describe('Anthropic SSE Parser (parseAnthropicSSE)', () => {
    it('should extract thinking_delta and text_delta', async () => {
        const sseData = [
            'data: {"type":"content_block_delta","delta":{"type":"thinking_delta","thinking":"Analyzing the text..."}}\n\n',
            'data: {"type":"content_block_delta","delta":{"type":"thinking_delta","thinking":"I see several patterns..."}}\n\n',
            'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"The transcription looks"}}\n\n',
            'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":" correct."}}\n\n'
        ];

        const thinkingChunks = [];
        const stream = createStream(sseData);
        const result = await parseAnthropicSSE(stream, (text) => thinkingChunks.push(text));

        expect(result).toBe('The transcription looks correct.');
        expect(thinkingChunks).toEqual(['Analyzing the text...', 'I see several patterns...']);
    });

    it('should ignore non-content_block_delta events', async () => {
        const sseData = [
            'data: {"type":"message_start","message":{"id":"msg_123"}}\n\n',
            'data: {"type":"content_block_start","content_block":{"type":"thinking"}}\n\n',
            'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"Result"}}\n\n',
            'data: {"type":"message_stop"}\n\n'
        ];

        const thinkingChunks = [];
        const stream = createStream(sseData);
        const result = await parseAnthropicSSE(stream, (text) => thinkingChunks.push(text));

        expect(result).toBe('Result');
        expect(thinkingChunks).toEqual([]);
    });

    it('should handle empty stream', async () => {
        const stream = createStream([]);
        const result = await parseAnthropicSSE(stream, undefined);

        expect(result).toBe('');
    });

    it('should skip malformed JSON', async () => {
        const sseData = [
            'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"Good"}}\n\n',
            'data: broken\n\n',
            'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":" result"}}\n\n'
        ];

        const stream = createStream(sseData);
        const result = await parseAnthropicSSE(stream, undefined);

        expect(result).toBe('Good result');
    });
});

describe('Ollama Think Tag Processor (processOllamaToken)', () => {
    it('should extract text inside <think> tags as thinking', () => {
        const thinkingChunks = [];
        const callback = (text) => thinkingChunks.push(text);

        const state = { insideThink: false, tagBuffer: '' };

        // Token containing full think block
        const result = processOllamaToken(
            '<think>reasoning here</think>actual response',
            state.insideThink, state.tagBuffer, callback
        );

        expect(result.text).toBe('actual response');
        expect(result.insideThink).toBe(false);
        expect(thinkingChunks).toEqual(['reasoning here']);
    });

    it('should handle think tags split across tokens', () => {
        const thinkingChunks = [];
        const callback = (text) => thinkingChunks.push(text);

        // Token 1: opening tag
        let result = processOllamaToken(
            '<think>first part',
            false, '', callback
        );
        expect(result.insideThink).toBe(true);
        expect(result.text).toBe('');

        // Token 2: more thinking
        result = processOllamaToken(
            ' more thinking',
            result.insideThink, result.tagBuffer, callback
        );
        expect(result.insideThink).toBe(true);

        // Token 3: close tag + response
        result = processOllamaToken(
            '</think>response text',
            result.insideThink, result.tagBuffer, callback
        );
        expect(result.insideThink).toBe(false);
        expect(result.text).toBe('response text');
        expect(thinkingChunks.join('')).toContain('first part');
        expect(thinkingChunks.join('')).toContain('more thinking');
    });

    it('should handle multiple think blocks', () => {
        const thinkingChunks = [];
        const callback = (text) => thinkingChunks.push(text);

        const result = processOllamaToken(
            '<think>first</think>text1<think>second</think>text2',
            false, '', callback
        );

        expect(result.text).toBe('text1text2');
        expect(result.insideThink).toBe(false);
        expect(thinkingChunks).toContain('first');
        expect(thinkingChunks).toContain('second');
    });

    it('should handle token with no think tags', () => {
        const thinkingChunks = [];
        const callback = (text) => thinkingChunks.push(text);

        const result = processOllamaToken(
            'regular text without thinking',
            false, '', callback
        );

        expect(result.text).toBe('regular text without thinking');
        expect(result.insideThink).toBe(false);
        expect(thinkingChunks).toEqual([]);
    });

    it('should handle empty token', () => {
        const result = processOllamaToken(
            '', false, '', undefined
        );

        expect(result.text).toBe('');
        expect(result.insideThink).toBe(false);
    });

    it('should handle thinking without callback', () => {
        const result = processOllamaToken(
            '<think>ignored</think>response',
            false, '', undefined
        );

        expect(result.text).toBe('response');
        expect(result.insideThink).toBe(false);
    });
});

describe('Ollama Partial Tag Match (partialTagMatch)', () => {
    it('should detect partial <think> at end of text', () => {
        expect(partialTagMatch('some text<thi', '<think>')).toBe(4); // '<thi'
        expect(partialTagMatch('text<', '<think>')).toBe(1); // '<'
        expect(partialTagMatch('text<think', '<think>')).toBe(6); // '<think'
    });

    it('should detect partial </think> at end of text', () => {
        expect(partialTagMatch('content</thi', '</think>')).toBe(5); // '</thi'
        expect(partialTagMatch('content</', '</think>')).toBe(2); // '</'
    });

    it('should return 0 for no partial match', () => {
        expect(partialTagMatch('no match here', '<think>')).toBe(0);
        expect(partialTagMatch('abc', '</think>')).toBe(0);
    });

    it('should return 0 for empty text', () => {
        expect(partialTagMatch('', '<think>')).toBe(0);
    });
});

describe('Ollama Stream Parser (parseOllamaStream)', () => {
    it('should parse NDJSON generate endpoint with think tags', async () => {
        const ndjson = [
            '{"response":"<think>"}\n',
            '{"response":"analyzing"}\n',
            '{"response":"</think>"}\n',
            '{"response":"The answer"}\n',
            '{"response":" is here"}\n',
            '{"done":true}\n'
        ];

        const thinkingChunks = [];
        const stream = createStream(ndjson);
        const result = await parseOllamaStream(stream, false, (text) => thinkingChunks.push(text));

        expect(result).toBe('The answer is here');
        expect(thinkingChunks.join('')).toContain('analyzing');
    });

    it('should parse NDJSON chat endpoint', async () => {
        const ndjson = [
            '{"message":{"content":"Hello"}}\n',
            '{"message":{"content":" World"}}\n',
            '{"done":true}\n'
        ];

        const stream = createStream(ndjson);
        const result = await parseOllamaStream(stream, true, undefined);

        expect(result).toBe('Hello World');
    });

    it('should handle stream without think tags', async () => {
        const ndjson = [
            '{"response":"Just"}\n',
            '{"response":" regular"}\n',
            '{"response":" text"}\n'
        ];

        const stream = createStream(ndjson);
        const result = await parseOllamaStream(stream, false, undefined);

        expect(result).toBe('Just regular text');
    });

    it('should handle empty stream', async () => {
        const stream = createStream([]);
        const result = await parseOllamaStream(stream, false, undefined);

        expect(result).toBe('');
    });

    it('should skip malformed JSON lines', async () => {
        const ndjson = [
            '{"response":"good"}\n',
            'not json\n',
            '{"response":" text"}\n'
        ];

        const stream = createStream(ndjson);
        const result = await parseOllamaStream(stream, false, undefined);

        expect(result).toBe('good text');
    });
});

describe('Gemini SSE MAX_TOKENS guard', () => {
    it('should throw when stream ends with MAX_TOKENS and only thought parts', async () => {
        const sse = [
            'data: {"candidates":[{"content":{"parts":[{"thought":true,"text":"reasoning only"}]},"finishReason":"MAX_TOKENS"}]}\n\n'
        ];
        const stream = createStream(sse);
        await expect(parseGeminiSSE(stream, () => {}))
            .rejects.toThrow(/maxOutputTokens/);
    });
});

describe('supportsThinking', () => {
    it('should return true for gemini', () => {
        expect(llmService.supportsThinking('gemini')).toBe(true);
    });

    it('should return true for anthropic', () => {
        expect(llmService.supportsThinking('anthropic')).toBe(true);
    });

    it('should return true for ollama', () => {
        expect(llmService.supportsThinking('ollama')).toBe(true);
    });

    it('should return false for openai', () => {
        expect(llmService.supportsThinking('openai')).toBe(false);
    });

    it('should return false for mistral', () => {
        expect(llmService.supportsThinking('mistral')).toBe(false);
    });

    it('should return false for unknown provider', () => {
        expect(llmService.supportsThinking('unknown')).toBe(false);
    });
});

describe('Stream record boundaries', () => {
    it('decodes UTF-8 bytes split within a character and keeps the final unterminated SSE line', async () => {
        const bytes = new TextEncoder().encode('data:{"candidates":[{"content":{"parts":[{"text":"Grüße"}]}}]}');
        const split = bytes.indexOf(0xc3) + 1;
        const body = new ReadableStream({
            start(controller) {
                controller.enqueue(bytes.slice(0, split));
                controller.enqueue(bytes.slice(split));
                controller.close();
            }
        });
        expect(await parseGeminiSSE(body, undefined)).toBe('Grüße');
        expect(body.locked).toBe(false);
    });

    it('keeps final NDJSON content and excludes partial reasoning tags', async () => {
        const stream = createStream(['{"response":"Text<think>rest</thi"}']);
        expect(await parseOllamaStream(stream, false, undefined)).toBe('Text');
    });

    it('rejects partial text if the provider reports an error after the first token', async () => {
        const stream = createStream([
            'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"start"}}\n',
            'data: {"type":"error","error":{"message":"overloaded"}}\n'
        ]);
        await expect(parseAnthropicSSE(stream, undefined)).rejects.toThrow('overloaded');
        expect(stream.locked).toBe(false);
    });
});

describe('Stream retry boundaries', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('does not retry HTTP errors on the local vision endpoint', async () => {
        const service = new LLMService();
        service.setProvider('ollama');
        const request = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
            Response.json({ error: 'slow down' }, { status: 429 })
        );
        await expect(service.transcribe('image', { stream: true })).rejects.toMatchObject({ type: 'rate_limit' });
        expect(request).toHaveBeenCalledTimes(1);
        expect(request.mock.calls[0][0]).toBe('http://localhost:11434/api/chat');
    });

    it('honors cancellation during fallback even with a separate caller signal', async () => {
        const service = new LLMService();
        service.setApiKey('gemini', 'test-key');
        const request = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Stream interrupted'));
        await expect(service.transcribe('image', {
            stream: true,
            signal: new AbortController().signal,
            onStreamError: () => service.cancelRequests()
        })).rejects.toMatchObject({ type: 'cancelled' });
        expect(request).toHaveBeenCalledTimes(1);
    });
});
