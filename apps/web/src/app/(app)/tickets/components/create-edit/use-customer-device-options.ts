import { useDebounce } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useState } from 'react';
import { getFullImageUrl } from '@/lib/image-url';
import type { TicketPrefill } from '@/lib/routes';
import {
  type AutocompleteOption,
  type AvatarOption,
  useDeviceOptions,
  useOrganizationOptions,
} from '../../hooks/use-ticket-options';
import type { Ticket } from '../../types/ticket.types';
import { getTicketDeviceName } from '../../utils/ticket-device-name';
import { withOption } from '../../utils/with-option';

/** The customer the form starts with: the ticket's own, or the prefill's. */
function startCustomer(ticket: Ticket | undefined, prefill: TicketPrefill | undefined): AvatarOption | null {
  if (ticket?.organizationId) {
    return {
      value: ticket.organizationId,
      label: ticket.organizationName || ticket.organizationId,
      imageUrl: getFullImageUrl(ticket.organizationImage?.imageUrl, ticket.organizationImage?.hash),
    };
  }
  if (prefill?.organizationId) {
    return { value: prefill.organizationId, label: prefill.organizationName || prefill.organizationId };
  }
  return null;
}

/** The device the form starts with, in the same way. */
function startDevice(ticket: Ticket | undefined, prefill: TicketPrefill | undefined): AutocompleteOption | null {
  if (ticket?.deviceId) return { value: ticket.deviceId, label: getTicketDeviceName(ticket) || ticket.deviceId };
  if (prefill?.deviceId) return { value: prefill.deviceId, label: prefill.deviceName || prefill.deviceId };
  return null;
}

interface CustomerDeviceOptionsInput {
  /** The customer the form holds: the device list is this customer's. */
  organizationId: string | null | undefined;
  ticket: Ticket | undefined;
  prefill: TicketPrefill | undefined;
}

export interface FieldOptions<T extends AutocompleteOption> {
  options: T[];
  isLoading: boolean;
  onSearch: (search: string) => void;
  /** The picked option, kept in the list when a search moves it off the page (`withOption`). */
  pin: (option: T | null) => void;
}

/** The lists of the form's Customer and Device fields. A new customer empties the device's pick and search. */
export function useCustomerDeviceOptions({ organizationId, ticket, prefill }: CustomerDeviceOptionsInput): {
  customers: FieldOptions<AvatarOption>;
  devices: FieldOptions<AutocompleteOption>;
} {
  const [customerSearch, setCustomerSearch] = useState('');
  const [deviceSearch, setDeviceSearch] = useState('');
  const [pickedCustomer, setPickedCustomer] = useState<AvatarOption | null>(null);
  const [pickedDevice, setPickedDevice] = useState<AutocompleteOption | null>(null);
  const customers = useOrganizationOptions(useDebounce(customerSearch, 300));
  const devices = useDeviceOptions(organizationId ?? undefined, useDebounce(deviceSearch, 300));

  return {
    customers: {
      options: withOption(withOption(customers.options, pickedCustomer), startCustomer(ticket, prefill)),
      isLoading: customers.isLoading,
      onSearch: setCustomerSearch,
      pin: customer => {
        setPickedCustomer(customer);
        setPickedDevice(null);
        setDeviceSearch('');
      },
    },
    devices: {
      options: withOption(withOption(devices.options, pickedDevice), startDevice(ticket, prefill)),
      isLoading: devices.isLoading,
      onSearch: setDeviceSearch,
      pin: setPickedDevice,
    },
  };
}
