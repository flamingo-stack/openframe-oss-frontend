/**
 * An idempotency key for one memory write, derived from what the write is: the same choice sent again is the same key
 * (a retry the server answers once), a different choice a different one. UUID-shaped (36 characters, the first 16
 * bytes of a SHA-256 over the parts), because the server caps the key's length and the raw parts (a global revision id
 * and every customer picked) grow past it.
 */
export async function memoryRequestId(parts: readonly string[]): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(parts.join('\u0000')));
  const hex = Array.from(new Uint8Array(digest).slice(0, 16), byte => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
