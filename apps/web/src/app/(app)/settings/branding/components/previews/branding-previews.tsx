'use client';

import { UnifiedSkeleton, useAgentIdentityIcon } from '@flamingo-stack/openframe-frontend-core/components';
import { Button, type TabItem, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useState } from 'react';
import { getFullImageUrl } from '@/lib/image-url';
import { useNativeBackDismissible } from '@/lib/native-back';
import { FaeChatPreview } from '../../../ai-settings/components/previews/fae-chat-preview';
import type { ClientView } from '../../../ai-settings/types/ai-settings';
import { PreviewModal } from '../../../components/previews/preview-modal';
import { PreviewThumbnail } from '../../../components/previews/preview-thumbnail';
import { type BrandPreview, FAE_ASSISTANT_NAME } from '../../types/branding';
import { MacosPreview } from './macos-preview';
import { WindowsDesktop } from './windows-desktop';
import { WindowsNotificationPreview } from './windows-notification-preview';

type BrandPane = 'windows' | 'macos' | 'notification' | 'fae';

const PANES: (TabItem & { id: BrandPane })[] = [
  { id: 'windows', label: 'Windows' },
  { id: 'macos', label: 'macOS' },
  { id: 'notification', label: 'Notification' },
  { id: 'fae', label: 'Fae Window' },
];

interface BrandingPreviewsProps {
  /** Unread while loading (with `view`). */
  brand?: BrandPreview;
  /** The tenant's AI settings: the assistant's name and picture, which are not part of the brand. */
  view?: ClientView | null;
}

const GRID_CLASS = 'hidden grid-cols-2 gap-[var(--spacing-system-l)] content-md:grid';
const FRAME_CLASS = 'h-64 w-full overflow-hidden rounded-md border border-ods-border';

/**
 * Where the brand shows up on a device, following the unsaved edits. Each card opens the same scene at full size; a
 * phone has one button onto it instead, as on AI Settings (`AiSettingsPreviews`).
 */
export function BrandingPreviews({ brand, view }: BrandingPreviewsProps) {
  // Open state and pane are separate, so the pane does not change under the modal's exit animation.
  const [isOpen, setIsOpen] = useState(false);
  const [pane, setPane] = useState<BrandPane>('windows');
  const close = () => setIsOpen(false);
  // Android's back closes the sheet instead of leaving the page with unsaved edits.
  useNativeBackDismissible(isOpen, close);

  const faeAvatar = useAgentIdentityIcon('fae')?.url ?? undefined;
  const loading = useLoadingScope() || !brand;
  const assistant = {
    name: view?.assistantName || FAE_ASSISTANT_NAME,
    avatarUrl: getFullImageUrl(view?.assistantAvatar?.imageUrl, view?.assistantAvatar?.hash) || faeAvatar,
  };
  const open = (id: BrandPane) => {
    setPane(id);
    setIsOpen(true);
  };

  return (
    <section aria-label="Desktop app preview" className="flex flex-col gap-[var(--spacing-system-sf)]">
      <h2 className="text-ods-text-primary text-h3">Desktop App Preview</h2>
      <Button
        type="button"
        variant="outline"
        fullWidth
        className="content-md:hidden"
        onClick={() => setIsOpen(true)}
        disabled={loading}
      >
        Preview Branding
      </Button>

      <div className={GRID_CLASS}>
        {PANES.map(({ id, label }) => (
          <div key={id} className="flex min-w-0 flex-col gap-[var(--spacing-system-xxs)]">
            <p className="text-ods-text-secondary text-h6">{label}</p>
            {loading ? (
              <UnifiedSkeleton className={FRAME_CLASS} />
            ) : (
              <PreviewThumbnail
                label={`Open the ${label} preview at full size`}
                onOpen={() => open(id)}
                className={FRAME_CLASS}
              >
                <BrandScene pane={id} brand={brand} assistant={assistant} variant="thumbnail" />
              </PreviewThumbnail>
            )}
          </div>
        ))}
      </div>

      {!loading && (
        <PreviewModal
          isOpen={isOpen}
          onClose={close}
          title="Branding Preview"
          tabs={PANES}
          activePane={pane}
          onPaneChange={setPane}
        >
          <BrandScene pane={pane} brand={brand} assistant={assistant} variant="full" />
        </PreviewModal>
      )}
    </section>
  );
}

interface BrandSceneProps {
  pane: BrandPane;
  brand: BrandPreview;
  assistant: { name: string; avatarUrl: string | undefined };
  variant: 'thumbnail' | 'full';
}

/** The OS scenes are drawn at real size in both forms, the card only shows less of them; the Fae window is scaled. */
function BrandScene({ pane, brand, assistant, variant }: BrandSceneProps) {
  if (pane === 'windows') return <WindowsDesktop brand={brand} trayTooltip />;
  if (pane === 'macos') return <MacosPreview brand={brand} />;
  if (pane === 'notification') return <WindowsNotificationPreview brand={brand} assistantName={assistant.name} />;
  return (
    <FaeChatPreview
      variant={variant}
      assistantName={assistant.name}
      avatarUrl={assistant.avatarUrl}
      accentColor={brand.color}
      brand={{ productName: brand.productName, iconUrl: brand.icons.appIcon }}
    />
  );
}
