import type { ChatMessage } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import { describe, expect, it } from 'vitest';
import { latestMingoProfileResult } from './profile-mingo-draft';

const payload = '<SyncML><SyncBody><Final /></SyncBody></SyncML>';
const draft = {
  kind: 'mdm-profile-draft',
  name: 'Set Camera',
  payload,
  organizationIds: ['customer-1'],
  affectedDeviceCount: 3,
};

function toolResult(toolName: string, output: unknown): ChatMessage {
  return {
    id: toolName,
    role: 'assistant',
    parts: [{ type: 'dynamic-tool', toolName, toolCallId: toolName, state: 'output-available', input: {}, output }],
  };
}

describe('Mingo profile draft results', () => {
  it('only prefills from the structured draft tool result', () => {
    const message = toolResult('draftMdmProfile', JSON.stringify(draft));
    expect(latestMingoProfileResult([message])?.value).toEqual(draft);
    expect(latestMingoProfileResult([toolResult('otherTool', draft)])).toBeNull();
    expect(latestMingoProfileResult([toolResult('draftMdmProfile', { ...draft, affectedDeviceCount: -1 })])).toBeNull();
    expect(
      latestMingoProfileResult([
        { id: 'plain-text', role: 'assistant', parts: [{ type: 'text', text: JSON.stringify(draft) }] },
      ]),
    ).toBeNull();
  });

  it('keeps customer names and path/value pairs from a current draft alongside the exact submitted XML', () => {
    const details = {
      customerNames: ['Summit Law'],
      settings: [{ locUri: './Device/Vendor/MSFT/Policy/Config/Camera/AllowCamera', value: '0' }],
    };
    expect(latestMingoProfileResult([toolResult('draftMdmProfile', { ...draft, ...details })])?.value).toEqual({
      ...draft,
      ...details,
    });
  });

  it('keeps the Windows editions the technician can verify before approving', () => {
    const supportedWindowsEditions = ['Pro', 'Enterprise', 'Education'];
    const message = toolResult('draftMdmProfile', { ...draft, supportedWindowsEditions });

    expect(latestMingoProfileResult([message])?.value).toEqual({ ...draft, supportedWindowsEditions });
  });

  it('prefills the rule when the draft omits an optional status and assignee', () => {
    const incidentRule = { createIncident: true, severity: 'MEDIUM', createTicket: true };
    const message = toolResult('draftMdmProfile', { ...draft, incidentRule });
    expect(latestMingoProfileResult([message])?.value).toEqual({
      ...draft,
      incidentRule: { ...incidentRule, ticketStatusId: null, ticketAssigneeId: null },
    });
  });

  it('replaces a draft with the confirmation from the approved create tool', () => {
    const saved = { kind: 'mdm-profile-saved', profileId: 'profile-2', name: 'Set Camera' };
    expect(
      latestMingoProfileResult([toolResult('draftMdmProfile', draft), toolResult('createMdmProfile', saved)])?.value,
    ).toEqual(saved);
  });
});
