'use client';

import {
  OPENFRAME_MINGO_ATTACHMENT_PROFILE,
  openFrameThreadAttachmentIds,
} from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import {
  type OpenFrameChatAttachments,
  openFrameSentAttachmentOf,
  type UnifiedChatState,
  useOpenFrameAttachmentUploads,
} from '@flamingo-stack/openframe-frontend-core/components/chat';
import {
  createMingoAttachmentUploader,
  fetchMingoAttachmentDownloadUrl,
  mingoSendRefusalsOf,
} from '@/app/(app)/mingo/attachments/mingo-attachment-uploader';
import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import { useFileDownload } from '@/lib/use-file-download';

/**
 * The composer's files for Mingo (`EmbeddableChat`'s `openframeAttachments`), behind `mingo-chat-attachments`: the
 * uploader for the open dialog, the tray's state, the files a send carries and a sent file's download. Undefined while
 * the flag is off or not answered yet, so the composer draws no attach control. The tray lives with the dock, so it
 * survives navigation like the draft does, and empties when the conversation changes, as the draft does.
 */
export function useMingoAttachments(
  state: Pick<UnifiedChatState, 'activeDialogId' | 'messages'>,
): OpenFrameChatAttachments | undefined {
  const gate = useFeatureFlagGate('mingo-chat-attachments');
  const uploads = useOpenFrameAttachmentUploads({
    profile: OPENFRAME_MINGO_ATTACHMENT_PROFILE,
    uploader: createMingoAttachmentUploader(state.activeDialogId ?? null),
    chatAttachmentIds: openFrameThreadAttachmentIds(state.messages),
  });
  const downloadFile = useFileDownload();

  if (gate !== 'on') return undefined;
  return {
    profile: OPENFRAME_MINGO_ATTACHMENT_PROFILE,
    items: uploads.items,
    chatFileCount: uploads.chatFileCount,
    onAddFiles: uploads.addFiles,
    onRemove: uploads.remove,
    // The ready files go with the message (their server ids) and leave the tray.
    onMessageSend: () => uploads.takeForSend().map(openFrameSentAttachmentOf),
    // A send that fails gives its files back to the tray for the next send, the ones the server refused shown refused.
    onMessageSendFailed: (files, error) => uploads.restore(files, mingoSendRefusalsOf(error)),
    // Another conversation: files staged for this one never go out in it.
    onComposerReset: uploads.clear,
    onOpenAttachment: attachment => {
      void downloadFile(attachment.name, () => fetchMingoAttachmentDownloadUrl(attachment.id));
    },
  };
}
