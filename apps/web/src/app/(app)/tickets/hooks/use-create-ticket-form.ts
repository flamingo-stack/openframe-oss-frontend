'use client';
'use no memo';

import { leavePage } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { type FieldErrors, useForm, type UseFormReturn, useWatch } from 'react-hook-form';
import { isOptimisticTagId } from '@/app/components/shared/tags';
import { useCustomerLimit } from '@/app/hooks/use-customer-limit';
import { assignedTargetIds, useApplyAssignmentsDiff, useAssignedItems } from '@/components/assignments';
import { EVENT_SUBTYPE, trackDashboardActivity } from '@/lib/analytics';
import { apiClient } from '@/lib/api-client';
import { collectFormErrorMessages } from '@/lib/collect-form-error-messages';
import { queryState } from '@/lib/query-state';
import { routes, type TicketPrefill } from '@/lib/routes';
import { useAuthStore } from '@/stores';
import { API_ENDPOINTS, CREATION_SOURCE, MAX_TICKET_DEVICES } from '../constants';
import { GET_TICKET_QUERY } from '../queries/ticket-queries';
import { RequesterRefusedError } from '../requester/use-ticket-requester';
import { useTicketStatusesQuery } from '../statuses/hooks/use-ticket-statuses-query';
import { type CreateTicketFormData, ticketFormSchema } from '../types/create-ticket.types';
import type { Ticket } from '../types/ticket.types';
import type { GraphQlResponse } from '../utils/graphql';
import { extractGraphQlData } from '../utils/graphql';
import { isResolvedStatusId } from '../utils/is-resolved-status';
import { ticketsQueryKeys } from '../utils/query-keys';
import { resolveCurrentStatus } from '../utils/resolve-current-status';
import { useCreateTicket } from './use-create-ticket';
import { useIncidentGroupDevices } from './use-incident-group-devices';
import { useTempAttachments } from './use-temp-attachments';
import { useTransitionTicket } from './use-transition-ticket';
import { useUpdateTicket } from './use-update-ticket';

interface UseCreateTicketFormOptions {
  ticketId?: string | null;
  /** Create-mode starting values (the page passes none in edit mode, where the ticket itself prefills). */
  prefill?: TicketPrefill;
}

/** Why the form cannot be saved: not every field draws its own error (the description, the tags). */
function cannotSaveToast(errors: FieldErrors<CreateTicketFormData>) {
  const messages = collectFormErrorMessages(errors);
  return {
    title: 'Cannot save yet',
    description: messages.length > 0 ? messages.join(', ') : 'Please review the fields.',
    variant: 'destructive' as const,
  };
}

type FormAssignments = NonNullable<CreateTicketFormData['assignments']>;

/** The incident group a new ticket is filed from, fixed on mount as the form's defaults are. */
interface IncidentOrigin {
  /** The RAW group id; undefined for a ticket filed from anywhere else. */
  groupId: string | undefined;
  /** The form opened with the incident row. An incident whose findings are all gone opens it with none. */
  openedWithRow: boolean;
}

const NOT_FROM_INCIDENT_GROUP: IncidentOrigin = { groupId: undefined, openedWithRow: false };

/** A new ticket filed from an incident group is linked to it while the row it opened with is kept, or with none. */
function linksIncidentGroup(incidentRow: FormAssignments['INSIGHT'], origin: IncidentOrigin): boolean {
  return !!origin.groupId && (!origin.openedWithRow || !!incidentRow?.length);
}

/**
 * A new ticket filed from an incident group: the group's devices lead the
 * Assigned Devices row once they load, ahead of any picked meanwhile, unless
 * the incident row was removed first. A failed read says so once and leaves the
 * row to the user. Answers whether Save still waits for the devices, which it
 * no longer does once the incident row is gone.
 */
