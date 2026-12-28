'use client';

import type { TabItem } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { PreviewModal } from '../../../components/previews/preview-modal';
import { FaeChatPreview } from './fae-chat-preview';
import { FaeWelcomePreview } from './fae-welcome-preview';

export type PreviewPane = 'welcome' | 'chat';

const PREVIEW_TABS: (TabItem & { id: PreviewPane })[] = [
  { id: 'welcome', label: 'Welcome' },
  { id: 'chat', label: 'Chat' },
];

interface AiSettingsPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  activePane: PreviewPane;
  onPaneChange: (pane: PreviewPane) => void;
  assistantName: string;
  avatarUrl?: string;
  accentColor: string;
}

/** The assistant's two previews at full size (`PreviewModal`). */
export function AiSettingsPreviewModal({
  isOpen,
  onClose,
  activePane,
  onPaneChange,
  assistantName,
  avatarUrl,
  accentColor,
}: AiSettingsPreviewModalProps) {
  return (
    <PreviewModal
      isOpen={isOpen}
      onClose={onClose}
      title="Assistant Preview"
      tabs={PREVIEW_TABS}
      activePane={activePane}
      onPaneChange={onPaneChange}
    >
      {activePane === 'welcome' ? (
        <FaeWelcomePreview
          variant="full"
          assistantName={assistantName}
          avatarUrl={avatarUrl}
          accentColor={accentColor}
          // "Start Chat" leads where it does in the chat: into the conversation.
          onComplete={() => onPaneChange('chat')}
        />
      ) : (
        <FaeChatPreview variant="full" assistantName={assistantName} avatarUrl={avatarUrl} accentColor={accentColor} />
      )}
    </PreviewModal>
  );
}
