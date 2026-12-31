'use client';

import { type PageActionButton, PageLayout } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import { recordLevels } from '@/app/components/shared/record-levels';
import { routes } from '@/lib/routes';

/** The label of the button that mints a connection's consent link (the New form and the Connect form's domain edit). */
export const GENERATE_LINK_LABEL = 'Generate Connection Link';

/**
 * Save in the title bar before it can act (no record, or a step before the connect step): drawn, locked. A form's
 * live Save spreads it and sets its own handler and state, so the label is written once.
 */
export const SAVE_PLACEHOLDER: PageActionButton = { label: 'Save Integration', variant: 'accent', disabled: true };

/** The integration a form is for: its level in the breadcrumbs, a bar while it is read, none when it is not there. */
export interface TenantOfForm {
  id: string;
  name?: string;
  loading?: boolean;
}

/**
 * The frame of every tenant integration form (New, Connect, Edit, Reconnect): the title, its breadcrumbs (live
 * while the record loads) and Save in the title bar, the placeholder until the page has a live one.
 */
export function TenantFormFrame({
  title,
  tenant,
  actions = [SAVE_PLACEHOLDER],
  children,
}: {
  title: string;
  /** Left out on the New form, which has no integration yet. */
  tenant?: TenantOfForm;
  actions?: PageActionButton[];
  children: ReactNode;
}) {
  const levels = tenant
    ? recordLevels(
        routes.cloudTenantManagement.details(tenant.id),
        tenant.name ? { name: tenant.name } : null,
        !!tenant.loading,
      )
    : [];
  return (
    <PageLayout title={title} breadcrumbs={levels} actions={actions} actionsVariant="primary-buttons">
      {children}
    </PageLayout>
  );
}
