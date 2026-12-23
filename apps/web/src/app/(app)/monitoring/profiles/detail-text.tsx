import { TruncateText } from '@flamingo-stack/openframe-frontend-core/components/ui';

/** A cell's long value: up to three lines of it, since a touch screen has no hover to show the rest of a cut line. */
export function DetailText({ children }: { children: string }) {
  // `InfoCell` keeps its value on one line; a path has no spaces to break at.
  return (
    <TruncateText lines={3} className="whitespace-normal break-words">
      {children}
    </TruncateText>
  );
}
