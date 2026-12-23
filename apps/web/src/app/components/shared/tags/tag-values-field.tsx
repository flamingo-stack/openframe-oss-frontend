'use client';

import { Autocomplete, type AutocompleteOption } from '@flamingo-stack/openframe-frontend-core/components/ui';

export interface TagValuesFieldProps {
  values: string[];
  onChange: (values: string[]) => void;
  options: AutocompleteOption[];
  onInputChange?: (value: string) => void;
  loading?: boolean;
  error?: string;
  label?: string;
  className?: string;
}

/** The values of a tag's key. Any value can be typed, so it works with nothing to suggest too. */
export function TagValuesField({ values, label, ...field }: TagValuesFieldProps) {
  return (
    <Autocomplete
      {...field}
      multiple
      value={values}
      placeholder={values.length > 0 ? 'Add More...' : 'Enter value...'}
      label={label}
      labelVariant="large"
      showChevron={false}
      disableClientFilter
      creatable
      freeSolo
    />
  );
}
