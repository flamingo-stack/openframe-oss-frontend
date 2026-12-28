/**
 * A ticket's description as it was written: an email ticket's is plain text and shows character for character, any
 * other ticket's is Markdown.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TicketDescription } from './ticket-description';

vi.mock('@/app/components/shared/lazy-markdown', () => ({
  SimpleMarkdownRenderer: ({ content }: { content: string }) => <div data-testid="markdown">{content}</div>,
}));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function render(content: string, plainText: boolean) {
  act(() => root.render(<TicketDescription content={content} plainText={plainText} />));
}

const markdown = () => container.querySelector('[data-testid="markdown"]');

describe('TicketDescription', () => {
  it.each([
    ['a UNC path', '\\\\server\\share'],
    ['a path with Markdown characters', 'C:\\Users\\_john_\\*.log'],
    ['a product', '2*3*4'],
    ['a list item that does not start at one', '9. ninth'],
    ['a link reference', '[ref]: https://example.test/page'],
    ['several lines', 'Hello,\n\n  the printer is down.\nJane'],
    ['HTML', '<b>x</b>'],
  ])('shows plain text as it came: %s', (_name, text) => {
    render(text, true);
    expect(container.textContent).toBe(text);
    expect(container.querySelector('p')?.className).toContain('whitespace-pre-wrap');
    expect(markdown()).toBeNull();
  });

  it('draws any other description as Markdown', () => {
    render('**bold**', false);
    expect(markdown()?.textContent).toBe('**bold**');
  });
});
