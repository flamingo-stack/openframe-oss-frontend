#!/usr/bin/env node
/**
 * Loading geometry: does a page's skeleton hold the place of what loads? (`npm run check:loading-geometry -- <step>`)
 *
 * The measuring is multi-platform-hub's `scripts/check-loading-states.mjs` (its HOLD mode, at 1440 and 390 wide),
 * run as it is; this file only holds what is ours: the pages, which requests are the page's own (held while
 * loading) and which are the shell's (answered), and what a page's parts are. `npm run check:loading` reads code;
 * this measures a running build.
 *
 * Needs: a build on localhost:3000 pointed at a tenant with data (`npm run build` with `NEXT_PUBLIC_APP_MODE`,
 * `NEXT_PUBLIC_TENANT_HOST_URL` and `NEXT_PUBLIC_SHARED_HOST_URL` set, then `npm run start:standalone`), a checkout of
 * multi-platform-hub (`HUB`) and playwright-core of the version that matches the Chromium in the Playwright cache
 * (`PLAYWRIGHT_CORE`). Steps, in order:
 *
 *   sign-in   a window opens on the app: sign in there by hand, it closes itself once the session is saved
 *   record    finds a record for each details page (the first row of its list), then records every API answer once
 *   check     the hub's check on the recording: no sign-in and no backend, the same data every run
 *
 * The session and the recording stay in `LOADING_GEOMETRY_DIR` (a folder in the system temp by default), never in
 * the repository: both hold a live session. Detail pages take the tenant's records, so no record id is kept here.
 *
 * Limits: a recorded answer is keyed by its operation, not its variables, so a query asked several times with other
 * variables replays one answer (the ticket board's columns load the same answer, often empty); the hub's moves are
 * after its carries (a list above that shrinks is credited), so check a reported move on the page before fixing it.
 */
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** The pages: CU-17tkuw6gjf4's 17, plus the scripts list. A details page takes the first record of its list. */
const PAGES = [
  '/mingo/memory',
  '/settings/billing-usage',
  '/notifications',
  '/settings/email-to-ticket',
  '/tickets',
  { details: '/incidents/details', list: '/incidents' },
  { details: '/devices/details', list: '/devices' },
  { details: '/software/details', list: '/software' },
  '/scripts',
  { details: '/scripts/details', list: '/scripts' },
  { details: '/scripts/edit', list: '/scripts', from: '/scripts/details' },
  { details: '/scripts/schedules/details', list: '/scripts/schedules' },
  { details: '/cloud-tenant-management/details', list: '/cloud-tenant-management' },
  { details: '/customers/edit', list: '/customers', from: '/customers/details' },
  { details: '/users/edit', list: '/users', from: '/users/details' },
  '/devices/new',
  '/help-center/trust-center',
  '/settings/download-apps',
];

/** Held while loading: every read of the tenant gateway, the help-center content proxy and the tools. */
const HOLD = '/api/|graphql|/content/|/tools/';

/** Answered while loading: the shell's reads (every page makes them), so only the page's own reads are held. */
const SHELL_OPERATIONS = [
  'FeFeatureFlags',
  'subscriptionGuardQuery',
  'useBillingNoticesQuery',
  'recordPresenceMutation',
  'notificationsDrawerRelayQuery',
  'deviceStatusSupportRelayQuery',
  'TicketStatuses',
  'unreadCountsRelayQuery',
  'currentTimerRelayQuery',
  'myTimeEntriesRelayQuery',
  'AdminAiConfig',
  'SupportedAiModels',
  'GetDialogs',
  'GetOrganizationsMin',
  'authStoreProfileQuery',
  'needsYouInsightsSourceQuery',
  'billingBarsQuery',
  'useMingoModelPricingQuery',
  'useAiBalanceLowTokensQuery',
  'mingoUsageHydratorQuery',
  'onboardingProgressRelayQuery',
  'approvalNotificationsRelayQuery',
  'GetApprovalDialogs',
  'GetApprovalDialogsCount',
  'outdatedClientCountRelayQuery',
  'GetPendingApprovalTickets',
  'GetEscalatedTickets',
  'GetPendingApprovalTicketsCount',
  'GetTickets',
];
const SHELL_CONTENT = [
  'chat/commands',
  'chat/empty-state',
  'announcements/active',
  'auth/identity',
  'walkthrough-video',
  'ai-agents',
  'ai-agents/mingo',
  'tickets/stream',
];
/** Matched on `<url> <body>`: a GET ends in a space, so `ai-agents` never takes `ai-agents/fae` (a page's own). */
const RELEASE = `/api/me |/content/api/(${SHELL_CONTENT.join('|')}) |\\b(${SHELL_OPERATIONS.join('|')})\\b`;

