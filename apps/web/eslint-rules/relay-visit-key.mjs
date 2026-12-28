/**
 * `openframe/relay-visit-key` — a `store-and-network` read composes the key of the boundary around it.
 *
 * Why: in react-relay 20.1.1 a `store-and-network` read that answers after its reader unmounted puts its cache entry
 * back with nothing holding the data. The next visit with the same query, variables and `fetchKey` takes that entry and
 * sends nothing: the old page, the late failure or, once the store has collected the page, `undefined`
 * (https://github.com/facebook/relay/pull/5317). The same entry is why a Retry on an unchanged key does nothing. A
 * `ContentErrorBoundary` publishes a key that is new on every mount and every retry; `useRetryKey()` reads it.
 *
 * What passes, followed through `const`s of the file and through template literals:
 * - `fetchKey: retryKey`, or a template with it (`${retryKey}:${revision}`), where it came from `useRetryKey()`;
 * - a hook that composes the key itself ({@link KEY_HOOKS}).
 * A key handed in by the caller does not: a counter passes for it, and starts from 0 on every visit. A sum of counters
 * does not either: two different pairs add up to one key.
 *
 * A policy the file cannot tell (a parameter, an import) counts as `store-and-network`. The other policies are not
 * asked: they do not put a dropped entry back.
 *
 * What it cannot see: whether a boundary is there at all (`useRetryKey()` says so in development) and whether it mounts
 * with the reader. One that outlives the reader keeps its key, and the bug (docs/agents/relay.md).
 *
 * Delete it on the first react-relay release that has the fix.
 */

/** Policies a dropped read is safe under, and the values that leave Relay on its default, `store-or-network`. */
const OTHER_POLICIES = new Set(['store-or-network', 'network-only', 'store-only', null]);

/** Hooks whose answer has the boundary's key in it. */
const KEY_HOOKS = new Set(['useRetryKey', 'useInsightsFetchKey']);

/** `const a = b; const b = a;` and the like: a chain longer than this is not one anybody wrote. */
const MAX_STEPS = 10;

/** `x as T`, `x satisfies T`, `x!` → `x`. */
function bare(node) {
  let inner = node;
  while (['TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression', 'TSTypeAssertion'].includes(inner?.type)) {
    inner = inner.expression;
  }
  return inner;
}

/** The variable an identifier names, from its own scope up. */
function variableOf(sourceCode, identifier) {
  for (let scope = sourceCode.getScope(identifier); scope; scope = scope.upper) {
    const variable = scope.set.get(identifier.name);
    if (variable) return variable;
  }
  return null;
}

/** What `const name = <init>` gives an identifier; null for a parameter, an import, a `let` or a destructured name. */
function constInit(sourceCode, identifier) {
  const definition = variableOf(sourceCode, identifier)?.defs[0];
  if (definition?.type !== 'Variable' || definition.parent.kind !== 'const') return null;
  return definition.node.id.type === 'Identifier' ? definition.node.init : null;
}

/** An object literal, written in place or in a `const` of the file; null when it cannot be told. */
function objectOf(sourceCode, node, steps = 0) {
  const value = bare(node);
  if (value?.type === 'ObjectExpression') return value;
  if (value?.type !== 'Identifier' || steps > MAX_STEPS) return null;
  const init = constInit(sourceCode, value);
  return init ? objectOf(sourceCode, init, steps + 1) : null;
}

function propertyOf(object, name) {
  return object.properties.find(
    property => property.type === 'Property' && (property.key.name === name || property.key.value === name),
  )?.value;
}

/** Whether a policy can be `store-and-network`: yes when it is, or when the file does not say. */
function mayBeVisitPolicy(sourceCode, node, steps = 0) {
  const value = bare(node);
  if (value?.type === 'Literal') return !OTHER_POLICIES.has(value.value);
  if (value?.type === 'ConditionalExpression') {
    return [value.consequent, value.alternate].some(branch => mayBeVisitPolicy(sourceCode, branch, steps));
  }
  if (value?.type !== 'Identifier' || steps > MAX_STEPS) return true;
  if (value.name === 'undefined') return false;
  const init = constInit(sourceCode, value);
  return init ? mayBeVisitPolicy(sourceCode, init, steps + 1) : true;
}

/** Whether a `fetchKey` has the boundary's key in it. */
function hasVisitKey(sourceCode, node, steps = 0) {
  const value = bare(node);
  if (!value || steps > MAX_STEPS) return false;
  if (value.type === 'CallExpression') return KEY_HOOKS.has(value.callee.name);
  if (value.type === 'TemplateLiteral') {
    return value.expressions.some(part => hasVisitKey(sourceCode, part, steps + 1));
  }
  if (value.type !== 'Identifier') return false;
  const init = constInit(sourceCode, value);
  // A name with no `const` behind it is the caller's: a parameter, a prop.
  return init ? hasVisitKey(sourceCode, init, steps + 1) : false;
}

/** @type {import('eslint').Rule.RuleModule} */
export const relayVisitKey = {
  meta: {
    type: 'problem',
    docs: { description: 'require the boundary’s key in the fetchKey of a store-and-network read' },
    schema: [],
    messages: {
      missing:
        'A `store-and-network` read needs a key that is new on every visit: an answer that comes after the reader ' +
        'left is otherwise handed to the next visit with no request, as old data, an error or `undefined`. Pass ' +
        '`fetchKey: useRetryKey()`, or `${retryKey}:${other}` beside another key, under a `ContentErrorBoundary` that ' +
        'mounts with the reader. See docs/agents/relay.md, "A key per visit".',
      sum:
        'Join the parts of a `fetchKey`, never add them (`${retryKey}:${other}`): two different pairs add up to one ' +
        'key, and Relay answers it from the read before. See docs/agents/relay.md, "A key per visit".',
    },
  },

  create(context) {
    const { sourceCode } = context;

    return {
      CallExpression(node) {
        if (bare(node.callee)?.name !== 'useLazyLoadQuery') return;
        const options = node.arguments[2];
        if (!options) return;

        const object = objectOf(sourceCode, options);
        // Options the file cannot read are the caller's, and so is their key: judged where they are written.
        if (!object) return;
        const policy = propertyOf(object, 'fetchPolicy');
        if (!policy || !mayBeVisitPolicy(sourceCode, policy)) return;

        const key = propertyOf(object, 'fetchKey');
        if (key && hasVisitKey(sourceCode, key)) return;
        const isSum = bare(key)?.type === 'BinaryExpression';
        context.report({ node: key ?? object, messageId: isSum ? 'sum' : 'missing' });
      },
    };
  },
};
