import { graphql, readInlineData } from 'react-relay';
import type { deviceUpdateName_update$key } from '@/__generated__/deviceUpdateName_update.graphql';

const deviceUpdateNameFragment = graphql`
  fragment deviceUpdateName_update on DeviceOsUpdate @inline {
    identifier
    title
    osUpdate {
      displayName
    }
  }
`;

/** An update as the device's list names it: its name on the device, else the update's, else the OS's own id. */
export function deviceUpdateName(ref: deviceUpdateName_update$key): string {
  const update = readInlineData(deviceUpdateNameFragment, ref);
  return update.title ?? update.osUpdate?.displayName ?? update.identifier;
}
