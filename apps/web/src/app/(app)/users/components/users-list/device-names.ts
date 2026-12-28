import { graphql, readInlineData } from 'react-relay';
import type { deviceNames_devices$key } from '@/__generated__/deviceNames_devices.graphql';

/**
 * A directory account's devices as the users lists name them: the managed ones first, then the ones OpenFrame does not
 * manage. One selection for every list that shows the Devices column (Tenant Management's, the profiles list and its
 * Left out rows).
 */
const deviceNamesFragment = graphql`
  fragment deviceNames_devices on DirectoryUserDevices @inline {
    managed {
      machine {
        displayName
        hostname
      }
      directoryDevice {
        displayName
      }
    }
    unmanaged {
      directoryDevice {
        displayName
      }
    }
  }
`;

/** A managed device by OpenFrame's name for its machine, else the directory's. */
export function deviceNames(ref: deviceNames_devices$key): string[] {
  const { managed, unmanaged } = readInlineData(deviceNamesFragment, ref);
  return [
    ...managed.map(
      ({ machine, directoryDevice }) => machine?.displayName || machine?.hostname || directoryDevice.displayName,
    ),
    ...unmanaged.map(({ directoryDevice }) => directoryDevice.displayName),
  ];
}
