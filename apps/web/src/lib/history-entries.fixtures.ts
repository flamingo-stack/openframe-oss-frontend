/** The Navigation API's view of the history for a test: these pages, the last one current. Undo it with `noHistory`. */
export function historyOf(...paths: string[]): void {
  const entries = paths.map(path => ({ url: new URL(path, window.location.href).href }));
  Object.defineProperty(window, 'navigation', {
    configurable: true,
    value: { currentEntry: { index: entries.length - 1 }, entries: () => entries },
  });
}

/** A browser without the Navigation API, as jsdom is. */
export function noHistory(): void {
  Reflect.deleteProperty(window, 'navigation');
}
