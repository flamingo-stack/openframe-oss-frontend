# Forms, zustand stores and URL state

> Moved verbatim from `apps/web/CLAUDE.md`; not loaded automatically. Paths and commands are relative to
> `apps/web/`. A rule here that also has a short form in `apps/web/CLAUDE.md` ("Rules every change follows")
> changes together with it.
>
> Sections: "Forms with react-hook-form + zod", "State Management with Zustand", "URL State Management (useApiParams)".

### Forms with react-hook-form + zod

Use `react-hook-form` with `zod` schemas for all forms:

```typescript
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, Controller } from 'react-hook-form';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useMutation } from '@tanstack/react-query';

// 1. Define schema
const formSchema = z.object({
  name: z.string().min(1, 'Name is required'),
  timeout: z.number().min(1).max(86400),
  platforms: z.array(z.string()).min(1, 'Select at least one platform'),
});

type FormData = z.infer<typeof formSchema>;

// 2. Use in component
export function MyForm() {
  const { toast } = useToast();
  const form = useForm<FormData>({
    resolver: zodResolver(formSchema),
    defaultValues: { name: '', timeout: 90, platforms: ['windows'] },
  });

  const mutation = useMutation({
    mutationFn: async (data: FormData) => { /* API call */ },
    onSuccess: () => toast({ title: 'Saved', description: 'Form submitted', variant: 'success' }),
    onError: (err) => toast({ title: 'Error', description: getErrorMessage(err), variant: 'destructive' }),
  });

  const onSubmit = form.handleSubmit(
    (data) => mutation.mutate(data),
    (errors) => {
      const messages = Object.values(errors).map(e => e?.message).filter(Boolean);
      toast({ title: 'Validation Error', description: messages.join(', '), variant: 'destructive' });
    },
  );

  return (
    <form onSubmit={onSubmit}>
      <Controller name="name" control={form.control} render={({ field }) => <Input {...field} />} />
      <Button type="submit" disabled={mutation.isPending}>
        {mutation.isPending ? 'Saving...' : 'Save'}
      </Button>
    </form>
  );
}
```

**Real example:** See `src/app/(app)/scripts/script/hooks/use-edit-script-form.ts` and `src/app/(app)/scripts/shared/types/edit-script.types.ts`.

### State Management with Zustand

```typescript
import { create } from 'zustand';
import { devtools } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';

interface MyState {
  items: Item[];
  setItems: (items: Item[]) => void;
}

export const useMyStore = create<MyState>()(
  devtools(
    immer((set) => ({
      items: [],
      setItems: (items) => set(state => { state.items = items }),
    })),
    { name: 'my-store' },
  ),
);
```

**Existing stores:**
- `useAuthStore` — authentication state (`src/app/(auth)/auth/stores/auth-store.ts`; persist key `auth-storage`)
- `useFeatureFlagsStore` — server-loaded feature flags (`src/stores/feature-flags-store.ts`)
- `useDevicesStore` — `src/stores/devices-store.ts` (unused, not persisted; devices flow through Relay and react-query)
- `onboarding-store.ts` and `desktop-update-store.ts` in `src/stores/`
- Other stores live with their module (`(app)/mingo/stores/`, `components/mingo-shell/`, `components/manhattan-shell/`); `src/stores/index.ts` re-exports only auth, devices and feature flags

## URL State Management (useApiParams)

URL state (pagination, filters, search) uses the core library's `useApiParams` with a manual schema — for GraphQL-backed and REST-backed tables alike. The old runtime-introspection `useQueryParams` system is no longer used in this app.

```typescript
import { useApiParams } from '@flamingo-stack/openframe-frontend-core/hooks';

const { params, setParam, setParams } = useApiParams({
  search: { type: 'string', default: '' },
  page: { type: 'number', default: 1 },
  status: { type: 'string', default: 'all' },
});
```

**Used in:** nearly every table and tabbed page.

Next's router asks the server for the page of every address it writes, and the tenant gateway refuses a long one (414), which replaced the app with the browser's error page. So an address over 4,000 characters (Select All in a filter with hundreds of values) is written by the browser's history instead. `useApiParams` gets this from the router the app registers for the library (`src/lib/address-router.ts`); code that copies the page's whole query itself, such as a tab switch beside a filtered list, uses `useAddressRouter()` instead of Next's `useRouter()`.
