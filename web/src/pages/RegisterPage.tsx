import { useState, type FormEvent } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { apiRegister, apiLogin } from '@/api/client';
import { useAuthStore } from '@/store/auth.store';

export default function RegisterPage() {
  const navigate = useNavigate();
  const setTokens = useAuthStore((s) => s.setTokens);
  const setCityId = useAuthStore((s) => s.setCityId);

  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [cityName, setCityName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (password !== confirm) {
      setError('Passwords do not match');
      return;
    }

    setLoading(true);
    try {
      const result = await apiRegister(username, email, password, cityName.trim() || undefined);
      const tokens = await apiLogin(username, password);
      setTokens(tokens.accessToken, tokens.refreshToken, username);
      setCityId(result.city.id);
      void navigate('/onboarding', {
        replace: true,
        state: { city: result.city },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--color-background)]">
      <div className="w-full max-w-sm rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-8 shadow-lg">
        <h1 className="mb-2 text-center text-2xl font-bold text-[var(--color-foreground)]">
          Legacy Age
        </h1>
        <p className="mb-6 text-center text-sm text-[var(--color-muted-foreground)]">
          Create your account and found your first city
        </p>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {/* Account section */}
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-muted-foreground)]">
            Account
          </p>

          <div>
            <label
              htmlFor="username"
              className="mb-1 block text-sm font-medium text-[var(--color-muted-foreground)]"
            >
              Username
            </label>
            <input
              id="username"
              type="text"
              autoComplete="username"
              required
              value={username}
              onChange={(e) => { setUsername(e.target.value); }}
              className="w-full rounded-md border border-[var(--color-border)] bg-[var(--color-background)] px-3 py-2 text-sm text-[var(--color-foreground)] placeholder-[var(--color-muted-foreground)] focus:border-[var(--color-primary)] focus:outline-none"
              placeholder="3–32 alphanumeric characters"
            />
          </div>

          <div>
            <label
              htmlFor="email"
              className="mb-1 block text-sm font-medium text-[var(--color-muted-foreground)]"
            >
              Email
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => { setEmail(e.target.value); }}
              className="w-full rounded-md border border-[var(--color-border)] bg-[var(--color-background)] px-3 py-2 text-sm text-[var(--color-foreground)] placeholder-[var(--color-muted-foreground)] focus:border-[var(--color-primary)] focus:outline-none"
              placeholder="you@example.com"
            />
          </div>

          <div>
            <label
              htmlFor="password"
              className="mb-1 block text-sm font-medium text-[var(--color-muted-foreground)]"
            >
              Password
            </label>
            <input
              id="password"
              type="password"
              autoComplete="new-password"
              required
              value={password}
              onChange={(e) => { setPassword(e.target.value); }}
              className="w-full rounded-md border border-[var(--color-border)] bg-[var(--color-background)] px-3 py-2 text-sm text-[var(--color-foreground)] placeholder-[var(--color-muted-foreground)] focus:border-[var(--color-primary)] focus:outline-none"
              placeholder="Minimum 8 characters"
            />
          </div>

          <div>
            <label
              htmlFor="confirm"
              className="mb-1 block text-sm font-medium text-[var(--color-muted-foreground)]"
            >
              Confirm password
            </label>
            <input
              id="confirm"
              type="password"
              autoComplete="new-password"
              required
              value={confirm}
              onChange={(e) => { setConfirm(e.target.value); }}
              className="w-full rounded-md border border-[var(--color-border)] bg-[var(--color-background)] px-3 py-2 text-sm text-[var(--color-foreground)] placeholder-[var(--color-muted-foreground)] focus:border-[var(--color-primary)] focus:outline-none"
              placeholder="Repeat password"
            />
          </div>

          {/* City section */}
          <div className="border-t border-[var(--color-border)] pt-4">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-[var(--color-muted-foreground)]">
              Starter City
            </p>
            <div>
              <label
                htmlFor="cityName"
                className="mb-1 block text-sm font-medium text-[var(--color-muted-foreground)]"
              >
                City name <span className="font-normal text-[var(--color-muted-foreground)]">(optional)</span>
              </label>
              <input
                id="cityName"
                type="text"
                value={cityName}
                onChange={(e) => { setCityName(e.target.value); }}
                maxLength={40}
                className="w-full rounded-md border border-[var(--color-border)] bg-[var(--color-background)] px-3 py-2 text-sm text-[var(--color-foreground)] placeholder-[var(--color-muted-foreground)] focus:border-[var(--color-primary)] focus:outline-none"
                placeholder={username ? `${username}'s City` : 'e.g. Iron Hold'}
              />
              <p className="mt-1 text-xs text-[var(--color-muted-foreground)]">
                Your city is placed automatically near the world center.
              </p>
            </div>
          </div>

          {error && (
            <p className="rounded-md bg-[var(--color-destructive)]/20 px-3 py-2 text-sm text-[var(--color-destructive)]">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-md bg-[var(--color-primary)] px-4 py-2 text-sm font-medium text-[var(--color-primary-foreground)] transition-opacity disabled:opacity-50"
          >
            {loading ? 'Creating account…' : 'Create account & found city'}
          </button>
        </form>

        <p className="mt-4 text-center text-sm text-[var(--color-muted-foreground)]">
          Already have an account?{' '}
          <Link to="/login" className="text-[var(--color-primary)] hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
