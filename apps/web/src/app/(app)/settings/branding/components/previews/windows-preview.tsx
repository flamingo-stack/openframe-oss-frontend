import type { BrandPreview } from '../../types/branding';
import { WindowsDesktop } from './windows-desktop';

export function WindowsPreview({ brand }: { brand: BrandPreview }) {
  return <WindowsDesktop brand={brand} trayTooltip />;
}
