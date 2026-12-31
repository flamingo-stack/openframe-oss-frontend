'use client';
'use no memo';

import { NotFoundError, PageLayout } from '@flamingo-stack/openframe-frontend-core';
import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { SCRIPT_SHELL_TYPES } from '@flamingo-stack/openframe-frontend-core/components/features';
import { type PageActionButton, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useCallback, useLayoutEffect, useMemo, useState } from 'react';
import { Controller, type UseFormReturn } from 'react-hook-form';
import { graphql, useLazyLoadQuery, useMutation } from 'react-relay';
import type { editScriptPageRunTestMutation } from '@/__generated__/editScriptPageRunTestMutation.graphql';
import type { scriptDetailRelayQuery as ScriptDetailQueryType } from '@/__generated__/scriptDetailRelayQuery.graphql';
import { ContentErrorBoundary, NO_ITEMS, useRetryKey } from '@/app/components/shared';
import { EntityTagPicker } from '@/app/components/shared/tags';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { useSeedForm } from '@/app/hooks/use-seed-form';
import { TagEntityType } from '@/generated/schema-enums';
import { scriptDetailRelayQuery } from '@/graphql/scripts/script-detail-relay';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { routes } from '@/lib/routes';
import type { EditScriptFormData } from '../../shared/types/edit-script.types';
import { relayScriptToForm, shellToEnum } from '../../shared/utils/script-mappers';
import { useEditScriptForm } from '../hooks/use-edit-script-form';
import type { ScriptDetailData } from '../types/script-detail.types';
import { ScriptFormFields } from './script-form-fields';
import { ScriptLevel } from './script-level';
import { type TestScriptExecution, TestScriptExecutionModal } from './test-script-execution-modal';
import { type SelectedTestDevice, TestScriptModal } from './test-script-modal';

const runTestMutation = graphql`
  mutation editScriptPageRunTestMutation($input: BatchRunCommandInput!) {
    batchRunCommand(input: $input) {
      executionId
    }
  }
`;

interface ScriptTag {
  id: string;
  key: string;
}

interface ScriptFieldsProps {
  form: UseFormReturn<EditScriptFormData>;
  showErrors: boolean;
  /**
   * Locks every control. This is what the page looks like while the script is in
   * flight: the real fields, in the exact geometry they will keep, with nothing
   * in them yet — so there is no placeholder to swap and the editor mounts once.
   */
  disabled?: boolean;
  /** The script's own tags, so the picker paints them before its own query lands. */
  initialTags?: ReadonlyArray<ScriptTag>;
}

/**
 * The form fields, v2-configured — one place for both the create page and the
 * edit page, and for the edit page's loading state, which is this same tree with
 * `disabled` on.
 *
 * The tag picker carries its OWN boundary: the tag list is a second query, and it
 * has no reason to hold up the field it sits between.
 */
function ScriptFields({ form, showErrors, disabled = false, initialTags = NO_ITEMS }: ScriptFieldsProps) {
  return (
    <ScriptFormFields
      form={form}
      shellTypes={SCRIPT_SHELL_TYPES}
      hideCategory
      showErrors={showErrors}
      disabled={disabled}
      tagsField={
        <Controller
          name="tag_ids"
          control={form.control}
          render={({ field }) => (
            <EntityTagPicker
              entityType={TagEntityType.SCRIPT}
              selectedIds={field.value}
              onChange={field.onChange}
              initialTags={initialTags}
              deletable
              disabled={disabled}
              entityLabel="script"
            />
          )}
        />
      }
    />
  );
}

/** What the page knows about the record it is editing. */
type ScriptRecordState =
  | { status: 'loading' }
  | { status: 'missing' }
  | { status: 'ready'; values: EditScriptFormData | null; tags: ReadonlyArray<ScriptTag> };

const RECORD_LOADING: ScriptRecordState = { status: 'loading' };
/** The create page owns no record: nothing to seed, and the form is live at once. */
const RECORD_NOT_NEEDED: ScriptRecordState = { status: 'ready', values: null, tags: NO_ITEMS };

interface ScriptRecordFieldsProps {
  scriptId: string | null;
  record: ScriptRecordState;
  onResolved: (state: ScriptRecordState) => void;
  form: UseFormReturn<EditScriptFormData>;
  showErrors: boolean;
}

/**
 * The form's fields with the record they edit, with their own boundary. The
 * loader suspends on the record; until it lands the reader draws the form in the
 * loading scope (each field its own skeleton), and once the record is seeded the
 * same fields unlock. A script that could not be read is an error in the
 * fields' place: the title and what the form holds stay.
 */
function ScriptRecordFields(props: ScriptRecordFieldsProps) {
  return (
    <ContentErrorBoundary label="EditScript" message="Couldn't load this script.">
      <ScriptRecordFieldsBody {...props} />
    </ContentErrorBoundary>
  );
}

