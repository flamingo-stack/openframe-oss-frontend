import { ColorSwatch } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import type { ReactNode } from 'react';
import { InfoCell } from '@/app/components/shared/info-cell';
import { AI_CONFIG_CELL_CLASS, AI_CONFIG_VALUE_SKELETON_WIDTH } from '../../ai-settings/components/ai-config-cells';
import { BrandIcon } from '../../components/previews/brand-icon';
import { BRAND_ICON_KEYS, BRAND_ICONS, type BrandIconKey, type BrandPreview } from '../types/branding';
import { MenuBarShape } from './previews/menu-bar-shape';

/** The five saved values. The grid's lines are its 1px gaps, so they stay right in both column counts. */
export function BrandValues({ brand, loading }: { brand: BrandPreview; loading: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-ods-border bg-ods-border content-lg:grid-cols-5">
      <Cell
        value={brand.productName}
        label="Product Name"
        loading={loading}
        className="col-span-2 content-lg:col-span-1"
      />
      <Cell
        value={brand.color.toUpperCase()}
        label="Brand Color"
        loading={loading}
        icon={<ColorSwatch color={brand.color} />}
      />
      {BRAND_ICON_KEYS.map(key => (
        // The API keeps no file name, so a cell says whose icon it is.
        <Cell
          key={key}
          value={brand.icons[key] ? 'Custom' : 'OpenFrame'}
          label={BRAND_ICONS[key].label}
          loading={loading}
          icon={<IconValue iconKey={key} url={brand.icons[key]} />}
        />
      ))}
    </div>
  );
}

/** The menu bar icon is often a black shape, invisible on this dark card: drawn as a dark menu bar draws it. */
function IconValue({ iconKey, url }: { iconKey: BrandIconKey; url: string | undefined }) {
  return iconKey === 'menuBarIconMacos' ? (
    <MenuBarShape url={url} theme="dark" className="size-6" />
  ) : (
    <BrandIcon url={url} className="size-6" />
  );
}

interface CellProps {
  value: string;
  label: string;
  loading: boolean;
  icon?: ReactNode;
  className?: string;
}

function Cell({ value, label, loading, icon, className }: CellProps) {
  return (
    <div className={cn(AI_CONFIG_CELL_CLASS, 'min-w-0 bg-ods-card', className)}>
      <InfoCell
        value={value}
        label={label}
        loading={loading}
        skeletonWidth={AI_CONFIG_VALUE_SKELETON_WIDTH}
        icon={icon}
        iconSkeleton={icon ? { size: 'md' } : undefined}
      />
    </div>
  );
}
