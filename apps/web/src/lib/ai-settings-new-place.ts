import { type AiSettingsTab, type MingoCustomizationTab, routes, TAB_IDS } from './routes';

/**
 * Where the Settings card's AI settings live on a SaaS tenant (CU-17tkuw6h6eq): Mingo's and Fae's in Mingo's section
 * (Customization, Settings), the device ones in Settings › Device Guardrails. An OSS tenant keeps the card's page,
 * `/settings/ai-settings`. Imports nothing but `routes`, so the old page's redirect, the links (`aiSettingsHref`) and
 * what Mingo is told about the page (`mingo-customization-views.ts`) read one table without the app's runtime config.
 */

/**
 * The AI settings view each Mingo › Customization tab shows: the address names Fae's tab `fae`, and its view is the
 * customer one. The one table for the page, for what Mingo is told about it (`resolvePageContext`) and for where an old
 * link to a view lands ({@link aiSettingsNewPlace}).
 */
export const MINGO_CUSTOMIZATION_VIEWS: Readonly<Record<MingoCustomizationTab, AiSettingsTab>> = {
  mingo: 'mingo',
  fae: 'customer',
};

/** Mingo › Customization at the tab that shows `view`. Mingo's tab is the page's first: its address names none. */
function customizationPlace(view: AiSettingsTab, edit: true | undefined): string {
  const tab = TAB_IDS.mingoCustomization.find(id => MINGO_CUSTOMIZATION_VIEWS[id] === view);
  return routes.mingo.customization({ tab: tab === TAB_IDS.mingoCustomization[0] ? undefined : tab, edit });
}

/** Each view's page on a SaaS tenant, its edit form open when `edit`. */
const NEW_PLACE: Readonly<Record<AiSettingsTab, (edit: true | undefined) => string>> = {
  mingo: edit => customizationPlace('mingo', edit),
  customer: edit => customizationPlace('customer', edit),
  guardrails: edit => routes.mingo.settings({ edit }),
  // With `remote-access-approval` off that page opens Settings, which then has no card for it.
  'device-guardrails': edit => routes.settings.deviceGuardrails({ edit }),
};

/**
 * Where the Settings card's AI settings tab `tab` lives on a SaaS tenant, its edit form open when `edit`. No tab, or one
 * the card never had, is its first: Mingo's, as the card's page opens it.
 */
export function aiSettingsNewPlace(tab: string | null | undefined, { edit = false }: { edit?: boolean } = {}): string {
  const view = TAB_IDS.aiSettings.find(id => id === tab) ?? TAB_IDS.aiSettings[0];
  return NEW_PLACE[view](edit || undefined);
}

/**
 * Where an old address of the Settings card's page (`/settings/ai-settings?…`) goes on a SaaS tenant: its `?tab=`'s new
 * place, `?edit=true` kept, every other param riding along.
 */
export function aiSettingsRedirect(search: URLSearchParams): string {
  const place = aiSettingsNewPlace(search.get('tab'), { edit: search.get('edit') === 'true' });
  const rest = new URLSearchParams(search);
  rest.delete('tab');
  rest.delete('edit');
  const extra = rest.toString();
  if (!extra) return place;
  return `${place}${place.includes('?') ? '&' : '?'}${extra}`;
}
