'use client';

import {
  isOpenFrameSendRefusal,
  type OpenFrameAttachmentErrorCode,
  OPENFRAME_MINGO_ATTACHMENT_PROFILE,
  openFrameSendRefusalsOf,
  openFrameThreadAttachmentIds,
} from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import {
  type OpenFrameChatAttachments,
  openFrameSentAttachmentOf,
  type UnifiedChatState,
  useOpenFrameAttachmentUploads,
} from '@flamingo-stack/openframe-frontend-core/components/chat';
import { createMingoAttachmentUploader } from '@/app/(app)/mingo/attachments/mingo-attachment-uploader';
import { useSentChatFiles } from '@/app/(app)/mingo/attachments/use-sent-chat-files';
import { mingoSendFailureText } from '@/app/(app)/mingo/utils/send-failure-text';
import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';

/**
 * Why the server refused a send (the chat's context, its file count, a file it could not read this time), said under
 * the tray: the refused message left no row in the thread to say it (`sendRefused`). None when the refusal marks a file
 * of the send refused: its tile says it.
 */
function refusalNoticeOf(
  error: unknown,
  refused: ReadonlyMap<string, OpenFrameAttachmentErrorCode>,
): string | undefined {
  return isOpenFrameSendRefusal(error) && refused.size === 0 ? mingoSendFailureText(error) : undefined;
}

/**
 * The composer's files for Mingo (`EmbeddableChat`'s `openframeAttachments`), behind `mingo-chat-attachments`: the
 * uploader for the open dialog, the tray's state, the files a send carries and how a sent file opens. Undefined while
 * the flag is off or not answered yet, so the composer draws no attach control. The tray lives with the dock, so it
 * survives navigation like the draft does, and empties when the conversation changes, as the draft does.
 */
export function useMingoAttachments(
  state: Pick<UnifiedChatState, 'activeDialogId' | 'activeDialog' | 'messages'>,
): OpenFrameChatAttachments | undefined {
  const gate = useFeatureFlagGate('mingo-chat-attachments');
  const uploads = useOpenFrameAttachmentUploads({
    profile: OPENFRAME_MINGO_ATTACHMENT_PROFILE,
    uploader: createMingoAttachmentUploader(state.activeDialogId ?? null),
    chatAttachmentIds: openFrameThreadAttachmentIds(state.messages),
    // The server's count for the whole chat: the thread holds only the pages loaded so far.
    dialogAttachmentCount: state.activeDialog?.attachmentCount ?? null,
  });
  const sentFiles = useSentChatFiles();

  if (gate !== 'on') return undefined;
  return {
    profile: OPENFRAME_MINGO_ATTACHMENT_PROFILE,
    items: uploads.items,
    chatFileCount: uploads.chatFileCount,
    notice: uploads.notice,
    onAddFiles: uploads.addFiles,
    onRemove: uploads.remove,
    // The ready files go with the message (their server ids) and leave the tray.
    onMessageSend: () => uploads.takeForSend().map(openFrameSentAttachmentOf),
    // A send that fails gives its files back to the tray for the next send, the ones the server refused shown refused.
    onMessageSendFailed: (files, error) => {
      const refused = openFrameSendRefusalsOf(error, files);
      uploads.restore(files, refused, refusalNoticeOf(error, refused));
    },
    // Another conversation: files staged for this one never go out in it.
    onComposerReset: uploads.clear,
    onOpenAttachment: sentFiles.onOpenAttachment,
    resolveAttachmentPreview: sentFiles.resolveAttachmentPreview,
  };
}
