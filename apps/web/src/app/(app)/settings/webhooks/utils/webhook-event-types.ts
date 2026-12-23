import { pluralize } from '@/lib/pluralize';
import { ALL_EVENT_TYPES } from './webhook-row';

/** The group of an event type is its name before the dot: `ticket.created` is one of Ticket. */
export function eventGroupLabel(eventType: string): string {
  const group = eventType.split('.')[0].replace(/[_-]+/g, ' ');
  return group.charAt(0).toUpperCase() + group.slice(1);
}

export interface EventTypeOption {
  name: string;
  description?: string;
}

export interface EventTypeGroup {
  label: string;
  options: EventTypeOption[];
}

/**
 * The catalogue by group, in its own order. A chosen type the catalogue no longer has stays listed, or saving the form
 * would drop it unseen.
 */
export function groupEventTypes(catalogue: readonly EventTypeOption[], chosen: readonly string[]): EventTypeGroup[] {
  const known = new Set(catalogue.map(type => type.name));
  const missing = chosen.filter(name => name !== ALL_EVENT_TYPES && !known.has(name)).map(name => ({ name }));
  const groups = new Map<string, EventTypeOption[]>();
  for (const type of [...catalogue, ...missing]) {
    const label = eventGroupLabel(type.name);
    groups.set(label, [...(groups.get(label) ?? []), type]);
  }
  return [...groups].map(([label, options]) => ({ label, options }));
}

/** The list's Events cell: how many, and of which groups. */
export function eventTypesSummary(eventTypes: readonly string[]): { text: string; groups?: string } {
  if (eventTypes.includes(ALL_EVENT_TYPES)) return { text: 'All events' };
  const groups = [...new Set(eventTypes.map(eventGroupLabel))].join(', ');
  return { text: pluralize(eventTypes.length, 'event'), groups: groups || undefined };
}
