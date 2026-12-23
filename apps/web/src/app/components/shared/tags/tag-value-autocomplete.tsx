'use client';

import { Autocomplete, type AutocompleteOption } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useCallback } from 'react';
import { useTagValueSuggestions } from './use-tag-value-suggestions';

interface TagValueAutocompleteProps {
  tagKey: string;
  values: string[];
  onChange: (values: string[]) => void;
  error?: string;
  label?: string;
  className?: string;
}

/** The key's values, with the values other devices have for it suggested. */
export function TagValueAutocomplete({ tagKey, onChange, ...field }: TagValueAutocompleteProps) {
  const { options, isRefetching, handleInputChange, resetInput } = useTagValueSuggestions(tagKey);

  const handleChange = useCallback(
    (newValues: string[]) => {
      resetInput();
      onChange(newValues);
    },
    [onChange, resetInput],
  );

  return (
    <TagValuesField
      {...field}
      options={options}
      onChange={handleChange}
      onInputChange={handleInputChange}
      loading={isRefetching}
    />
  );
}

interface TagValuesFieldProps extends Omit<TagValueAutocompleteProps, 'tagKey'> {
  options: AutocompleteOption[];
  onInputChange?: (value: string) => void;
  loading?: boolean;
}

/** The field itself: any value can be typed, so it works with nothing to suggest too. */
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
