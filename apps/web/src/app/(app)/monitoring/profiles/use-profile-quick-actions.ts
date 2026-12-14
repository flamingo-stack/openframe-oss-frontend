'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { usePathname, useSearchParams } from 'next/navigation';
import { useRef } from 'react';
import { publishMingoMessage, snapshotSendContext } from '@/app/(app)/mingo/hooks/use-mingo-unified-chat-state';
import { DIALOG_INTENT, type DialogIntent } from '@/app/(app)/tickets/constants';
import { getErrorMessage } from '@/lib/handle-api-error';
import { isProfileTooLarge, PROFILE_TOO_LARGE, stripXmlDeclaration } from './profile-contract';
import { readUnsavedProfileXml } from './profile-file-check';
import {
  CHECK_PROFILE_FILE,
  CHECK_PROFILE_FILE_REQUEST,
  OPEN_PROFILE_COMPOSER,
  profileQuickActionPage,
  type ProfileQuickActionPage,
} from './profile-quick-actions';
import { useWindowsMdmProfilesGate } from './use-windows-mdm-profiles-gate';

const FILE_CHECK_FAILED = 'Could not check the profile file';

/**
 * "Check this file" in a chat of its own: the file rides the message beside the prompt, so the prompt stays short
 * and the file is not echoed into the thread as text.
 */
export async function startProfileFileCheck(
  startNewDialog: (options: { title: string }) => Promise<string | null>,
  prompt: string,
  windowsMdmProfileXml: string,
): Promise<string | null> {
  const context = snapshotSendContext();
  const dialogId = await startNewDialog({ title: 'Check this file' });
  if (!dialogId) throw new Error('Could not start a chat for the profile file check.');
  await publishMingoMessage(dialogId, prompt, context, { windowsMdmProfileXml });
  return dialogId;
}

interface ProfileQuickActionsOptions {
  /** The composer draws its quick actions here (the dock's `composerQuickActions`). */
  shown: boolean;
  sendInNewDialog: (text: string, sent: { windowsMdmProfileXml: string }) => Promise<string | null>;
  createIntentDialog: (intent: DialogIntent) => Promise<string | null>;
}

interface ProfileQuickActions {
  /** The profile page whose actions the composer offers; undefined off a profile page or while the flag is off. */
  page: ProfileQuickActionPage | undefined;
  /** A profile page whose flag has not answered: its actions are drawn in their loading form, not left out. */
  loading: boolean;
  /** Runs a profile action; false for any other action, which the caller sends as a prompt. */
  send: (text: string) => boolean;
}

/** The Windows MDM profile pages' composer quick actions: which ones are offered and what each one does. */
export function useProfileQuickActions({
  shown,
  sendInNewDialog,
  createIntentDialog,
}: ProfileQuickActionsOptions): ProfileQuickActions {
  const pathname = usePathname();
  const tab = useSearchParams().get('tab');
  const gate = useWindowsMdmProfilesGate();
  const { toast } = useToast();
  const checkingFile = useRef(false);
  const profilePage = shown && pathname ? profileQuickActionPage(pathname, tab) : undefined;
  const page = gate === 'on' ? profilePage : undefined;

  function checkFile() {
    if ((page !== 'new' && page !== 'edit') || checkingFile.current) return;
    const unsaved = readUnsavedProfileXml();
    const xml = unsaved && stripXmlDeclaration(unsaved);
    if (!xml?.trim()) {
      toast({ title: 'Upload or paste an XML file first', variant: 'destructive' });
      return;
    }
    if (isProfileTooLarge(xml)) {
      toast({ title: FILE_CHECK_FAILED, description: PROFILE_TOO_LARGE, variant: 'destructive' });
      return;
    }

    checkingFile.current = true;
    void sendInNewDialog(CHECK_PROFILE_FILE_REQUEST, { windowsMdmProfileXml: xml })
      .catch((error: unknown) =>
        toast({ title: FILE_CHECK_FAILED, description: getErrorMessage(error), variant: 'destructive' }),
      )
      .finally(() => {
        checkingFile.current = false;
      });
  }

  function send(text: string): boolean {
    if (text === OPEN_PROFILE_COMPOSER) {
      if (page === 'list' || page === 'new') void createIntentDialog(DIALOG_INTENT.CREATE_PROFILE);
      return true;
    }
    if (text === CHECK_PROFILE_FILE) {
      checkFile();
      return true;
    }
    return false;
  }

  return { page, loading: gate === 'loading' && profilePage !== undefined, send };
}
