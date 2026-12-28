// Which window hears a desktop shell event. The shell addresses every event with
// `emit_to(label)`; Tauri hands it to a listener only by the target the listener asked for.
// The fake bus below follows Tauri 2.12's rule (`match_any_or_filter` in event/listener.rs,
// `emit_to` in manager/mod.rs): a listener with no target is `Any` and receives every event,
// a string target is `AnyLabel` and receives an `emit_to` of that label only. One bus stands
// for the shell, and the label the page reads changes to stand for each window's document.

import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import './test-module-resolve.mjs';

let label;
let listeners;
let webviewWindow;

globalThis.window = {
  __TAURI_INTERNALS__: {},
  __TAURI__: {
    core: { invoke: async () => null },
    event: {
      listen: async (event, handler, options) => {
        listeners.push({ event, handler, target: options?.target });
        return () => {};
      },
    },
    get webviewWindow() {
      return webviewWindow;
    },
  },
};

const S = await import('./native-shell.ts');

function emitTo(windowLabel, event, payload) {
  for (const l of listeners) {
    if (l.event === event && (l.target === undefined || l.target === windowLabel)) l.handler({ payload });
  }
}

/** Subscribe as the document of the window labelled `windowLabel`. */
async function inWindow(windowLabel, subscribe) {
  label = windowLabel;
  return subscribe();
}

beforeEach(() => {
  label = 'main';
  listeners = [];
  webviewWindow = { getCurrentWebviewWindow: () => ({ label }) };
});

test('a child window does not hear the update offered to the main window', async () => {
  const offers = [];
  assert.equal(await inWindow('child-2', () => S.onDesktopUpdateAvailable(a => offers.push(a))), true);
  emitTo('main', 'update:available', { available: true, version: '1.0.230' });
  assert.deepEqual(offers, []);
});

test('the main window hears the update offer', async () => {
  const offers = [];
  await inWindow('main', () => S.onDesktopUpdateAvailable(a => offers.push(a)));
  emitTo('main', 'update:available', { available: true, version: '1.0.230' });
  assert.deepEqual(offers, [{ available: true, version: '1.0.230' }]);
});

test('download progress and failures of an update stay in the main window', async () => {
  const heard = [];
  await inWindow('child-0', () => S.onDesktopUpdateProgress(() => heard.push('child progress')));
  await inWindow('child-0', () => S.onDesktopUpdateError(() => heard.push('child error')));
  await inWindow('main', () => S.onDesktopUpdateProgress(() => heard.push('main progress')));
  await inWindow('main', () => S.onDesktopUpdateError(() => heard.push('main error')));
  emitTo('main', 'update:progress', { downloaded: 1, total: 2 });
  emitTo('main', 'update:error', { kind: 'network', message: 'offline' });
  assert.deepEqual(heard, ['main progress', 'main error']);
});

test('a notification click opens in the main window and no other', async () => {
  const opened = [];
  await inWindow('child-1', () => S.onNativeNotificationClick(p => opened.push(['child-1', p])));
  await inWindow('main', () => S.onNativeNotificationClick(p => opened.push(['main', p])));
  emitTo('main', 'notification:click', { id: 'n-1' });
  assert.deepEqual(opened, [['main', { id: 'n-1' }]]);
});

test('each window takes the token update addressed to it, once', async () => {
  const received = [];
  await inWindow('main', () => S.onNativeTokenUpdate(t => received.push(['main', t.accessToken])));
  await inWindow('child-1', () => S.onNativeTokenUpdate(t => received.push(['child-1', t.accessToken])));
  // What `emit_token_update` sends: the same set to each window, by its label.
  for (const windowLabel of ['main', 'child-1']) {
    emitTo(windowLabel, 'native-auth:token-update', { accessToken: 'a2' });
  }
  assert.deepEqual(received, [
    ['main', 'a2'],
    ['child-1', 'a2'],
  ]);
});

test('without the window API there is no transport, rather than an unscoped listener', async () => {
  webviewWindow = undefined;
  assert.equal(await S.onDesktopUpdateAvailable(() => {}), false);
  assert.equal(await S.onNativeNotificationClick(() => {}), false);
  assert.deepEqual(listeners, []);
});
