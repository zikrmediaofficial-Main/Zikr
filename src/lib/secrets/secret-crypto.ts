/**
 * AES-256-GCM for stored runtime variables.
 *
 * The key never lives in the database: it comes from the hosting environment
 * (ZIKR_SECRETS_KEY, 32 bytes as base64 or hex). Web Crypto is used so the same
 * code runs in Node and in the Cloudflare Worker.
 */
export const VAULT_KEY_ENV = "ZIKR_SECRETS_KEY";
export const VAULT_ALGORITHM = "AES-256-GCM";
// Web Crypto spells the algorithm AES-GCM; the 32-byte key makes it AES-256.
const WEB_CRYPTO_ALGORITHM = "AES-GCM";

export type EncryptedSecret = {
  ciphertext: string;
  iv: string;
  algorithm: typeof VAULT_ALGORITHM;
};

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

/** Accept a 32-byte key written as base64 or hex. Anything else is rejected. */
export function parseVaultKey(raw: string | null | undefined): Uint8Array | null {
  const value = (raw ?? "").trim();
  if (!value) return null;
  if (/^[0-9a-fA-F]{64}$/.test(value)) {
    const bytes = new Uint8Array(32);
    for (let i = 0; i < 32; i += 1) bytes[i] = Number.parseInt(value.slice(i * 2, i * 2 + 2), 16);
    return bytes;
  }
  try {
    const bytes = base64ToBytes(value);
    return bytes.length === 32 ? bytes : null;
  } catch {
    return null;
  }
}

export function isVaultKeyConfigured(raw: string | null | undefined): boolean {
  return parseVaultKey(raw) !== null;
}

async function webcrypto(): Promise<Crypto> {
  const globalCrypto = (globalThis as { crypto?: Crypto }).crypto;
  if (globalCrypto?.subtle) return globalCrypto;
  const nodeCrypto = await import("node:crypto");
  return nodeCrypto.webcrypto as unknown as Crypto;
}

async function importKey(keyBytes: Uint8Array): Promise<CryptoKey> {
  const subtle = (await webcrypto()).subtle;
  return subtle.importKey("raw", keyBytes as unknown as BufferSource, { name: WEB_CRYPTO_ALGORITHM }, false, [
    "encrypt",
    "decrypt",
  ]);
}

export async function encryptSecret(plain: string, keyBytes: Uint8Array): Promise<EncryptedSecret> {
  const subtle = (await webcrypto()).subtle;
  const iv = (await webcrypto()).getRandomValues(new Uint8Array(12));
  const key = await importKey(keyBytes);
  const encoded = new TextEncoder().encode(plain);
  const cipher = await subtle.encrypt(
    { name: WEB_CRYPTO_ALGORITHM, iv: iv as unknown as BufferSource },
    key,
    encoded as unknown as BufferSource,
  );
  return {
    ciphertext: bytesToBase64(new Uint8Array(cipher)),
    iv: bytesToBase64(iv),
    algorithm: VAULT_ALGORITHM,
  };
}

export async function decryptSecret(payload: EncryptedSecret, keyBytes: Uint8Array): Promise<string> {
  const subtle = (await webcrypto()).subtle;
  const key = await importKey(keyBytes);
  const plain = await subtle.decrypt(
    { name: WEB_CRYPTO_ALGORITHM, iv: base64ToBytes(payload.iv) as unknown as BufferSource },
    key,
    base64ToBytes(payload.ciphertext) as unknown as BufferSource,
  );
  return new TextDecoder().decode(plain);
}

/** A fresh 32-byte key, base64 encoded, for provisioning the environment. */
export function generateVaultKey(): string {
  const globalCrypto = (globalThis as { crypto?: { getRandomValues?: (array: Uint8Array) => Uint8Array } }).crypto;
  if (globalCrypto?.getRandomValues) {
    return bytesToBase64(globalCrypto.getRandomValues(new Uint8Array(32)) as Uint8Array);
  }
  throw new Error("Web Crypto is not available in this runtime.");
}

/** Never let a value reach a log line, an error message or a UI string. */
export function maskSecret(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length === 0) return "";
  if (trimmed.length <= 8) return "••••";
  return `${trimmed.slice(0, 3)}••••${trimmed.slice(-2)}`;
}
