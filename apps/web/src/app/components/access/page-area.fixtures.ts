import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const APP_ROUTES = join(process.cwd(), 'src/app/(app)');

/**
 * The permission a route's page asks for: the `AreaGate` of the page itself, else of the nearest `layout.tsx` above it,
 * read from their source. For a test that a menu entry or a card names the same permission as the page it opens: the two
 * are written apart, and apart they would show an entry that leads to the access message, or hide a page that is open.
 */
export function areaOfPage(href: string): string | undefined {
  const segments = href.split('?')[0].split('/').filter(Boolean);
  const files = [join(...segments, 'page.tsx')];
  for (let depth = segments.length; depth > 0; depth--) files.push(join(...segments.slice(0, depth), 'layout.tsx'));
  for (const file of files) {
    const path = join(APP_ROUTES, file);
    const area = existsSync(path) && /<AreaGate permission="(\w+)"/.exec(readFileSync(path, 'utf8'))?.[1];
    if (area) return area;
  }
  return undefined;
}
