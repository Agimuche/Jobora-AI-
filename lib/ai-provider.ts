import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const DEFAULT_MODEL = 'gemini-4-hydrogen';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      const msg = error instanceof Error ? error.message : String(error);
      // Do not retry auth or invalid model errors
      if (msg.includes('400') || msg.includes('401') || msg.includes('403') || msg.includes('404')) {
        throw error;
      }
      if (attempt < maxAttempts) {
        const delayMs = 400 * Math.pow(2, attempt - 1);
        await new Promise((res) => setTimeout(res, delayMs));
      }
    }
  }
  throw lastError;
}

export interface AiProviderStatus {
  provider: 'gemini' | 'anthropic' | 'openai';
  configured: boolean;
  model: string;
}

export function getConfiguredAiProviders(): AiProviderStatus[] {
  return [
    {
      provider: 'gemini',
      configured: Boolean(process.env.GEMINI_API_KEY),
      model: DEFAULT_MODEL,
    },
    {
      provider: 'anthropic',
      configured: Boolean(process.env.ANTHROPIC_API_KEY),
      model: 'claude-3-7-sonnet-latest',
    },
    {
      provider: 'openai',
      configured: Boolean(process.env.OPENAI_API_KEY),
      model: 'gpt-4o',
    },
  ];
}

export async function generateStructuredJson<T>(params: {
  systemInstruction: string;
  contents: string | { parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> };
  responseSchema: Record<string, unknown>;
  thinkingLevel?: ThinkingLevel;
}): Promise<T> {
  const ai = getGeminiClient();
  const response = await withRetry(() =>
    ai.models.generateContent({
      model: DEFAULT_MODEL,
      contents: params.contents,
      config: {
        systemInstruction: params.systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: params.responseSchema as unknown as { type: Type },
        thinkingConfig: {
          thinkingLevel: params.thinkingLevel ?? ThinkingLevel.LOW,
        },
      },
    })
  );

  const raw = (response.text ?? '{}').trim();
  return JSON.parse(raw) as T;
}

export async function generateTextContent(params: {
  systemInstruction: string;
  prompt: string;
  thinkingLevel?: ThinkingLevel;
}): Promise<string> {
  const ai = getGeminiClient();
  const response = await withRetry(() =>
    ai.models.generateContent({
      model: DEFAULT_MODEL,
      contents: params.prompt,
      config: {
        systemInstruction: params.systemInstruction,
        thinkingConfig: {
          thinkingLevel: params.thinkingLevel ?? ThinkingLevel.LOW,
        },
      },
    })
  );

  return (response.text ?? '').trim();
}

export { Type, ThinkingLevel };
