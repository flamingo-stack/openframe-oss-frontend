import { z } from 'zod';

/** True when the SQL has something besides whitespace: Fleet trims it before its own empty check. */
export function hasFleetQuery(value: string | null | undefined): boolean {
  return !!value?.trim();
}

/**
 * The SQL of a Fleet policy or saved query. Fleet answers a blank one with a 400, so
 * every form that sends one requires it here, before the request goes out.
 */
export function fleetQuerySchema(message = 'Query is required') {
  return z.string().refine(hasFleetQuery, message);
}
