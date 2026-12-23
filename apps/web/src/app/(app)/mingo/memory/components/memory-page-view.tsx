'use client';

import { PlusCircleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { LoadError, PageLayout } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { notFound } from 'next/navigation';
import { ContentErrorBoundary } from '@/app/components/shared';
import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { loadErrorProps } from '@/lib/query-state';
import { ApprovalRulesPanel } from './approval-rules-panel';
import { MemoryPanel } from './memory-panel';

const TITLE = 'Memory';
const SUBTITLE = 'What Mingo keeps between chats: the rules people give it, and the notes it writes itself.';

/** Mingo › Memory (brief 5.1): every fact the viewer may see. Behind its flag: off is a 404, unanswered is loading. */
export function MemoryPageView() {
  const gate = useFeatureFlagGate('ai-mingo-conversation-memory-management');
  // Add Rule writes to Memory (Manage on Mingo, RBAC): drawn disabled with the reason without it.
  const manage = usePermissionRequirement('MINGO_MANAGE');
  if (gate === 'off') {
    notFound();
  }

  return (
    <div className="px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]">
      <ContentErrorBoundary
        fallback={(retry, state) => (
          <PageLayout title={TITLE}>
            {/* The negative margin cancels core `ErrorState`'s own padding. */}
            <div className="-m-[var(--spacing-system-lf)]">
              <LoadError {...loadErrorProps(state.isOffline, "Couldn't load Mingo's memory.", retry)} />
            </div>
          </PageLayout>
        )}
      >
        <MemoryPanel
          storageKey="mingo-memory"
          loading={gate === 'loading'}
          frame={({ addRule, content }) => (
            <PageLayout
              title={TITLE}
              subtitle={SUBTITLE}
              actions={
                addRule
                  ? [
                      {
                        label: 'Add Rule',
                        variant: 'outline',
                        onClick: addRule,
                        icon: <PlusCircleIcon className="h-5 w-5 text-ods-text-secondary" />,
                        requires: manage,
                      },
                    ]
                  : []
              }
              actionsVariant="icon-buttons"
            >
              {content}
              {gate === 'on' && <ApprovalRulesPanel />}
            </PageLayout>
          )}
        />
      </ContentErrorBoundary>
    </div>
  );
}
