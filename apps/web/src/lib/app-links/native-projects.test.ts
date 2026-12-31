import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { APP_LINK_PATH, APP_SCHEMES, appLinkSite } from '@flamingo-stack/openframe-frontend-core/app-links';
import { describe, expect, it } from 'vitest';

/**
 * The native projects cannot import the shared rule for the hub's address, so each build states its own. One that drifts
 * fails in silence: the phone opens the browser instead of the app.
 */
const native = (path: string) => readFileSync(resolve(import.meta.dirname, '../../../../', path), 'utf8');

const PHONE_APP = 'ai.openframe.mobile';
/** The sign-in address each phone app is built for. */
const BUILDS = [
  { phoneApp: PHONE_APP, site: appLinkSite('https://openframe.ai') },
  { phoneApp: `${PHONE_APP}.stage`, site: appLinkSite('https://openframe.miami') },
  { phoneApp: `${PHONE_APP}.dev`, site: appLinkSite('https://qa.openframe.build') },
];

describe('the native projects claim the addresses open links use', () => {
  it.each(BUILDS)('iOS, $phoneApp', ({ phoneApp, site }) => {
    const settings = native('mobile/ios/App/App.xcodeproj/project.pbxproj')
      .split('buildSettings = {')
      .filter(block => block.includes(`PRODUCT_BUNDLE_IDENTIFIER = ${phoneApp};`));
    expect(settings.length).toBeGreaterThan(0);
    for (const block of settings) {
      expect(block.match(/OPENFRAME_LINK_HOST = ([^;]+);/)?.[1]).toBe(site.hub);
      // A build with no second address repeats its first: the entitlement cannot be left out per build.
      expect(block.match(/OPENFRAME_LINK_SECOND_HOST = ([^;]+);/)?.[1]).toBe(site.second ?? site.hub);
    }
  });

  it('iOS claims both addresses of a build and no other', () => {
    const claimed = [...native('mobile/ios/App/App/App.entitlements').matchAll(/applinks:([^<]+)</g)].map(m => m[1]);
    expect(claimed).toEqual(['$(OPENFRAME_LINK_HOST)', '$(OPENFRAME_LINK_SECOND_HOST)']);
  });

  it('Android, every environment', () => {
    const gradle = native('mobile/android/app/build.gradle');
    const base = gradle.match(/applicationId "([^"]+)"/)?.[1];
    const flavors = [...gradle.matchAll(/^\s+(?:prod|stage|dev)\s+\{ dimension "env";(.*)$/gm)].map(([, line = '']) => [
      `${base}${line.match(/applicationIdSuffix "([^"]+)"/)?.[1] ?? ''}`,
      line.match(/linkHost: "([^"]+)"/)?.[1],
    ]);
    expect(Object.fromEntries(flavors)).toEqual(
      Object.fromEntries(BUILDS.map(({ phoneApp, site }) => [phoneApp, site.hub])),
    );
  });

  it('Android claims the path of open links and nothing else', () => {
    const manifest = native('mobile/android/app/src/main/AndroidManifest.xml');
    const filter = manifest.split('<intent-filter').find(block => block.includes('${linkHost}'));
    const paths = [...(filter ?? '').matchAll(/android:path(?:Prefix|Pattern)?="([^"]+)"/g)].map(m => m[1]);
    expect(paths).toEqual([APP_LINK_PATH, `${APP_LINK_PATH}/`]);
  });

  it('the desktop app may open Fae by the scheme links for Fae use', () => {
    const shell = native('desktop/src-tauri/src/lib.rs');
    expect(shell.match(/const APP_LINK_SCHEMES: &\[&str\] = &\[([^\]]+)\]/)?.[1]).toContain(`"${APP_SCHEMES.fae}"`);
  });
});
