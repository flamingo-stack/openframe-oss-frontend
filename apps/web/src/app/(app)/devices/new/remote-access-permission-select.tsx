import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import {
  CUSTOMER_DEFAULT,
  REMOTE_ACCESS_CHOICES,
  type RemoteAccessChoice,
  remoteAccessChoiceDescription,
  remoteAccessChoiceLabel,
  type RemoteAccessMode,
} from '../types/remote-access';

interface RemoteAccessPermissionSelectProps {
  value: RemoteAccessChoice;
  onChange: (choice: RemoteAccessChoice) => void;
  /**
   * An installer file's device follows the customer's setting: the selector stays, disabled at Customer Default, so
   * the row does not reflow, and the choice comes back with a command.
   */
  installer: boolean;
  /** What Customer Default resolves to for the selected customer, once read. */
  customerMode?: RemoteAccessMode;
}

/** New device's Remote Access Permission: Customer Default or one of the modes, each with its description. */
export function RemoteAccessPermissionSelect({
  value,
  onChange,
  installer,
  customerMode,
}: RemoteAccessPermissionSelectProps) {
  const choice = installer ? CUSTOMER_DEFAULT : value;
  return (
    <Select value={choice} onValueChange={onChange} disabled={installer}>
      <SelectTrigger label="Remote Access Permission" labelVariant="large">
        <SelectValue>{remoteAccessChoiceLabel(choice, customerMode)}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {REMOTE_ACCESS_CHOICES.map(option => (
          <SelectItem key={option} value={option} description={remoteAccessChoiceDescription(option)}>
            {remoteAccessChoiceLabel(option, customerMode)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