function useIncidentDevicesSeed(form: UseFormReturn<CreateTicketFormData>, origin: IncidentOrigin): boolean {
  const { toast } = useToast();
  const { devices, failed, isLoading } = useIncidentGroupDevices(origin.groupId);
  const incidentRow = useWatch({ control: form.control, name: 'assignments.INSIGHT' });
  const seeded = useRef(false);
  useEffect(() => {
    if (seeded.current || (!devices && !failed)) return;
    seeded.current = true;
    const current = form.getValues('assignments') ?? {};
    if (!linksIncidentGroup(current.INSIGHT, origin)) return;
    if (!devices) {
      toast({
        title: 'Error',
        description:
          "The incident's devices could not be loaded. Add them under Assigned Devices, or save without them.",
        variant: 'destructive',
      });
      return;
    }
    if (devices.length === 0) return;
    const groupIds = new Set(devices.map(ref => ref.id));
    const picked = (current.DEVICE ?? []).filter(ref => !groupIds.has(ref.id));
    form.setValue('assignments', { ...current, DEVICE: [...devices, ...picked] });
  }, [devices, failed, form, toast, origin]);
  return isLoading && linksIncidentGroup(incidentRow, origin);
}

/**
 * A new ticket filed from an incident group, while it links the group, is linked
 * to the whole incident, and its devices go with the create, as many as the API
 * takes; any past that are assigned after it, as every other row is. Without the
 * group (or once its row is removed) the create is as before.
 */
function splitIncidentGroup(assignments: FormAssignments, origin: IncidentOrigin) {
  const insightGroupId = linksIncidentGroup(assignments.INSIGHT, origin) ? origin.groupId : undefined;
  const devices = assignments.DEVICE ?? [];
  const createDevices = insightGroupId ? devices.slice(0, MAX_TICKET_DEVICES) : [];
  return {
    incidentGroupInput: { insightGroupId, ...assignedTargetIds({ DEVICE: createDevices }) },
    assignAfter: createDevices.length ? { ...assignments, DEVICE: devices.slice(createDevices.length) } : assignments,
  };
}

/** A new ticket's starting values: empty, or what the page it was opened from prefilled. */
function formDefaults(prefill: TicketPrefill | undefined): CreateTicketFormData {
  return {
    title: prefill?.title ?? '',
    statusId: undefined,
    organizationId: prefill?.organizationId,
    deviceId: prefill?.deviceId,
    userId: undefined,
    assignedTo: prefill?.assigneeId,
    requesterId: prefill?.requesterId,
    type: 'text',
    tagIds: [],
    description: prefill?.description ?? '',
    assignKnowledgeBase: false,
    // Filed from an incident: the link is an assignment row on the form (read-only)
    // and goes out as `CreateTicketInput.insightId` — the server owns the
    // incident → ticket assignment, so it is not written through `assignItem`.
    assignments: prefill?.insightId
      ? { INSIGHT: [{ id: prefill.insightId, label: prefill.insightTitle || prefill.insightId }] }
      : {},
  };
}

