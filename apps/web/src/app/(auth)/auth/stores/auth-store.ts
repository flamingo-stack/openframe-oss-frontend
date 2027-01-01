/* oxlint-disable no-param-reassign -- `state` is an immer draft (zustand's immer middleware): writing to it is how
 * this store is updated. */
import { create } from 'zustand';
import { devtools, persist } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';
import { AUTH_STORAGE_KEY } from '@/lib/super-user-seed';
import { useOnboardingStore } from '@/stores/onboarding-store';

/**
 * Authentication Store
 * Manages user authentication state following OpenFrame patterns
 */

interface UserImage {
  imageUrl: string;
  hash: string;
}

interface User {
  id: string;
  email: string;
  // Fields populated from /me endpoint initially
  emailVerified?: boolean;
  firstName?: string;
  lastName?: string;
  roles?: string[];
  /** The name `/me` carries: the fallback while the first and last name are not read (`signedInName`). */
  displayName?: string;
  /** The role held where the backend runs roles (RBAC), as the UI names it; null where it does not. Never a gate. */
  roleName?: string | null;
  organizationId?: string;
  organizationName?: string;
  role?: string;
  tenantId?: string;
  tenantName?: string;
  /** A super tenant session looking at another tenant's host (`/me` `user.isSuperUser`). */
  isSuperUser?: boolean;
  // Fields populated from full profile fetch
  status?: string;
  image?: UserImage;
  createdAt?: string;
  updatedAt?: string;
}

export interface AuthState {
  // State
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isLoadingProfile: boolean;
  error: string | null;
  tenantId: string | null; // Store tenant ID in memory

  // Actions
  login: (user: User) => void;
  logout: () => void;
  updateUser: (user: Partial<User>) => void;
  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;
  clearError: () => void;
  setTenantId: (tenantId: string | null) => void;
  fetchFullProfile: () => Promise<Partial<User> | null>;
}

const initialState = {
  user: null,
  isAuthenticated: false,
  isLoading: false,
  isLoadingProfile: false,
  error: null,
  tenantId: null,
};

// Helper to fetch full user profile
async function fetchUserProfile(userId: string): Promise<Partial<User> | null> {
  try {
    const { fetchProfile } = await import('./auth-store-profile');
    return await fetchProfile(userId);
  } catch (error) {
    console.error('[AuthStore] Failed to fetch user profile:', error);
    return null;
  }
}

export const useAuthStore = create<AuthState>()(
  devtools(
    persist(
      immer((set, get) => ({
        // State
        ...initialState,

        // Actions
        login: newUser =>
          set(state => {
            if (state.user && state.user.id === newUser.id) {
              for (const [key, value] of Object.entries(newUser)) {
                if (value !== undefined) {
                  (state.user as Record<string, unknown>)[key] = value;
                }
              }
            } else {
              state.user = newUser;
            }
            state.isAuthenticated = true;
            state.error = null;
          }),

        logout: () => {
          set(state => {
            state.user = null;
            state.isAuthenticated = false;
            state.error = null;
            state.tenantId = null; // Clear tenant ID on logout
          });
          // Reset in-memory onboarding progress. Both logout funnels (`use-auth`
          // and `forceLogout`) call this action, and two of them don't reload the
          // page — native-shell logout and saas-tenant `forceLogout`. Without this,
          // the next user in the same tab inherits the previous user's onboarding
          // state (stale chrome, and a wrong post-login onboarding redirect). Mirrors
          // the existing `clearMingoContext()` reset in `forceLogout`.
          useOnboardingStore.getState().reset();
        },

        updateUser: userUpdate =>
          set(state => {
            if (state.user) {
              Object.assign(state.user, userUpdate);
            }
          }),

        setLoading: loading =>
          set(state => {
            state.isLoading = loading;
          }),

        setError: error =>
          set(state => {
            state.error = error;
            state.isLoading = false;
          }),

        clearError: () =>
          set(state => {
            state.error = null;
          }),

        setTenantId: tenantId =>
          set(state => {
            state.tenantId = tenantId;
          }),

        fetchFullProfile: async () => {
          const { user, isLoadingProfile } = get();
          if (!user?.id || isLoadingProfile) return null;

          set(state => {
            state.isLoadingProfile = true;
          });

          try {
            const fullProfile = await fetchUserProfile(user.id);

            if (fullProfile) {
              set(state => {
                if (state.user) {
                  const { image, ...rest } = fullProfile;
                  Object.assign(state.user, rest);
                  if (
                    image &&
                    (state.user.image?.imageUrl !== image.imageUrl || state.user.image?.hash !== image.hash)
                  ) {
                    state.user.image = image;
                  }
                }
                state.isLoadingProfile = false;
              });
            } else {
              set(state => {
                state.isLoadingProfile = false;
              });
            }

            return fullProfile;
          } catch (error) {
            console.error('[AuthStore] Failed to fetch user profile:', error);
            set(state => {
              state.isLoadingProfile = false;
            });
            return null;
          }
        },
      })),
      {
        name: AUTH_STORAGE_KEY, // Storage key (the super user seed reads it before paint)
        partialize: state => ({
          // Only persist these fields
          user: state.user,
          isAuthenticated: state.isAuthenticated,
          tenantId: state.tenantId,
        }),
      },
    ),
    {
      name: 'auth-store', // Redux DevTools name
    },
  ),
);

// Selectors for optimized re-renders
export const selectUser = (state: AuthState) => state.user;
export const selectIsAuthenticated = (state: AuthState) => state.isAuthenticated;
export const selectIsLoading = (state: AuthState) => state.isLoading;
export const selectError = (state: AuthState) => state.error;

// Export User type for external use
export type { User, UserImage };
