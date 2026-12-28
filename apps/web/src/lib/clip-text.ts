/**
 * The first `max` UTF-16 units of `value`, never ending in half of a character. A backend counts the same units
 * (Java's `String.length()`, `@Size`), so the result is within its limit; an emoji or another character past the
 * Basic Multilingual Plane that straddles the limit is dropped whole, as an input's `maxLength` drops it while typing.
 * A plain `slice` keeps its first half: a lone surrogate the server refuses as too long.
 */
export function clipText(value: string, max: number): string {
  if (value.length <= max) return value;
  const clipped = value.slice(0, max);
  const last = clipped.charCodeAt(clipped.length - 1);
  return last >= 0xd800 && last <= 0xdbff ? clipped.slice(0, -1) : clipped;
}
