/* oxlint-disable max-lines -- Over 300 lines since before the limit (2026-11-23). Split it by responsibility when you
 * work on it, and never let it grow. */
/* oxlint-disable max-lines-per-function -- Over 150 lines in one function since before the limit (2026-11-23). Split
 * it by responsibility when you work on it, and never let it grow. */
'use client';
'use no memo';

import {
  Autocomplete,
  FileUpload,
  Input,
  Label,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useCallback, useEffect, useMemo } from 'react';
import { Controller, type UseFormReturn, useWatch } from 'react-hook-form';
import { lazyMarkdownEditor } from '@/app/components/shared/lazy-markdown';
import { AssignmentsField } from '@/components/assignments';
import { getFullImageUrl } from '@/lib/image-url';
import { nativeFilePicker, type UploadSource } from '@/lib/native-files';
import type { TicketPrefill } from '@/lib/routes';
import { CREATION_SOURCE } from '../../constants';
import { useAssigneeOptions } from '../../hooks/use-assignee-options';
import type { useTempAttachments } from '../../hooks/use-temp-attachments';
import type { AvatarOption } from '../../hooks/use-ticket-options';
import { EditRequesterField } from '../../requester/edit-requester-field';
import { RequesterField, useRequesterPick } from '../../requester/requester-field';
import { RequesterMismatch } from '../../requester/requester-mismatch';
import { useTicketStatusesQuery } from '../../statuses/hooks/use-ticket-statuses-query';
import type { CreateTicketFormData } from '../../types/create-ticket.types';
import type { Ticket } from '../../types/ticket.types';
import { resolveCurrentStatus } from '../../utils/resolve-current-status';
import { isStatusLockedByPendingApproval, STATUS_LOCKED_BY_APPROVAL_REASON } from '../../utils/status-lock';
import { TICKET_STATUS_KIND } from '../../utils/ticket-statistics';
import { withOption } from '../../utils/with-option';
import { AssignOthersReason } from '../assign-others-reason';
import { avatarStartAdornment, renderAvatarOption } from '../avatar-autocomplete';
import { renderStatusOption, type StatusOption, statusStartAdornment } from '../status-autocomplete';
import { TicketDescription } from '../ticket-description';
import { TicketCustomerField } from './ticket-customer-field';
import { TicketDeviceField } from './ticket-device-field';
import { TicketTagsManager } from './ticket-tags-manager';
import { useCustomerDeviceOptions } from './use-customer-device-options';

/** The editor's height: the field the form draws and the skeleton its code-split loader draws. */
const TICKET_DESCRIPTION_EDITOR_HEIGHT = 500;
const MarkdownEditor = lazyMarkdownEditor(TICKET_DESCRIPTION_EDITOR_HEIGHT);

const renderAssigneeOption = renderAvatarOption('round');

interface TicketFormFieldsProps {
  form: UseFormReturn<CreateTicketFormData>;
  tempAttachments: ReturnType<typeof useTempAttachments>;
  isFaeForm?: boolean;
  isEditMode?: boolean;
  /** Edit mode: the form was seeded from the ticket. */
  ticketLoaded?: boolean;
  ticket?: Ticket;
  /** Create-mode starting values — their customer/device get pinned into the pickers like the ticket's own. */
  prefill?: TicketPrefill;
}

