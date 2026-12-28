'use client';

import { UnifiedSkeleton, useAgentIdentityIcon } from '@flamingo-stack/openframe-frontend-core/components';
import { Button, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useCallback, useState } from 'react';
import { useNativeBackDismissible } from '@/lib/native-back';
import { PreviewThumbnail } from '../../../components/previews/preview-thumbnail';
import { AiSettingsPreviewModal, type PreviewPane } from './ai-settings-preview-modal';
import { FaeChatPreview } from './fae-chat-preview';
import { FaeWelcomePreview } from './fae-welcome-preview';
import { PREVIEW_FRAME_CLASS } from './scaled-preview-frame';

interface AiSettingsPreviewsProps {
  /** Unread while loading (with `accentColor`). */
  assistantName?: string;
  avatarUrl?: string;
  accentColor?: string;
}

const THUMBNAILS_CLASS =
  'hidden grid-cols-2 items-start gap-[var(--spacing-system-l)] rounded-md bg-ods-bg content-md:grid';

/** The phone's single button onto the preview modal: drawn the same (disabled, fixed copy) while loading. */
function MobilePreviewButton({ onClick }: { onClick?: () => void }) {
  return (
    <Button
      type="button"
      variant="outline"
      fullWidth
      className="content-md:hidden"
      onClick={onClick}
      disabled={!onClick}
    >
      Preview Assistant
    </Button>
  );
}

/**
 * Welcome + chat previews of the Fae window, shown in Fae's default dark
 * theme (`PREVIEW_THEME_CLASS`): the theme is not a setting, each client picks
 * it in the Fae app.
 *
 * Both inline forms are thumbnails — the source is the 1024×800 window, and the
 * scale that fits it into a card takes a 12px caption down to 5px. No scale
 * factor fixes that, so the thumbnails are an affordance, not the deliverable:
 * tapping either opens the same 1:1 modal. Below `md` even the thumbnail is pointless —
 * it renders at 41% of the card's width — so it gives way to a single button
 * onto that modal.
 *
 * The split is CSS, not `useIsMobileShell()`: it has to follow the viewport
 * (a narrow desktop window is the same problem) and `md` is 800px in the core
 * preset, exactly where the ODS type tokens step up.
 */
export function AiSettingsPreviews({ assistantName, avatarUrl, accentColor }: AiSettingsPreviewsProps) {
  // Open state and pane are separate: collapsing them into one nullable value
  // resets the pane to 'welcome' mid-close, which is visible during ModalV2's
  // 200ms exit animation.
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [previewPane, setPreviewPane] = useState<PreviewPane>('welcome');

  const openPreview = (pane: PreviewPane) => {
    setPreviewPane(pane);
    setIsPreviewOpen(true);
  };

  // Stable identity: the hook re-registers on every change of the handler.
  const closePreview = useCallback(() => setIsPreviewOpen(false), []);

  // Android hardware/gesture back must close the sheet. Without this it falls
  // through to `history.back()` and leaves the settings page entirely, throwing
  // away unsaved edits in the forms that host these previews. The iOS edge-swipe
  // raises no Capacitor back event (it drives WebKit history directly), so it
  // stays uncovered — which is why the header carries a close button regardless.
  useNativeBackDismissible(isPreviewOpen, closePreview);

  // With no custom image uploaded, Fae's own picture: the one her server identity
  // holds (the lib packages none), so both previews show what the chat shows.
  const faeAvatar = useAgentIdentityIcon('fae')?.url ?? undefined;
  const resolvedAvatarUrl = avatarUrl || faeAvatar;

  // While the name and accent are on their way: the phone's button is fixed copy (drawn, disabled), each thumbnail
  // the frame `ScaledPreviewFrame` draws (the Fae window's aspect).
  if (useLoadingScope() || assistantName == null || accentColor == null) {
    return (
      <>
        <MobilePreviewButton />
        <div className={THUMBNAILS_CLASS}>
          <UnifiedSkeleton className={PREVIEW_FRAME_CLASS} />
          <UnifiedSkeleton className={PREVIEW_FRAME_CLASS} />
        </div>
      </>
    );
  }

  return (
    <>
      {/* Just the affordance: every consumer already renders the assistant's
          name, avatar, model and accent directly above this, so a summary
          card here only repeats them. */}
      <MobilePreviewButton onClick={() => openPreview('welcome')} />

      <div className={THUMBNAILS_CLASS}>
        <PreviewThumbnail label="Open the welcome screen preview at full size" onOpen={() => openPreview('welcome')}>
          <FaeWelcomePreview assistantName={assistantName} avatarUrl={resolvedAvatarUrl} accentColor={accentColor} />
        </PreviewThumbnail>
        <PreviewThumbnail label="Open the chat preview at full size" onOpen={() => openPreview('chat')}>
          <FaeChatPreview assistantName={assistantName} avatarUrl={resolvedAvatarUrl} accentColor={accentColor} />
        </PreviewThumbnail>
      </div>

      <AiSettingsPreviewModal
        isOpen={isPreviewOpen}
        onClose={closePreview}
        activePane={previewPane}
        onPaneChange={setPreviewPane}
        assistantName={assistantName}
        avatarUrl={resolvedAvatarUrl}
        accentColor={accentColor}
      />
    </>
  );
}