export function useCreateTicketForm({ ticketId, prefill }: UseCreateTicketFormOptions = {}) {
  const isEditMode = !!ticketId;
  const router = useRouter();
  const { toast } = useToast();
  const createTicketMutation = useCreateTicket();
  const updateTicketMutation = useUpdateTicket();
  const transitionTicketMutation = useTransitionTicket();
  const tempAttachments = useTempAttachments();
  const { mutateAsync: applyAssignmentsDiff } = useApplyAssignmentsDiff();

  const ticketQuery = useQuery({
    queryKey: ticketsQueryKeys.editForm(ticketId || ''),
    queryFn: async () => {
      const response = await apiClient.post<GraphQlResponse<{ ticket: Ticket }>>(API_ENDPOINTS.GRAPHQL, {
        query: GET_TICKET_QUERY,
        variables: { id: ticketId },
      });
      return extractGraphQlData(response).ticket;
    },
    enabled: isEditMode,
    // Always refetch on open so status/assignee edits reflect transitions made elsewhere
    // (the edit-form key isn't covered by every detail-only invalidation).
    staleTime: 0,
  });
  const ticket = ticketQuery.data;
  // `gate: 'closed'` outside edit mode — the query never runs there, so it must
  // not report loading.
  const ticketState = queryState(ticketQuery, isEditMode ? 'open' : 'closed');
  const isLoadingTicket = ticketState.isLoading;

  // Resolve the ticket's current status (statusDefinition, or the legacy-status fallback
  // for tickets with no statusId) so edit mode can prefill it.
  const statusesQuery = useTicketStatusesQuery({ enabled: isEditMode });
  const currentStatus = resolveCurrentStatus(ticket, statusesQuery.data?.snapshot);

  const ownUserId = useAuthStore(state => state.user?.id);
  const limit = useCustomerLimit();
  const limitedTo = limit === 'limited' ? (ownUserId ?? '') : null;
  const form = useForm<CreateTicketFormData>({
    resolver: zodResolver(ticketFormSchema(isEditMode, limitedTo)),
    defaultValues: formDefaults(prefill),
  });

  const assignedItems = useAssignedItems({
    itemId: ticketId ?? null,
    itemType: 'TICKET',
    enabled: isEditMode,
  });

  // Everything the prefill needs, from a fetch made AFTER mount. `editForm`
  // keeps the previous session's ticket for gcTime and the save-time
  // invalidation only refetches ACTIVE observers, so a re-opened form would
  // otherwise seed itself from the pre-save values. The status conjunct is for
  // legacy tickets, whose current status resolves only once the snapshot is in;
  // a settled snapshot that still resolves nothing (legacy ON_HOLD) proceeds
  // without one.
  const statusReady = !!currentStatus || !statusesQuery.isPending;
  const prefillReady =
    isEditMode && !!ticket && ticketQuery.isFetchedAfterMount && assignedItems.isReady && statusReady;

  // Prefill exactly once per ticket. `tempAttachments` is a new object on
  // every render (its callbacks key on TanStack's per-render mutation object)
  // and `form.reset` re-renders the `useForm` owner, so a prefill that re-ran
  // on every dependency change was a render loop — and wiped every edit on the
  // way. The ref, not the dependency list, is what makes this run once.
  const prefilledTicketId = useRef<string | null>(null);
  useEffect(() => {
    if (!prefillReady || !ticket || prefilledTicketId.current === ticket.id) return;
    prefilledTicketId.current = ticket.id;

    form.reset({
      title: ticket.title || '',
      description: ticket.description || '',
      statusId: currentStatus?.id || undefined,
      organizationId: ticket.organizationId || undefined,
      deviceId: ticket.deviceId || undefined,
      assignedTo: ticket.assignedTo || undefined,
      userId: undefined,
      type: 'text',
      tagIds: ticket.tags?.map(t => t.id) || [],
      assignKnowledgeBase: false,
      assignments: assignedItems.value,
    });

    if (ticket.attachments?.length) {
      tempAttachments.initializeExisting(ticket.attachments);
    }
  }, [prefillReady, ticket, form, tempAttachments, assignedItems.value, currentStatus?.id]);

  // Fixed on mount, as the form's defaults are: the ticket keeps the incident it was opened for.
  const [opened] = useState<IncidentOrigin>({ groupId: prefill?.insightGroupId, openedWithRow: !!prefill?.insightId });
  const incidentOrigin = isEditMode ? NOT_FROM_INCIDENT_GROUP : opened;
  const isLoadingIncidentDevices = useIncidentDevicesSeed(form, incidentOrigin);

  const onInvalid = (errors: FieldErrors<CreateTicketFormData>) => toast(cannotSaveToast(errors));

  // Navigation is the LAST step here, not a mutation's `onSuccess`: the
  // assignments diff runs after the ticket write, and a failure there has to
  // land on this form — toast, input intact — not on the page after it. Every
  // awaited call toasts and rejects on its own, so the catch only keeps the
  // rejection from going unhandled (and lets `formState.isSubmitting` settle).
  const handleSave = form.handleSubmit(async data => {
    const nextAssignments = data.assignments ?? {};
    // A tag whose create is still in flight holds a placeholder id the backend
    // has never seen; the picker swaps in the persisted id when the create lands.
    const tagIds = data.tagIds.filter(id => !isOptimisticTagId(id));
    const tempAttachmentIds = tempAttachments.getTempAttachmentIds();

    try {
      if (isEditMode && ticketId) {
        if (tempAttachments.hasPendingDeletes) {
          await tempAttachments.deleteRemovedAttachments();
        }

        // Transition before the field write: a rejected transition leaves the
        // ticket untouched, while the reverse order leaves it half-saved.
        if (data.statusId && data.statusId !== currentStatus?.id) {
          // Editing a ticket into a RESOLVED-kind status is also a "resolve".
          // Track optimistically before the mutation, same as the detail-view
          // status changer (see isResolvedStatusId).
          if (isResolvedStatusId(data.statusId, statusesQuery.data?.snapshot)) {
            trackDashboardActivity(EVENT_SUBTYPE.RESOLVE_TICKET);
          }
          await transitionTicketMutation.mutateAsync({ ticketId, toStatusId: data.statusId });
        }

        const assigneeId = data.assignedTo ?? null;
        await updateTicketMutation.mutateAsync({
          id: ticketId,
          title: data.title,
          description: data.description || undefined,
          organizationId: data.organizationId ?? null,
          deviceId: data.deviceId ?? null,
          // Only a changed one: assigning notifies the person each time, the same person too.
          assigneeId: assigneeId === (ticket?.assignedTo ?? null) ? undefined : assigneeId,
          requesterId: data.requesterId,
          tagIds,
          tempAttachmentIds: tempAttachmentIds.length ? tempAttachmentIds : undefined,
        });

        await applyAssignmentsDiff({
          itemId: ticketId,
          itemType: 'TICKET',
          prev: assignedItems.value,
          next: nextAssignments,
        });

        leavePage(router, routes.tickets.dialog(ticketId));
      } else {
        const { incidentGroupInput, assignAfter } = splitIncidentGroup(nextAssignments, incidentOrigin);
        const created = await createTicketMutation.mutateAsync({
          title: data.title,
          description: data.description || undefined,
          statusId: data.statusId || undefined,
          organizationId: data.organizationId || undefined,
          deviceId: data.deviceId || undefined,
          assigneeId: data.assignedTo || undefined,
          insightId: nextAssignments.INSIGHT?.[0]?.id,
          ...incidentGroupInput,
          requesterId: data.requesterId || undefined,
          tagIds: tagIds.length ? tagIds : undefined,
          tempAttachmentIds: tempAttachmentIds.length ? tempAttachmentIds : undefined,
        });

        if (created && Object.keys(assignAfter).length > 0) {
          await applyAssignmentsDiff({
            itemId: created.ticketId,
            itemType: 'TICKET',
            prev: {},
            next: assignAfter,
          });
        }

        router.replace(created ? routes.tickets.dialog(created.ticketId) : routes.tickets.list);
      }
    } catch (error) {
      // Reported by the mutation that threw; see above. A requester refusal (A8) is also said at its field.
      if (error instanceof RequesterRefusedError) form.setError('requesterId', { message: error.message });
    }
  }, onInvalid);

  const isFaeForm = ticket?.creationSource === CREATION_SOURCE.FAE_FORM;

  return {
    form,
    ticket,
    isEditMode,
    isLoadingTicket,
    // Gates Save in edit mode: the form has been seeded from a post-mount fetch.
    // `isLoadingTicket` cannot: offline the query PAUSES and reports false with
    // no data, so the form renders blank and Save writes those blanks over the
    // real ticket. `hasData` cannot either: it is true for a stale cache entry
    // and true before the assignments answer, and a Save in either window writes
    // the defaults (null org/device/assignee, no tags) over the ticket.
    ticketLoaded: prefillReady,
    // A new ticket filed from an incident group: Save waits for the group's devices.
    isLoadingIncidentDevices,
    // Not known yet whether the ticket needs a customer (`limitedTo`): Save waits.
    isLoadingAccess: limit === 'loading',
    // The whole `handleSave` run, attachment deletes and the assignments diff
    // included — the mutations' own pending flags left Save re-enabled between
    // steps, and a second click mid-save re-sent the write.
    isSubmitting: form.formState.isSubmitting,
    handleSave,
    tempAttachments,
    isFaeForm,
  };
}
