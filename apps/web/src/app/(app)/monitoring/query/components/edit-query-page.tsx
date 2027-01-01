/* oxlint-disable max-lines -- Over 300 lines since before the limit (2026-11-23). Split it by responsibility when you
 * work on it, and never let it grow. */
/* oxlint-disable max-lines-per-function -- Over 150 lines in one function since before the limit (2026-11-23). Split
 * it by responsibility when you work on it, and never let it grow. */
'use client';
'use no memo';

import {
  Input,
  Label,
  LoadError,
  NotFoundError,
  PageLayout,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from '@flamingo-stack/openframe-frontend-core';
import { LoadingWhen } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useCallback, useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { DEVICE_PICKER_TABLE_KEY, DevicePicker } from '@/app/components/shared/device-selector/device-picker';
import { PageLoadFailure } from '@/app/components/shared/page-load-failure';
import { safeBackOrReplace, useSafeBack } from '@/app/hooks/use-safe-back';
import { routes } from '@/lib/routes';
import type { Device } from '../../../devices/types/device.types';
import { getFleetHostId } from '../../../devices/utils/device-action-utils';
import { ScriptEditor } from '../../../scripts/shared/components/script-editor';
import { TestQuerySection } from '../../components/test-query-section';
import { useEditRecordColumnParents } from '../../hooks/use-edit-record-column-parents';
import { useQueries } from '../../hooks/use-queries';
import { usePolicyDevices } from '../../policy/hooks/use-policy-devices';
import { fleetQuerySchema, hasFleetQuery } from '../../utils/fleet-query-schema';
import { useQueryDetails } from '../hooks/use-query-details';
import { useQueryHosts, useReplaceQueryHosts } from '../hooks/use-query-hosts';

const TIME_UNITS = [
  { value: 'minutes', label: 'Minutes', multiplier: 60 },
  { value: 'hours', label: 'Hours', multiplier: 3600 },
  { value: 'days', label: 'Days', multiplier: 86400 },
] as const;

type TimeUnit = (typeof TIME_UNITS)[number]['value'];

function secondsToUnitValue(totalSeconds: number): { value: number; unit: TimeUnit } {
  if (totalSeconds === 0) return { value: 0, unit: 'minutes' };
  for (let i = TIME_UNITS.length - 1; i >= 0; i--) {
    const { value: unitKey, multiplier } = TIME_UNITS[i];
    if (totalSeconds >= multiplier && totalSeconds % multiplier === 0) {
      return { value: totalSeconds / multiplier, unit: unitKey };
    }
  }
  return { value: Math.ceil(totalSeconds / 60), unit: 'minutes' };
}

function unitValueToSeconds(value: number, unit: TimeUnit): number {
  const found = TIME_UNITS.find(u => u.value === unit);
  return Math.max(0, Math.floor(value * (found?.multiplier ?? 1)));
}

const queryFormSchema = z.object({
  name: z.string().min(1, 'Name is required'),
  description: z.string(),
  query: fleetQuerySchema(),
  interval: z.number().min(300, 'Minimum interval is 5 minutes'),
});

type QueryFormData = z.infer<typeof queryFormSchema>;

interface EditQueryPageProps {
  queryId: string | null;
}

const getDeviceKey = (d: Device) => {
  const id = getFleetHostId(d);
  return id !== undefined ? String(id) : undefined;
};

/** The page's frame, its failed state's too. */
const PAGE_CLASS = 'px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]';

const QUERIES_LIST = routes.monitoring.root({ tab: 'queries' });

export function EditQueryPage({ queryId }: EditQueryPageProps) {
  const router = useRouter();
  const { toast } = useToast();

  const numericId = queryId ? parseInt(queryId, 10) : null;
  const isExistingQuery = numericId !== null && !isNaN(numericId);

  const {
    queryDetails,
    isLoading: isLoadingQuery,
    error: queryError,
  } = useQueryDetails(isExistingQuery ? numericId : null);
  const { createQuery, isCreating, updateQuery, isUpdating } = useQueries();

  const { hosts: currentHosts, isLoading: isLoadingHosts } = useQueryHosts(isExistingQuery ? numericId : null);
  const replaceQueryHostsMutation = useReplaceQueryHosts();
  const { devices: queryDevices, isLoading: isLoadingDevices } = usePolicyDevices();

  const [selectedFleetHostIds, setSelectedFleetHostIds] = useState<Set<number>>(new Set());
  const [hostsInitialized, setHostsInitialized] = useState(false);

  // Initialize selected hosts from current assignment (edit mode)
  if (!hostsInitialized && !isLoadingHosts && isExistingQuery && currentHosts.length > 0) {
    setSelectedFleetHostIds(new Set(currentHosts.map(h => h.id)));
    setHostsInitialized(true);
  }
  if (!hostsInitialized && !isLoadingHosts && (!isExistingQuery || currentHosts.length === 0)) {
    setHostsInitialized(true);
  }

  const stringSelectedIds = useMemo(
    () => new Set(Array.from(selectedFleetHostIds).map(String)),
    [selectedFleetHostIds],
  );

  const handleDeviceSelectionChange = useCallback((ids: Set<string>) => {
    setSelectedFleetHostIds(
      new Set(
        Array.from(ids)
          .map(Number)
          .filter(n => !Number.isNaN(n)),
      ),
    );
  }, []);

  const isSaving = isCreating || isUpdating || replaceQueryHostsMutation.isPending;

  const [frequencyValue, setFrequencyValue] = useState(0);
  const [frequencyUnit, setFrequencyUnit] = useState<TimeUnit>('minutes');

  const {
    register,
    control,
    handleSubmit,
    reset,
    getValues,
    formState: { errors },
  } = useForm<QueryFormData>({
    resolver: zodResolver(queryFormSchema),
    defaultValues: {
      name: '',
      description: '',
      query: '',
      interval: 0,
    },
  });

  const [hasQuery, setHasQuery] = useState(false);
  const [hasName, setHasName] = useState(false);

  // Seeded when the fetched query arrives (or is replaced), during render rather
  // than in an effect: an effect renders the empty form once after the data has
  // landed, which is a visible flash of blank fields on every load.
  //
  // `undefined` is a sentinel, NOT the initial value: `queryDetails` is
  // `Query | null` and never `undefined`, so the block below also runs on the
  // FIRST render. Seeding the tracker with the current value instead would skip
  // it entirely whenever react-query already holds the record — the standard
  // Query details -> Edit journey — and the form would open blank.
  const [seededFrom, setSeededFrom] = useState<typeof queryDetails | undefined>(undefined);
  if (queryDetails !== seededFrom) {
    setSeededFrom(queryDetails);
    if (queryDetails && isExistingQuery) {
      const intervalSeconds = queryDetails.interval ?? 0;
      reset({
        name: queryDetails.name,
        description: queryDetails.description || '',
        query: queryDetails.query || '',
        interval: intervalSeconds,
      });
      setHasQuery(hasFleetQuery(queryDetails.query));
      setHasName(!!queryDetails.name?.trim());
      const { value, unit } = secondsToUnitValue(intervalSeconds);
      setFrequencyValue(value);
      setFrequencyUnit(unit);
    }
  }

  const queryRoute = isExistingQuery && numericId ? routes.monitoring.query(numericId) : null;
  const handleBack = useSafeBack(queryRoute ?? QUERIES_LIST);
  useEditRecordColumnParents(queryRoute, queryDetails, isLoadingQuery);

  const onSubmit = useCallback(
    (data: QueryFormData) => {
      const payload = {
        name: data.name,
        description: data.description,
        query: data.query,
        interval: data.interval,
      };

      const hostIds = Array.from(selectedFleetHostIds);

      if (isExistingQuery && numericId) {
        updateQuery(numericId, payload, {
          onSuccess: async () => {
            try {
              await replaceQueryHostsMutation.mutateAsync({ queryId: numericId, hostIds });
            } catch {
              // Query saved but hosts failed — error toast shown by mutation hook
            }
            safeBackOrReplace(router, routes.monitoring.query(numericId));
          },
        });
      } else {
        createQuery(payload, {
          onSuccess: async query => {
            try {
              if (hostIds.length > 0) {
                await replaceQueryHostsMutation.mutateAsync({ queryId: query.id, hostIds });
              }
            } catch {
              // Query created but hosts failed — error toast shown by mutation hook
            }
            router.replace(QUERIES_LIST);
          },
        });
      }
    },
    [isExistingQuery, numericId, createQuery, updateQuery, router, selectedFleetHostIds, replaceQueryHostsMutation],
  );

  const onFormError = useCallback(
    (fieldErrors: Record<string, { message?: string }>) => {
      const firstError = Object.values(fieldErrors)[0];
      if (firstError?.message) {
        toast({ title: 'Validation error', description: firstError.message, variant: 'destructive' });
      }
    },
    [toast],
  );

  // Stable reference for TestQuerySection: reads the current SQL from the form.
  const getQuery = useCallback(() => getValues('query'), [getValues]);

  const actions = useMemo(
    () => [
      {
        label: 'Save Query',
        onClick: handleSubmit(onSubmit, onFormError),
        variant: 'accent' as const,
        disabled: isSaving || !hasName || !hasQuery,
      },
    ],
    [handleSubmit, onSubmit, onFormError, isSaving, hasName, hasQuery],
  );

  // A query that could not be read: the error under the page's title, so the header keeps its section and crumb.
  if (queryError && isExistingQuery) {
    return (
      <PageLoadFailure title="Edit Query" listHref={QUERIES_LIST} className={PAGE_CLASS}>
        <LoadError message={`Error loading query: ${queryError}`} />
      </PageLoadFailure>
    );
  }

  if (isExistingQuery && !queryDetails && !isLoadingQuery) {
    return (
      <PageLoadFailure title="Edit Query" listHref={QUERIES_LIST} className={PAGE_CLASS}>
        <NotFoundError message="Query not found" />
      </PageLoadFailure>
    );
  }

  // While the record loads the form draws itself empty in a loading scope: each part its own skeleton.
  const loadingRecord = isLoadingQuery && isExistingQuery;
  return (
    <LoadingWhen loading={loadingRecord}>
      <PageLayout
        title={isExistingQuery ? (queryDetails?.name ?? '') : 'New Query'}
        backButton={{
          label: 'Back',
          onClick: handleBack,
        }}
        actions={actions}
        actionsVariant="primary-buttons"
        className={PAGE_CLASS}
      >
        <div className="space-y-6 content-md:space-y-8">
          {/* Name & Frequency */}
          <div className="flex flex-col gap-4 content-md:flex-row content-md:items-end">
            {/* Name */}
            <div className="w-full content-md:max-w-[280px]">
              <Input
                {...register('name', {
                  onChange: (e: React.ChangeEvent<HTMLInputElement>) => setHasName(!!e.target.value.trim()),
                })}
                label="Name"
                labelVariant="large"
                placeholder="Enter Query Name"
                error={errors.name?.message}
              />
            </div>

            {/* Frequency */}
            <Controller
              name="interval"
              control={control}
              render={({ field, fieldState }) => {
                const handleValueChange = (raw: string) => {
                  const num = raw === '' ? 0 : Math.max(0, Math.floor(Number(raw)));
                  setFrequencyValue(num);
                  field.onChange(unitValueToSeconds(num, frequencyUnit));
                };

                const handleUnitChange = (unit: string) => {
                  const newUnit = unit as TimeUnit;
                  setFrequencyUnit(newUnit);
                  field.onChange(unitValueToSeconds(frequencyValue, newUnit));
                };

                return (
                  <div className="space-y-1">
                    <Label variant="large" className="!mb-0">
                      Frequency
                    </Label>
                    <div className="flex gap-3">
                      <Input
                        type="number"
                        min={0}
                        // Empty instead of a literal 0 so typing "1" gives "1",
                        // not "01" appended after the sticky zero; the change
                        // handler already maps '' back to 0.
                        value={frequencyValue === 0 ? '' : frequencyValue}
                        onChange={e => handleValueChange(e.target.value)}
                        invalid={!!fieldState.error}
                        className="w-[120px]"
                        placeholder="0"
                      />
                      <Select value={frequencyUnit} onValueChange={handleUnitChange}>
                        <SelectTrigger className="w-[160px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {TIME_UNITS.map(u => (
                            <SelectItem key={u.value} value={u.value}>
                              {u.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                );
              }}
            />
          </div>

          {/* Description */}
          <Textarea
            {...register('description')}
            label="Description"
            labelVariant="large"
            rows={3}
            placeholder="Enter Query Description"
          />

          {/* Query + inline test block */}
          <div className="space-y-1">
            <Label variant="large" className="!mb-0">
              Query
            </Label>
            <Controller
              name="query"
              control={control}
              render={({ field }) => (
                <ScriptEditor
                  value={field.value}
                  onChange={val => {
                    field.onChange(val);
                    setHasQuery(hasFleetQuery(val));
                  }}
                  shell="sql"
                  height="300px"
                />
              )}
            />
            {/* 8px gap under the editor, matching the section's internal gap
              (the parent's space-y-1 would give 4px). */}
            <TestQuerySection
              getQuery={getQuery}
              hasQuery={hasQuery}
              devices={queryDevices}
              isLoadingDevices={isLoadingDevices}
              className="!mt-[var(--spacing-system-xsf)]"
            />
          </div>

          {/* Devices */}
          <div className="space-y-1">
            <h2 className="text-ods-text-primary text-h2">Devices</h2>
            <DevicePicker
              tableStorageKey={DEVICE_PICKER_TABLE_KEY.query}
              devices={queryDevices}
              loading={isLoadingDevices || loadingRecord}
              selectedIds={stringSelectedIds}
              getDeviceKey={getDeviceKey}
              onSelectionChange={handleDeviceSelectionChange}
              disabled={isSaving}
              addAllBehavior="merge"
              isDeviceDisabled={d => (getFleetHostId(d) === undefined ? 'Fleet agent is\nnot installed' : undefined)}
            />
          </div>
        </div>
      </PageLayout>
    </LoadingWhen>
  );
}