function ScriptRecordFieldsBody(props: ScriptRecordFieldsProps) {
  return (
    <LoadingSuspense label="Loading script" className="contents">
      <ScriptRecordFieldsReader {...props} />
    </LoadingSuspense>
  );
}

function ScriptRecordFieldsReader({ scriptId, record, onResolved, form, showErrors }: ScriptRecordFieldsProps) {
  // In a loading scope (its boundary's fallback, or an outer loading state) it draws itself with no data and runs no read.
  const waiting = useLoadingScope();
  const level = scriptId ? <ScriptLevel scriptId={scriptId} record={waiting ? RECORD_LOADING : record} /> : null;
  if (waiting) {
    return (
      <>
        {level}
        <ScriptFields form={form} showErrors={false} disabled />
      </>
    );
  }
  return (
    <>
      {level}
      {scriptId && <ScriptRecordLoader scriptId={scriptId} onResolved={onResolved} />}
      {record.status === 'missing' ? (
        <NotFoundError message="Script not found" />
      ) : (
        <ScriptFields
          form={form}
          showErrors={showErrors}
          disabled={record.status !== 'ready'}
          initialTags={record.status === 'ready' ? record.tags : NO_ITEMS}
        />
      )}
    </>
  );
}

interface ScriptRecordLoaderProps {
  scriptId: string;
  onResolved: (state: ScriptRecordState) => void;
}

/**
 * The page's data island — and it renders NOTHING.
 *
 * While it suspends, the page's form draws itself in a loading scope (the
 * boundary's fallback); once the answer lands the same fields unlock. It reads
 * the script and hands it up; the page writes it into the form (see
 * `useSeedForm` for why the WRITE cannot happen here).
 *
 * The alternative — the fields inside the boundary and a skeleton in the
 * fallback — costs a full remount of the field column on arrival, the editor
 * included, and a second copy of the form's markup to keep in step.
 */
function ScriptRecordLoader({ scriptId, onResolved }: ScriptRecordLoaderProps) {
  const data = useLazyLoadQuery<ScriptDetailQueryType>(
    scriptDetailRelayQuery,
    { id: scriptId },
    { fetchPolicy: 'store-and-network', fetchKey: useRetryKey() },
  );
  const script: ScriptDetailData | null = data.script;

  const values = useMemo(() => (script ? relayScriptToForm(script) : null), [script]);
  const tags = useMemo(() => script?.tags?.map(t => ({ id: t.id, key: t.key })) ?? NO_ITEMS, [script]);

  // Layout effect: the page seeds and unlocks the fields before the paint, so a
  // script Relay already had in its store is simply there.
  useLayoutEffect(() => {
    onResolved(values ? { status: 'ready', values, tags } : { status: 'missing' });
  }, [values, tags, onResolved]);

  return null;
}

// A test run has no scriptId, so it is only in the logs, never in the script's Execution History.
// A new tab keeps unsaved script edits.
function openExecutionLogs() {
  window.open(routes.logs.page, '_blank', 'noopener,noreferrer');
}

/**
 * The page around the fields: the title, the action bar and the
 * form instance itself. None of it reads the script, so all of it paints on the
 * first render and none of it is ever replaced by a placeholder.
 */
