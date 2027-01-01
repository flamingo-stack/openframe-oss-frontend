import {
  HamburgerIcon,
  OpenframeLogoIcon,
  UserClassicIcon,
  XSmallIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { BRAND_LEGAL_NAME } from '@flamingo-stack/openframe-frontend-core/utils/platform-identity';
import type React from 'react';
import type { AppConfig } from '../app-config';
import { getAppUrl } from '../utils';

export const openframeConfig: AppConfig = {
  name: 'OpenFrame',
  legalName: BRAND_LEGAL_NAME,
  description:
    'Distributed platform creating a unified layer for data, APIs, automation, and AI. Simplifies IT and security operations.',
  get url() {
    return getAppUrl();
  },
  get logo() {
    return `${getAppUrl()}/assets/openframe/apple-touch-icon.png`;
  },
  slogan: 'Open Source Application Framework',
  platform: 'openframe',
  brandColors: {
    primary: '#5efaf0', // Cyan - for metadata only (actual UI uses ODS CSS)
    accent: '#FFFFFF', // White - for metadata only (actual UI uses ODS CSS)
    background: '#0A0A0A', // Dark - for metadata only (actual UI uses ODS CSS)
    text: '#FFFFFF', // White - for metadata only (actual UI uses ODS CSS)
  },
  seo: {
    title: 'OpenFrame - Open Source Framework',
    titleTemplate: '%s | OpenFrame',
    description:
      'Distributed platform creating a unified layer for data, APIs, automation, and AI. Simplifies IT and security operations.',
    keywords: ['open source', 'framework', 'IT operations', 'automation', 'security', 'MSP tools'],
    get ogImage() {
      return `${getAppUrl()}/assets/openframe/og-image.png`;
    },
    get twitterImage() {
      return `${getAppUrl()}/assets/openframe/twitter-image.png`;
    },
  },
  layout: {
    showHeader: true,
    showFooter: true,
    showAnnouncement: false,
    showSidebar: false,
    headerType: 'platform',
  },
  navigation: {
    logo: {
      href: '/',
      text: 'OpenFrame',
      icon: 'openframe',
      getElement: () => (
        <span className="flex items-center gap-3">
          <OpenframeLogoIcon
            color="var(--color-text-on-accent)"
            secondaryColor="var(--color-text-primary)"
            className="h-8 w-8"
          />
          <span className="font-semibold text-ods-text-primary text-code">OpenFrame</span>
        </span>
      ),
    },
    showPlatformNav: true,
    showAdminNav: false,
    showAdminMenuInHeader: false,
    allowedRoutes: ['/docs', '/examples', '/api', '/profile', '/contact'],
    restrictedRoutes: ['/admin', '/vendors', '/margin-increase'],
  },
  ui: {
    showUserMenu: true,
    showMobileNav: true,
    showSearchBar: true,
    headerStyle: 'default',
    headerAutoHide: true,
    getHeaderActions: ({ user, router, onSignUp }) => {
      const left: React.ReactElement[] = [];
      const right: React.ReactElement[] = [];

      // User menu buttons
      if (user) {
        right.push(
          <Button
            key="profile-button"
            variant="transparent"
            size="small-legacy"
            // oxlint-disable-next-line eslint-js/no-restricted-syntax -- older than the rule: use routes.* when you work on this
            onClick={() => router.push('/profile')}
            leftIcon={<UserClassicIcon className="h-5 w-5" />}
          >
            Profile
          </Button>,
        );
      } else if (onSignUp) {
        right.push(
          <Button key="signup-button" variant="accent" size="small-legacy" onClick={onSignUp}>
            Sign Up
          </Button>,
        );
      }

      // OpenFrame CTA - Get Started button
      right.push(
        <Button
          key="get-started-button"
          variant="outline"
          size="small-legacy"
          onClick={() => window.open('https://github.com/openframe-dev', '_blank')}
        >
          Get Started
        </Button>,
      );

      return { left, right };
    },
    mobileNav: {
      menuIcon: <HamburgerIcon className="h-6 w-6 text-ods-text-primary" />,
      closeIcon: <XSmallIcon className="h-4 w-4 text-ods-text-primary" />,
    },
  },
  footer: {
    showWaitlist: false,
    logo: {
      getElement: () => (
        <OpenframeLogoIcon
          color="var(--color-text-on-accent)"
          secondaryColor="var(--color-text-primary)"
          size={32}
          className="h-8 w-8 flex-shrink-0"
        />
      ),
    },
    name: {
      getElement: () => <span className="font-semibold text-ods-text-primary text-code">OpenFrame</span>,
    },
    sections: [
      {
        title: 'RESOURCES',
        links: [
          { href: '/docs', label: 'Documentation' },
          { href: '/examples', label: 'Examples' },
        ],
      },
      {
        title: 'COMPANY',
        links: [
          { href: '/about', label: 'About' },
          { href: '/contact', label: 'Contact' },
        ],
      },
    ],
  },
  contact: {
    email: 'hello@openframe.dev',
    supportUrl: '/support',
  },
  social: {
    github: 'https://github.com/openframe-dev',
    twitter: 'https://twitter.com/openframe_dev',
  },
};
