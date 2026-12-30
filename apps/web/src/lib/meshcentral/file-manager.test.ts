import { afterEach, describe, expect, it, vi } from 'vitest';
import { MeshCentralFileManager } from './file-manager';
import type {
  FileEntry,
  FileManagerOptions,
  FileOperationRequest,
  FileTransferFailure,
  FileTransferProgress,
} from './file-manager-types';
import { FileDeleteError } from './file-operations';
import type { MeshControlClient } from './meshcentral-control';

const tunnel = vi.hoisted(() => ({
  sent: [] as string[],
  starts: 0,
  onBinaryData: (_bytes: Uint8Array): void => {},
  onStateChange: (_state: number): void => {},
  onFailed: (): void => {},
}));

vi.mock('./meshcentral-tunnel', () => ({
  MeshTunnel: class {
    constructor(options: {
      onBinaryData: (bytes: Uint8Array) => void;
      onStateChange: (state: number) => void;
      onFailed: () => void;
    }) {
      tunnel.onFailed = options.onFailed;
      tunnel.onBinaryData = options.onBinaryData;
      tunnel.onStateChange = options.onStateChange;
    }
    start() {
      tunnel.starts++;
    }
    // As the real tunnel does: stopping reports state 0.
    stop() {
      tunnel.onStateChange(0);
    }
    getState() {
      return 3;
    }
    sendText(text: string) {
      tunnel.sent.push(text);
    }
  },
}));

const controlClient = {
  openSession: () => Promise.resolve(),
  getAuthCookies: () => Promise.resolve({ authCookie: 'auth', relayCookie: 'relay' }),
  forgetTunnel: () => {},
} as unknown as MeshControlClient;

async function connect(options: Partial<FileManagerOptions> = {}) {
  tunnel.sent.length = 0;
  tunnel.starts = 0;
  const manager = new MeshCentralFileManager({ isRemote: true, nodeId: 'node', controlClient, ...options });
  await manager.connect();
  return manager;
}

async function sentFrames(count: number) {
  await vi.waitFor(() => expect(tunnel.sent).toHaveLength(count));
  return tunnel.sent.map(text => JSON.parse(text) as FileOperationRequest);
}

// The agent answers ls with a Buffer that carries no action field.
function answerListing(ls: FileOperationRequest, dir: FileEntry[]) {
  tunnel.onBinaryData(new TextEncoder().encode(JSON.stringify({ path: '', dir, reqid: ls.reqid })));
}

describe('MeshCentralFileManager.deleteItems', () => {
  it('sends rm, then its own ls, and resolves when nothing requested is still listed', async () => {
    const manager = await connect();
    const outcome = manager.deleteItems(['01-plain.txt'], true);
    const [rm, ls] = await sentFrames(2);

    expect(rm).toMatchObject({ action: 'rm', delfiles: ['01-plain.txt'], rec: true });
    expect(ls.action).toBe('ls');

    answerListing(ls, [{ n: 'other.txt', t: 3 }]);
    await expect(outcome).resolves.toBeUndefined();
  });

  it('rejects with FileDeleteError when a requested name is still listed', async () => {
    const manager = await connect();
    const outcome = manager.deleteItems(['04-locked-uchg.txt'], true);
    const [, ls] = await sentFrames(2);

    answerListing(ls, [{ n: '04-locked-uchg.txt', t: 3 }]);
    await expect(outcome).rejects.toBeInstanceOf(FileDeleteError);
  });

  it('lists again while another load of the same folder is in flight', async () => {
    const manager = await connect();
    const earlierLoad = manager.loadDirectory('');
    const outcome = manager.deleteItems(['01-plain.txt'], true);
    const [load, , ls] = await sentFrames(3);

    // The earlier load was sent before the rm, so its listing still has the file.
    answerListing(load, [{ n: '01-plain.txt', t: 3 }]);
    await earlierLoad;

    answerListing(ls, []);
    await expect(outcome).resolves.toBeUndefined();
  });
});

describe('MeshCentralFileManager connection', () => {
  it('fails when the tunnel gives up, and is not left disconnected (CU-17tkuw6jbb6)', async () => {
    const onStateChange = vi.fn();
    await connect({ onStateChange });
    tunnel.onStateChange(1);
    tunnel.onStateChange(0);
    expect(onStateChange).toHaveBeenLastCalledWith('disconnected');

    tunnel.onFailed();
    expect(onStateChange).toHaveBeenLastCalledWith('failed');
  });
});

