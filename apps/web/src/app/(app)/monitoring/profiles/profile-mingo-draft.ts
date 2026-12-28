import { type ChatMessage, isToolPart } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import { z } from 'zod';
import { create } from 'zustand';
import { type ProfileForm, profileRuleSchema } from './profile-contract';

// A draft is read, not saved: the form it opens holds the save rules (a customer, a name, the file's size), so a draft
// that does not meet them yet still gets its card instead of an older one.
const profileDraftSchema = z.object({
  organizationIds: z.array(z.string().min(1)),
  name: z.string(),
  payload: z.string(),
  incidentRule: profileRuleSchema
    .extend({
      ticketStatusId: z.string().nullable().default(null),
      ticketAssigneeId: z.string().nullable().default(null),
    })
    .optional(),
  kind: z.literal('mdm-profile-draft'),
  affectedDeviceCount: z.number().int().nonnegative(),
  customerNames: z.array(z.string().trim().min(1)).optional(),
  settings: z.array(z.object({ locUri: z.string().min(1), value: z.string() })).optional(),
  supportedWindowsEditions: z.array(z.string().trim().min(1)).nullish(),
});
const savedProfileSchema = z.object({
  kind: z.literal('mdm-profile-saved'),
  profileId: z.string().min(1),
  name: z.string().min(1),
});

export type MingoProfileResult = {
  toolCallId: string;
  value: z.infer<typeof profileDraftSchema> | z.infer<typeof savedProfileSchema>;
};

function profileResultSchema(toolName: string) {
  switch (toolName) {
    case 'draftMdmProfile':
      return profileDraftSchema;
    case 'createMdmProfile':
      return savedProfileSchema;
    default:
      return null;
  }
}

export function latestMingoProfileResult(messages: readonly ChatMessage[]): MingoProfileResult | null {
  for (const message of [...messages].reverse()) {
    if (message.role !== 'assistant') continue;
    for (const part of [...message.parts].reverse()) {
      if (!isToolPart(part) || part.state !== 'output-available') continue;

      const schema = profileResultSchema(part.toolName);
      if (!schema) continue;

      let output = part.output;
      if (typeof output === 'string') {
        try {
          output = JSON.parse(output);
        } catch {
          continue;
        }
      }
      const result = schema.safeParse(output);
      if (result.success) return { toolCallId: part.toolCallId, value: result.data };
    }
  }
  return null;
}

type PrefilledDraft = { toolCallId: string; values: Partial<ProfileForm> };
type ProfilePrefill = { draft: PrefilledDraft | undefined; setDraft: (draft: ProfilePrefill['draft']) => void };

export const useProfilePrefillStore = create<ProfilePrefill>()(set => ({
  draft: undefined,
  setDraft: draft => set({ draft }),
}));
