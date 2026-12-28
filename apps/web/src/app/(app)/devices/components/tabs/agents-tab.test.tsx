/**
 * The device's Tools tab (formerly Agents, CU-17tkuw6ax7k): OpenFrame Tools, Integrated Tools and Package Managers.
 * Every agent the platform installs keeps a card from the moment the device registers: one that has not reported yet
 * reads PENDING instead of being absent, and the slot turns into the live card once its installed-agent /
 * tool-connection row lands.
 */
import { BRAND_NAME } from '@flamingo-stack/openframe-frontend-core/utils/platform-identity';
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EmptyValue } from '@/app/components/shared/empty-value';
import { MdmNotSupportedReason, MdmStatus } from '@/generated/schema-enums';
import { EMPTY_VALUE } from '@/lib/empty-value';
import type { FeatureFlagGate } from '@/lib/feature-flags';
import type { Instant } from '@/lib/graphql-scalars';
import type { DevicePackageManager } from '../../hooks/device-package-managers';
import type { MdmMenuSource } from '../../mdm/utils/mdm-presentation';
import type { Device, InstalledAgent, ToolConnection, ToolType } from '../../types/device.types';
import { AgentsTab } from './agents-tab';
import { packageManagerCardData } from './package-manager-card';
import { InstalledStatus } from './tool-card-rows';

const appMode = vi.hoisted(() => ({ isSaasTenantMode: vi.fn(() => false) }));

vi.mock('@/lib/app-mode', () => ({ isSaasTenantMode: appMode.isSaasTenantMode }));

// The package managers are the tab's own query: each test sets what it answered (undefined = not read yet).
const packageManagers = vi.hoisted(() => ({ data: undefined as DevicePackageManager[] | null | undefined }));

vi.mock('../../hooks/device-package-managers', () => ({
  useDevicePackageManagers: () => ({ data: packageManagers.data }),
}));

const mdmGate = vi.hoisted(() => ({ current: 'off' as FeatureFlagGate }));
vi.mock('../../mdm/hooks/use-windows-mdm-gate', () => ({ useWindowsMdmGate: () => mdmGate.current }));

// The lib measures text for truncation tooltips; jsdom has no ResizeObserver.
class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;

/** The trust marks, in the brand's own spelling (the frames capitalise it; the app writes it as the lib does). */
const APPROVED_BY = `Approved by ${BRAND_NAME}`;
const SIGNED_BY = `Signed by ${BRAND_NAME}`;

function device(overrides: Partial<Device>): Device {
  return { id: 'd-1', machineId: 'm-1', hostname: 'host', status: 'ONLINE', ...overrides } as Device;
}

function agent(agentType: string, version = '1.0.0'): InstalledAgent {
  return { agentType, version } as InstalledAgent;
}

function connection(toolType: ToolType, overrides: Partial<ToolConnection> = {}): ToolConnection {
  return {
    id: `tc-${toolType}`,
    machineId: 'm-1',
    toolType,
    agentToolId: `${toolType}-id`,
    status: 'online',
    ...overrides,
  };
}

let container: HTMLDivElement;
let root: Root;

function render(target: Device, mdm?: MdmMenuSource | null) {
  act(() => {
    root.render(<AgentsTab device={target} mdm={mdm} />);
  });
}

/** The card elements of every section, in render order. */
function cardElements(): Element[] {
  return Array.from(container.querySelectorAll('section > div')).flatMap(grid => Array.from(grid.children));
}

/** Text of every card, in render order across the sections. */
function cards(): string[] {
  return cardElements().map(card => card.textContent ?? '');
}

function pendingCount(): number {
  return cards().filter(text => /pending/i.test(text)).length;
}

/** Each section's heading and the text of its cards, in render order. */
function sections(): Array<{ title: string; cards: string[] }> {
  return Array.from(container.querySelectorAll('section')).map(section => ({
    title: section.querySelector('h3')?.textContent ?? '',
    cards: Array.from(section.querySelector('div')?.children ?? []).map(card => card.textContent ?? ''),
  }));
}

