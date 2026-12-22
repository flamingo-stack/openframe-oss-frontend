import { aiSettingsNewPlace } from './ai-settings-new-place';
import { isSaasTenantMode } from './app-mode';
import { type AiSettingsTab, routes } from './routes';

/**
 * A link to an AI settings tab, its edit form open when `edit`: on a SaaS tenant the tab's own page (Mingo ›
 * Customization, Mingo › Settings, Settings › Device Guardrails; `aiSettingsNewPlace`), on an OSS tenant the Settings
 * card's page, which it keeps. Straight there: the old address would only forward to the same place (CU-17tkuw6h6eq).
 */
export function aiSettingsHref(o: { tab: AiSettingsTab; edit?: boolean }): string {
  return isSaasTenantMode() ? aiSettingsNewPlace(o.tab, { edit: o.edit }) : routes.settings.aiSettings(o);
}
