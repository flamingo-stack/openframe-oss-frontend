import { create } from 'zustand';
import { useAuthStore } from '@/app/(auth)/auth/stores';
import type { RoleDraft } from '../utils/role-draft';

interface RoleDraftStore {
  draft: RoleDraft | null;
  /** The role the edits change, by name; null while they change nothing. Off the page it stays as it was there. */
  unsavedRole: string | null;
  setDraft: (draft: RoleDraft | null) => void;
  setUnsavedRole: (name: string | null) => void;
}

/**
 * The unsaved edits of one role. In memory, so that leaving the page (the sidebar, a notification, the browser's Back)
 * does not lose them; a reload does.
 */
export const useRoleDraftStore = create<RoleDraftStore>()(set => ({
  draft: null,
  unsavedRole: null,
  setDraft: draft => set(draft ? { draft } : { draft, unsavedRole: null }),
  setUnsavedRole: unsavedRole => set({ unsavedRole }),
}));

// Signed out, or someone else signed in: the edits were the first person's.
useAuthStore.subscribe((state, previous) => {
  if (state.user?.id !== previous.user?.id) useRoleDraftStore.getState().setDraft(null);
});

// A reload or a closed tab drops the edits from any page of the app, so the browser asks first.
const askBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
useRoleDraftStore.subscribe(({ unsavedRole }) => {
  if (unsavedRole === null) window.removeEventListener('beforeunload', askBeforeUnload);
  else window.addEventListener('beforeunload', askBeforeUnload);
});
