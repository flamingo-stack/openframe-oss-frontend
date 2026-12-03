'use client';

import type { OpenFrameChatAttachments } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { isMobileShell } from '@/lib/platform';
import { useFileDownload } from '@/lib/use-file-download';
import { useOpenInNewTab } from '@/lib/use-open-in-new-tab';
import { fetchMingoAttachmentDownloadUrl, fetchMingoAttachmentPreviewUrl } from './mingo-attachment-uploader';

/** The sent files the browser shows itself: the server's inline link serves these (and images) to be read, not saved. */
const READ_IN_BROWSER: ReadonlySet<string> = new Set(['application/pdf', 'text/plain', 'text/csv']);

/**
 * How a chat's sent files open, in Mingo and in a ticket's Client Chat (the same ai-agent files): a PDF or text file is
 * read in a new tab through its inline link, any other file is downloaded, and an image's picture is its inline link.
 *
 * The phone app keeps downloading every file (its share sheet): a window opened after the link's round trip is not
 * reliable in its WebView.
 */
export function useSentChatFiles(): Pick<OpenFrameChatAttachments, 'onOpenAttachment' | 'resolveAttachmentPreview'> {
  const downloadFile = useFileDownload();
  const openInNewTab = useOpenInNewTab();

  return {
    onOpenAttachment: attachment => {
      if (READ_IN_BROWSER.has(attachment.mediaType) && !isMobileShell()) {
        void openInNewTab(() => fetchMingoAttachmentPreviewUrl(attachment.id));
        return;
      }
      void downloadFile(attachment.name, () => fetchMingoAttachmentDownloadUrl(attachment.id));
    },
    resolveAttachmentPreview: attachment => fetchMingoAttachmentPreviewUrl(attachment.id),
  };
}
