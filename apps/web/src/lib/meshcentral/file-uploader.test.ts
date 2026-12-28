import { describe, expect, it, vi } from 'vitest';
import type { FileTransferFailure, FileTransferProgress, UploadRequest } from './file-manager-types';
import { FileUploader, UploadInProgressError } from './file-uploader';

const HASH = 'ab12cd';

function setup() {
  const sent: (string | ArrayBuffer)[] = [];
  const progress: FileTransferProgress[] = [];
  const failures: FileTransferFailure[] = [];
  const uploader = new FileUploader(
    data => {
      sent.push(data);
      return true;
    },
    p => progress.push(p),
    f => failures.push(f),
  );
  vi.spyOn(uploader, 'calculateFileHash').mockResolvedValue(HASH);
  const requests = () =>
    sent
      .filter((d): d is string => typeof d === 'string')
      .map(d => JSON.parse(d) as UploadRequest | { action: string });
  return { uploader, sent, progress, failures, requests };
}

function fileOf(size: number, name = 'report.pdf') {
  return new File([new Uint8Array(size)], name);
}

describe('FileUploader', () => {
  it('reports the upload as preparing before the file is hashed, then 0% once it goes out', async () => {
    const { uploader, progress, requests } = setup();
    let finishHash: (hash: string) => void = () => {};
    vi.mocked(uploader.calculateFileHash).mockReturnValue(new Promise(resolve => (finishHash = resolve)));

    const started = uploader.uploadFile(fileOf(10), '/docs');
    expect(progress).toEqual([expect.objectContaining({ file: 'report.pdf', progress: 0, phase: 'preparing' })]);
    expect(requests()).toEqual([]);

    finishHash(HASH);
    const id = await started;
    expect(requests()).toEqual([expect.objectContaining({ action: 'uploadhash', reqid: id })]);

    uploader.handleHashResponse(id, null);
    expect(requests()[1]).toEqual(expect.objectContaining({ action: 'upload', reqid: id, append: false }));
    expect(progress.at(-1)).toEqual(expect.objectContaining({ progress: 0 }));
    expect(progress.at(-1)).not.toHaveProperty('phase');
  });

  it('shows a file it does not hash at 0% at once', async () => {
    const { uploader, progress, requests } = setup();
    const big = fileOf(1);
    Object.defineProperty(big, 'size', { value: 101 * 1024 * 1024 });

    await uploader.uploadFile(big, '/docs');

    expect(uploader.calculateFileHash).not.toHaveBeenCalled();
    expect(progress).toEqual([expect.objectContaining({ progress: 0, totalBytes: big.size })]);
    expect(progress[0]).not.toHaveProperty('phase');
    expect(requests()).toEqual([expect.objectContaining({ action: 'upload' })]);
  });

  it('reports the end once: the last ack is 100%, the agent’s uploaddone is done', async () => {
    const { uploader, progress } = setup();
    const id = await uploader.uploadFile(fileOf(10), '/docs');
    uploader.handleHashResponse(id, null);
    uploader.handleUploadStart(id, 0);
    await vi.waitFor(() => expect(uploader.getUpload(id)?.pendingBytes).toBe(10));

    uploader.handleUploadAck(id);
    expect(progress.at(-1)).toEqual(expect.objectContaining({ progress: 100 }));
    expect(progress.at(-1)).not.toHaveProperty('phase');

    uploader.handleUploadDone(id);
    uploader.handleUploadDone(id);
    expect(progress.filter(p => p.phase === 'done')).toEqual([
      expect.objectContaining({ file: 'report.pdf', progress: 100 }),
    ]);
  });

  it('finishes without sending when the device already has the same file, whatever the hex case', async () => {
    const { uploader, progress, requests } = setup();
    const id = await uploader.uploadFile(fileOf(10), '/docs');

    uploader.handleHashResponse(id, HASH.toUpperCase());

    expect(progress.at(-1)).toEqual(expect.objectContaining({ phase: 'done', progress: 100 }));
    expect(requests().map(r => r.action)).toEqual(['uploadhash']);
  });

  it('uploads over a different file of the same name', async () => {
    const { uploader, requests } = setup();
    const id = await uploader.uploadFile(fileOf(10), '/docs');

    uploader.handleHashResponse(id, 'ffff');

    expect(requests().map(r => r.action)).toEqual(['uploadhash', 'upload']);
  });

  it('never reports NaN for an empty file', async () => {
    const { uploader, progress } = setup();
    const id = await uploader.uploadFile(fileOf(0, 'empty.txt'), '/docs');
    uploader.handleHashResponse(id, null);
    uploader.handleUploadDone(id);

    expect(progress.every(p => Number.isFinite(p.progress))).toBe(true);
    expect(progress[0]).toEqual(expect.objectContaining({ phase: 'preparing', progress: 0 }));
    expect(progress.at(-1)).toEqual(expect.objectContaining({ phase: 'done', progress: 100 }));
  });

  it('fails the running upload on an uploaderror without reqid (a write that failed after the open)', async () => {
    const { uploader, failures } = setup();
    const id = await uploader.uploadFile(fileOf(10), '/docs');
    uploader.handleHashResponse(id, null);
    uploader.handleUploadStart(id, 0);

    uploader.handleUploadError(undefined, 'The device could not write the file');

    expect(failures).toEqual([
      { file: 'report.pdf', type: 'upload', error: new Error('The device could not write the file') },
    ]);
  });

  it('reports the agent’s uploaderror once and ignores what comes after it', async () => {
    const { uploader, progress, failures } = setup();
    const id = await uploader.uploadFile(fileOf(10), '/docs');
    uploader.handleHashResponse(id, null);

    uploader.handleUploadError(id, 'Access denied');
    uploader.handleUploadError(id, 'Access denied');
    uploader.handleUploadDone(id);

    expect(failures).toEqual([{ file: 'report.pdf', type: 'upload', error: new Error('Access denied') }]);
    expect(progress.some(p => p.phase === 'done')).toBe(false);
    expect(uploader.hasActiveUpload()).toBe(false);
  });

  it('fails running uploads when the tunnel drops, and leaves finished ones alone', async () => {
    const { uploader, failures } = setup();
    const done = await uploader.uploadFile(fileOf(10, 'done.txt'), '/docs');
    uploader.handleHashResponse(done, HASH);
    const running = await uploader.uploadFile(fileOf(10, 'running.txt'), '/docs');
    uploader.handleHashResponse(running, null);

    uploader.failActiveUploads('The connection to the device was lost');

    expect(failures.map(f => f.file)).toEqual(['running.txt']);
    expect(uploader.getActiveUploadId()).toBeNull();
  });

  it('sends nothing for a file whose upload failed while it was hashed', async () => {
    const { uploader, requests, failures } = setup();
    let finishHash: (hash: string) => void = () => {};
    vi.mocked(uploader.calculateFileHash).mockReturnValue(new Promise(resolve => (finishHash = resolve)));

    const started = uploader.uploadFile(fileOf(10), '/docs');
    uploader.failActiveUploads('The connection to the device was lost');
    finishHash(HASH);
    await started;

    expect(failures).toHaveLength(1);
    expect(requests()).toEqual([]);
  });

  it('sends nothing and reports nothing for a file being hashed when the app disconnects', async () => {
    const { uploader, requests, failures, progress } = setup();
    let finishHash: (hash: string) => void = () => {};
    vi.mocked(uploader.calculateFileHash).mockReturnValue(new Promise(resolve => (finishHash = resolve)));

    const started = uploader.uploadFile(fileOf(10), '/docs');
    uploader.clearAll();
    finishHash(HASH);
    await started;

    expect(requests()).toEqual([]);
    expect(failures).toEqual([]);
    expect(progress.map(p => p.phase)).toEqual(['preparing']);
  });

  it('puts a late write error of a cancelled upload on nothing, and a later one on the file being written', async () => {
    const { uploader, failures } = setup();
    const cancelled = await uploader.uploadFile(fileOf(10, 'big.iso'), '/docs');
    uploader.handleHashResponse(cancelled, null);
    uploader.handleUploadStart(cancelled, 0);
    uploader.cancelUpload(cancelled);

    // The next file is hashed, then asked for: the agent has not opened it until its `uploadstart`.
    const next = uploader.uploadFile(fileOf(10, 'small.txt'), '/docs');
    uploader.handleUploadError(undefined, 'The device could not write the file');
    const nextId = await next;
    uploader.handleHashResponse(nextId, null);
    uploader.handleUploadError(undefined, 'The device could not write the file');
    expect(failures).toEqual([]);
    expect(uploader.getUpload(nextId)?.status).toBe('uploading');

    uploader.handleUploadStart(nextId, 0);
    uploader.handleUploadError(undefined, 'The device could not write the file');
    expect(failures.map(f => f.file)).toEqual(['small.txt']);
  });

  describe('one upload at a time (the agent writes one file per tunnel)', () => {
    it('refuses a second upload while the first is hashed, and sends nothing for it', async () => {
      const { uploader, requests } = setup();
      let finishHash: (hash: string) => void = () => {};
      vi.mocked(uploader.calculateFileHash).mockReturnValueOnce(new Promise(resolve => (finishHash = resolve)));
      const first = uploader.uploadFile(fileOf(10, 'a.bin'), '/docs');

      await expect(uploader.uploadFile(fileOf(10, 'b.bin'), '/docs')).rejects.toEqual(
        expect.objectContaining({ name: 'UploadInProgressError', runningFile: 'a.bin' }),
      );
      expect(uploader.getAllUploads().map(u => u.fileName)).toEqual(['a.bin']);

      finishHash(HASH);
      const id = await first;
      expect(requests()).toEqual([expect.objectContaining({ action: 'uploadhash', reqid: id, name: 'a.bin' })]);
    });

    it('refuses a second upload while the first is sent; the first ends whole with one done', async () => {
      const { uploader, requests, progress } = setup();
      const id = await uploader.uploadFile(fileOf(10, 'a.bin'), '/docs');
      uploader.handleHashResponse(id, null);
      uploader.handleUploadStart(id, 0);

      await expect(uploader.uploadFile(fileOf(10, 'b.bin'), '/docs')).rejects.toBeInstanceOf(UploadInProgressError);

      await vi.waitFor(() => expect(uploader.getUpload(id)?.pendingBytes).toBe(10));
      uploader.handleUploadAck(id);
      uploader.handleUploadDone(id);
      expect(requests().map(r => r.action)).toEqual(['uploadhash', 'upload', 'uploaddone']);
      expect(requests().every(r => !('name' in r) || r.name === 'a.bin')).toBe(true);
      expect(progress.filter(p => p.phase === 'done')).toEqual([expect.objectContaining({ file: 'a.bin' })]);
    });

    it.each([
      ['done', (u: FileUploader, id: string) => u.handleUploadDone(id)],
      ['failed', (u: FileUploader, id: string) => u.handleUploadError(id, 'Access denied')],
      ['cancelled', (u: FileUploader, id: string) => u.cancelUpload(id)],
      ['the tunnel closed', (u: FileUploader) => u.failActiveUploads('The connection to the device was lost')],
    ])('starts the next upload once the running one is %s', async (_end, end) => {
      const { uploader } = setup();
      const id = await uploader.uploadFile(fileOf(10, 'a.bin'), '/docs');
      uploader.handleHashResponse(id, null);
      uploader.handleUploadStart(id, 0);

      end(uploader, id);

      const next = await uploader.uploadFile(fileOf(10, 'b.bin'), '/docs');
      expect(uploader.getUpload(next)?.status).toBe('hashing');
    });

    it('frees Upload when a file still hashed is cancelled, and tells the agent nothing', async () => {
      const { uploader, requests } = setup();
      let finishHash: (hash: string) => void = () => {};
      vi.mocked(uploader.calculateFileHash).mockReturnValueOnce(new Promise(resolve => (finishHash = resolve)));
      const first = uploader.uploadFile(fileOf(10, 'a.bin'), '/docs');

      uploader.cancelUpload(uploader.getActiveUploadId() ?? '');
      finishHash(HASH);
      await first;

      expect(requests()).toEqual([]);
      await expect(uploader.uploadFile(fileOf(10, 'b.bin'), '/docs')).resolves.toEqual(expect.any(String));
    });

    it('tells the agent to close and delete the file when a sent upload is cancelled', async () => {
      const { uploader, requests } = setup();
      const id = await uploader.uploadFile(fileOf(10, 'a.bin'), '/docs');
      uploader.handleHashResponse(id, null);

      uploader.cancelUpload(id);

      expect(requests().at(-1)).toEqual({ action: 'uploadcancel', reqid: id });
      expect(uploader.hasActiveUpload()).toBe(false);
    });
  });

  it('fails the upload when a chunk of the file cannot be read', async () => {
    const { uploader, failures, sent } = setup();
    const file = fileOf(10);
    Object.defineProperty(file, 'slice', {
      value: () => ({ arrayBuffer: () => Promise.reject(new DOMException('gone', 'NotReadableError')) }),
    });
    const id = await uploader.uploadFile(file, '/docs');
    uploader.handleHashResponse(id, null);
    const framesBefore = sent.length;

    uploader.handleUploadStart(id, 0);

    await vi.waitFor(() =>
      expect(failures).toEqual([
        { file: 'report.pdf', type: 'upload', error: new Error('The file could not be read') },
      ]),
    );
    expect(sent).toHaveLength(framesBefore);
  });

  it('sends no chunk for an upload that failed before the agent started it', async () => {
    const { uploader, sent } = setup();
    const id = await uploader.uploadFile(fileOf(10), '/docs');
    uploader.handleHashResponse(id, null);
    uploader.handleUploadError(id, 'Access denied');
    const framesBefore = sent.length;

    uploader.handleUploadStart(id, 0);
    await Promise.resolve();

    expect(sent).toHaveLength(framesBefore);
    expect(uploader.getUpload(id)?.status).toBe('failed');
  });
});
