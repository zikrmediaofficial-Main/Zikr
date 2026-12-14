/**
 * AES-256-GCM for stored runtime variables, and the seal that keeps the master
 * key recoverable.
 *
 * The master key (ZIKR_SECRETS_KEY, 32 bytes as base64 or hex) is the primary
 * source. Because a key that lives only in the host environment dies with the
 * host, a copy of the master key is also sealed into the database, wrapped with
 * a key derived from the Supabase service-role key. That makes the store
 * survive a host change: the two things needed to reopen it afterwards are the
 * Supabase URL and the service-role key, both recoverable from the Supabase
 * account itself. A database dump on its own still reveals nothing, because the
 * wrapper key is not in it.
 *
 * Web Crypto is used so the same code runs in Node and in the Cloudflare Worker.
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

/** Domain separation for the key that wraps the master key inside the database. */
export const VAULT_SEAL_SALT = "zikr-admin-vault-seal-v1";
export const VAULT_SEAL_INFO = "admin-secrets-master-key";

async function encryptBytes(plain: Uint8Array, key: CryptoKey): Promise<EncryptedSecret> {
  const subtle = (await webcrypto()).subtle;
  const iv = (await webcrypto()).getRandomValues(new Uint8Array(12));
  const cipher = await subtle.encrypt(
    { name: WEB_CRYPTO_ALGORITHM, iv: iv as unknown as BufferSource },
    key,
    plain as unknown as BufferSource,
  );
  return {
    ciphertext: bytesToBase64(new Uint8Array(cipher)),
    iv: bytesToBase64(iv),
    algorithm: VAULT_ALGORITHM,
  };
}

async function decryptBytes(payload: EncryptedSecret, key: CryptoKey): Promise<Uint8Array> {
  const subtle = (await webcrypto()).subtle;
  const plain = await subtle.decrypt(
    { name: WEB_CRYPTO_ALGORITHM, iv: base64ToBytes(payload.iv) as unknown as BufferSource },
    key,
    base64ToBytes(payload.ciphertext) as unknown as BufferSource,
  );
  return new Uint8Array(plain);
}

/**
 * The wrapping key for the sealed master key: HKDF-SHA256 over the Supabase
 * service-role key. It is never stored anywhere, so a dump of the table cannot
 * open the seal without that key.
 */
export async function deriveSealKey(serviceRoleKey: string): Promise<CryptoKey> {
  const trimmed = (serviceRoleKey ?? "").trim();
  if (trimmed.length < 32) throw new Error("The service-role key is too short to derive a seal key.");
  const subtle = (await webcrypto()).subtle;
  const encoder = new TextEncoder();
  const material = await subtle.importKey("raw", encoder.encode(trimmed) as unknown as BufferSource, "HKDF", false, [
    "deriveKey",
  ]);
  return subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: encoder.encode(VAULT_SEAL_SALT) as unknown as BufferSource,
      info: encoder.encode(VAULT_SEAL_INFO) as unknown as BufferSource,
    },
    material,
    { name: WEB_CRYPTO_ALGORITHM, length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** Wrap the master key for storage in the database. */
export async function sealMasterKey(masterKey: Uint8Array, serviceRoleKey: string): Promise<EncryptedSecret> {
  if (masterKey.length !== 32) throw new Error("The master key must be 32 bytes.");
  return encryptBytes(masterKey, await deriveSealKey(serviceRoleKey));
}

/** Open a sealed master key. Throws when the wrapper key does not fit. */
export async function openSealedMasterKey(payload: EncryptedSecret, serviceRoleKey: string): Promise<Uint8Array> {
  const opened = await decryptBytes(payload, await deriveSealKey(serviceRoleKey));
  if (opened.length !== 32) throw new Error("The sealed master key is not 32 bytes.");
  return opened;
}

/** A random 32-byte value, base64 encoded, for a generated secret. */
export function randomKeyBase64(bytes = 32): string {
  const globalCrypto = (globalThis as { crypto?: { getRandomValues?: (array: Uint8Array) => Uint8Array } }).crypto;
  if (!globalCrypto?.getRandomValues) throw new Error("Web Crypto is not available in this runtime.");
  return bytesToBase64(globalCrypto.getRandomValues(new Uint8Array(bytes)) as Uint8Array);
}

/**
 * A short, non-reversible fingerprint of a key, so the screen can say which key
 * a seal was made with without holding or showing the key. Sixteen hex
 * characters of SHA-256: enough to tell two keys apart, useless for recovering
 * one.
 */
export async function fingerprintKey(secret: string): Promise<string> {
  const subtle = (await webcrypto()).subtle;
  const digest = await subtle.digest("SHA-256", new TextEncoder().encode(secret.trim()) as unknown as BufferSource);
  return [...new Uint8Array(digest)]
    .slice(0, 8)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * The Supabase project a URL belongs to, for display only. A project URL is
 * https://<ref>.supabase.co, so the first label is the ref; anything else falls
 * back to the host, which is still enough to tell two projects apart.
 */
export function supabaseProjectRef(url: string | null | undefined): string | null {
  const raw = (url ?? "").trim();
  if (!raw) return null;
  try {
    const host = new URL(raw).host.toLowerCase();
    const match = /^([a-z0-9-]+)\.supabase\.(co|in)$/.exec(host);
    return match ? match[1] : host;
  } catch {
    return null;
  }
}

/** Never let a value reach a log line, an error message or a UI string. */
export function maskSecret(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length === 0) return "";
  if (trimmed.length <= 8) return "••••";
  return `${trimmed.slice(0, 3)}••••${trimmed.slice(-2)}`;
}
