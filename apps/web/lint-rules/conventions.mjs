/*
 * The repo's mechanical conventions, as rule options `oxlint.config.mts` puts on app source. Each one is the lint half
 * of a hub review rule (named beside it): what a tool can check lives here, the reviewer judges the rest.
 */

/** The three places a spinner could come from; a page draws its own loading form instead (OFFE-013). */
export const NO_SPINNERS = [
  '@flamingo-stack/openframe-frontend-core',
  '@flamingo-stack/openframe-frontend-core/components/ui',
  '@/lib/openframe-core-ui',
].map(name => ({
  name,
  importNames: ['PageLoader', 'CompactPageLoader'],
  message:
    'No spinners: the page or component draws its own loading form in its own geometry, from its real controls ' +
    'disabled where it can (hub rule OFFE-013).',
}));

const PALETTE =
  String.raw`/(#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(|(^|[\s:])(bg|text|border|ring|fill|stroke|from|to|via|outline|divide|shadow)-` +
  String.raw`(white|black|gray|slate|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)(-\d{2,3})?\b)/`;

/** An internal page path: starts with one `/`, not `//` (protocol-relative) and not an `/api/` endpoint. */
const PAGE_PATH = String.raw`/^\/(?!api\/|\/)/`;
const NAVIGATES = String.raw`/^(push|replace|prefetch)$/`;

/**
 * `no-restricted-syntax` entries by convention. They are one rule, so a line that breaks one for a reason is excused by
 * itself (`oxlint-disable-next-line`): a comment for the whole file would switch the others off too.
 */
const SYNTAX = {
  /** `NEXT_PUBLIC_*` through `runtimeEnv`: a direct read is inlined at build time (OPENFRAM-007-2). */
  publicEnv: [
    {
      selector:
        "MemberExpression[object.type='MemberExpression'][object.object.name='process'][object.property.name='env'][property.name=/^NEXT_PUBLIC_/]",
      message:
        'Read NEXT_PUBLIC_* through runtimeEnv in src/lib/runtime-config.ts; a direct read is frozen at build time.',
    },
  ],
  /** ODS colour tokens in class strings (OFFE-004). */
  colours: [
    `JSXAttribute[name.name=/[cC]lassName$/] > Literal[value=${PALETTE}]`,
    `JSXAttribute[name.name=/[cC]lassName$/] > JSXExpressionContainer > Literal[value=${PALETTE}]`,
    `JSXAttribute[name.name=/[cC]lassName$/] > JSXExpressionContainer > TemplateLiteral > TemplateElement[value.raw=${PALETTE}]`,
    `CallExpression[callee.name=/^(cn|clsx|cva)$/] Literal[value=${PALETTE}]`,
    `CallExpression[callee.name=/^(cn|clsx|cva)$/] TemplateElement[value.raw=${PALETTE}]`,
  ].map(selector => ({
    selector,
    message: 'Use an ODS colour token (bg-ods-*, text-ods-*, border-ods-*), not a palette class, hex or rgb().',
  })),
  /** Internal URLs come from `routes` in src/lib/routes.ts (OPENFRAM-001-2). */
  routes: [
    `CallExpression[callee.property.name=${NAVIGATES}] > Literal.arguments:first-child[value=${PAGE_PATH}]`,
    `CallExpression[callee.property.name=${NAVIGATES}] > TemplateLiteral.arguments:first-child > TemplateElement:first-child[value.raw=${PAGE_PATH}]`,
    `CallExpression[callee.name=/^(redirect|permanentRedirect|useSafeBack)$/] > Literal[value=${PAGE_PATH}]`,
    `JSXAttribute[name.name='href'] > Literal[value=${PAGE_PATH}]`,
    `JSXAttribute[name.name='href'] > JSXExpressionContainer > TemplateLiteral > TemplateElement:first-child[value.raw=${PAGE_PATH}]`,
  ].map(selector => ({
    selector,
    message: 'Build internal URLs with routes.* from src/lib/routes.ts, never a raw path string (see ROUTES.md).',
  })),
  /** A link that opens an app is written by the library's `app-links` alone, never typed. */
  appAddress: ['Literal[value=RX]', 'TemplateElement[value.raw=RX]'].map(selector => ({
    selector: selector.replace(
      'RX',
      String.raw`/^(openframe-(console|chat)|intent):|[/][/]hub[.]openframe[.](ai|miami)[/]open\b/`,
    ),
    message:
      "Write a link that opens an app with appLink or desktopAppUrl from the library's app-links, never by hand.",
  })),
  /** New GraphQL against /api/graphql is Relay; /chat/graphql stays raw-POST by design (OPENFRAM-002-2). */
  rawGraphql: [
    {
      selector: "CallExpression[callee.property.name='post'][arguments.0.value='/api/graphql']",
      message: 'Query /api/graphql through react-relay (useLazyLoadQuery, useFragment, useMutation), not a raw POST.',
    },
  ],
};

