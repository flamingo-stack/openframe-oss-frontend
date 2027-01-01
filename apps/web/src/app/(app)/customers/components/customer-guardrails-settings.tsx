/* oxlint-disable max-lines-per-function -- Over 150 lines in one function since before the limit (2026-11-23). Split
 * it by responsibility when you work on it, and never let it grow. */
'use client';

import type { ApprovalLevel } from '@flamingo-stack/openframe-frontend-core';
import { LoadError, NoData } from '@flamingo-stack/openframe-frontend-core';
import { ShieldCheckIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type ActionRequirement,
  LoadingWhen,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { buildPolicyGroups } from '@/app/(app)/settings/ai-settings/components/guardrails/build-policy-groups';
import { GuardrailsPolicyGroups } from '@/app/(app)/settings/ai-settings/components/guardrails/guardrails-policy-groups';
import { GuardrailsPresetCard } from '@/app/(app)/settings/ai-settings/components/guardrails/guardrails-preset-card';
import {
  type GuardrailsTemplateOption,
  GuardrailsTemplatePicker,
} from '@/app/(app)/settings/ai-settings/components/guardrails/guardrails-template-picker';
import {
  CUSTOM_POLICY_DESCRIPTION,
  CUSTOM_POLICY_TYPE,
} from '@/app/(app)/settings/ai-settings/components/guardrails/guardrails.types';
import {
  applyEditsToRules,
  buildBaseLevels,
  withCategoryEdits,
  withPolicyEdit,
} from '@/app/(app)/settings/ai-settings/components/guardrails/rule-edits';
import {
  useGuardrailsTemplate,
  useGuardrailsTemplates,
  usePrefetchGuardrailsTemplates,
} from '@/app/(app)/settings/ai-settings/components/guardrails/use-guardrails-policies';
import {
  useOrganizationGuardrails,
  useResetOrganizationGuardrails,
  useUpdateOrganizationGuardrails,
} from '@/app/(app)/settings/ai-settings/components/guardrails/use-organization-guardrails';
import { isUnmet } from '@/app/components/access/requirement-tooltip';
import { ConfirmDialog } from '@/app/components/shared/confirm-dialog';
import { aiSettingsHref } from '@/lib/ai-settings-href';
import { CustomerDefaultToggle } from './customer-default-toggle';

/** Imperative API the parent ("Save Customer") drives to persist this block. */
export interface CustomerGuardrailsHandle {
  /** Persists the per-org guardrails selection. No-op when inheriting or unchanged. */
  commit: () => Promise<void>;
}

interface CustomerGuardrailsSettingsProps {
  organizationId: string;
  /**
   * What changing the guardrails needs: Settings Manage, which the backend checks (`usePermissionRequirement`, RBAC).
   * Unmet, the toggle, "Edit Default Guardrails" and the policy are drawn disabled with the reason, and `commit()`
   * writes nothing.
   */
  requires?: ActionRequirement;
}

/** Radio value for the synthetic "Custom" option (the org has no server-side custom template). */
const ORG_CUSTOM_OPTION_ID = 'ORG_CUSTOM';

/**
 * What the user picked this session. `custom.edits` are approval-level
 * overrides diffed against the base TEMPLATE rules — exactly what
 * `updateOrganizationGuardrails` persists.
 */
type OrgGuardrailsSelection =
  | { kind: 'template'; templateId: string }
  | { kind: 'custom'; baseTemplateId: string; edits: Map<string, ApprovalLevel> };

/**
 * "Customer AI Guardrails" tab on the customer edit page. Mirrors the
 * AI-Assistant appearance block: no own Save button — the page's
 * "Save Customer" persists via the `commit()` ref handle. "Use the default
 * guardrails settings" ON means the org inherits the tenant defaults (an
 * existing org policy is reset immediately once the user confirms); OFF edits
 * the org's own policy: a stock preset as-is, or a custom set of per-operation
 * approval overrides on top of one.
 */
export const CustomerGuardrailsSettings = forwardRef<CustomerGuardrailsHandle, CustomerGuardrailsSettingsProps>(
  function CustomerGuardrailsSettingsImpl({ organizationId, requires }, ref) {
    const { toast } = useToast();
    const scoped = useLoadingScope();

    const { guardrails, isLoading: isGuardrailsLoading, error, refetch } = useOrganizationGuardrails(organizationId);
    const {
      templates,
      activeTemplateId,
      isLoading: isTemplatesLoading,
      error: templatesError,
      refetch: refetchTemplates,
    } = useGuardrailsTemplates();
    const { update } = useUpdateOrganizationGuardrails(organizationId);
    const { reset, isPending: isResetting } = useResetOrganizationGuardrails(organizationId);

    const [useDefault, setUseDefault] = useState(true);
    const [selection, setSelection] = useState<OrgGuardrailsSelection | null>(null);
    const [confirmResetOpen, setConfirmResetOpen] = useState(false);
    const readOnly = isUnmet(requires);

    // Org guardrails are always materialized from a stock TEMPLATE — the
    // tenant's own custom policy is not a valid base.
    const stockTemplates = useMemo(() => templates.filter(t => t.type !== CUSTOM_POLICY_TYPE), [templates]);

    // Seed toggle + selection once both queries have loaded: an org with its
    // own policy starts on it (preset or custom), otherwise on the tenant's
    // active preset so unchecking the toggle has a sensible starting point.
    const seededRef = useRef(false);
    useEffect(() => {
      if (seededRef.current || isGuardrailsLoading || isTemplatesLoading || !guardrails || !stockTemplates.length) {
        return;
      }
      seededRef.current = true;

      setUseDefault(guardrails.inheritDefault);
      const fallbackId = (stockTemplates.find(t => t.id === activeTemplateId) ?? stockTemplates[0]).id;
      if (guardrails.inheritDefault) {
        /* oxlint-disable-next-line react/set-state-in-effect -- It seeds the form once, when both reads have
         * answered. From then on the selection is the user's, so it cannot be derived from them. */
        setSelection({ kind: 'template', templateId: fallbackId });
      } else {
        const baseTemplateId = guardrails.sourceTemplate ?? fallbackId;
        setSelection(
          guardrails.overrides.length > 0
            ? {
                kind: 'custom',
                baseTemplateId,
                edits: new Map(guardrails.overrides.map(o => [o.naturalKey, o.approvalLevel])),
              }
            : { kind: 'template', templateId: baseTemplateId },
        );
      }
    }, [isGuardrailsLoading, isTemplatesLoading, guardrails, stockTemplates, activeTemplateId]);

    // Rules preview/editing always renders from the base TEMPLATE's rules
    // (react-query caches make preset switching instant).
    const displayTemplateId = selection
      ? selection.kind === 'template'
        ? selection.templateId
        : selection.baseTemplateId
      : null;
    const {
      template: displayTemplate,
      isLoading: isDetailLoading,
      isSwitching: isTemplateSwitching,
    } = useGuardrailsTemplate(useDefault ? null : displayTemplateId);
    // The presets' rules read ahead while they can be picked: a radio switch shows the new rules at once.
    usePrefetchGuardrailsTemplates(
      stockTemplates.map(t => t.id),
      !useDefault,
    );

    const baseLevels = useMemo(() => buildBaseLevels(displayTemplate?.rules ?? []), [displayTemplate]);

    const editorGroups = useMemo(() => {
      const edits = selection?.kind === 'custom' ? selection.edits : null;
      return buildPolicyGroups(applyEditsToRules(displayTemplate?.rules ?? [], edits));
    }, [displayTemplate, selection]);

    // Inherited view (toggle ON): the org query already returns the effective
    // tenant rules while inheriting.
    const inheritedGroups = useMemo(() => buildPolicyGroups(guardrails?.rules ?? []), [guardrails]);

    const templateOptions = useMemo<GuardrailsTemplateOption[]>(
      () => [
        ...stockTemplates.map(t => ({
          id: t.id,
          label: t.displayName,
          description: t.description,
          isCustom: false,
        })),
        { id: ORG_CUSTOM_OPTION_ID, label: 'Custom', description: CUSTOM_POLICY_DESCRIPTION, isCustom: true },
      ],
      [stockTemplates],
    );

    const selectOption = useCallback((templateId: string) => {
      setSelection(prev => {
        if (templateId !== ORG_CUSTOM_OPTION_ID) return { kind: 'template', templateId };
        if (!prev || prev.kind === 'custom') return prev;
        return { kind: 'custom', baseTemplateId: prev.templateId, edits: new Map() };
      });
    }, []);

    const createCustomPolicyFrom = useCallback((baseTemplateId: string) => {
      setSelection({ kind: 'custom', baseTemplateId, edits: new Map() });
    }, []);

    const setPolicyPermission = useCallback(
      (_categoryId: string, policyId: string, level: ApprovalLevel) => {
        setSelection(prev => {
          if (prev?.kind !== 'custom') return prev;
          return { ...prev, edits: withPolicyEdit(prev.edits, baseLevels, policyId, level) };
        });
      },
      [baseLevels],
    );

    const allCategories = useMemo(() => Array.from(editorGroups.values()).flat(), [editorGroups]);

    const applyCategoryPermission = useCallback(
      (categoryId: string, level: ApprovalLevel) => {
        const category = allCategories.find(c => c.id === categoryId);
        if (!category) return;
        setSelection(prev => {
          if (prev?.kind !== 'custom') return prev;
          return { ...prev, edits: withCategoryEdits(prev.edits, baseLevels, category, level) };
        });
      },
      [allCategories, baseLevels],
    );

    const isDirty = useMemo(() => {
      if (useDefault || !guardrails || !selection) return false;
      if (guardrails.inheritDefault) return true; // creating the org's own policy
      if (selection.kind === 'template') {
        return selection.templateId !== guardrails.sourceTemplate || guardrails.overrides.length > 0;
      }
      if (selection.baseTemplateId !== guardrails.sourceTemplate) return true;
      if (selection.edits.size !== guardrails.overrides.length) return true;
      return guardrails.overrides.some(o => selection.edits.get(o.naturalKey) !== o.approvalLevel);
    }, [useDefault, guardrails, selection]);

    useImperativeHandle(
      ref,
      () => ({
        commit: async () => {
          // Inheriting: an existing org policy was already reset when the user
          // confirmed the toggle, so there is nothing to persist here.
          if (readOnly || useDefault || !selection || !isDirty) return;
          await update(
            selection.kind === 'template'
              ? { templateId: selection.templateId, overrides: [] }
              : {
                  templateId: selection.baseTemplateId,
                  overrides: Array.from(selection.edits, ([naturalKey, approvalLevel]) => ({
                    naturalKey,
                    approvalLevel,
                  })),
                },
          );
        },
      }),
      [readOnly, useDefault, selection, isDirty, update],
    );

    const handleToggle = (checked: boolean) => {
      if (!checked) {
        setUseDefault(false);
        return;
      }
      // Switching back to defaults: confirm first; the org policy is reset on confirm.
      if (guardrails && !guardrails.inheritDefault) {
        setConfirmResetOpen(true);
        return;
      }
      setUseDefault(true);
    };

    // While the guardrails load the block draws itself in a loading scope: the checkbox block's copy for real and its
    // box a skeleton, the default branch below it (the starting state, and most customers use the default), then the
    // preset card and the policy groups each their own skeleton.
    const loading = scoped || isGuardrailsLoading || isTemplatesLoading;

    // The templates list drives seeding, the picker, and preset labels — a
    // failure there would otherwise misrender the org as "using defaults"
    // with a dead picker, so it is as fatal as the org query failing.
    if (!loading && (error || templatesError || !guardrails)) {
      return (
        <LoadError
          message="Couldn't load customer guardrails. The service may be temporarily unavailable."
          onRetry={() => {
            void refetch();
            void refetchTemplates();
          }}
        />
      );
    }

    const activePresetLabel = loading ? '' : templates.find(t => t.id === activeTemplateId)?.displayName || 'None';
    const selectedRadioValue = selection?.kind === 'custom' ? ORG_CUSTOM_OPTION_ID : (selection?.templateId ?? '');

    return (
      <LoadingWhen loading={loading}>
        <div className="flex flex-col gap-[var(--spacing-system-l)]">
          <CustomerDefaultToggle
            id="use-default-guardrails"
            label="Use the default AI-Assistant guardrails"
            description="Inherits all guardrail settings from your global configuration."
            checked={useDefault}
            onCheckedChange={handleToggle}
            editLabel="Edit Default Guardrails"
            editHref={aiSettingsHref({ tab: 'guardrails', edit: true })}
            requires={requires}
          />

          {useDefault ? (
            <>
              <GuardrailsPresetCard label={activePresetLabel} muted />
              {(loading || inheritedGroups.size > 0) && <GuardrailsPolicyGroups groups={inheritedGroups} />}
            </>
          ) : (
            <>
              <GuardrailsTemplatePicker
                options={templateOptions}
                value={selectedRadioValue}
                onSelect={selectOption}
                disabled={readOnly}
                onCreateCustomPolicyFrom={createCustomPolicyFrom}
              />

              {!isDetailLoading && editorGroups.size === 0 ? (
                <NoData
                  icon={<ShieldCheckIcon />}
                  title="This policy template has no rules"
                  className="py-[var(--spacing-system-xxl)]"
                />
              ) : (
                // The template's rules load on a preset switch: the groups draw their own skeleton meanwhile.
                <LoadingWhen loading={isDetailLoading}>
                  <GuardrailsPolicyGroups
                    switching={isTemplateSwitching}
                    groups={editorGroups}
                    // Not while the previous preset's rules stand in for the new ones.
                    editMode={selection?.kind === 'custom' && !isTemplateSwitching && !readOnly}
                    onPolicyPermissionChange={setPolicyPermission}
                    onCategoryPermissionChange={applyCategoryPermission}
                  />
                </LoadingWhen>
              )}
            </>
          )}

          <ConfirmDialog
            open={confirmResetOpen}
            onOpenChange={setConfirmResetOpen}
            title="Default Guardrails"
            description="The custom guardrails for this customer will be removed. They will follow the tenant default guardrails instead."
            confirmLabel="Use default"
            variant="destructive"
            isPending={isResetting}
            pendingLabel="Removing..."
            onConfirm={async () => {
              try {
                await reset();
                setUseDefault(true);
                setConfirmResetOpen(false);
                toast({
                  title: 'Saved',
                  description: 'Customer now follows the default guardrails',
                  variant: 'success',
                });
              } catch (err) {
                toast({
                  title: 'Save failed',
                  description: err instanceof Error ? err.message : 'Failed to remove the custom guardrails',
                  variant: 'destructive',
                });
              }
            }}
          />
        </div>
      </LoadingWhen>
    );
  },
);
CustomerGuardrailsSettings.displayName = 'CustomerGuardrailsSettings';
