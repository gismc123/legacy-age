import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/api/client';
import { useAuthStore } from '@/store/auth.store';
import { cn } from '@/lib/utils';

// ---------------------------------------------------------------------------
// Email section
// ---------------------------------------------------------------------------

function EmailSection() {
  const queryClient = useQueryClient();
  const { data: me } = useQuery({
    queryKey: ['me'],
    queryFn: () => apiClient.getMe(),
    staleTime: 60_000,
  });

  const [email, setEmail] = useState('');
  const [saved, setSaved] = useState(false);

  const mutation = useMutation({
    mutationFn: (newEmail: string) => apiClient.updateProfile({ email: newEmail }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['me'] });
      setSaved(true);
      setEmail('');
      setTimeout(() => { setSaved(false); }, 3000);
    },
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!email) return;
    mutation.mutate(email);
  }

  return (
    <section className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-5">
      <h2 className="mb-1 text-sm font-semibold text-[var(--color-foreground)]">Email Address</h2>
      <p className="mb-4 text-xs text-[var(--color-muted-foreground)]">
        Current: <span className="font-medium text-[var(--color-foreground)]">{me?.email ?? '…'}</span>
      </p>
      <form onSubmit={handleSubmit} className="flex gap-2">
        <input
          type="email"
          required
          value={email}
          onChange={(e) => { setEmail(e.target.value); }}
          placeholder="New email address"
          className="flex-1 rounded-md border border-[var(--color-border)] bg-[var(--color-background)] px-3 py-2 text-sm text-[var(--color-foreground)] placeholder-[var(--color-muted-foreground)] focus:border-[var(--color-primary)] focus:outline-none"
        />
        <button
          type="submit"
          disabled={mutation.isPending || !email}
          className="rounded-md bg-[var(--color-primary)] px-4 py-2 text-sm font-medium text-[var(--color-primary-foreground)] transition-opacity disabled:opacity-50 hover:opacity-90"
        >
          {mutation.isPending ? 'Saving…' : 'Update'}
        </button>
      </form>
      {saved && (
        <p className="mt-2 text-xs text-[var(--color-success)]">Email updated successfully.</p>
      )}
      {mutation.isError && (
        <p className="mt-2 text-xs text-[var(--color-destructive)]">
          {mutation.error instanceof Error ? mutation.error.message : 'Failed to update email'}
        </p>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Password section
// ---------------------------------------------------------------------------

function PasswordSection() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [clientError, setClientError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const mutation = useMutation({
    mutationFn: (args: { currentPassword: string; newPassword: string }) =>
      apiClient.updateProfile(args),
    onSuccess: () => {
      setSaved(true);
      setCurrent('');
      setNext('');
      setConfirm('');
      setTimeout(() => { setSaved(false); }, 3000);
    },
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setClientError(null);
    if (next !== confirm) {
      setClientError('New passwords do not match');
      return;
    }
    if (next.length < 8) {
      setClientError('New password must be at least 8 characters');
      return;
    }
    mutation.mutate({ currentPassword: current, newPassword: next });
  }

  return (
    <section className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-5">
      <h2 className="mb-1 text-sm font-semibold text-[var(--color-foreground)]">Change Password</h2>
      <p className="mb-4 text-xs text-[var(--color-muted-foreground)]">
        You must enter your current password to set a new one.
      </p>
      <form onSubmit={handleSubmit} className="space-y-3">
        <div>
          <label
            htmlFor="currentPassword"
            className="mb-1 block text-xs font-medium text-[var(--color-muted-foreground)]"
          >
            Current password
          </label>
          <input
            id="currentPassword"
            type="password"
            autoComplete="current-password"
            required
            value={current}
            onChange={(e) => { setCurrent(e.target.value); }}
            className="w-full rounded-md border border-[var(--color-border)] bg-[var(--color-background)] px-3 py-2 text-sm text-[var(--color-foreground)] focus:border-[var(--color-primary)] focus:outline-none"
          />
        </div>
        <div>
          <label
            htmlFor="newPassword"
            className="mb-1 block text-xs font-medium text-[var(--color-muted-foreground)]"
          >
            New password
          </label>
          <input
            id="newPassword"
            type="password"
            autoComplete="new-password"
            required
            value={next}
            onChange={(e) => { setNext(e.target.value); }}
            placeholder="Minimum 8 characters"
            className="w-full rounded-md border border-[var(--color-border)] bg-[var(--color-background)] px-3 py-2 text-sm text-[var(--color-foreground)] placeholder-[var(--color-muted-foreground)] focus:border-[var(--color-primary)] focus:outline-none"
          />
        </div>
        <div>
          <label
            htmlFor="confirmPassword"
            className="mb-1 block text-xs font-medium text-[var(--color-muted-foreground)]"
          >
            Confirm new password
          </label>
          <input
            id="confirmPassword"
            type="password"
            autoComplete="new-password"
            required
            value={confirm}
            onChange={(e) => { setConfirm(e.target.value); }}
            placeholder="Repeat new password"
            className="w-full rounded-md border border-[var(--color-border)] bg-[var(--color-background)] px-3 py-2 text-sm text-[var(--color-foreground)] placeholder-[var(--color-muted-foreground)] focus:border-[var(--color-primary)] focus:outline-none"
          />
        </div>

        {(clientError ?? mutation.isError) && (
          <p className="text-xs text-[var(--color-destructive)]">
            {clientError ??
              (mutation.error instanceof Error ? mutation.error.message : 'Failed to update password')}
          </p>
        )}
        {saved && (
          <p className="text-xs text-[var(--color-success)]">Password updated successfully.</p>
        )}

        <button
          type="submit"
          disabled={mutation.isPending}
          className="rounded-md bg-[var(--color-primary)] px-4 py-2 text-sm font-medium text-[var(--color-primary-foreground)] transition-opacity disabled:opacity-50 hover:opacity-90"
        >
          {mutation.isPending ? 'Saving…' : 'Change password'}
        </button>
      </form>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Account info section (read-only)
// ---------------------------------------------------------------------------

function AccountInfoSection() {
  const username = useAuthStore((s) => s.username);
  const { data: me } = useQuery({
    queryKey: ['me'],
    queryFn: () => apiClient.getMe(),
    staleTime: 60_000,
  });

  const rows = [
    { label: 'Username', value: username ?? '…' },
    { label: 'Player ID', value: me?.id ?? '…' },
    {
      label: 'Account created',
      value: me?.createdAt ? new Date(me.createdAt).toLocaleDateString() : '…',
    },
  ];

  return (
    <section className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-5">
      <h2 className="mb-4 text-sm font-semibold text-[var(--color-foreground)]">Account Info</h2>
      <dl className="space-y-2">
        {rows.map(({ label, value }) => (
          <div key={label} className="flex items-baseline gap-3">
            <dt className="w-32 shrink-0 text-xs text-[var(--color-muted-foreground)]">{label}</dt>
            <dd className={cn('text-sm text-[var(--color-foreground)]', label === 'Player ID' && 'font-mono text-xs')}>
              {value}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-[var(--color-muted-foreground)]">
        Username cannot be changed after registration.
      </p>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function SettingsPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-[var(--color-foreground)]">Settings</h1>

      <div className="mx-auto max-w-xl space-y-4">
        <AccountInfoSection />
        <EmailSection />
        <PasswordSection />
      </div>
    </div>
  );
}
