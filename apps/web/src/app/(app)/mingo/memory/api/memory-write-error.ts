/** The error code a write answers when the entry changed since it was read (another tab, a colleague, Mingo). */
export const MEMORY_REVISION_CONFLICT = 'MEMORY_REVISION_CONFLICT';

/** A write the server refused: its message, its code for what the dialog does next, the input fields it names. */
export class MemoryWriteError extends Error {
  constructor(
    message: string,
    readonly code: string | null,
    readonly fields: readonly string[] = [],
  ) {
    super(message);
    this.name = 'MemoryWriteError';
  }

  get isConflict(): boolean {
    return this.code === MEMORY_REVISION_CONFLICT;
  }
}
