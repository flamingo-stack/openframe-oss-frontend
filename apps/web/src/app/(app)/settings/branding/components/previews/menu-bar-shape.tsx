import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { BrandIcon } from '../../../components/previews/brand-icon';
import type { FaeTheme } from '../../utils/brand-contrast';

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
