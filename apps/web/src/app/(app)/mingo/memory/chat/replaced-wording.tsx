export function ReplacedWording({ previousText }: { previousText?: string | null }) {
  if (!previousText) return null;
  return (
    <div className="grid grid-cols-1 gap-[var(--spacing-system-xxs)] text-h6">
      <p className="text-ods-text-secondary">Replaces the rule&apos;s current wording</p>
      <p className="whitespace-pre-wrap break-words text-ods-text-primary">{previousText}</p>
    </div>
  );
}
