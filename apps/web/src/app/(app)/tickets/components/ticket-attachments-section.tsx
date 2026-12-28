'use client';

import { Upload02Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type ActionRequirement,
  Button,
  TicketAttachmentsList,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { type ChangeEvent, useRef, useState } from 'react';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { ConfirmDialog } from '@/app/components/shared/confirm-dialog';
import { useFeatureFlag } from '@/app/hooks/use-feature-flag';
import { hasNativeFiles, pickNativeFiles } from '@/lib/native-files';
import { formatFileSize } from '../../devices/utils/file-manager-utils';
import { ticketAttachmentSourceLabel } from '../attachments/ticket-attachment-sources-query';
import { useTicketAttachmentSources } from '../attachments/use-ticket-attachment-sources';
import { useDownloadTicketAttachment } from '../hooks/use-ticket-attachments';
import { useAddTicketAttachments, useDeleteTicketAttachment } from '../hooks/use-ticket-detail-mutations';
import type { Dialog } from '../types/dialog.types';

interface TicketAttachmentsSectionProps {
  ticketId: string;
  attachments: NonNullable<Dialog['attachments']>;
  /**
   * Manage on Tickets (RBAC): unmet, the files stay downloadable, Add Files is drawn disabled with the reason, and a
   * file has no delete (the lib's attachment row takes no `disabled`).
   */
  requires: ActionRequirement;
}

export function TicketAttachmentsSection({ ticketId, attachments, requires }: TicketAttachmentsSectionProps) {
  // Files go to the ticket once it has been read, not to a ticket still loading.
  const loading = useLoadingScope();
  const locked = isUnmet(requires);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  const [pendingDelete, setPendingDelete] = useState<{ id: string; fileName: string } | null>(null);
  const { download } = useDownloadTicketAttachment();
  const addAttachments = useAddTicketAttachments(ticketId);
  const deleteAttachment = useDeleteTicketAttachment(ticketId);
  // "Added from chat" on files a chat sent, read apart from the ticket while the chat attachments flag is on: a backend
  // without the field refuses the whole document. Appearing late is fine, so the plain read does.
  const chatAttachmentsEnabled = useFeatureFlag('mingo-chat-attachments');
  const { data: sources } = useTicketAttachmentSources(ticketId, { enabled: chatAttachmentsEnabled });

  const uiAttachments = attachments.map(att => ({
    id: att.id,
    fileName: att.fileName,
    fileSize: att.fileSize ? formatFileSize(att.fileSize) : '',
    sourceLabel: ticketAttachmentSourceLabel(sources?.get(att.id)),
    onDownload: () => download(att.id, att.fileName),
    onDelete: locked ? undefined : () => setPendingDelete({ id: att.id, fileName: att.fileName }),
  }));

  const handleFilesSelected = (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const files = Array.from(input.files ?? []);
    if (files.length > 0) addAttachments.mutate(files);
    // Cleared so picking the SAME file again still fires `change`.
    input.value = '';
  };

  // On mobile the OS picker runs natively, so the upload can stream from a file
  // path instead of a WebView fetch that the bucket's CORS policy would have to
  // allow from capacitor://localhost.
  const addFiles = () => {
    // The web branch must stay on the click handler's synchronous stack: WebKit
    // gates `<input type="file">` activation on the user-gesture stack, which an
    // await does not survive, so awaiting first would deaden this button in
    // Safari and the desktop shell.
    if (!hasNativeFiles()) {
      fileInputRef.current?.click();
      return;
    }
    pickNativeFiles({ multiple: true })
      .then(picked => {
        if (picked?.length) addAttachments.mutate(picked);
      })
      .catch(err => {
        toast({
          title: 'Upload Error',
          description: err instanceof Error ? err.message : 'Could not open the file picker',
          variant: 'destructive',
        });
      });
  };

  const confirmDelete = () => {
    if (!pendingDelete) return;
    deleteAttachment.mutate(pendingDelete.id, { onSuccess: () => setPendingDelete(null) });
  };

  return (
    <section className="flex flex-col gap-[var(--spacing-system-xxs)]">
      <p className="text-ods-text-secondary text-h5">Attachments</p>
      {uiAttachments.length > 0 && <TicketAttachmentsList attachments={uiAttachments} />}
      <input ref={fileInputRef} type="file" multiple className="hidden" onChange={handleFilesSelected} />
      <RequirementTooltip requires={requires} className="w-fit">
        <Button
          variant="outline"
          size="small"
          className="w-fit"
          leftIcon={<Upload02Icon />}
          onClick={addFiles}
          disabled={loading || addAttachments.isPending || locked}
        >
          {addAttachments.isPending ? 'Uploading...' : 'Add Files'}
        </Button>
      </RequirementTooltip>

      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={open => {
          if (!open) setPendingDelete(null);
        }}
        title="Delete Attachment"
        description={`Are you sure you want to delete "${pendingDelete?.fileName ?? ''}"? This action cannot be undone.`}
        confirmLabel="Delete"
        pendingLabel="Deleting..."
        variant="destructive"
        isPending={deleteAttachment.isPending}
        onConfirm={confirmDelete}
      />
    </section>
  );
}
