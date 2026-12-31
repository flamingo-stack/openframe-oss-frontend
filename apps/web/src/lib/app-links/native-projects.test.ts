import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  APP_LINK_ENVIRONMENTS,
  APP_LINK_PATH,
  APP_SCHEMES,
  type AppLinkEnvironment,
} from '@flamingo-stack/openframe-frontend-core/app-links';
import { describe, expect, it } from 'vitest';

/**
 * The native projects cannot import the shared list, so they repeat its addresses. A copy that drifts fails in silence:
 * the phone opens the browser instead of the app.
 */
const native = (path: string) => readFileSync(resolve(import.meta.dirname, '../../../../', path), 'utf8');

const ENVIRONMENTS = Object.keys(APP_LINK_ENVIRONMENTS) as AppLinkEnvironment[];

describe('the native projects claim the addresses open links use', () => {
  it.each(ENVIRONMENTS)('iOS, %s', environment => {
    const { host, secondHost, phoneApp } = APP_LINK_ENVIRONMENTS[environment];
    const settings = native('mobile/ios/App/App.xcodeproj/project.pbxproj')
      .split('buildSettings = {')
      .filter(block => block.includes(`PRODUCT_BUNDLE_IDENTIFIER = ${phoneApp};`));
    expect(settings.length).toBeGreaterThan(0);
    for (const block of settings) {
      expect(block.match(/OPENFRAME_LINK_HOST = ([^;]+);/)?.[1]).toBe(host);
      // An environment with no second address repeats its first: the entitlement cannot be left out per build.
      expect(block.match(/OPENFRAME_LINK_SECOND_HOST = ([^;]+);/)?.[1]).toBe(secondHost ?? host);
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
      Object.fromEntries(
        ENVIRONMENTS.map(name => [APP_LINK_ENVIRONMENTS[name].phoneApp, APP_LINK_ENVIRONMENTS[name].host]),
      ),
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
