import "server-only";

import { resolveGeminiModelRoute } from "./model-routing";
import { applyBudgets, createBudgetTracker, parseBudgetConfig } from "./provider-budget";

const budgetTracker = createBudgetTracker();
import { GoogleGenerativeAI, HarmBlockThreshold, HarmCategory, type GenerationConfig } from '@google/generative-ai';
import { getServerEnv } from '@/lib/env';
import { getSecretValue } from "@/lib/secrets/secret-resolver";

/**
 * Gemini client:
 * Direct Google SDK with key rotation across configured Gemini keys.
 * This keeps the AI path on Google's Gemini API Free Tier instead of routing
 * requests through a separate paid gateway.
 */

/**
 * Why the model did not answer. The caller cannot tell an empty answer from a missing
 * key from an exhausted quota, and for a week the worker held no key at all while every
 * request fell through to the source-only fallback and nothing said so.
 */
export type GeminiFailure =
  | 'no_key'
  | 'quota'
  | 'unavailable'
  | 'auth'
  | 'model'
  | 'timeout'
  | 'empty'
  | 'unknown';

let lastFailure: GeminiFailure | null = null;

/** The reason the last model call produced nothing, or null when it produced text. */
export function getLastGeminiFailure(): GeminiFailure | null {
  return lastFailure;
}

function classifyGeminiError(error: unknown): GeminiFailure {
  const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
  if (msg.includes('timeout') || msg.includes('timed out') || msg.includes('aborted') || msg.includes('etimedout')) return 'timeout';
  if (msg.includes('429') || msg.includes('quota') || msg.includes('resource_exhausted')) return 'quota';
  if (msg.includes('503') || msg.includes('unavailable') || msg.includes('high demand') || msg.includes('overloaded')) return 'unavailable';
  if (msg.includes('401') || msg.includes('403') || msg.includes('api key') || msg.includes('permission_denied') || msg.includes('unauthenticated')) return 'auth';
  if (msg.includes('404') || msg.includes('not found')) return 'model';
  return 'unknown';
}

let cachedKeys: string[] | null = null;
let keyIndex = 0;

function getAvailableKeys(): string[] {
  if (cachedKeys) return cachedKeys;
  const keys: string[] = [];
  const primary = getServerEnv().GEMINI_API_KEY?.trim();
  if (primary) keys.push(primary);
  const plain = process.env.GEMINI_API_KEY?.trim();
  if (plain && !keys.includes(plain)) keys.push(plain);
  for (let i = 1; i <= 30; i++) {
    const key = process.env[`GEMINI_API_KEY_${i}`]?.trim();
    if (key && !keys.includes(key)) keys.push(key);
  }
  cachedKeys = keys;
  return keys;
}

async function getAvailableKeysWithStored(): Promise<string[]> {
  const keys = getAvailableKeys();
  try {
    const stored = await getSecretValue("GEMINI_API_KEY");
    if (stored && !keys.includes(stored)) return [stored, ...keys];
  } catch {
    // The environment keys stay the fallback; a vault miss must not break answers.
  }
  return keys;
}

async function getNextApiKey(): Promise<string | null> {
  const keys = await getAvailableKeysWithStored();
  if (keys.length === 0) return null;
  const key = keys[keyIndex % keys.length];
  keyIndex = (keyIndex + 1) % keys.length;
  return key;
}

function getDirectModels(): string[] {
  const route = resolveGeminiModelRoute({
    primary: getServerEnv().GEMINI_MODEL,
    fallbacks: process.env.GEMINI_FALLBACK_MODELS,
  });
  // Optional AI_PROVIDER_BUDGETS; no config means no limit.
  return applyBudgets(route, parseBudgetConfig(process.env.AI_PROVIDER_BUDGETS), budgetTracker);
}

const BLOCK_ONLY_HIGH = 'BLOCK_ONLY_HIGH' as unknown as HarmBlockThreshold;

const safetySettings = [
  { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: BLOCK_ONLY_HIGH },
  { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: BLOCK_ONLY_HIGH },
  { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE },
  { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: BLOCK_ONLY_HIGH },
];

const generationConfig: GenerationConfig = {
  temperature: 0.5,
  topP: 0.9,
  topK: 40,
  maxOutputTokens: 1500,
};

function isTransientGeminiError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  const normalized = msg.toLowerCase();
  return (
    normalized.includes('429') ||
    normalized.includes('quota') ||
    normalized.includes('resource_exhausted') ||
    normalized.includes('503') ||
    normalized.includes('unavailable') ||
    normalized.includes('high demand') ||
    normalized.includes('temporarily unavailable')
  );
}

async function backoff(attempt: number): Promise<void> {
  const jitter = Math.floor(Math.random() * 150);
  await new Promise(resolve => setTimeout(resolve, 350 * attempt + jitter));
}

