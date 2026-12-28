/** The employee card's frame. */
export const CARD_BOX = 'flex flex-col rounded-md border border-ods-border bg-ods-card';

/** Its main cells: `CARD_ROW` pairs one under another, on one line where there is room. */
export const CARD_MAIN =
  'flex flex-col content-md:flex-row content-md:items-center content-md:gap-[var(--spacing-system-m)] content-md:p-[var(--spacing-system-m)]';

/** A card of the main cells alone. */
export const CARD_CONTAINER = `${CARD_BOX} ${CARD_MAIN}`;

export const CARD_ROW =
  'flex items-center gap-[var(--spacing-system-m)] px-[var(--spacing-system-m)] py-[var(--spacing-system-s)] content-md:contents';
