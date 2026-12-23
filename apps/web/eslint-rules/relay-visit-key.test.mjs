import { describe, it } from 'node:test';
import { ESLint, RuleTester } from 'eslint';
import { relayVisitKey } from './relay-visit-key.mjs';

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

// The parser the app's own files are linted with: it comes with the core library's config, not with this repo.
const { languageOptions } = await new ESLint().calculateConfigForFile('src/reader.tsx');
const tester = new RuleTester({
  languageOptions: { parser: languageOptions.parser, ecmaVersion: 'latest', sourceType: 'module' },
});

/** A component whose body is `body`, with the read's options in it. */
const reader = (options, before = '') =>
  `function Reader({ revision }) { ${before} const data = useLazyLoadQuery<Query>(query, {}, ${options}); }`;

tester.run('relay-visit-key', relayVisitKey, {
  valid: [
    { name: 'the boundary’s key', code: reader("{ fetchPolicy: 'store-and-network', fetchKey: useRetryKey() }") },
    {
      name: 'the key through a const',
      code: reader("{ fetchPolicy: 'store-and-network', fetchKey: retryKey }", 'const retryKey = useRetryKey();'),
    },
    {
      name: 'the shorthand, for the policy and the key',
      code: reader(
        '{ fetchPolicy, fetchKey }',
        "const fetchPolicy = 'store-and-network'; const fetchKey = useInsightsFetchKey();",
      ),
    },
    {
      name: 'the key beside another, joined',
      code: reader(
        "{ fetchPolicy: 'store-and-network', fetchKey: `${retryKey}:${revision}` }",
        'const retryKey = useRetryKey();',
      ),
    },
    {
      name: 'a joined key in a const of its own',
      code: reader(
        "{ fetchPolicy: 'store-and-network', fetchKey }",
        'const fetchKey = `${useDeviceEpoch()}-${useRetryKey()}`;',
      ),
    },
    { name: 'no options', code: 'function Reader() { return useLazyLoadQuery(query, {}); }' },
    { name: 'the default policy', code: reader('{ fetchKey: revision }') },
    ...['store-or-network', 'network-only', 'store-only'].map(policy => ({
      name: `the ${policy} policy`,
      code: reader(`{ fetchPolicy: '${policy}' }`),
    })),
    { name: 'options that are the caller’s', code: 'const useRead = options => useLazyLoadQuery(query, {}, options);' },
  ],
  invalid: [
    {
      name: 'no key',
      code: reader("{ fetchPolicy: 'store-and-network' }"),
      errors: [{ messageId: 'missing' }],
    },
    {
      name: 'a key that is not the boundary’s',
      code: reader("{ fetchPolicy: 'store-and-network', fetchKey: `${revision}:${count}` }", 'const count = 1;'),
      errors: [{ messageId: 'missing' }],
    },
    {
      name: 'the key added to another',
      code: reader(
        "{ fetchPolicy: 'store-and-network', fetchKey: retryKey + revision }",
        'const retryKey = useRetryKey();',
      ),
      errors: [{ messageId: 'sum' }],
    },
    {
      name: 'a name that promises a key and holds none',
      code: reader("{ fetchPolicy: 'store-and-network', fetchKey: retryKey }", 'const retryKey = 1;'),
      errors: [{ messageId: 'missing' }],
    },
    {
      name: 'a key handed in by the caller',
      code: "function useRows(retryKey: number) { return useLazyLoadQuery(query, {}, { fetchPolicy: 'store-and-network', fetchKey: retryKey }); }",
      errors: [{ messageId: 'missing' }],
    },
    {
      name: 'a key handed in on an object',
      code: reader("{ fetchPolicy: 'store-and-network', fetchKey: props.retryKey }"),
      errors: [{ messageId: 'missing' }],
    },
    {
      name: 'options in a const of the file, cast',
      code: `const OPTIONS = { fetchPolicy: 'store-and-network' as FetchPolicy } as const; ${reader('OPTIONS')}`,
      errors: [{ messageId: 'missing' }],
    },
    {
      name: 'a policy that is sometimes store-and-network',
      code: reader("{ fetchPolicy: revision ? 'store-and-network' : 'store-or-network' }"),
      errors: [{ messageId: 'missing' }],
    },
    {
      name: 'a policy the file cannot tell',
      code: 'function useRead(fetchPolicy) { return useLazyLoadQuery(query, {}, { fetchPolicy }); }',
      errors: [{ messageId: 'missing' }],
    },
  ],
});