function EditScriptForm({ scriptId }: { scriptId: string | null }) {
  const isEditMode = Boolean(scriptId);
  const { toast } = useToast();

  const { form, isSubmitting, handleSave } = useEditScriptForm({ scriptId, isEditMode });
  // RBAC: the page needs Manage on Script library (its layout); Test Script runs the body on a device, which needs
  // Manage on Script runs too.
  const testRequires = usePermissionRequirement('SCRIPT_RUNS_MANAGE');

  // ONLY Save reveals inline errors. The form validates on every change, but
  // painting a half-filled form red before the user has claimed to be done is
  // premature — Test reports its own missing prerequisites in a toast instead.
  const [showErrors, setShowErrors] = useState(false);

  // Nothing to wait for when creating. When editing, the loader below reports in
  // as soon as the script is there; until then the fields are locked, and so are
  // Save and Test — they would otherwise act on an empty form and answer a page
  // that is still loading with complaints about fields nobody has seen.
  const [record, setRecord] = useState<ScriptRecordState>(isEditMode ? RECORD_LOADING : RECORD_NOT_NEEDED);
  const isRecordReady = record.status === 'ready';

  // Seeded HERE rather than in the island that fetched it: this is the component
  // that owns the form, so its layout effect runs after every field below has
  // subscribed. See `useSeedForm`.
  useSeedForm(form, record.status === 'ready' ? record.values : null);

  // The platforms as of the moment Test was pressed — the picker filters devices
  // by them, and their presence is also what holds the modal open. Captured
  // rather than watched: a `watch` at this level would re-render the whole page
  // on every platform toggle.
  const [testPlatforms, setTestPlatforms] = useState<string[] | null>(null);
  const [testExecution, setTestExecution] = useState<TestScriptExecution | null>(null);
  const [commitRunTest, isDispatchingTest] = useMutation<editScriptPageRunTestMutation>(runTestMutation);

  const handleSaveClick = useCallback(() => {
    setShowErrors(true);
    handleSave();
  }, [handleSave]);

  const closeTestModal = useCallback(() => setTestPlatforms(null), []);

  const validateTestPrereqs = useCallback(async () => {
    // Trigger every runnable prerequisite (incl. platforms) so each sets/clears its
    // own inline error via the resolver — Save's full-schema validation is a superset.
    const [shellOk, bodyOk, platformsOk, timeoutOk] = await Promise.all([
      form.trigger('shell'),
      form.trigger('script_body'),
      form.trigger('supported_platforms'),
      form.trigger('default_timeout'),
    ]);

    const missing: string[] = [];
    if (!shellOk) {
      missing.push('a shell type');
    }
    if (!bodyOk) {
      missing.push('script content');
    }
    if (!platformsOk) {
      missing.push('a supported platform');
    }
    if (!timeoutOk) {
      missing.push('a valid timeout');
    }

    if (missing.length > 0) {
      toast({
        title: 'Cannot test yet',
        description: `Add ${missing.join(', ')} before testing the script.`,
        variant: 'destructive',
      });
      return false;
    }
    return true;
  }, [form, toast]);

  const handleOpenTest = useCallback(async () => {
    // Deliberately does NOT flip `showErrors`: Test is not a save attempt, and
    // its own toast already names what is missing. The `trigger` calls inside
    // still run — they keep RHF's error state current for the eventual Save.
    if (await validateTestPrereqs()) {
      setTestPlatforms(form.getValues('supported_platforms'));
    }
  }, [validateTestPrereqs, form]);

  const handleDeviceSelected = useCallback(
    async (device: SelectedTestDevice) => {
      // Prereqs were validated before the picker opened; re-check defensively in
      // case the form changed while it was open.
      if (!(await validateTestPrereqs())) {
        setTestPlatforms(null);
        return;
      }
      const values = form.getValues();

      const showError = (error: unknown) => {
        toast({
          title: 'Test failed',
          description: getRelayErrorMessage(error, 'Failed to dispatch test'),
          variant: 'destructive',
        });
      };

      commitRunTest({
        variables: {
          input: {
            machineIds: [device.machineId],
            shell: shellToEnum(values.shell),
            command: values.script_body,
            privilegeLevel: values.run_as_user ? 'USER' : 'ADMIN',
            timeoutSeconds: values.default_timeout,
          },
        },
        onCompleted: (response, errors) => {
          const executionId = response.batchRunCommand?.executionId;
          if (errors?.length || !executionId) {
            showError({ source: { errors } });
            return;
          }
          setTestExecution({
            machineId: device.machineId,
            deviceName: device.deviceName,
            executionId,
            scriptName: values.name || 'Script',
            timeoutSeconds: values.default_timeout,
          });
        },
        onError: showError,
      });
    },
    [form, commitRunTest, toast, validateTestPrereqs],
  );

  const actions = useMemo<PageActionButton[]>(
    () => [
      {
        label: 'Test Script',
        onClick: handleOpenTest,
        variant: 'outline' as const,
        disabled: !isRecordReady || isDispatchingTest,
        requires: testRequires,
      },
      {
        label: 'Save Script',
        onClick: handleSaveClick,
        variant: 'accent' as const,
        disabled: !isRecordReady || isSubmitting,
        loading: isSubmitting,
      },
    ],
    [handleSaveClick, isSubmitting, handleOpenTest, isRecordReady, isDispatchingTest, testRequires],
  );

  return (
    <>
      <PageLayout
        title={isEditMode ? 'Edit Script' : 'New Script'}
        breadcrumbs={[]}
        actions={actions}
        // Form page: on mobile the actions belong in the fixed bottom bar, in
        // reach of the thumb — not folded into the header's "..." menu. Test +
        // Save already fill that bar, so no separate Cancel.
        actionsVariant="primary-buttons"
        className="px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]"
      >
        <ScriptRecordFields
          scriptId={scriptId}
          record={record}
          onResolved={setRecord}
          form={form}
          showErrors={showErrors}
        />
      </PageLayout>

      <TestScriptModal
        isOpen={testPlatforms !== null}
        onClose={closeTestModal}
        onDeviceSelected={handleDeviceSelected}
        supportedPlatforms={testPlatforms ?? NO_ITEMS}
      />

      {testExecution && (
        <TestScriptExecutionModal
          key={testExecution.executionId}
          execution={testExecution}
          onClose={() => setTestExecution(null)}
          onViewLogs={openExecutionLogs}
        />
      )}
    </>
  );
}

/**
 * Create + edit page for a script (v2, Relay).
 *
 * Keyed by id: the router reuses this route segment when only `?id=` changes, so
 * without the key a hop from script A to B would keep A's form state.
 */
export function EditScriptPage({ scriptId }: { scriptId: string | null }) {
  return <EditScriptForm key={scriptId ?? 'new'} scriptId={scriptId} />;
}
