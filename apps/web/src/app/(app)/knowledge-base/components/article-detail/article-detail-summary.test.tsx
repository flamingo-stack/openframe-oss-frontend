/**
 * Whom the article's card names: its writer under "Author", and the last editor under the date, over the real card and
 * a Relay store filled the way the page and the edit form fill it.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import { createOperationDescriptor, Environment, Network, RecordSource, Store } from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import articleDetailContentQuery from '@/__generated__/articleDetailContentQuery.graphql';
import type { articleDetailSummary_article$key } from '@/__generated__/articleDetailSummary_article.graphql';
import saveArticleMutation from '@/__generated__/useSaveArticleUpdateMutation.graphql';
import { UserStatus } from '@/generated/schema-enums';

// Vitest runs no Relay Babel transform, so the tags resolve to their compiled artifacts, as the transform makes them.
vi.mock('react-relay', async importOriginal => {
  const artifacts: Record<string, unknown> = {
    articleDetailSummary_article: (await import('@/__generated__/articleDetailSummary_article.graphql')).default,
    articleDetailSummary_person: (await import('@/__generated__/articleDetailSummary_person.graphql')).default,
  };
  const actual = await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>();
  return {
    // CommonJS: the provider is only on `default`.
    ...actual.default,
    ...actual,
    graphql: (strings: TemplateStringsArray) =>
      artifacts[/(?:fragment|query|mutation)\s+(\w+)/.exec(strings.join(''))?.[1] ?? ''] ?? {},
  };
});

import { ArticleDetailSummary } from './article-detail-summary';

const ARTICLE_ID = 'article-1';
const LONG_NAME = 'Maximiliana-Alexandra Featherstonehaugh-Cholmondeley';

const person = (firstName: string, status: string = UserStatus.ACTIVE) => ({
  __typename: 'User',
  id: `global-${firstName}`,
  firstName,
  lastName: 'Smith',
  email: `${firstName.toLowerCase()}@example.com`,
  status,
  image: null,
});

const ALICE = { createdBy: 'alice', createdByUser: person('Alice') };
const byAlice = { lastModifiedBy: 'alice', lastModifiedByUser: person('Alice') };
const byBob = { lastModifiedBy: 'bob', lastModifiedByUser: person('Bob') };

const article = (people: object) => ({
  __typename: 'KnowledgeBaseItem',
  id: ARTICLE_ID,
  type: 'ARTICLE',
  name: 'Runbook',
  parentId: null,
  status: 'PUBLISHED',
  content: '',
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-18T10:00:00Z',
  tags: [],
  attachments: [],
  ...people,
});

let environment: Environment;
let container: HTMLDivElement;
let root: Root;

function render(people: object | null) {
  const operation = createOperationDescriptor(articleDetailContentQuery, { id: ARTICLE_ID });
  if (people) environment.commitPayload(operation, { knowledgeBaseItem: article(people) });
  const ref = people
    ? ({
        __id: ARTICLE_ID,
        __fragments: { articleDetailSummary_article: {} },
        __fragmentOwner: operation.request,
      } as unknown as articleDetailSummary_article$key)
    : null;
  act(() =>
    root.render(
      <RelayEnvironmentProvider environment={environment}>
        <ArticleDetailSummary article={ref} />
      </RelayEnvironmentProvider>,
    ),
  );
}

const text = () => container.textContent ?? '';
const labels = () => [...container.querySelectorAll('p')].map(label => label.textContent);
const redTexts = () => [...container.querySelectorAll('.text-ods-error')].map(red => red.textContent).filter(Boolean);
const redDeletedIcons = () => container.querySelectorAll('[aria-label="Deleted user"] svg.text-ods-error').length;

beforeEach(() => {
  environment = new Environment({
    network: Network.create(() => Promise.reject(new Error('the card asks for nothing itself'))),
    store: new Store(new RecordSource()),
  });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

describe("the people on an article's card", () => {
  it('names the writer as the author and the other person as the editor', () => {
    render({ ...ALICE, ...byBob });

    expect(labels()).toEqual(['Author', 'Edited by Bob Smith', 'Status']);
    expect(text()).toContain('Alice Smith');
  });

  it('names a person once when the writer is also the last editor', () => {
    render({ ...ALICE, ...byAlice });

    expect(labels()).toEqual(['Author', 'Updated', 'Status']);
    expect(text().match(/Alice/g)).toHaveLength(1);
  });

  it('tells two people of the same name apart', () => {
    const both = person('Deleted', UserStatus.SELF_DELETED);
    render({
      createdBy: 'a',
      createdByUser: both,
      lastModifiedBy: 'b',
      lastModifiedByUser: { ...both, id: 'global-b' },
    });

    expect(labels()[1]).toContain('Edited by');
  });

  it.each([
    ['an editor with no account', { lastModifiedBy: 'AI_AGENT', lastModifiedByUser: null }],
    ['no recorded editor', { lastModifiedBy: null, lastModifiedByUser: null }],
  ])('says only "Updated" for %s', (_case, editor) => {
    render({ ...ALICE, ...editor });

    expect(labels()).toEqual(['Author', 'Updated', 'Status']);
  });

  it('draws a deleted writer in red, and leaves the editor as they are', () => {
    render({ createdBy: 'alice', createdByUser: person('Alice', UserStatus.DELETED), ...byBob });

    expect(redTexts()).toEqual(['Alice Smith']);
    expect(redDeletedIcons()).toBe(1);
  });

  it('draws a deleted editor in red, with the same icon', () => {
    render({ ...ALICE, lastModifiedBy: 'bob', lastModifiedByUser: person('Bob', UserStatus.DELETED) });

    expect(redTexts()).toEqual(['Bob Smith']);
    expect(redDeletedIcons()).toBe(1);
  });

  it.each([
    ['an editor', UserStatus.ACTIVE, `Edited by ${LONG_NAME} Smith`],
    ['a deleted editor', UserStatus.DELETED, `${LONG_NAME} Smith`],
  ])('cuts a long name of %s to one line, and shows all of it on hover', async (_case, status, shown) => {
    // The test's page has no layout: every text is wider than its cell.
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(200);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(100);
    render({ ...ALICE, lastModifiedBy: 'long', lastModifiedByUser: person(LONG_NAME, status) });

    const name = [...container.querySelectorAll('span.truncate')].find(cut => cut.textContent === shown);
    expect(name).toBeDefined();
    // The tooltip listens on the element around the text.
    await act(async () => name?.parentElement?.dispatchEvent(new MouseEvent('mouseenter')));

    expect(document.querySelector('[role="tooltip"]')?.textContent).toBe(shown);
  });

  it('claims nobody while the article loads', () => {
    render(null);

    expect(text()).not.toMatch(/Edited by|Updated|Unknown/);
    expect(labels()).toEqual(['Author', 'Status']);
  });

  it('names the new editor as soon as their save is answered, without another read', () => {
    render({ ...ALICE, ...byAlice });
    expect(labels()).toContain('Updated');

    act(() =>
      environment.commitPayload(createOperationDescriptor(saveArticleMutation, { input: { id: ARTICLE_ID } }), {
        updateArticle: { ...article({ ...ALICE, ...byBob }), parent: null, summary: '', publishedAt: null },
      }),
    );

    expect(labels()).toContain('Edited by Bob Smith');
    expect(text()).toContain('Alice Smith');
  });
});
