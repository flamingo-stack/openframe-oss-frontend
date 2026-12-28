import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mesh = vi.hoisted(() => ({
  connect: (): Promise<void> => new Promise(() => {}),
  uploadFile: (_file: File): Promise<string> => Promise.resolve('upload-1'),
  running: undefined as { fileName: string } | undefined,
  managers: 0,
  closedClients: 0,
  options: {} as FileManagerOptions,
  toast: vi.fn(),
}));

vi.mock('@flamingo-stack/openframe-frontend-core/hooks', () => ({
  useToast: () => ({ toast: mesh.toast }),
}));

vi.mock('@/lib/meshcentral/meshcentral-control', () => ({
  MeshControlClient: class {
    close() {
      mesh.closedClients++;
    }
  },
}));

vi.mock('@/lib/meshcentral/file-manager', () => ({
  MeshCentralFileManager: class {
    constructor(options: FileManagerOptions) {
      mesh.managers++;
      mesh.options = options;
    }
    connect() {
      return mesh.connect();
    }
    isConnected() {
      return true;
    }
    uploadFile(file: File) {
      return mesh.uploadFile(file);
    }
    getUploader() {
      return { getActiveUpload: () => mesh.running };
    }
    disconnect() {}
  },
}));

import type { FileManagerOptions, FileTransferProgress } from '@/lib/meshcentral/file-manager-types';
import { UploadInProgressError } from '@/lib/meshcentral/file-uploader';
import { useMeshFileManager } from './use-mesh-file-manager';

let latest: ReturnType<typeof useMeshFileManager>;
let container: HTMLDivElement;
let root: Root;

function Probe() {
  const result = useMeshFileManager({ meshcentralAgentId: 'node' });
  useEffect(() => {
    latest = result;
  });
  return null;
}

beforeEach(() => {
  vi.useFakeTimers();
  mesh.connect = () => new Promise(() => {});
  mesh.uploadFile = () => Promise.resolve('upload-1');
  mesh.running = undefined;
  mesh.toast.mockClear();
  mesh.managers = 0;
  mesh.closedClients = 0;
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

describe('useMeshFileManager', () => {
  it('fails and closes the control client when the connection does not open in time', async () => {
    act(() => root.render(<Probe />));
    expect(latest.connectionState).toBe('connecting');

    await act(() => vi.advanceTimersByTimeAsync(15000));

    expect(latest.connectionState).toBe('failed');
    expect(mesh.closedClients).toBe(1);
  });

  it('connects again with a new file manager on retry', async () => {
    mesh.connect = () => Promise.reject(new Error('Failed to establish control connection'));
    act(() => root.render(<Probe />));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(latest.connectionState).toBe('failed');

    mesh.connect = () => Promise.resolve();
    await act(async () => latest.retryConnection());

    expect(mesh.managers).toBe(2);
    expect(latest.connectionState).toBe('connecting');
  });
});

describe('useMeshFileManager uploads', () => {
  const sending = (progress: number, phase?: FileTransferProgress['phase']): FileTransferProgress => ({
    file: 'report.pdf',
    progress,
    bytesTransferred: progress,
    totalBytes: 100,
    type: 'upload',
    ...(phase ? { phase } : {}),
  });

  it('keeps the card through the last ack and confirms the end with one success toast', () => {
    act(() => root.render(<Probe />));

    act(() => mesh.options.onTransferProgress?.(sending(0, 'preparing')));
    expect(latest.uploadProgress).toMatchObject({ phase: 'preparing' });
    act(() => mesh.options.onTransferProgress?.(sending(100)));
    expect(latest.uploadProgress).toMatchObject({ progress: 100 });
    expect(mesh.toast).not.toHaveBeenCalled();

    act(() => mesh.options.onTransferProgress?.(sending(100, 'done')));

    expect(latest.uploadProgress).toBeNull();
    expect(mesh.toast).toHaveBeenCalledTimes(1);
    expect(mesh.toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Upload Complete', description: 'report.pdf', variant: 'success' }),
    );
  });

  it('clears the card and names the file and the reason when the upload fails', () => {
    act(() => root.render(<Probe />));
    act(() => mesh.options.onTransferProgress?.(sending(40)));

    act(() =>
      mesh.options.onTransferError?.({ file: 'report.pdf', type: 'upload', error: new Error('Access denied') }),
    );

    expect(latest.uploadProgress).toBeNull();
    expect(mesh.toast).toHaveBeenCalledTimes(1);
    expect(mesh.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Upload Failed',
        description: 'report.pdf: Access denied',
        variant: 'destructive',
      }),
    );
  });

  it('drops the card when the file manager it came from is replaced (retry)', async () => {
    act(() => root.render(<Probe />));
    act(() => mesh.options.onTransferProgress?.(sending(0, 'preparing')));
    expect(latest.uploadProgress).not.toBeNull();

    await act(async () => latest.retryConnection());

    expect(latest.uploadProgress).toBeNull();
    expect(mesh.managers).toBe(2);
    expect(mesh.toast).not.toHaveBeenCalled();
  });

  it('clears the card with one toast when the file cannot be read', async () => {
    mesh.uploadFile = () => Promise.reject(new Error('The file could not be read'));
    act(() => root.render(<Probe />));
    act(() => mesh.options.onTransferProgress?.(sending(0, 'preparing')));

    await act(() => latest.uploadFile(new File(['x'], 'report.pdf')));

    expect(latest.uploadProgress).toBeNull();
    expect(mesh.toast).toHaveBeenCalledTimes(1);
    expect(mesh.toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Upload Failed', description: 'The file could not be read' }),
    );
  });
});

describe('useMeshFileManager one upload at a time (CU-17tkuw6e7u0)', () => {
  const IN_PROGRESS = {
    title: 'Upload In Progress',
    description: 'Cancel a.bin or wait until it finishes',
    variant: 'default',
  };
  const sendingA: FileTransferProgress = {
    file: 'a.bin',
    progress: 40,
    bytesTransferred: 40,
    totalBytes: 100,
    type: 'upload',
  };

  it('answers a refused upload with one toast and keeps the running card', async () => {
    mesh.uploadFile = () => Promise.reject(new UploadInProgressError('a.bin'));
    act(() => root.render(<Probe />));
    act(() => mesh.options.onTransferProgress?.(sendingA));

    await act(() => latest.uploadFile(new File(['x'], 'b.bin')));

    expect(latest.uploadProgress).toMatchObject({ file: 'a.bin', progress: 40 });
    expect(mesh.toast).toHaveBeenCalledTimes(1);
    expect(mesh.toast).toHaveBeenCalledWith(IN_PROGRESS);
  });

  it('lets an upload start when none is going, with no toast', () => {
    act(() => root.render(<Probe />));

    expect(latest.canStartUpload()).toBe(true);
    expect(mesh.toast).not.toHaveBeenCalled();
  });

  it('refuses to start while one is going, with one toast naming it', () => {
    mesh.running = { fileName: 'a.bin' };
    act(() => root.render(<Probe />));

    expect(latest.canStartUpload()).toBe(false);
    expect(mesh.toast).toHaveBeenCalledTimes(1);
    expect(mesh.toast).toHaveBeenCalledWith(IN_PROGRESS);
  });
});