async function callDirectSdk(
  prompt: string,
  maxOutputTokens = 1500,
  systemInstruction?: string,
): Promise<string | null> {
  const keys = await getAvailableKeysWithStored();
  lastFailure = null;
  if (keys.length === 0) {
    lastFailure = 'no_key';
    return null;
  }

  const attempts = Math.min(Math.max(keys.length, 3), 6);
  for (let attempt = 0; attempt < attempts; attempt++) {
    const key = await getNextApiKey();
    if (!key) break;
    let sawTransientFailure = false;
    try {
      const client = new GoogleGenerativeAI(key);
      for (const modelId of getDirectModels()) {
        try {
          const model = client.getGenerativeModel({
            model: modelId,
            safetySettings,
            generationConfig: { ...generationConfig, maxOutputTokens },
            ...(systemInstruction?.trim() ? { systemInstruction: systemInstruction.trim() } : {}),
          });
          const result = await model.generateContent(prompt);
          const text = result.response.text().trim();
          budgetTracker.record(modelId, Math.ceil(text.length / 4));
          if (text) return text;
        } catch (err: unknown) {
          if (isTransientGeminiError(err)) {
            sawTransientFailure = true;
            lastFailure = classifyGeminiError(err);
            console.warn(`[gemini] transient failure on model ${modelId}; trying fallback model/key`);
            continue;
          }
          lastFailure = classifyGeminiError(err);
          console.error(`[gemini] Direct SDK error on model ${modelId}:`, err instanceof Error ? err.message : err);
          break;
        }
      }
    } catch (err: unknown) {
      if (isTransientGeminiError(err)) {
        lastFailure = classifyGeminiError(err);
        console.warn(`[gemini] transient upstream failure on rotated key ${attempt + 1}; retrying`);
        await backoff(attempt + 1);
        continue;
      }
      lastFailure = classifyGeminiError(err);
      console.error('[gemini] Direct SDK error:', err instanceof Error ? err.message : err);
      break;
    }
    if (sawTransientFailure) await backoff(attempt + 1);
  }
  if (!lastFailure) lastFailure = 'empty';
  return null;
}

export async function generateGeminiText(
  prompt: string,
  maxTokens = 1500,
  systemInstruction?: string,
): Promise<string | null> {
  return callDirectSdk(prompt, maxTokens, systemInstruction);
}

export async function* streamGeminiText(
  prompt: string,
  systemInstruction?: string,
): AsyncGenerator<string, void, unknown> {
  const keys = await getAvailableKeysWithStored();
  const attempts = Math.min(Math.max(keys.length, 3), 6);
  for (let attempt = 0; attempt < attempts; attempt++) {
    const key = await getNextApiKey();
    if (!key) return;
    try {
      const client = new GoogleGenerativeAI(key);
      const model = client.getGenerativeModel({
        model: getDirectModels()[0],
        safetySettings,
        generationConfig,
        ...(systemInstruction?.trim() ? { systemInstruction: systemInstruction.trim() } : {}),
      });
      const streamResult = await model.generateContentStream(prompt);
      for await (const chunk of streamResult.stream) {
        const text = chunk.text();
        if (text) yield text;
      }
      return;
    } catch (err) {
      if (isTransientGeminiError(err)) {
        console.warn(`[gemini] transient stream failure on rotated key ${attempt + 1}; retrying`);
        await backoff(attempt + 1);
        continue;
      }
      console.error('[gemini] Direct stream failed:', err instanceof Error ? err.message : err);
      return;
    }
  }
}

export async function generateGeminiFromAudio(
  prompt: string,
  audio: { data: string; mimeType: string },
  systemInstruction?: string,
): Promise<string | null> {
  const keys = await getAvailableKeysWithStored();
  const attempts = Math.min(Math.max(keys.length, 3), 6);
  for (let attempt = 0; attempt < attempts; attempt++) {
    const key = await getNextApiKey();
    if (!key) break;
    let sawTransientFailure = false;
    try {
      const client = new GoogleGenerativeAI(key);
      for (const modelId of getDirectModels()) {
        try {
          const model = client.getGenerativeModel({
            model: modelId,
            safetySettings,
            generationConfig: {
              ...generationConfig,
              maxOutputTokens: 2000,
              responseMimeType: 'application/json',
            } as GenerationConfig,
            ...(systemInstruction?.trim() ? { systemInstruction: systemInstruction.trim() } : {}),
          });
          const result = await model.generateContent([
            prompt,
            { inlineData: { data: audio.data, mimeType: audio.mimeType } },
          ] as never);
          const text = result.response.text().trim();
          if (text) return text;
        } catch (err: unknown) {
          if (isTransientGeminiError(err)) {
            sawTransientFailure = true;
            console.warn(`[gemini] transient audio failure on model ${modelId}; trying fallback model/key`);
            continue;
          }
          console.error(`[gemini] Audio generation failed on model ${modelId}:`, err instanceof Error ? err.message : err);
          break;
        }
      }
    } catch (err: unknown) {
      if (isTransientGeminiError(err)) {
        console.warn(`[gemini] transient audio failure on rotated key ${attempt + 1}; retrying`);
        await backoff(attempt + 1);
        continue;
      }
      console.error('[gemini] Audio generation failed:', err instanceof Error ? err.message : err);
      break;
    }
    if (sawTransientFailure) await backoff(attempt + 1);
  }
  return null;
}
