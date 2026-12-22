import { type AiSettingsTab, type MingoCustomizationTab, routes, TAB_IDS } from '@/lib/routes';

/**
 * The AI settings view each Mingo › Customization tab shows: the address names Fae's tab `fae`, and its view is the
 * customer one. The one table for the page and for what Mingo is told about it (`resolvePageContext`).
 */
const VIEW_OF_TAB: Record<MingoCustomizationTab, AiSettingsTab> = { mingo: 'mingo', fae: 'customer' };

/** The view Mingo › Customization shows for its `?tab=`: Mingo's for none, or for a tab it does not have. */
export function mingoCustomizationViewOf(tab: string | null): AiSettingsTab {
  const known = TAB_IDS.mingoCustomization.find(id => id === tab) ?? 'mingo';
  return VIEW_OF_TAB[known];
}

/** The address of the Mingo › Customization tab that shows `view`: the way back through the same table. */
export function mingoCustomizationHrefOf(view: AiSettingsTab): string {
  return routes.mingo.customization({ tab: TAB_IDS.mingoCustomization.find(tab => VIEW_OF_TAB[tab] === view) });
}
