/**
 * `useSentChatFiles`: a sent PDF or text file is read in a new tab through its inline link, any other file downloads,
 * and the phone app downloads them all; an image's picture is its inline link.
 */

import type { OpenFrameChatAttachments } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSentChatFiles } from './use-sent-chat-files';

const fake = vi.hoisted(() => ({
  mobile: false,
  download: vi.fn(),
  openInNewTab: vi.fn(),
  downloadUrl: vi.fn(),
  previewUrl: vi.fn(),
}));

vi.mock('@/lib/platform', () => ({ isMobileShell: () => fake.mobile }));
vi.mock('@/lib/use-file-download', () => ({ useFileDownload: () => fake.download }));
vi.mock('@/lib/use-open-in-new-tab', () => ({ useOpenInNewTab: () => fake.openInNewTab }));
vi.mock('./mingo-attachment-uploader', () => ({
  fetchMingoAttachmentDownloadUrl: fake.downloadUrl,
  fetchMingoAttachmentPreviewUrl: fake.previewUrl,
}));

type SentFiles = Pick<OpenFrameChatAttachments, 'onOpenAttachment' | 'resolveAttachmentPreview'>;

let container: HTMLDivElement;
let root: Root;
const last: { value: SentFiles | null } = { value: null };

function Probe() {
  const files = useSentChatFiles();
  useEffect(() => {
    last.value = files;
  });
  return null;
}

const file = (name: string, mediaType: string) => ({ id: `att-${name}`, name, mediaType });

function open(attachment: ReturnType<typeof file>) {
  last.value?.onOpenAttachment?.(attachment);
}

/** The URL the last helper call was handed, resolved. */
async function resolvedBy(helper: typeof fake.download | typeof fake.openInNewTab): Promise<unknown> {
  const call = helper.mock.calls.at(-1) ?? [];
  const resolve = call.at(-1) as () => Promise<string>;
  return resolve();
}

beforeEach(() => {
  vi.clearAllMocks();
  fake.mobile = false;
  fake.downloadUrl.mockResolvedValue('https://storage/attachment');
  fake.previewUrl.mockResolvedValue('https://storage/inline');
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(<Probe />));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('useSentChatFiles', () => {
  it.each([
    ['report.pdf', 'application/pdf'],
    ['disk.log', 'text/plain'],
    ['hosts.csv', 'text/csv'],
  ])('reads %s in a new tab through its inline link', async (name, mediaType) => {
    open(file(name, mediaType));

    expect(fake.openInNewTab).toHaveBeenCalledTimes(1);
    expect(fake.download).not.toHaveBeenCalled();
    await expect(resolvedBy(fake.openInNewTab)).resolves.toBe('https://storage/inline');
    expect(fake.previewUrl).toHaveBeenCalledWith(`att-${name}`);
  });

  it.each([
    ['notes.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    ['sheet.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
    ['config.json', 'application/json'],
    // An image comes here only from the lightbox's Download, or when its picture could not be had.
    ['screen.png', 'image/png'],
  ])("downloads %s from its signed URL, under the file's name", async (name, mediaType) => {
    open(file(name, mediaType));

    expect(fake.openInNewTab).not.toHaveBeenCalled();
    expect(fake.download).toHaveBeenCalledWith(name, expect.any(Function));
    await expect(resolvedBy(fake.download)).resolves.toBe('https://storage/attachment');
    expect(fake.downloadUrl).toHaveBeenCalledWith(`att-${name}`);
  });

  it('downloads a PDF or text file too in the phone app', () => {
    fake.mobile = true;
    open(file('report.pdf', 'application/pdf'));
    open(file('disk.log', 'text/plain'));

    expect(fake.openInNewTab).not.toHaveBeenCalled();
    expect(fake.download).toHaveBeenCalledTimes(2);
  });

  it("draws a sent image's picture from its inline link", async () => {
    await expect(last.value?.resolveAttachmentPreview?.(file('screen.png', 'image/png'))).resolves.toBe(
      'https://storage/inline',
    );
    expect(fake.previewUrl).toHaveBeenCalledWith('att-screen.png');
  });
});
