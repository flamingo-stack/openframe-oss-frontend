/**
 * A gifted token grant has no id, so Relay stores `bonusTokenGrants` under the subscription's usage record and every
 * answer that selects it replaces the list whole. An operation that selected a subset of the grant's fields would
 * leave the billing page a grant with no date and no deadline (seen: a gift credited while Mingo's Usage panel
 * refetched read "Never expires" and no date). This holds every compiled operation to the shared fragment.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type FieldNode, Kind, parse, visit } from 'graphql';
import { describe, expect, it } from 'vitest';

const GENERATED = join(import.meta.dirname, '..', '__generated__');

/** Every compiled operation, by name, with the text Relay sends. */
function operations(): Map<string, string> {
  const result = new Map<string, string>();
  for (const file of readdirSync(GENERATED).filter(name => name.endsWith('.graphql.ts'))) {
    const text = /"text": ("(?:[^"\\]|\\.)*")/.exec(readFileSync(join(GENERATED, file), 'utf8'))?.[1];
    if (text) result.set(file.replace('.graphql.ts', ''), JSON.parse(text) as string);
  }
  return result;
}

/** How an operation selects `bonusTokenGrants`, outside the shared fragment itself. */
function grantSelections(text: string): string[] {
  const found: string[] = [];
  visit(parse(text), {
    Field(node: FieldNode) {
      if (node.name.value !== 'bonusTokenGrants') return;
      found.push(
        (node.selectionSet?.selections ?? [])
          .map(selection =>
            selection.kind === Kind.FRAGMENT_SPREAD
              ? `...${selection.name.value}`
              : (selection as FieldNode).name.value,
          )
          .join(' '),
      );
    },
  });
  return found;
}

describe('bonusTokenGrants selections', () => {
  it('select the grant only through bonusTokenGrantFields_grant', () => {
    const selecting = [...operations()].flatMap(([name, text]) =>
      grantSelections(text).map(selection => `${name}: ${selection}`),
    );

    expect(selecting.length).toBeGreaterThanOrEqual(3);
    expect(selecting.filter(line => !line.endsWith(': ...bonusTokenGrantFields_grant'))).toEqual([]);
  });
});
