interface FieldNotesProps {
  /** For the field's `aria-describedby`. */
  id?: string;
  /** The rules, always on screen. */
  hint: string;
  error?: string;
  warnings?: readonly string[];
}

/**
 * The text under a field: what is wrong first, then the rules. Not the lib field's own `error`: that is one cut line
 * drawn over whatever is below, and the reasons here are whole sentences next to rules that must stay readable.
 */
export function FieldNotes({ id, hint, error, warnings }: FieldNotesProps) {
  return (
    <div id={id} className="flex flex-col gap-[var(--spacing-system-xxs)] text-h6">
      {error && (
        <p role="alert" className="text-ods-error">
          {error}
        </p>
      )}
      {warnings?.map(warning => (
        <p key={warning} role="status" className="text-ods-warning">
          {warning}
        </p>
      ))}
      <p className="text-ods-text-secondary">{hint}</p>
    </div>
  );
}
