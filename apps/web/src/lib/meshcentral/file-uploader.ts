/**
 * MeshCentral File Uploader
 */

import type { FileTransferFailure, FileTransferProgress, UploadRequest } from './file-manager-types';

export interface UploadTask {
  id: string;
  file: File;
  remotePath: string;
  fileName: string;
  bytesUploaded: number;
  totalBytes: number;
  nextOffset: number;
  pendingBytes: number;
  status: 'pending' | 'hashing' | 'uploading' | 'completed' | 'failed' | 'cancelled';
  hash?: string;
  error?: Error;
  append?: boolean;
}

/**
 * `uploadFile` while another upload is hashed or sent. The agent keeps one open file per tunnel and the chunks carry
 * no upload id, so a second upload would write into the first one's file and corrupt both.
 */
export class UploadInProgressError extends Error {
  readonly runningFile: string;

  constructor(runningFile: string) {
    super(`${runningFile} is still uploading`);
    this.name = 'UploadInProgressError';
    this.runningFile = runningFile;
  }
}

export class FileUploader {
  private uploads = new Map<string, UploadTask>();
  private requestIdCounter = 0;
  private chunkSize = 64 * 1024;
  private onProgress?: (progress: FileTransferProgress) => void;
  private onFailure?: (failure: FileTransferFailure) => void;
  private sendMessage?: (data: string | ArrayBuffer) => boolean;
  /**
   * The upload the agent writes now (it keeps one open file per tunnel): set by its `uploadstart`, which the agent
   * sends once the file is open, so a late write error of a cancelled upload never lands on the next one.
   */
  private writingUploadId: string | null = null;

  constructor(
    sendMessage?: (data: string | ArrayBuffer) => boolean,
    onProgress?: (progress: FileTransferProgress) => void,
    onFailure?: (failure: FileTransferFailure) => void,
  ) {
    this.sendMessage = sendMessage;
    this.onProgress = onProgress;
    this.onFailure = onFailure;
  }

  setSendMessage(sendMessage: (data: string | ArrayBuffer) => boolean): void {
    this.sendMessage = sendMessage;
  }

  setOnProgress(onProgress: (progress: FileTransferProgress) => void): void {
    this.onProgress = onProgress;
  }

  private generateRequestId(): string {
    return `upload-${Date.now()}-${++this.requestIdCounter}`;
  }

  private reportProgress(task: UploadTask, phase?: FileTransferProgress['phase']): void {
    const progress: FileTransferProgress = {
      file: task.fileName,
      // Nothing has gone out while preparing. An empty file has nothing to send: it is whole once it goes (0 / 0 would be NaN).
      progress:
        phase === 'preparing'
          ? 0
          : task.totalBytes === 0
            ? 100
            : Math.round((task.bytesUploaded / task.totalBytes) * 100),
      bytesTransferred: task.bytesUploaded,
      totalBytes: task.totalBytes,
      type: 'upload',
      ...(phase ? { phase } : {}),
    };
    this.onProgress?.(progress);
  }

  /** The device has the whole file: reported once, from the end events only. */
  private complete(uploadId: string): void {
    const task = this.uploads.get(uploadId);
    if (!task) return;

    task.bytesUploaded = task.totalBytes;
    task.status = 'completed';
    this.reportProgress(task, 'done');
  }

  private fail(uploadId: string, error: Error): void {
    const task = this.uploads.get(uploadId);
    if (!task) return;

    task.status = 'failed';
    task.error = error;
    this.onFailure?.({ file: task.fileName, type: 'upload', error });
  }

  /** Hashed or going out. (`pending` never outlives `uploadFile`'s synchronous start, so it is not checked.) */
  private static isActive(task: UploadTask): boolean {
    return task.status === 'hashing' || task.status === 'uploading';
  }

