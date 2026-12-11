/**
 * Upload while another upload is going (CU-17tkuw6e7u0): the agent writes one file at a time, so the picker stays shut
 * and the hook's toast is the only answer.
 */

import type { FileAction } from '@flamingo-stack/openframe-frontend-core/components/ui/file-manager';
import type { ReactNode } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fm = vi.hoisted(() => ({
  onFileAction: undefined as ((action: FileAction, fileId?: string) => Promise<void>) | undefined,
  canStartUpload: vi.fn(() => true),
}));

vi.mock('@flamingo-stack/openframe-frontend-core/components/ui', () => ({
  LoadError: () => null,
  PageLayout: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  useLoadingScope: () => false,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components/ui/file-manager', () => ({
  FileManager: ({ onFileAction }: { onFileAction: typeof fm.onFileAction }) => {
    fm.onFileAction = onFileAction;
    return null;
  },
}));
vi.mock('@flamingo-stack/openframe-frontend-core/utils', () => ({
  cn: (...classes: unknown[]) => classes.filter(Boolean).join(' '),
}));
vi.mock('@/app/components/shared', () => ({ NO_ITEMS: [] }));
vi.mock('@/app/hooks/use-safe-back', () => ({ useSafeBack: () => () => {} }));
vi.mock('../../../hooks/use-mesh-file-manager', () => ({
  useMeshFileManager: () => ({
    files: [],
    currentPath: '/docs',
    selectedFiles: [],
    connectionState: 'connected_end_to_end',
    loading: false,
    isSearching: false,
    isSearchActive: () => false,
    uploadProgress: null,
    downloadProgress: null,
    clipboard: null,
    canStartUpload: fm.canStartUpload,
    uploadFile: vi.fn(),
    handleFileAction: vi.fn(),
    navigateToPath: vi.fn(),
    navigateInto: vi.fn(),
    cancelSearch: vi.fn(),
    searchFiles: vi.fn(),
    selectFile: vi.fn(),
    selectAll: vi.fn(),
    copyToClipboard: vi.fn(),
    cutFiles: vi.fn(),
    pasteFiles: vi.fn(),
    clearClipboard: vi.fn(),
    retryConnection: vi.fn(),
  }),
}));
vi.mock('./delete-confirmation-modal', () => ({ DeleteConfirmationModal: () => null }));
vi.mock('./file-transfer-status', () => ({ FileTransferStatus: () => null }));
vi.mock('./new-folder-modal', () => ({ NewFolderModal: () => null }));
vi.mock('./rename-item-modal', () => ({ RenameItemModal: () => null }));

import { FileManagerContainer } from './file-manager-container';

let container: HTMLDivElement;
let root: Root;
let pickerOpened: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  fm.onFileAction = undefined;
  fm.canStartUpload.mockReset();
  pickerOpened = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  act(() => root.render(<FileManagerContainer deviceId="machine-1" meshcentralAgentId="node//agent-1" />));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  pickerOpened.mockRestore();
});

describe('FileManagerContainer Upload (CU-17tkuw6e7u0)', () => {
  it('opens the file picker when no upload is going', async () => {
    fm.canStartUpload.mockReturnValue(true);

    await act(() => fm.onFileAction?.('upload'));

    expect(fm.canStartUpload).toHaveBeenCalledTimes(1);
    expect(pickerOpened).toHaveBeenCalledTimes(1);
  });

  it('opens no picker while an upload is going: the hook answers once, with its toast', async () => {
    fm.canStartUpload.mockReturnValue(false);

    await act(() => fm.onFileAction?.('upload'));

    expect(fm.canStartUpload).toHaveBeenCalledTimes(1);
    expect(pickerOpened).not.toHaveBeenCalled();
  });
});