/** Every convention's entries, as the one rule's options. */
export const RESTRICTED_SYNTAX = Object.values(SYNTAX).flat();

/**
 * eslint-plugin-jsx-a11y 6.10's `recommended` set (A11Y-001), at `warn`: none of it is autofixable. Listed by name,
 * because Oxlint has the rules built in and no preset of them to import.
 * `no-autofocus` ignores components: autofocusing a dialog's first field through the lib's `Input` is focus
 * management, which is what the rule asks for.
 */
const A11Y_OPTIONS = {
  'interactive-supports-focus': [
    { tabbable: ['button', 'checkbox', 'link', 'searchbox', 'spinbutton', 'switch', 'textbox'] },
  ],
  'no-autofocus': [{ ignoreNonDOM: true }],
  'no-interactive-element-to-noninteractive-role': [{ tr: ['none', 'presentation'], canvas: ['img'] }],
  'no-noninteractive-element-interactions': [
    {
      handlers: ['onClick', 'onError', 'onLoad', 'onMouseDown', 'onMouseUp', 'onKeyPress', 'onKeyDown', 'onKeyUp'],
      alert: ['onKeyUp', 'onKeyDown', 'onKeyPress'],
      body: ['onError', 'onLoad'],
      dialog: ['onKeyUp', 'onKeyDown', 'onKeyPress'],
      iframe: ['onError', 'onLoad'],
      img: ['onError', 'onLoad'],
    },
  ],
  'no-noninteractive-element-to-interactive-role': [
    {
      ul: ['listbox', 'menu', 'menubar', 'radiogroup', 'tablist', 'tree', 'treegrid'],
      ol: ['listbox', 'menu', 'menubar', 'radiogroup', 'tablist', 'tree', 'treegrid'],
      li: ['menuitem', 'menuitemradio', 'menuitemcheckbox', 'option', 'row', 'tab', 'treeitem'],
      table: ['grid'],
      td: ['gridcell'],
      fieldset: ['radiogroup', 'presentation'],
    },
  ],
  'no-noninteractive-tabindex': [{ tags: [], roles: ['tabpanel'], allowExpressionValues: true }],
  'no-static-element-interactions': [
    {
      allowExpressionValues: true,
      handlers: ['onClick', 'onMouseDown', 'onMouseUp', 'onKeyPress', 'onKeyDown', 'onKeyUp'],
    },
  ],
};
export const A11Y_RECOMMENDED = Object.fromEntries(
  [
    'alt-text',
    'anchor-has-content',
    'anchor-is-valid',
    'aria-activedescendant-has-tabindex',
    'aria-props',
    'aria-proptypes',
    'aria-role',
    'aria-unsupported-elements',
    'autocomplete-valid',
    'click-events-have-key-events',
    'heading-has-content',
    'html-has-lang',
    'iframe-has-title',
    'img-redundant-alt',
    'interactive-supports-focus',
    'label-has-associated-control',
    'media-has-caption',
    'mouse-events-have-key-events',
    'no-access-key',
    'no-autofocus',
    'no-distracting-elements',
    'no-interactive-element-to-noninteractive-role',
    'no-noninteractive-element-interactions',
    'no-noninteractive-element-to-interactive-role',
    'no-noninteractive-tabindex',
    'no-redundant-roles',
    'no-static-element-interactions',
    'role-has-required-aria-props',
    'role-supports-aria-props',
    'scope',
    'tabindex-no-positive',
  ].map(rule => [`jsx-a11y/${rule}`, ['warn', ...(A11Y_OPTIONS[rule] ?? [])]]),
);
