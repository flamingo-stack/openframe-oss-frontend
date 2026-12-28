import type { Metadata } from 'next';
import { AuthTabsShell } from '@/app/(auth)/auth/components/auth-tabs-shell';
import { SIGN_IN_DESCRIPTION, SIGN_IN_TITLE } from '@/lib/sign-in-metadata';

/**
 * Sign Up and Login are the pages search engines may read (`src/proxy.ts`), so they carry the site's own title and
 * description. The other auth pages (invite, password reset) keep the auth layout's "Authentication".
 */
export const metadata: Metadata = {
  title: { absolute: SIGN_IN_TITLE },
  description: SIGN_IN_DESCRIPTION,
};

export default function AuthTabsLayout({ children }: { children: React.ReactNode }) {
  return <AuthTabsShell>{children}</AuthTabsShell>;
}
