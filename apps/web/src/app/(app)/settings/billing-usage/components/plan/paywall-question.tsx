'use client';
'use no memo';

import { Button, Textarea } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { formatCount } from '@/lib/format-number';
import { useSendPaywallFeedback } from './use-send-paywall-feedback';

/** The backend's limit (`sendPaywallFeedback`). */
const MAX_LENGTH = 2000;

const questionSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, 'Write a few words first.')
    .max(MAX_LENGTH, `Keep it under ${formatCount(MAX_LENGTH)} characters.`),
});

type QuestionForm = z.infer<typeof questionSchema>;

interface PaywallQuestionProps {
  onSent: () => void;
  onBack: () => void;
}

/** "What's holding you back?", in the pay button's place. The plan and the credit picked stay in the form around it. */
export function PaywallQuestion({ onSent, onBack }: PaywallQuestionProps) {
  const { send, isPending } = useSendPaywallFeedback();
  const { register, handleSubmit, setFocus, formState } = useForm<QuestionForm>({
    resolver: zodResolver(questionSchema),
    defaultValues: { text: '' },
  });
  const error = formState.errors.text?.message;

  // The button that opened it is gone: the keyboard goes on from the field.
  useEffect(() => setFocus('text'), [setFocus]);

  return (
    <form
      noValidate
      onSubmit={handleSubmit(({ text }) => send(text, onSent))}
      className="flex flex-col gap-[var(--spacing-system-lf)]"
    >
      <div className="flex flex-col gap-[var(--spacing-system-xsf)]">
        <label htmlFor="paywall-question" className="text-ods-text-primary text-h3">
          What's holding you back?
        </label>
        <p id="paywall-question-hint" className="text-ods-text-secondary text-h6">
          Price, timing, a missing feature, anything unclear. One sentence is enough.
        </p>
        <Textarea
          id="paywall-question"
          rows={4}
          disabled={isPending}
          error={error}
          aria-invalid={error != null}
          aria-describedby="paywall-question-hint paywall-question-error"
          {...register('text')}
        />
        {/* The field draws its error for the eye only. */}
        <p id="paywall-question-error" role="alert" className="sr-only">
          {error}
        </p>
      </div>
      <div className="flex flex-col gap-[var(--spacing-system-xsf)]">
        <Button type="submit" variant="accent" loading={isPending} disabled={isPending} className="w-full">
          Send
        </Button>
        <Button type="button" variant="outline" onClick={onBack} disabled={isPending} className="w-full">
          Back to payment
        </Button>
      </div>
    </form>
  );
}
