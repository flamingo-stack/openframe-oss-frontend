'use client';
'use no memo';

import { PageLayout } from '@flamingo-stack/openframe-frontend-core';
import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { CommandBox } from '@flamingo-stack/openframe-frontend-core/components/features';
import { CheckIcon, Copy02Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import type { AutocompleteOption } from '@flamingo-stack/openframe-frontend-core/components/ui';
import {
  Autocomplete,
  Button,
  LoadingWhen,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  TruncateText,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useCopyToClipboard, useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { DEFAULT_OS_PLATFORM, type OSPlatformId } from '@flamingo-stack/openframe-frontend-core/utils';
import { zodResolver } from '@hookform/resolvers/zod';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { NO_ITEMS, OrgAvatar } from '@/app/components/shared';
import { OsPlatformSelector } from '@/app/components/shared/os-platform-selector';
import { isValidTag, type TagEntryWithId, TagsEditor } from '@/app/components/shared/tags';
import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { isSaasTenantMode } from '@/lib/app-mode';
import { drawsNewForm } from '@/lib/feature-flags';
import { AVAILABLE_PLATFORMS, DISABLED_PLATFORMS } from '@/lib/platforms';
import { routes } from '@/lib/routes';
import { AdminPrivilegesWarning } from '../components/admin-privileges-warning';
import { AntivirusWarning } from '../components/antivirus-warning';
import { DoctorModeWarning } from '../components/doctor-mode-warning';
import { InstallerFilePanel } from '../components/installer-file-panel';
import { MacosFleetRequirementAlert } from '../components/macos-fleet-requirement-alert';
import { RegistrationSecretError } from '../components/registration-secret-error';
import { type DeviceOrganizationOption, useDeviceOrganizations } from '../hooks/use-device-organizations';
import { secretUnavailableToast, useInstallCommand } from '../hooks/use-install-command';
import { useRemoteAccessApprovalGate } from '../hooks/use-remote-access-approval-gate';
import { useOrganizationRemoteAccessPolicy } from '../hooks/use-remote-access-policy';
import {
  CUSTOMER_DEFAULT,
  REMOTE_ACCESS_CHOICES,
  type RemoteAccessChoice,
  remoteAccessChoiceDescription,
  remoteAccessChoiceLabel,
} from '../types/remote-access';
import {
  type InstallMethod,
  installerPlatformOf,
  installMethodLabel,
  installMethodsForPlatform,
  isInstallMethodEnabled,
  isPackageManagerMethod,
  PACKAGE_MANAGER_METHODS,
} from '../utils/device-command-utils';
import { selectorRowColumns } from './selector-row-columns';

const newDeviceSchema = z.object({
  organizationId: z.string().min(1, 'Customer is required'),
  platform: z.custom<OSPlatformId>(),
  installMethod: z.custom<InstallMethod>(),
  remoteAccessMode: z.custom<RemoteAccessChoice>(),
});

type NewDeviceFormValues = z.infer<typeof newDeviceSchema>;

/**
 * The page's one form, with its own boundary: it waits whole (its organization field seeds its state), and in its
 * scope the reader draws the form with no customers.
 */
export function NewDeviceContent() {
  return (
    <LoadingSuspense label="Loading device setup">
      <NewDeviceContentReader />
    </LoadingSuspense>
  );
}

function NewDeviceContentReader() {
  // In a loading scope (its boundary's fallback) it reads nothing: the form over no customers, every field its own
  // loading state.
  if (useLoadingScope()) return <NewDeviceForm orgs={NO_ITEMS} preselectedOrgId={null} />;
  return <NewDeviceContentLive />;
}

/**
 * The page's data: the customers (suspends until they answer) and the customer passed by "Add Device" launched
 * from a customer's section (`/devices/new?organizationId=<id>`), used to pre-select the dropdown.
 */
function NewDeviceContentLive() {
  const preselectedOrgId = useSearchParams().get('organizationId');
  // Organizations for the customer dropdown (GraphQL via TanStack Query).
  const orgs = useDeviceOrganizations(100);
  return <NewDeviceForm orgs={orgs} preselectedOrgId={preselectedOrgId} />;
}

interface NewDeviceFormProps {
  orgs: readonly DeviceOrganizationOption[];
  preselectedOrgId: string | null;
}

/**
 * The form over the customers it is handed. In a loading scope it is drawn with none (every field its own loading
 * state), so loading and loaded are one layout.
 */
function NewDeviceForm({ orgs, preselectedOrgId }: NewDeviceFormProps) {
  const handleBack = useSafeBack(routes.devices.list);
  const { toast } = useToast();
  // The remote access permission selector belongs to the next remote access
  // cut (v2): it needs the approval flow flag AND the v2 flag, so it stays
  // hidden where only v1 is enabled. While the flags load the row keeps the
  // selector's place where they are on (SaaS), as its loading form.
  const remoteAccessGates = [useRemoteAccessApprovalGate(), useFeatureFlagGate('remote-access-v2')];
  const showRemoteAccess = remoteAccessGates.every(drawsNewForm);
  const remoteAccessOn = remoteAccessGates.every(gate => gate === 'on');
  // Installer files are made by saas-api only: a self-hosted tenant never offers them. On a SaaS tenant the flag
  // decides the Install Method choices, so the field waits for its answer instead of offering a list without it.
  const installerFileGate = useFeatureFlagGate('installer-file');
  const installerFile = isSaasTenantMode() && installerFileGate === 'on';
  const installMethodsLoading = isSaasTenantMode() && installerFileGate === 'loading';

  const [tags, setTags] = useState<TagEntryWithId[]>([]);

  const form = useForm<NewDeviceFormValues>({
    resolver: zodResolver(newDeviceSchema),
    defaultValues: {
      organizationId: '',
      platform: DEFAULT_OS_PLATFORM,
      installMethod: 'script',
      remoteAccessMode: CUSTOMER_DEFAULT,
    },
  });

  const organizationId = useWatch({ control: form.control, name: 'organizationId' });
  const platform = useWatch({ control: form.control, name: 'platform' });
  const installMethod = useWatch({ control: form.control, name: 'installMethod' });
  const remoteAccessChoice = useWatch({ control: form.control, name: 'remoteAccessMode' });

  const packageManager = isPackageManagerMethod(installMethod) ? PACKAGE_MANAGER_METHODS[installMethod] : null;
  // An installer file takes neither tags nor a remote access mode: the backend makes it for the customer alone.
  const installerPlatform = installMethod === 'installer' ? installerPlatformOf(platform) : null;

  // What "Customer Default" resolves to for the selected customer: its own
  // mode, else the tenant default (the server folds that into effectiveMode).
  const organizationPolicy = useOrganizationRemoteAccessPolicy(organizationId, { enabled: remoteAccessOn });
  const customerMode = organizationPolicy.data?.effectiveMode;

  const validTags = useMemo(() => {
    const seen = new Set<string>();
    return tags.flatMap(t => {
      if (!t.key || !isValidTag(t.key)) return [];
      if (seen.has(t.key)) return [];
      const validValues = t.values.filter(isValidTag);
      if (validValues.length === 0) return [];
      seen.add(t.key);
      return [{ ...t, values: validValues }];
    });
  }, [tags]);

  const {
    command,
    registerCommand,
    loadingCommand,
    loadingRegisterCommand,
    secretStatus,
    retrySecret,
    rotateMachineId,
  } = useInstallCommand({
    organizationId,
    platform,
    tags: validTags,
    // Only an explicit mode goes into the command; Customer Default, and every
    // command while the selector is hidden, stays without the flag.
    remoteAccessMode: remoteAccessOn && remoteAccessChoice !== CUSTOMER_DEFAULT ? remoteAccessChoice : null,
  });

  const orgOptions: AutocompleteOption[] = useMemo(
    () => orgs.map(o => ({ label: o.name, value: o.organizationId })),
    [orgs],
  );

  const selectedOrg = orgs.find(o => o.organizationId === organizationId);

  // Set the initial org once data loads. Prefer the customer passed via the
  // `organizationId` query param (Add Device launched from a customer's
  // section); fall back to the default organization, then the first one.
  useEffect(() => {
    if (orgs.length > 0 && !organizationId) {
      const preselected = preselectedOrgId ? orgs.find(o => o.organizationId === preselectedOrgId) : undefined;
      const defaultOrg = preselected ?? orgs.find(o => o.isDefault) ?? orgs[0];
      if (defaultOrg) form.setValue('organizationId', defaultOrg.organizationId);
    }
  }, [orgs, organizationId, form, preselectedOrgId]);

  const validateBeforeAction = useCallback(async () => {
    const valid = await form.trigger();
    if (!valid) {
      toast({ title: 'Validation error', description: 'Please select a customer', variant: 'destructive' });
      return false;
    }
    if (secretStatus !== 'ready') {
      toast(secretUnavailableToast(secretStatus));
      return false;
    }
    const filledTags = tags.filter(t => t.key);
    const hasInvalidTags = filledTags.some(t => !isValidTag(t.key) || t.values.some(v => !isValidTag(v)));
    if (hasInvalidTags) {
      toast({
        title: 'Invalid tags',
        description: 'Tag keys and values can only contain letters, numbers, underscores, hyphens, and dots',
        variant: 'destructive',
      });
      return false;
    }
    const keys = filledTags.map(t => t.key);
    if (new Set(keys).size !== keys.length) {
      toast({
        title: 'Duplicate tags',
        description: 'Each tag key must be unique. Please remove duplicate tags.',
        variant: 'destructive',
      });
      return false;
    }
    return true;
  }, [form, secretStatus, tags, toast]);

  const { copy: doCopy, copied: commandCopied } = useCopyToClipboard({
    successDescription: 'Command copied to clipboard',
    errorDescription: 'Could not copy command',
  });

  const copyCommand = useCallback(async () => {
    if (!(await validateBeforeAction())) return;
    if (!packageManager) {
      doCopy(command);
      // The copied command carries this id; the one now on screen gets a
      // fresh one so the next device enrolled from this tab is distinguishable.
      rotateMachineId();
      return;
    }
    // Both steps in one paste: install through the package manager, then
    // enroll. Windows chains with ';' — the stock Windows PowerShell 5.1 the
    // admin warning points users at has no '&&'. macOS keeps '&&' so
    // registration only runs after a successful install.
    const separator = platform === 'windows' ? '; ' : ' && ';
    doCopy(`${packageManager.installCommand()}${separator}${registerCommand}`);
  }, [command, registerCommand, packageManager, platform, doCopy, validateBeforeAction, rotateMachineId]);

  // Corner copy buttons take their own clipboard hook so the main button's
  // "copied" checkmark doesn't light up for a box-level copy.
  const { copy: copyBoxCommand } = useCopyToClipboard({
    successDescription: 'Command copied to clipboard',
    errorDescription: 'Could not copy command',
  });

  const copyInstallScript = useCallback(async () => {
    if (!(await validateBeforeAction())) return;
    copyBoxCommand(command);
    rotateMachineId();
  }, [command, copyBoxCommand, validateBeforeAction, rotateMachineId]);

  const copyRegisterCommand = useCallback(async () => {
    if (!(await validateBeforeAction())) return;
    copyBoxCommand(registerCommand);
  }, [registerCommand, copyBoxCommand, validateBeforeAction]);

  return (
    <PageLayout
      title="New Device"
      backButton={{ label: 'Back', onClick: handleBack }}
      className="px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]"
    >
      <div className="flex flex-col gap-6">
        {/* One column on mobile, two on tablet, one row on desktop (selectorRowColumns). */}
        <div className={`grid grid-cols-1 gap-6 content-md:grid-cols-2 ${selectorRowColumns(showRemoteAccess)}`}>
          <Controller
            name="organizationId"
            control={form.control}
            render={({ field, fieldState }) => (
              <Autocomplete
                options={orgOptions}
                value={field.value || null}
                onChange={val => field.onChange(val ?? '')}
                label="Select Customer"
                labelVariant="large"
                placeholder="Choose customer"
                loading={false}
                error={fieldState.error?.message}
                startAdornment={
                  selectedOrg ? (
                    <span className="group-has-[:focus]:hidden">
                      <OrgAvatar imageUrl={selectedOrg.imageUrl} hash={selectedOrg.imageHash} name={selectedOrg.name} />
                    </span>
                  ) : undefined
                }
                renderOption={option => {
                  const org = orgs.find(o => o.organizationId === option.value);
                  return (
                    <div className="flex w-full min-w-0 items-center gap-2">
                      <OrgAvatar imageUrl={org?.imageUrl} hash={org?.imageHash} name={org?.name ?? option.label} />
                      <div className="min-w-0 flex-1">
                        <TruncateText className="text-current">{option.label}</TruncateText>
                      </div>
                    </div>
                  );
                }}
              />
            )}
          />
          {showRemoteAccess && (
            <LoadingWhen loading={!remoteAccessOn}>
              <Controller
                name="remoteAccessMode"
                control={form.control}
                render={({ field }) => {
                  // An installer's device follows the customer's setting. The selector stays, disabled, so the row
                  // does not reflow, and the choice comes back with a command.
                  const choice = installerPlatform ? CUSTOMER_DEFAULT : field.value;
                  return (
                    <Select value={choice} onValueChange={field.onChange} disabled={Boolean(installerPlatform)}>
                      <SelectTrigger label="Remote Access Permission" labelVariant="large">
                        <SelectValue>{remoteAccessChoiceLabel(choice, customerMode)}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {REMOTE_ACCESS_CHOICES.map(option => (
                          <SelectItem key={option} value={option} description={remoteAccessChoiceDescription(option)}>
                            {remoteAccessChoiceLabel(option, customerMode)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  );
                }}
              />
            </LoadingWhen>
          )}
          <Controller
            name="platform"
            control={form.control}
            render={({ field }) => (
              <OsPlatformSelector
                value={field.value}
                onValueChange={platformId => {
                  field.onChange(platformId);
                  // Winget/Chocolatey exist only on Windows, Brew only on macOS, installer files on both.
                  if (
                    !installMethodsForPlatform(platformId, { installerFile }).includes(form.getValues('installMethod'))
                  ) {
                    form.setValue('installMethod', 'script');
                  }
                }}
                label="Select Platform"
                disabledPlatforms={DISABLED_PLATFORMS}
                options={AVAILABLE_PLATFORMS.map(p => ({ platformId: p.id }))}
              />
            )}
          />
          {/* `contents`: the field stays the row's grid item. */}
          <LoadingWhen loading={installMethodsLoading} label="Loading install methods" className="contents">
            <Controller
              name="installMethod"
              control={form.control}
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger label="Install Method" labelVariant="large">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {installMethodsForPlatform(platform, { installerFile }).map(method => (
                      <SelectItem key={method} value={method} disabled={!isInstallMethodEnabled(method)}>
                        {installMethodLabel(method)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </LoadingWhen>
        </div>

        {installerPlatform ? (
          <InstallerFilePanel
            organizationId={organizationId}
            customerName={selectedOrg?.name ?? 'this customer'}
            platform={installerPlatform}
          />
        ) : (
          <>
            <TagsEditor tags={tags} onTagsChange={setTags} addLabel="Add Device Tag" />

            <div className="flex flex-col gap-[var(--spacing-system-m)]">
              {/* The script and the register command carry the registration secret: a skeleton until it is read, and
                  in their place, when it could not be, the reason and a retry. The package manager's line needs no key. */}
              {packageManager ? (
                <>
                  <CommandBox
                    title={packageManager.commandTitle}
                    command={packageManager.installCommand()}
                    onCopy={() => copyBoxCommand(packageManager.installCommand())}
                    copyAriaLabel="Copy install command"
                    commandClassName="text-ods-accent"
                  />
                  {secretStatus === 'failed' ? (
                    <RegistrationSecretError onRetry={retrySecret} />
                  ) : (
                    <CommandBox
                      title="OpenFrame Register Command"
                      command={registerCommand}
                      loading={{ active: secretStatus === 'loading', command: loadingRegisterCommand }}
                      onCopy={copyRegisterCommand}
                      copyAriaLabel="Copy register command"
                      commandClassName="text-ods-accent"
                    />
                  )}
                </>
              ) : secretStatus === 'failed' ? (
                <RegistrationSecretError onRetry={retrySecret} />
              ) : (
                <CommandBox
                  title="OpenFrame Installation Script"
                  command={command}
                  loading={{ active: secretStatus === 'loading', command: loadingCommand }}
                  onCopy={copyInstallScript}
                  copyAriaLabel="Copy installation script"
                  commandClassName="text-ods-accent"
                />
              )}
              <Button
                type="button"
                variant="outline"
                size="small"
                className="self-end"
                onClick={copyCommand}
                leftIcon={
                  commandCopied ? (
                    <CheckIcon className="h-5 w-5 text-ods-success" />
                  ) : (
                    <Copy02Icon className="h-5 w-5" />
                  )
                }
              >
                {packageManager ? 'Copy Install & Register Command' : 'Copy Install Command'}
              </Button>
            </div>
          </>
        )}

        <MacosFleetRequirementAlert platform={platform} />
        {/* An installer file asks for the rights it needs when it is opened: no command runs in a terminal. */}
        {!installerPlatform && <AdminPrivilegesWarning platform={platform} />}
        <AntivirusWarning platform={platform} />
        <DoctorModeWarning platform={platform} />
      </div>
    </PageLayout>
  );
}
