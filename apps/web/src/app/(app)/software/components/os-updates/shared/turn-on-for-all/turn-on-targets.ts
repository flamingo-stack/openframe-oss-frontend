import { graphql, readInlineData } from 'react-relay';
import type { turnOnTargets_target$data, turnOnTargets_target$key } from '@/__generated__/turnOnTargets_target.graphql';
import { pluralize } from '@/lib/pluralize';

/** A policy the devices go to, as the preview, its table and its toast read it. */
const turnOnTargetsFragment = graphql`
  fragment turnOnTargets_target on OsUpdatePolicyTurnOnTarget @inline {
    addedDeviceCount
    osUpdatePolicy {
      id
      name
      enabled
    }
    newPolicy {
      name
    }
  }
`;

export type TurnOnTarget = Omit<turnOnTargets_target$data, ' $fragmentType'>;

export function readTurnOnTarget(ref: turnOnTargets_target$key): TurnOnTarget {
  return readInlineData(turnOnTargetsFragment, ref);
}

/** The POLICY column: the policy's name, marked when it is made or turned on. */
export function targetName(target: TurnOnTarget): string {
  const name = target.osUpdatePolicy?.name ?? target.newPolicy?.name ?? 'Policy';
  if (target.newPolicy) return `${name} (new)`;
  if (target.osUpdatePolicy && !target.osUpdatePolicy.enabled) return `${name} (turns on)`;
  return name;
}

/** The toast after the turn-on, worded from the preview the person agreed to. */
export function turnOnSummary(targets: readonly TurnOnTarget[]): string {
  if (targets.length === 0) return 'New devices join a policy by themselves.';
  const created = targets.filter(target => target.newPolicy).length;
  const joined = targets
    .map(
      target =>
        `${pluralize(target.addedDeviceCount, 'device')} joined ${target.osUpdatePolicy?.name ?? target.newPolicy?.name}`,
    )
    .join(', ');
  if (created === 0) return `${joined}.`;
  return `${created === 1 ? 'One policy' : `${created} policies`} created: ${joined}.`;
}

/**
 * The sentence in place of the list when no device would join: no policy and no device to make one for, every device in
 * already and only the setting to turn on (`settingOnly`), or nothing left to do.
 */
export function nothingToAddNote(hasPolicies: boolean, settingOnly: boolean): string {
  if (!hasPolicies)
    return 'There are no devices to put in a policy yet. Add a policy, or come back when there are some.';
  const covered = 'Every device OpenFrame can manage already has auto-update.';
  return settingOnly ? `${covered} New devices will join a policy by themselves.` : covered;
}

/** The sentence above the list: what is made, what is turned on, or where the devices go. */
export function turnOnIntro(targets: readonly TurnOnTarget[]): string {
  const created = targets.filter(target => target.newPolicy);
  const turnedOn = targets.filter(target => target.osUpdatePolicy && !target.osUpdatePolicy.enabled);
  if (created.length > 0 && created.length === targets.length) {
    const names = created.map(target => target.newPolicy?.name).join(' and ');
    return `There are no policies for these devices yet. OpenFrame creates ${created.length === 1 ? 'a policy' : `${created.length} policies`} for all customers: ${names}, with default settings.`;
  }
  if (turnedOn.length > 0) {
    return turnedOn
      .map(
        target =>
          `The ${target.osUpdatePolicy?.name} policy is off. "Turn On for All" turns it on for its ${pluralize(target.addedDeviceCount, 'device')}.`,
      )
      .join(' ');
  }
  return 'Every device OpenFrame can manage joins the auto-update policy for its customer and type.';
}