  async calculateFileHash(file: File): Promise<string> {
    const buffer = await file.arrayBuffer();
    const hashBuffer = await crypto.subtle.digest('SHA-384', buffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
  }

  /** Refuses with `UploadInProgressError` while another upload is hashed or sent: nothing is registered or sent. */
  async uploadFile(file: File, remotePath: string, checkHash = true): Promise<string> {
    const running = this.getActiveUpload();
    if (running) throw new UploadInProgressError(running.fileName);

    const uploadId = this.generateRequestId();

    const task: UploadTask = {
      id: uploadId,
      file,
      remotePath,
      fileName: file.name,
      bytesUploaded: 0,
      totalBytes: file.size,
      nextOffset: 0,
      pendingBytes: 0,
      status: 'pending',
    };

    this.uploads.set(uploadId, task);

    try {
      if (checkHash && file.size <= 100 * 1024 * 1024) {
        task.status = 'hashing';
        // The card is up while the file is read and hashed, which takes seconds for a large one.
        this.reportProgress(task, 'preparing');
        task.hash = await this.calculateFileHash(file);
        // Failed (the tunnel dropped) or cancelled while hashing: nothing to send.
        if (task.status !== 'hashing') return uploadId;

        const hashRequest: UploadRequest = {
          action: 'uploadhash',
          reqid: uploadId,
          path: remotePath,
          name: file.name,
          tag: {
            h: task.hash,
            s: file.size,
            skip: true,
          },
        };

        this.sendMessage?.(JSON.stringify(hashRequest));
      } else {
        this.beginUpload(uploadId);
      }
    } catch (error) {
      task.status = 'failed';
      task.error = error instanceof Error ? error : new Error('Upload failed');
      throw task.error;
    }

    return uploadId;
  }

  private beginUpload(uploadId: string, append = false, resumeOffset = 0): void {
    const task = this.uploads.get(uploadId);
    if (!task) return;

    task.status = 'uploading';
    task.append = append;
    task.nextOffset = resumeOffset;
    task.bytesUploaded = resumeOffset;
    this.reportProgress(task);

    const request: UploadRequest = {
      action: 'upload',
      reqid: uploadId,
      path: task.remotePath,
      name: task.fileName,
      size: task.totalBytes,
      append,
    };

    this.sendMessage?.(JSON.stringify(request));
  }

  handleUploadStart(uploadId: string, offset = 0): void {
    const task = this.uploads.get(uploadId);
    // A failed upload stays failed: a late `uploadstart` must not send its chunks.
    if (!task || task.status !== 'uploading') return;

    this.writingUploadId = uploadId;
    task.nextOffset = offset;
    task.bytesUploaded = offset;
    this.sendNextChunk(uploadId);
  }

  handleUploadAck(uploadId: string, confirmedOffset?: number): void {
    const task = this.uploads.get(uploadId);
    if (!task || task.status !== 'uploading') return;

    if (typeof confirmedOffset === 'number') {
      task.bytesUploaded = confirmedOffset;
    } else if (task.pendingBytes > 0) {
      task.bytesUploaded += task.pendingBytes;
    }

    task.pendingBytes = 0;
    this.reportProgress(task);

    if (task.bytesUploaded >= task.totalBytes) {
      this.finishUpload(uploadId);
    } else {
      this.sendNextChunk(uploadId);
    }
  }

  /**
   * The agent's answer to `uploadhash`: the SHA-384 of the file already at that path, as hex, or
   * null when there is none. The same hash as ours means the device has this file: nothing to send.
   * The agent's hex may differ from ours in case, so the two are compared without it.
   */
  handleHashResponse(uploadId: string, remoteHash: string | null | undefined, resumeOffset?: number): void {
    const task = this.uploads.get(uploadId);
    if (!task || task.status !== 'hashing') return;

    if (remoteHash && task.hash && remoteHash.toLowerCase() === task.hash.toLowerCase()) {
      this.complete(uploadId);
    } else {
      this.beginUpload(uploadId, !!resumeOffset, resumeOffset || 0);
    }
  }

  handleUploadDone(uploadId: string): void {
    const task = this.uploads.get(uploadId);
    if (!task || task.status !== 'uploading') return;

    this.complete(uploadId);
  }

  /**
   * The agent's `uploaderror`. It names the upload only when it cannot open the file; a write that fails later
   * (a full disk) comes without `reqid`, and then it is the file the agent is writing, never one still hashed.
   */
  handleUploadError(uploadId: string | undefined, error: string): void {
    const id = uploadId ?? this.writingUploadId;
    const task = id ? this.uploads.get(id) : undefined;
    if (!id || !task || !FileUploader.isActive(task)) return;

    this.fail(id, new Error(error));
  }

  /**
   * The tunnel closed: no answer will come for what was on its way, so every running upload has failed.
   * Without this a task stays `uploading` and the next upload's cancel would reach it instead.
   */
  failActiveUploads(reason: string): void {
    for (const [uploadId, task] of this.uploads) {
      if (FileUploader.isActive(task)) this.fail(uploadId, new Error(reason));
    }
  }

  hasActiveUpload(): boolean {
    return this.getActiveUpload() !== undefined;
  }

  getActiveUploadId(): string | null {
    return this.getActiveUpload()?.id ?? null;
  }

  /** The upload being hashed or sent: at most one, since `uploadFile` refuses a second. */
  getActiveUpload(): UploadTask | undefined {
    for (const task of this.uploads.values()) {
      if (FileUploader.isActive(task)) return task;
    }
    return undefined;
  }

  /**
   * Stops sending. Once `upload` went out the agent may have the file open, so it is told to close and delete it
   * (`uploadcancel`); it acts only on the file it has open, and ignores the message when there is none. A file still
   * hashed was never asked for: nothing goes to the agent.
   */
  cancelUpload(uploadId: string): void {
    const task = this.uploads.get(uploadId);
    if (!task) return;

    if (task.status === 'uploading') this.sendMessage?.(JSON.stringify({ action: 'uploadcancel', reqid: uploadId }));
    if (this.writingUploadId === uploadId) this.writingUploadId = null;
    task.status = 'cancelled';
    this.uploads.delete(uploadId);
  }

  private async sendNextChunk(uploadId: string): Promise<void> {
    const task = this.uploads.get(uploadId);
    if (!task || task.status !== 'uploading') return;
    if (task.nextOffset >= task.totalBytes) {
      this.finishUpload(uploadId);
      return;
    }

    const start = task.nextOffset;
    const end = Math.min(start + this.chunkSize, task.totalBytes);
    let buffer: Uint8Array;
    try {
      buffer = new Uint8Array(await task.file.slice(start, end).arrayBuffer());
    } catch {
      // The file changed or went away on this computer while it was sent (a network drive, a removed disk).
      this.fail(uploadId, new Error('The file could not be read'));
      return;
    }
    // Failed or cancelled while the chunk was read.
    if (task.status !== 'uploading') return;
    const payload = this.prepareChunkPayload(buffer);

    const sent = this.sendMessage?.(payload);
    if (!sent) {
      // Socket back-pressure: wait a beat and re-send the SAME chunk. `await`
      // rather than `return` the recursion — the method resolves to nothing, and
      // returning the inner promise made one exit look like it carried a value.
      await new Promise(resolve => setTimeout(resolve, 25));
      await this.sendNextChunk(uploadId);
      return;
    }

    task.pendingBytes = end - start;
    task.nextOffset = end;
  }

  private prepareChunkPayload(chunk: Uint8Array): ArrayBuffer {
    if (chunk.length === 0) return chunk.buffer as ArrayBuffer;

    if (chunk[0] === 0x00 || chunk[0] === 0x7b) {
      const prefixed = new Uint8Array(chunk.length + 1);
      prefixed.set([0]);
      prefixed.set(chunk, 1);
      return prefixed.buffer;
    }

    return chunk.buffer as ArrayBuffer;
  }

  private finishUpload(uploadId: string): void {
    const task = this.uploads.get(uploadId);
    if (!task || task.status !== 'uploading') return;

    if (this.sendMessage) {
      this.sendMessage(JSON.stringify({ action: 'uploaddone', reqid: uploadId }));
    }
  }

  getUpload(uploadId: string): UploadTask | undefined {
    return this.uploads.get(uploadId);
  }

  getAllUploads(): UploadTask[] {
    return Array.from(this.uploads.values());
  }

  clearCompleted(): void {
    for (const [id, task] of this.uploads) {
      if (task.status === 'completed' || task.status === 'cancelled') {
        this.uploads.delete(id);
      }
    }
  }

  /**
   * Drops every upload without reporting it (a disconnect the app asked for). One still hashed is marked
   * cancelled, so it sends nothing when its hash is ready.
   */
  clearAll(): void {
    for (const task of this.uploads.values()) {
      if (FileUploader.isActive(task)) task.status = 'cancelled';
    }
    this.uploads.clear();
    this.writingUploadId = null;
  }
}
