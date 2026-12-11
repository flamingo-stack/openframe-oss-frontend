'use client';

import { SimpleMarkdownRenderer } from '@/app/components/shared/lazy-markdown';

interface TicketDescriptionProps {
  content: string;
  /** An email ticket's description is the email's own text: Markdown would eat its `\`, `*` and `_`. */
  plainText: boolean;
}

/** A ticket's description, in Ticket Details and in the edit form's preview alike. */
export function TicketDescription({ content, plainText }: TicketDescriptionProps) {
  if (!plainText) return <SimpleMarkdownRenderer content={content} />;
  return <p className="whitespace-pre-wrap break-words text-ods-text-primary text-h4">{content}</p>;
}