describe('MeshCentralFileManager.navigateToPath', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('opens a new tunnel and lists again when the listing times out', async () => {
    vi.useFakeTimers();
    const manager = await connect();
    const outcome = manager.navigateToPath('/tmp');
    expect(tunnel.sent).toHaveLength(1);

    tunnel.sent.length = 0;
    await vi.advanceTimersByTimeAsync(8000);
    await vi.waitFor(() => expect(tunnel.starts).toBe(2));
    tunnel.onStateChange(3);

    const [ls] = await sentFrames(1);
    expect(ls).toMatchObject({ action: 'ls', path: '/tmp' });
    answerListing(ls, [{ n: 'a.txt', t: 3 }]);
    await expect(outcome).resolves.toEqual([{ n: 'a.txt', t: 3 }]);
  });

  it('goes to failed when the new tunnel does not open', async () => {
    vi.useFakeTimers();
    const manager = await connect();
    const outcome = manager.navigateToPath('/tmp').catch((error: Error) => error);

    await vi.advanceTimersByTimeAsync(8000 + 15000);
    expect(await outcome).toMatchObject({ message: 'Reconnect timed out' });
    expect(manager.getState()).toBe('failed');
  });
});

describe('MeshCentralFileManager uploads', () => {
  const HASH = 'ab12cd';

  async function startUpload() {
    const progress: FileTransferProgress[] = [];
    const failures: FileTransferFailure[] = [];
    const manager = await connect({
      onTransferProgress: p => progress.push(p),
      onTransferError: f => failures.push(f),
    });
    vi.spyOn(manager.getUploader(), 'calculateFileHash').mockResolvedValue(HASH);
    const id = await manager.uploadFile(new File([new Uint8Array(10)], 'report.pdf'));
    return { manager, id, progress, failures };
  }

  it('finishes without sending the file when the agent answers uploadhash with the same hash', async () => {
    const { id, progress } = await startUpload();
    await sentFrames(1);

    // The agent's reply carries the hash of the file already there, in its own hex case; never `exists`.
    tunnel.onBinaryData(
      new TextEncoder().encode(JSON.stringify({ action: 'uploadhash', reqid: id, hash: HASH.toUpperCase() })),
    );

    expect(progress.at(-1)).toMatchObject({ file: 'report.pdf', phase: 'done' });
    expect(tunnel.sent.map(text => (JSON.parse(text) as { action: string }).action)).toEqual(['uploadhash']);
  });

  it('sends the file when the agent has none (hash null)', async () => {
    const { id } = await startUpload();
    await sentFrames(1);

    tunnel.onBinaryData(new TextEncoder().encode(JSON.stringify({ action: 'uploadhash', reqid: id, hash: null })));

    const [, upload] = await sentFrames(2);
    expect(upload).toMatchObject({ action: 'upload', reqid: id });
  });

  it('tells the agent to delete a cancelled file and lists the folder again once it has', async () => {
    const { manager, id } = await startUpload();
    await sentFrames(1);
    tunnel.onBinaryData(new TextEncoder().encode(JSON.stringify({ action: 'uploadhash', reqid: id, hash: null })));
    await sentFrames(2);

    manager.getUploader().cancelUpload(id);
    expect((await sentFrames(3))[2]).toEqual({ action: 'uploadcancel', reqid: id });

    tunnel.onBinaryData(new TextEncoder().encode(JSON.stringify({ action: 'uploadcancel', reqid: id })));
    expect((await sentFrames(4))[3]).toMatchObject({ action: 'ls' });
  });

  it('reports a running upload as failed when the tunnel drops', async () => {
    const { failures } = await startUpload();

    tunnel.onStateChange(0);

    expect(failures).toEqual([
      { file: 'report.pdf', type: 'upload', error: new Error('The connection to the device was lost') },
    ]);
  });

  it('drops uploads without a failure on a disconnect it was asked for', async () => {
    const { manager, failures } = await startUpload();

    manager.disconnect();

    expect(failures).toEqual([]);
    expect(manager.getUploader().hasActiveUpload()).toBe(false);
  });

  it('reports a running upload as failed when a stalled listing rebuilds the tunnel', async () => {
    const { manager, failures } = await startUpload();
    vi.useFakeTimers();
    const outcome = manager.navigateToPath('/tmp').catch(() => undefined);

    await vi.advanceTimersByTimeAsync(8000);

    expect(failures).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(15000);
    await outcome;
    vi.useRealTimers();
  });
});
