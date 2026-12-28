'use client';

import type {
  MarkdownEditor as MarkdownEditorType,
  SimpleMarkdownRenderer as SimpleMarkdownRendererType,
} from '@flamingo-stack/openframe-frontend-core';
import {
  MarkdownEditorFieldSkeleton,
  MarkdownEngineSkeleton,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import dynamic from 'next/dynamic';
import type { ComponentProps } from 'react';

type SimpleMarkdownRendererProps = ComponentProps<typeof SimpleMarkdownRendererType>;
type MarkdownSkeletonProps = ComponentProps<typeof MarkdownEngineSkeleton>;
type MarkdownEditorProps = ComponentProps<typeof MarkdownEditorType>;

// Each `import()` below names a module of one re-export, never a barrel of the lib: a bundler keeps everything a
// lazily imported barrel exports, so its components' code and CSS would ship with no page rendering them.

/**
 * The markdown renderer, its code split out of the page bundle. While the code loads, and in the server's HTML, the
 * `next/dynamic` fallback draws the renderer's own skeleton. A fallback takes no props, so a body whose skeleton has a
 * shape of its own (its lines, its text size) binds it here and passes the renderer the same values: unbound, the page
 * moves when the code arrives. Call it once per shape, at module level.
 */
export function lazyMarkdownRenderer(skeleton?: MarkdownSkeletonProps) {
  return dynamic<SimpleMarkdownRendererProps>(() => import('./markdown-renderer').then(m => m.SimpleMarkdownRenderer), {
    ssr: false,
    loading: () => <MarkdownEngineSkeleton {...skeleton} />,
  });
}

/** The renderer for a body with the default skeleton. */
export const SimpleMarkdownRenderer = lazyMarkdownRenderer();

/**
 * The markdown editor at a form's field height, its code split out of the page bundle. A `next/dynamic` fallback
 * takes no props, so the height is bound here: the fallback draws the editor's field skeleton at it, and the form
 * passes the same constant as the editor's `height`. Call it once per height, at module level.
 */
export function lazyMarkdownEditor(height: number) {
  return dynamic<MarkdownEditorProps>(() => import('./markdown-editor').then(m => m.MarkdownEditor), {
    ssr: false,
    loading: () => <MarkdownEditorFieldSkeleton height={height} />,
  });
}