/** A page's parts: the page header and its body (the app draws no `<section>`; the shell's columns stay out). */
const PARTS = 'main > .ods-content-scope > div > *';

const BASE = process.env.LOADING_GEOMETRY_BASE ?? 'http://localhost:3000';
const DIR = process.env.LOADING_GEOMETRY_DIR ?? join(tmpdir(), 'openframe-loading-geometry');
const SESSION = join(DIR, 'session.json');
const RECORDING = join(DIR, 'recording.json');
const PATHS = join(DIR, 'paths.json');

const step = process.argv[2];
const { HUB, PLAYWRIGHT_CORE } = process.env;
if (!['sign-in', 'record', 'check'].includes(step) || !HUB || !PLAYWRIGHT_CORE) {
  console.error('usage: HUB=<multi-platform-hub checkout> PLAYWRIGHT_CORE=<playwright-core dir> \\');
  console.error('  npm run check:loading-geometry -- sign-in | record | check [path ...]');
  process.exit(2);
}
mkdirSync(DIR, { recursive: true });
chmodSync(DIR, 0o700);

/** Stops the run with one line, no stack: every stop here is a step to take, not a bug. */
function stop(message) {
  console.error(`check-loading-geometry: ${message}`);
  process.exit(1);
}

/** Runs one of the hub's scripts as it is; its exit code is this run's. */
function hub(script, args) {
  const run = spawnSync(process.execPath, [join(HUB, 'scripts', script), '--base', BASE, ...args], {
    stdio: 'inherit',
    env: process.env,
  });
  if (run.status !== 0) process.exit(run.status ?? 1);
}

/** Each details page with the first record its list links to; the session is written back (its token may renew). */
async function resolvePages() {
  const { chromium } = createRequire(`${PLAYWRIGHT_CORE}/`)(PLAYWRIGHT_CORE);
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const context = await browser.newContext({ storageState: SESSION, viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  // A session is good for one recording: the recording renews its token and keeps the result, not the session file.
  await page.goto(`${BASE}/mingo`, { waitUntil: 'load', timeout: 120000 });
  await page.waitForTimeout(5000);
  const signedIn = await page.evaluate(
    () =>
      location.pathname.startsWith('/mingo') &&
      JSON.parse(localStorage.getItem('auth-storage') ?? '{}')?.state?.isAuthenticated === true,
  );
  if (!signedIn) {
    await browser.close();
    stop('the saved session is signed out (a recording uses it up): run the sign-in step again');
  }
  const paths = [];
  for (const entry of PAGES) {
    if (typeof entry === 'string') {
      paths.push(entry);
      continue;
    }
    const link = `${entry.from ?? entry.details}?id=`;
    await page.goto(BASE + entry.list, { waitUntil: 'load', timeout: 120000 });
    const href = await page
      .waitForFunction(
        prefix =>
          [...document.querySelectorAll('a[href]')].map(a => a.getAttribute('href')).find(h => h.startsWith(prefix)),
        link,
        { timeout: 30000 },
      )
      .then(handle => handle.jsonValue())
      .catch(() => null);
    if (!href) console.error(`skipped ${entry.details}: ${entry.list} lists no record`);
    else paths.push(entry.details + href.slice(href.indexOf('?')));
  }
  await context.storageState({ path: SESSION });
  await browser.close();
  return paths;
}

if (step === 'sign-in') {
  hub('loading-states-sign-in.mjs', ['--out', SESSION, '--start', '/mingo', '--ready', '/mingo']);
} else if (step === 'record') {
  if (!existsSync(SESSION)) stop(`no session in ${DIR}: run the sign-in step first`);
  const paths = await resolvePages();
  writeFileSync(PATHS, JSON.stringify(paths), { mode: 0o600 });
  hub('loading-states-record.mjs', ['--storage-state', SESSION, '--api', HOLD, '--out', RECORDING, ...paths]);
} else {
  if (!existsSync(RECORDING)) stop(`no recording in ${DIR}: run the record step first`);
  const given = process.argv.slice(3);
  const paths = given.length ? given : JSON.parse(readFileSync(PATHS, 'utf8'));
  hub('check-loading-states.mjs', [
    ...['--replay', RECORDING, '--heights', '--hold', HOLD, '--release', RELEASE, '--parts', PARTS],
    ...paths,
  ]);
}
