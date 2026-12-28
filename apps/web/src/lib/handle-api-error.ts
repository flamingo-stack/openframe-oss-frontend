/**
 * Extracts error message from API response or error object
 */
export function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  if (typeof error === 'string') {
    return error;
  }

  return 'An unexpected error occurred';
}

/**
 * The reasons in a Fleet error body. Fleet answers a rejected request with
 * `{ message, errors: [{ name, reason }] }`: `message` only names the status ("Bad request"),
 * the reasons say what was wrong. Undefined when the body carries none.
 */
export function getFleetErrorReasons(body: unknown): string | undefined {
  const errors = (body as { errors?: unknown } | null | undefined)?.errors;
  if (!Array.isArray(errors)) return undefined;
  const reasons = errors
    .map(entry => (entry as { reason?: unknown } | null)?.reason)
    .filter((reason): reason is string => typeof reason === 'string' && reason.trim().length > 0)
    .map(reason => reason.trim());
  return reasons.length > 0 ? Array.from(new Set(reasons)).join('\n') : undefined;
}

/** graphql-java's non-nullable-field-returned-null wrapper — noise, not a user message. */
function isNonNullFieldNoise(message: string): boolean {
  return /^The field at path .* was (?:declared as a non ?null type|null)/i.test(message);
}

/**
 * Extracts a clean, user-facing message from a Relay mutation/query error.
 *
 * When a GraphQL operation returns errors alongside null data, relay-runtime throws
 * a verbose wrapper (`No data returned for operation \`X\`, got error(s):\n…\n\nSee
 * the error \`source\` property…`) and attaches the real GraphQL errors on
 * `error.source.errors`. This returns just those backend messages — dropping
 * graphql-java's "field at path … was null" non-null-violation noise — and falls
 * back to stripping the wrapper text, then to {@link getErrorMessage}.
 */
export function getRelayErrorMessage(error: unknown, fallback = 'Something went wrong'): string {
  const source = (error as { source?: { errors?: ReadonlyArray<{ message?: string } | null> } } | null)?.source;
  const all = source?.errors?.map(e => e?.message?.trim()).filter((m): m is string => Boolean(m)) ?? [];

  if (all.length > 0) {
    const meaningful = all.filter(m => !isNonNullFieldNoise(m));
    const picked = meaningful.length > 0 ? meaningful : all;
    return Array.from(new Set(picked)).join('\n');
  }

  if (error instanceof Error && error.message) {
    // No structured `source.errors` — strip Relay's "…got error(s):\n<message>\n\nSee
    // the error `source` property…" wrapper down to just the message(s).
    const match = error.message.match(/got error\(s\):\s*([\s\S]*?)(?:\n\nSee the error|$)/);
    const inner = match?.[1]?.trim();
    if (inner) {
      const lines = inner
        .split('\n')
        .map(l => l.trim())
        .filter(l => l && !isNonNullFieldNoise(l));
      return (lines.length > 0 ? lines : [inner]).join('\n');
    }
    return error.message;
  }

  // No structured errors and no wrapper: use the raw message if there is a real one,
  // otherwise the caller's fallback (getErrorMessage returns a generic string for
  // non-Error/non-string values, which would otherwise mask the caller's fallback).
  const message = getErrorMessage(error);
  return message && message !== 'An unexpected error occurred' ? message : fallback;
}

/** One GraphQL error behind a Relay throw: the backend's message and its `extensions.code`. */
export interface RelayGraphqlError {
  message: string;
  code: string | null;
}

/**
 * The GraphQL errors relay-runtime attached to a thrown query/mutation error
 * (`error.source.errors`, see {@link getRelayErrorMessage}), with the backend's
 * `extensions.code` — the part a surface can branch on. Empty for anything
 * else: a network failure, a timeout, a non-Relay error.
 */
export function getRelayGraphqlErrors(error: unknown): RelayGraphqlError[] {
  const source = (
    error as {
      source?: { errors?: ReadonlyArray<{ message?: unknown; extensions?: { code?: unknown } | null } | null> };
    } | null
  )?.source;
  return (source?.errors ?? []).flatMap(entry => {
    if (!entry) return [];
    const code = entry.extensions?.code;
    return [
      {
        message: typeof entry.message === 'string' ? entry.message.trim() : '',
        code: typeof code === 'string' ? code : null,
      },
    ];
  });
}

/**
 * The `extensions.code` values of a Relay query/mutation error - the GraphQL
 * errors relay-runtime attaches on `error.source.errors` when an operation
 * answers with errors and no data. Empty for any other error.
 */
export function getRelayErrorCodes(error: unknown): string[] {
  const source = (error as { source?: { errors?: ReadonlyArray<{ extensions?: { code?: unknown } } | null> } } | null)
    ?.source;
  return (source?.errors ?? [])
    .map(e => e?.extensions?.code)
    .filter((code): code is string => typeof code === 'string');
}

/**
 * Handles API errors and shows toast notification
 * Use this in React Query mutation onError callbacks
 */
export function handleApiError(
  error: unknown,
  toast: (options: { title: string; description: string; variant: 'destructive' }) => void,
  defaultMessage: string = 'Operation failed',
): void {
  const message = getErrorMessage(error);

  toast({
    title: defaultMessage,
    description: message,
    variant: 'destructive',
  });
}
