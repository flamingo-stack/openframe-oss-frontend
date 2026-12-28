/**
 * A ticket's attachments without Manage on Tickets (RBAC, CU-17tkuw6b73x): the files stay downloadable, Add Files is
 * drawn disabled inside the reason's tooltip box, and a file offers no delete (the lib's row takes no `disabled`). With
 * Manage, both are as they were.
 */
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import { TicketAttachmentsSection } from './ticket-attachments-section';

const download = vi.hoisted(() => vi.fn());
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/app/hooks/use-feature-flag', () => ({ useFeatureFlag: () => false }));
vi.mock('../attachments/use-ticket-attachment-sources', () => ({ useTicketAttachmentSources: () => ({}) }));
vi.mock('../hooks/use-ticket-attachments', () => ({ useDownloadTicketAttachment: () => ({ download }) }));
vi.mock('../hooks/use-ticket-detail-mutations', () => ({
  useAddTicketAttachments: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteTicketAttachment: () => ({ mutate: vi.fn(), isPending: false }),
}));

afterEach(() => {
  unmountAll();
  download.mockReset();
});

const ATTACHMENTS = [{ id: 'f-1', fileName: 'invoice.pdf', fileSize: 2048 }] as never;

function show(met: boolean) {
  const { container } = mount(
    <TicketAttachmentsSection
      ticketId="t-1"
      attachments={ATTACHMENTS}
      requires={{ met, reason: 'Needs Manage on Tickets' }}
    />,
  );
  return {
    addFiles: [...container.querySelectorAll('button')].find(button => button.textContent === 'Add Files'),
    remove: container.querySelector('button[aria-label="Delete invoice.pdf"]'),
    download: container.querySelector<HTMLButtonElement>('button[aria-label="Download invoice.pdf"]'),
  };
}

describe('TicketAttachmentsSection', () => {
  it('keeps downloads, disables Add Files with the reason and offers no delete without Manage', () => {
    const { addFiles, remove, download: downloadButton } = show(false);
    expect(addFiles?.disabled).toBe(true);
    expect(addFiles?.closest('span[tabindex="0"]')).not.toBeNull();
    expect(remove).toBeNull();
    act(() => downloadButton?.click());
    expect(download).toHaveBeenCalledWith('f-1', 'invoice.pdf');
  });

  it('offers Add Files and delete with Manage', () => {
    const { addFiles, remove } = show(true);
    expect(addFiles?.disabled).toBe(false);
    expect(remove).not.toBeNull();
  });
});