/** The tool a card is for: the text after its "Tool" label, up to the next row. */
function toolNames(texts: string[]): string[] {
  const names = [
    'OpenFrame Client',
    'OpenFrame Chat',
    'Fleet',
    'MeshCentral',
    'Osquery',
    'Chocolatey',
    'WinGet',
    'Homebrew',
  ];
  return texts.map(text => names.find(name => text.startsWith(`Tool${name}`)) ?? text);
}

beforeEach(() => {
  appMode.isSaasTenantMode.mockReturnValue(false);
  packageManagers.data = undefined;
  mdmGate.current = 'off';
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('AgentsTab placeholders', () => {
  it('shows a pending card per expected agent on a device that has reported nothing yet', () => {
    render(device({ installedAgents: [], toolConnections: [] }));

    expect(container.textContent).not.toContain('No tools found');
    expect(cards()).toHaveLength(2);
    expect(pendingCount()).toBe(2);
  });

  it('adds the chat app slot on SaaS tenants', () => {
    appMode.isSaasTenantMode.mockReturnValue(true);
    render(device({ installedAgents: [], toolConnections: [] }));

    expect(cards()).toHaveLength(3);
    expect(pendingCount()).toBe(3);
  });

  it('keeps the MeshCentral slot pending while Fleet has already connected', () => {
    render(
      device({
        installedAgents: [agent('fleetmdm-agent', '4.70.0')],
        toolConnections: [connection('FLEET_MDM')],
      }),
    );

    const [fleet, mesh] = cards();
    expect(fleet).toContain('4.70.0');
    expect(fleet).not.toMatch(/pending/i);
    expect(mesh).toMatch(/pending/i);
    expect(mesh).not.toContain('Version');
  });

  it('replaces every slot with the reported agent once all are in', () => {
    appMode.isSaasTenantMode.mockReturnValue(true);
    render(
      device({
        installedAgents: [agent('fleetmdm-agent'), agent('meshcentral-agent'), agent('openframe-chat')],
        toolConnections: [connection('FLEET_MDM'), connection('MESHCENTRAL')],
      }),
    );

    expect(cards()).toHaveLength(3);
    expect(pendingCount()).toBe(0);
  });

  it('does not duplicate a slot for an agent known only by its tool connection', () => {
    render(device({ installedAgents: [], toolConnections: [connection('MESHCENTRAL')] }));

    expect(cards()).toHaveLength(2);
    expect(pendingCount()).toBe(1);
  });

  it('keeps no slots on archived devices', () => {
    render(device({ status: 'ARCHIVED', installedAgents: [], toolConnections: [] }));

    expect(container.textContent).toContain('No tools found');
    expect(container.textContent).toContain('Tools installed on this device will appear here.');
  });
});

describe('AgentsTab on an OS below the Fleet minimum', () => {
  const fleetUnsupported = [{ toolType: 'FLEET_MDM', minOsVersion: '13.0', osVersion: '11.7.10' }];

  it('shows the Fleet slot as Not supported, not Pending, while MeshCentral stays pending', () => {
    render(device({ installedAgents: [], toolConnections: [], unsupportedTools: fleetUnsupported }));

    const [fleet, mesh] = cards();
    expect(fleet).toContain('NOT SUPPORTED');
    expect(fleet).not.toMatch(/pending/i);
    expect(mesh).toMatch(/pending/i);
  });

  it('marks an installed Fleet and the osquery it bundles Not supported, even with a live connection', () => {
    render(
      device({
        installedAgents: [agent('fleetmdm-agent', '4.70.0'), agent('osqueryd', '5.12.0'), agent('meshcentral-agent')],
        toolConnections: [connection('FLEET_MDM'), connection('MESHCENTRAL')],
        unsupportedTools: fleetUnsupported,
      }),
    );

    const [fleet, mesh, osquery] = cards();
    expect(fleet).toContain('NOT SUPPORTED');
    expect(fleet).toContain('4.70.0');
    expect(osquery).toContain('NOT SUPPORTED');
    expect(osquery).not.toContain('Installed');
    expect(mesh).toContain('ONLINE');
    expect(mesh).not.toContain('NOT SUPPORTED');
  });

  it('changes nothing when no tool is unsupported', () => {
    render(device({ installedAgents: [], toolConnections: [], unsupportedTools: [] }));

    expect(pendingCount()).toBe(2);
    expect(container.textContent).not.toContain('NOT SUPPORTED');
  });
});

describe('AgentsTab MDM row (Figma 6158:253424)', () => {
  const everyAgent = {
    installedAgents: [agent('fleetmdm-agent', '4.70.0'), agent('osqueryd', '5.12.0'), agent('meshcentral-agent')],
    toolConnections: [connection('FLEET_MDM'), connection('MESHCENTRAL')],
  };
  const windowsPc = device({ ...everyAgent, osType: 'WINDOWS' });
  const mdm = (status: string, rest: Partial<MdmMenuSource> = {}): MdmMenuSource => ({
    status,
    notSupportedReason: null,
    otherMdmName: null,
    actions: [],
    ...rest,
  });
  const SERVER = mdm(MdmStatus.NOT_SUPPORTED, { notSupportedReason: MdmNotSupportedReason.WINDOWS_SERVER });

  beforeEach(() => {
    mdmGate.current = 'on';
  });

  it.each<[string, Device, MdmMenuSource | null, string]>([
    [
      'Windows Server',
      windowsPc,
      SERVER,
      "Windows Server can't enroll in MDM: profiles, disk encryption, Lock and Wipe aren't available.",
    ],
    [
      'Windows Home',
      windowsPc,
      mdm(MdmStatus.NOT_SUPPORTED, { notSupportedReason: MdmNotSupportedReason.WINDOWS_HOME }),
      "Windows Home can't enroll in MDM: profiles, disk encryption, Lock and Wipe need Windows Pro, Enterprise or Education.",
    ],
    [
      'a PC in another MDM',
      windowsPc,
      mdm(MdmStatus.OTHER_MDM, { otherMdmName: 'Microsoft Intune' }),
      "Microsoft Intune manages this device, so OpenFrame doesn't enroll it: profiles, Lock and Wipe aren't available.",
    ],
    [
      'a Mac',
      device({ ...everyAgent, osType: 'MACOS' }),
      null,
      "macOS can't enroll in MDM yet. Apple MDM comes later: profiles, disk encryption, Lock and Wipe aren't available on Macs.",
    ],
  ])('says Not supported and why at the end of the Fleet card on %s', (_name, target, source, reason) => {
    render(target, source);

    const [fleet, mesh, osquery] = cardElements();
    expect(fleet.textContent).toMatch(/MDMNot supported/);
    expect(fleet.textContent?.lastIndexOf('MDM')).toBeGreaterThan(fleet.textContent?.indexOf('Version') ?? 0);
    expect(fleet.textContent).toContain(reason);
    expect(fleet.querySelector('button[aria-label*="MDM"]')).not.toBeNull();
    expect(mesh.textContent).not.toContain('Not supported');
    expect(osquery.textContent).not.toContain('Not supported');
  });

  it.each([MdmStatus.ENROLLED, MdmStatus.LOCKED, MdmStatus.WIPED, MdmStatus.ENROLLMENT_FAILED])(
    'has no MDM row on a PC that is %s',
    status => {
      render(windowsPc, mdm(status));
      expect(container.textContent).not.toContain('Not supported');
    },
  );

  it('has none before the state is read, or for a reason this build does not know', () => {
    render(windowsPc, null);
    expect(container.textContent).not.toContain('Not supported');

    render(windowsPc, mdm(MdmStatus.NOT_SUPPORTED, { notSupportedReason: 'WINDOWS_IOT' }));
    expect(container.textContent).not.toContain('Not supported');
  });

  it.each<FeatureFlagGate>(['off', 'loading'])('has none while Windows MDM is %s, on a PC or a Mac', gate => {
    mdmGate.current = gate;
    render(windowsPc, SERVER);
    expect(container.textContent).not.toContain('Not supported');

    render(device({ ...everyAgent, osType: 'MACOS' }));
    expect(container.textContent).not.toContain('Not supported');
  });
});

function manager(overrides: Partial<DevicePackageManager>): DevicePackageManager {
  return {
    type: 'WINGET',
    state: 'PRESENT',
    managed: true,
    installing: false,
    version: '1.12.470',
    versionChangedAt: new Date(Date.now() - 4 * 24 * 3_600_000).toISOString() as Instant,
    ...overrides,
  };
}

/** A Windows device on a SaaS tenant with every tool reported, listed in an order the tab must not keep. */
const everyTool = {
  installedAgents: [
    agent('osqueryd', '5.12.0'),
    agent('openframe-chat', '1.7.49'),
    agent('fleetmdm-agent', '4.70.0'),
    agent('openframe-client', '1.7.49'),
  ],
  // MeshCentral is known only by its connection: it still sits between Fleet and Osquery.
  toolConnections: [connection('MESHCENTRAL'), connection('FLEET_MDM')],
};

describe('AgentsTab sections and order', () => {
  it('splits the tools into OpenFrame Tools, Integrated Tools and Package Managers, in the design order', () => {
    appMode.isSaasTenantMode.mockReturnValue(true);
    packageManagers.data = [manager({ type: 'WINGET' }), manager({ type: 'CHOCO', version: '2.7.5' })];
    render(device(everyTool));

    expect(sections().map(section => ({ title: section.title, tools: toolNames(section.cards) }))).toEqual([
      { title: 'OpenFrame Tools', tools: ['OpenFrame Client', 'OpenFrame Chat'] },
      { title: 'Integrated Tools', tools: ['Fleet', 'MeshCentral', 'Osquery'] },
      { title: 'Package Managers', tools: ['Chocolatey', 'WinGet'] },
    ]);
    expect(container.textContent).not.toContain('Agent Versions');
  });

  it('heads every card with Tool, and no card with Agent', () => {
    appMode.isSaasTenantMode.mockReturnValue(true);
    packageManagers.data = [manager({})];
    render(device(everyTool));

    expect(cards()).toHaveLength(6);
    cards().forEach(text => {
      expect(text.startsWith('Tool')).toBe(true);
      expect(text).not.toMatch(/^Agent/);
    });
  });

  it('draws a section only when it has cards', () => {
    render(device({ installedAgents: [agent('fleetmdm-agent')], toolConnections: [connection('FLEET_MDM')] }));

    expect(sections().map(section => section.title)).toEqual(['Integrated Tools']);
  });

  it('names an OpenFrame app without a mark, and draws the integrated tools with theirs', () => {
    render(device(everyTool));

    const [client, , fleet] = cardElements();
    expect(client.textContent).toMatch(/^ToolOpenFrame Client/);
    expect(client.querySelector('svg')).toBeNull();
    expect(fleet.querySelector('svg')).not.toBeNull();
  });

  it('puts an OpenFrame app it does not know at the end of OpenFrame Tools, and any other at the end of Integrated', () => {
    render(
      device({
        installedAgents: [agent('openframe-zeta'), agent('zz-tool'), agent('openframe-client'), agent('osqueryd')],
        toolConnections: [connection('FLEET_MDM')],
      }),
    );

    const [openframe, integrated] = sections();
    expect(openframe.title).toBe('OpenFrame Tools');
    expect(openframe.cards).toHaveLength(2);
    expect(openframe.cards[0]).toMatch(/^ToolOpenFrame Client/);
    expect(openframe.cards[1]).not.toMatch(/^ToolOpenFrame Client/);
    // Fleet by its connection, MeshCentral still pending, Osquery, then the unknown tool.
    expect(integrated.cards).toHaveLength(4);
    expect(toolNames(integrated.cards).slice(0, 3)).toEqual(['Fleet', 'MeshCentral', 'Osquery']);
    expect(integrated.cards[3]).not.toMatch(/^Tool(Fleet|MeshCentral|Osquery)/);
  });
});

describe('AgentsTab Installed status', () => {
  /** The innermost element that says Installed: the status itself, inside the card's value cell. */
  function statusValue(card: Element): Element | null {
    return Array.from(card.querySelectorAll('span')).findLast(span => span.textContent === 'Installed') ?? null;
  }

  it('says Installed in grey text, not a tag, for OpenFrame Client, OpenFrame Chat and Osquery', () => {
    appMode.isSaasTenantMode.mockReturnValue(true);
    render(device(everyTool));

    const [client, chat, fleet, mesh, osquery] = cardElements();
    for (const card of [client, chat, osquery]) {
      expect(card.textContent).toContain('StatusInstalled');
      expect(card.textContent).toContain('Version');
      expect(card.textContent).not.toContain('ID');
      expect(statusValue(card)?.className).toContain('text-ods-text-secondary');
    }
    expect(fleet.textContent).toContain('ONLINE');
    expect(fleet.textContent).toContain(SIGNED_BY);
    expect(mesh.textContent).toContain('ONLINE');
    expect(fleet.textContent).not.toContain('Installed');
    expect(mesh.textContent).not.toContain('Installed');
  });

  it('keeps PENDING, not Installed, for the chat app while it installs', () => {
    appMode.isSaasTenantMode.mockReturnValue(true);
    render(device({ installedAgents: [agent('fleetmdm-agent')], toolConnections: [connection('FLEET_MDM')] }));

    const [chat] = sections()[0].cards;
    expect(chat).toMatch(/^ToolOpenFrame Chat/);
    expect(chat).toContain('PENDING');
    expect(chat).not.toContain('Installed');
  });

  it('says nothing about being installed on an archived device', () => {
    packageManagers.data = [manager({})];
    render(device({ ...everyTool, status: 'ARCHIVED' }));

    expect(container.textContent).not.toContain('Installed');
    expect(container.textContent).toContain('OpenFrame Client');
    expect(container.textContent).toContain(APPROVED_BY);
  });
});

describe('AgentsTab package managers', () => {
  it('draws Chocolatey then WinGet under Package Managers, Installed with Version, Updated and the trust mark', () => {
    packageManagers.data = [
      manager({ type: 'WINGET' }),
      manager({
        type: 'CHOCO',
        version: '2.7.5',
        versionChangedAt: new Date(Date.now() - 21 * 24 * 3_600_000).toISOString() as Instant,
      }),
    ];
    render(device({ installedAgents: [agent('fleetmdm-agent')], toolConnections: [connection('FLEET_MDM')] }));

    const [integrated, managers] = sections();
    expect(integrated.title).toBe('Integrated Tools');
    expect(managers.title).toBe('Package Managers');
    const [choco, winget] = managers.cards;
    expect(choco).toMatch(/^ToolChocolatey/);
    expect(choco).toContain('StatusInstalled');
    expect(choco).toContain('2.7.5');
    expect(choco).toContain('Updated');
    expect(choco).toContain(APPROVED_BY);
    expect(choco).not.toContain(SIGNED_BY);
    expect(winget).toMatch(/^ToolWinGet/);
    expect(winget).toContain('1.12.470');
    expect(winget).toContain(APPROVED_BY);
  });

  it('shows Homebrew on a Mac, Installed and with the trust mark', () => {
    packageManagers.data = [
      manager({ type: 'BREW', version: '5.1.3' }),
      manager({ type: 'WINGET', state: 'UNSUPPORTED', managed: false, version: null }),
    ];
    render(device({ installedAgents: [agent('fleetmdm-agent')], toolConnections: [connection('FLEET_MDM')] }));

    const [homebrew] = sections()[1].cards;
    expect(sections()[1].cards).toHaveLength(1);
    expect(homebrew).toMatch(/^ToolHomebrew/);
    expect(homebrew).toContain('StatusInstalled');
    expect(homebrew).toContain('5.1.3');
    expect(homebrew).toContain(APPROVED_BY);
  });

  it('shows PENDING without Version or Updated while OpenFrame installs a manager, and keeps the trust mark', () => {
    packageManagers.data = [manager({ type: 'CHOCO', state: 'MISSING', installing: true, version: null })];
    render(device({ installedAgents: [agent('fleetmdm-agent')], toolConnections: [connection('FLEET_MDM')] }));

    const [card] = sections()[1].cards;
    expect(card).toContain('PENDING');
    expect(card).not.toContain('Installed');
    expect(card).not.toContain('Version');
    expect(card).not.toContain('Updated');
    expect(card).toContain(APPROVED_BY);
  });

  it('draws the trust mark without a link until one is decided', () => {
    packageManagers.data = [manager({})];
    render(device({ installedAgents: [], toolConnections: [], status: 'ARCHIVED' }));

    const [card] = cardElements();
    expect(card.textContent).toContain(APPROVED_BY);
    expect(card.querySelector('a')).toBeNull();
  });

  it('hides the Updated row while the change time is unknown', () => {
    packageManagers.data = [manager({ versionChangedAt: null })];
    render(device({ installedAgents: [agent('fleetmdm-agent')], toolConnections: [connection('FLEET_MDM')] }));

    const [card] = sections()[1].cards;
    expect(card).toContain('1.12.470');
    expect(card).not.toContain('Updated');
  });

  it('shows the empty mark as the Version of an installed manager reported without one', () => {
    packageManagers.data = [manager({ type: 'CHOCO', version: null, versionChangedAt: null })];
    render(device({ installedAgents: [agent('fleetmdm-agent')], toolConnections: [connection('FLEET_MDM')] }));

    const [card] = sections()[1].cards;
    expect(card).toContain('Chocolatey');
    expect(card).toContain(`Version${EMPTY_VALUE}`);
    expect(card).not.toContain('Updated');
  });

  it('draws no section when no manager gets a card, or the backend has no such field', () => {
    const fleetOnly = { installedAgents: [agent('fleetmdm-agent')], toolConnections: [connection('FLEET_MDM')] };
    packageManagers.data = [manager({ managed: false }), manager({ type: 'CHOCO', state: 'MISSING' })];
    render(device(fleetOnly));
    expect(sections()).toHaveLength(1);

    packageManagers.data = null;
    render(device(fleetOnly));
    expect(container.textContent).not.toContain('Package Managers');
  });

  it('shows the managers, not the empty state, on a device with managers and no agents', () => {
    packageManagers.data = [manager({})];
    render(device({ status: 'ARCHIVED', installedAgents: [], toolConnections: [] }));

    expect(container.textContent).not.toContain('No tools found');
    expect(sections().map(section => section.title)).toEqual(['Package Managers']);
  });

  it('shows the empty state only when there are neither agents nor managers', () => {
    packageManagers.data = [];
    render(device({ status: 'ARCHIVED', installedAgents: [], toolConnections: [] }));

    expect(container.textContent).toContain('No tools found');
  });
});

describe('packageManagerCardData', () => {
  const rowLabels = (card: Parameters<typeof packageManagerCardData>[0], archived?: boolean) =>
    packageManagerCardData(card, archived).items.map(item => item.label);
  const base = {
    type: 'CHOCO' as const,
    label: 'Chocolatey',
    pending: false,
    version: '2.7.5',
    versionChangedAt: new Date(Date.now() - 3 * 24 * 3_600_000).toISOString() as Instant,
  };

  it('gives an installed manager Tool, Status Installed, Version and Updated, and the Approved by footer', () => {
    const data = packageManagerCardData(base);

    expect(data.items.map(item => item.label)).toEqual(['Tool', 'Status', 'Version', 'Updated']);
    expect((data.items[1].value as unknown as ReactElement).type).toBe(InstalledStatus);
    expect(data.items[2].value).toBe('2.7.5');
    expect(data.items[3].value).toBe('3d ago');
    expect(data.footer?.text).toBe(APPROVED_BY);
    expect(data.footer?.link).toBeUndefined();
  });

  it('gives a pending manager Tool and Status only, and the same footer', () => {
    const data = packageManagerCardData({ ...base, pending: true, version: null, versionChangedAt: null });

    expect(data.items.map(item => item.label)).toEqual(['Tool', 'Status']);
    expect(data.footer?.text).toBe(APPROVED_BY);
  });

  it('drops the Installed status on an archived device', () => {
    expect(rowLabels(base, true)).toEqual(['Tool', 'Version', 'Updated']);
  });

  it('keeps the Version row with the empty mark and drops Updated when neither was reported', () => {
    const data = packageManagerCardData({ ...base, version: null, versionChangedAt: null });

    expect(data.items.map(item => item.label)).toEqual(['Tool', 'Status', 'Version']);
    expect((data.items[2].value as unknown as ReactElement).type).toBe(EmptyValue);
  });

  it('drops Updated for a change time it cannot read', () => {
    expect(rowLabels({ ...base, versionChangedAt: 'not a date' as Instant })).toEqual(['Tool', 'Status', 'Version']);
  });
});
