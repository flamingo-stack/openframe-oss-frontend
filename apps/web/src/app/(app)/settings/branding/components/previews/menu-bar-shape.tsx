import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { BrandIcon } from '../../../components/previews/brand-icon';
import { PREVIEW_THEME_CLASSES } from '../../../components/previews/preview-theme';
import { FAE_THEMES, type FaeTheme } from '../../utils/brand-contrast';

/** The shape alone, its colors dropped: white on a dark bar, black on a light one. */
const SHAPE_FILTER: Record<FaeTheme, string> = { dark: 'brightness-0 invert', light: 'brightness-0' };

interface MenuBarShapeProps {
  url: string | undefined;
  theme: FaeTheme;
  className?: string;
}

/** A menu bar icon the way macOS draws a template image, at its 18 pt. */
export function MenuBarShape({ url, theme, className = 'size-[18px]' }: MenuBarShapeProps) {
  return <BrandIcon url={url} mono className={cn(className, url && SHAPE_FILTER[theme])} />;
}

interface MenuBarSamplesProps {
  url: string | undefined;
  /** `url` is a file that was refused: it shows why, and is not what the devices get. */
  refused: boolean;
}

/** The menu bar icon on a dark and a light bar, beside its field. */
export function MenuBarSamples({ url, refused }: MenuBarSamplesProps) {
  return (
    <div className="flex flex-col gap-[var(--spacing-system-xxs)]">
      <div
        role="img"
        aria-label="The icon on a dark and on a light menu bar"
        className="grid grid-cols-2 overflow-hidden rounded-md border border-ods-border"
      >
        {FAE_THEMES.map(theme => (
          <span
            key={theme}
            className={cn(PREVIEW_THEME_CLASSES[theme], 'flex h-10 items-center justify-center bg-ods-bg')}
          >
            <MenuBarShape url={url} theme={theme} />
          </span>
        ))}
      </div>
      <p className="text-ods-text-secondary text-h6">
        {refused ? 'Not saved. This is how macOS would draw that file.' : 'How macOS draws it, at its real size.'}
      </p>
    </div>
  );
}
