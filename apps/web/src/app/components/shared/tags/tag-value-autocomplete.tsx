'use client';

import { useCallback } from 'react';
import { TagValuesField, type TagValuesFieldProps } from './tag-values-field';
import { useTagValueSuggestions } from './use-tag-value-suggestions';

interface TagValueAutocompleteProps extends Omit<TagValuesFieldProps, 'options' | 'onInputChange' | 'loading'> {
  tagKey: string;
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