export function TicketFormFields({
  form,
  tempAttachments,
  isFaeForm = false,
  isEditMode = false,
  ticketLoaded = false,
  ticket,
  prefill,
}: TicketFormFieldsProps) {
  const { control, setValue } = form;
  const requester = useRequesterPick(form, prefill);

  // `useWatch`, not `form.watch`: a render-level `watch` re-renders the
  // `useForm` owner (the whole page) on every change of the field.
  const selectedOrgId = useWatch({ control, name: 'organizationId' });
  const selectedDeviceId = useWatch({ control, name: 'deviceId' });
  const selectedAssigneeId = useWatch({ control, name: 'assignedTo' });
  const lockOrgAndDevice = isEditMode && !!selectedDeviceId;
  const { customers, devices } = useCustomerDeviceOptions({ organizationId: selectedOrgId, ticket, prefill });

  const ticketAssignee = useMemo<AvatarOption | null>(() => {
    if (ticket?.assignedTo) {
      return {
        value: ticket.assignedTo,
        label: ticket.assignedName || ticket.assignedTo,
        imageUrl: getFullImageUrl(ticket.assigneeImage?.imageUrl, ticket.assigneeImage?.hash),
      };
    }
    if (prefill?.assigneeId) {
      return { value: prefill.assigneeId, label: prefill.assigneeName || prefill.assigneeId };
    }
    return null;
  }, [ticket, prefill]);
  // The picked assignee is asked for by id, so it keeps its label when a search
  // moves it off the page.
  const assigneeOptions = useAssigneeOptions({
    selfFirst: true,
    selectedIds: [selectedAssigneeId],
    // A label that is only the id is no name.
    known: ticketAssignee?.label === ticketAssignee?.value ? null : ticketAssignee,
    ownRow: 'Assign to me',
  });
  // The ticket's own assignee from its snapshot: a label before the lookup answers. Not offered where the list is
  // refused: the field then lists only oneself and says why.
  const peopleRefused = assigneeOptions.selectedOptions !== undefined;
  const assigneeOptionsList = useMemo(
    () => (peopleRefused ? assigneeOptions.options : withOption(assigneeOptions.options, ticketAssignee)),
    [peopleRefused, assigneeOptions.options, ticketAssignee],
  );

  const statusesQuery = useTicketStatusesQuery({ enabled: true });
  const statusOptions = useMemo<StatusOption[]>(() => {
    if (isEditMode) {
      const current = resolveCurrentStatus(ticket, statusesQuery.data?.snapshot);
      const transitions = ticket?.availableTransitions ?? [];
      const byId = new Map<string, StatusOption>();
      if (current) byId.set(current.id, { label: current.name, value: current.id, color: current.color });
      for (const t of transitions) byId.set(t.id, { label: t.name, value: t.id, color: t.color });
      return [...byId.values()];
    }
    // New ticket: custom statuses plus TECH_REQUIRED — the one system status the backend
    // allows tickets to be created in (createTicket rejects the other system statuses).
    return (statusesQuery.data?.snapshot ?? [])
      .filter(s => !s.isSystem || s.kind === TICKET_STATUS_KIND.TECH_REQUIRED)
      .map(s => ({ label: s.name, value: s.id, color: s.color }));
  }, [isEditMode, ticket, statusesQuery.data]);

  // Tech Required + pending approval: the server rejects any transition, so
  // the status field is locked with the reason in a tooltip.
  const isStatusLocked =
    isEditMode &&
    isStatusLockedByPendingApproval({
      statusKind: ticket?.statusDefinition?.kind,
      pendingApproval: ticket?.pendingApproval,
    });

  const selectedStatusId = useWatch({ control, name: 'statusId' });
  // New ticket: pre-select the first CUSTOM status once options load (Tech Required is
  // selectable but must not become the default).
  const defaultStatusId = statusesQuery.data?.customStatuses[0]?.id;
  useEffect(() => {
    if (!isEditMode && !selectedStatusId && defaultStatusId) {
      setValue('statusId', defaultStatusId);
    }
  }, [isEditMode, selectedStatusId, defaultStatusId, setValue]);
  const isEmailTicket = ticket?.creationSource === CREATION_SOURCE.EMAIL;
  const renderPreview = useCallback(
    (source: string) => (
      <div className="custom-preview-wrapper" style={{ height: '100%', overflow: 'auto' }}>
        <TicketDescription content={source} plainText={isEmailTicket} />
      </div>
    ),
    [isEmailTicket],
  );

  const handleFilesAdded = (files: UploadSource | UploadSource[] | undefined) => {
    if (!files) return;
    const fileArray = Array.isArray(files) ? files : [files];
    for (const file of fileArray) {
      tempAttachments.uploadFile(file);
    }
  };

  // Map 'existing' status to 'uploaded' for the FileUpload component
  const managedFiles = useMemo(
    () =>
      tempAttachments.files.map(f => ({
        id: f.id,
        fileName: f.fileName,
        fileSize: f.fileSize,
        contentType: f.contentType,
        status: (f.status === 'existing' ? 'uploaded' : f.status) as 'uploading' | 'uploaded' | 'error',
        error: f.error,
      })),
    [tempAttachments.files],
  );

  return (
    <>
      {/* Title */}
      <Controller
        name="title"
        control={control}
        render={({ field, fieldState }) => (
          <div>
            <Label className="text-ods-text-primary text-h4">Title</Label>
            <Input
              type="text"
              value={field.value}
              onChange={field.onChange}
              placeholder="Enter Ticket Name Here"
              error={fieldState.error?.message}
              invalid={!!fieldState.error}
            />
          </div>
        )}
      />

      {/* Organization, Device, Assigned, Status, Requester — 4-column grid (2 on mobile) */}
      <div className="grid grid-cols-2 gap-6 content-lg:grid-cols-4">
        <TicketCustomerField
          form={form}
          customers={customers}
          disabled={isFaeForm || lockOrgAndDevice}
          onCustomerChange={requester.afterCustomerChange}
        />

        <TicketDeviceField
          form={form}
          devices={devices}
          hasCustomer={!!selectedOrgId}
          disabled={isFaeForm || lockOrgAndDevice}
        >
          {!isEditMode && <RequesterMismatch form={form} requester={requester} />}
        </TicketDeviceField>

        <Controller
          name="assignedTo"
          control={control}
          render={({ field }) => {
            const selectedAssignee = (assigneeOptions.selectedOptions ?? assigneeOptionsList).find(
              o => o.value === field.value,
            );
            return (
              <AssignOthersReason requires={assigneeOptions.requires}>
                {describedBy => (
                  <Autocomplete
                    label="Assigned"
                    labelVariant="large"
                    options={assigneeOptionsList}
                    selectedOptions={assigneeOptions.selectedOptions}
                    noOptionsText={assigneeOptions.noOptionsText}
                    value={field.value ?? null}
                    onChange={field.onChange}
                    onInputChange={assigneeOptions.onSearchChange}
                    placeholder="Select Assignee"
                    loading={assigneeOptions.isLoading}
                    disableClientFilter
                    startAdornment={avatarStartAdornment(selectedAssignee, 'round')}
                    renderOption={renderAssigneeOption}
                    aria-describedby={describedBy}
                  />
                )}
              </AssignOthersReason>
            );
          }}
        />

        {/* Status — custom-status lifecycle */}
        <Controller
          name="statusId"
          control={control}
          render={({ field, fieldState }) => {
            const selectedStatus = statusOptions.find(o => o.value === field.value);
            const statusField = (
              <Autocomplete
                label="Status"
                labelVariant="large"
                options={statusOptions}
                value={field.value ?? null}
                onChange={val => field.onChange(val)}
                placeholder="Select Status"
                loading={!isEditMode && statusesQuery.isLoading}
                disabled={isFaeForm || isStatusLocked}
                error={fieldState.error?.message}
                invalid={!!fieldState.error}
                startAdornment={statusStartAdornment(selectedStatus)}
                renderOption={renderStatusOption}
              />
            );
            if (!isStatusLocked) return statusField;
            return (
              <TooltipProvider delayDuration={0}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <div className="cursor-not-allowed">{statusField}</div>
                  </TooltipTrigger>
                  <TooltipContent>{STATUS_LOCKED_BY_APPROVAL_REASON}</TooltipContent>
                </Tooltip>
              </TooltipProvider>
            );
          }}
        />

        {isEditMode ? (
          <EditRequesterField
            form={form}
            organizationId={selectedOrgId ?? null}
            requester={requester}
            ticket={ticket}
            ready={ticketLoaded}
          />
        ) : (
          <RequesterField
            form={form}
            organizationId={selectedOrgId ?? null}
            requester={requester}
            onCustomerPicked={customer => customers.pin({ value: customer.organizationId, label: customer.name })}
            onDevicePicked={devices.pin}
          />
        )}
      </div>

      {/* Tags */}
      <Controller
        name="tagIds"
        control={control}
        render={({ field }) => <TicketTagsManager selectedIds={field.value} onChange={val => field.onChange(val)} />}
      />

      {/* File Upload — managed mode with temp attachments */}
      <FileUpload
        onChange={handleFilesAdded}
        pickFiles={nativeFilePicker({ multiple: true })}
        managedFiles={managedFiles}
        onRemoveManagedFile={tempAttachments.removeFile}
        multiple
        label="Upload Files"
        description="(Click Here or Drag and Drop)"
      />

      {/* Description — Markdown Editor */}
      <Controller
        name="description"
        control={control}
        render={({ field }) => (
          <MarkdownEditor
            value={field.value}
            onChange={field.onChange}
            placeholder="Ticket Description"
            height={TICKET_DESCRIPTION_EDITOR_HEIGHT}
            renderPreview={renderPreview}
            disabled={isFaeForm}
          />
        )}
      />

      <Controller
        name="assignments"
        control={control}
        render={({ field }) => (
          <AssignmentsField
            value={field.value ?? {}}
            onChange={field.onChange}
            // INSIGHT is not pickable: the row shows the incident the ticket is filed from (seeded from the prefill).
            enabledTypes={['ORGANIZATION', 'DEVICE', 'KNOWLEDGE_ARTICLE', 'INSIGHT']}
          />
        )}
      />
    </>
  );
}
