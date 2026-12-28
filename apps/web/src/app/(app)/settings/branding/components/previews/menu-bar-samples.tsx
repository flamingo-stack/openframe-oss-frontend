import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { PREVIEW_THEME_CLASSES } from '../../../components/previews/preview-theme';
import { FAE_THEMES } from '../../utils/brand-contrast';
import { MenuBarShape } from './menu-bar-shape';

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
