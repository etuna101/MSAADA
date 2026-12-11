import { useState, type FormEvent } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext.js';
import { isSupabaseConfigured } from '../lib/supabase.js';
import { Button, Card, Input } from '../components/ui.js';

export function LoginPage() {
  const { signIn, authError } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await signIn(email.trim(), password);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-bg px-4 py-12">
      <Card className="w-full max-w-md p-8">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-white shadow-sm">
            <ShieldCheck className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">MSaada</h1>
          <p className="mt-1 text-sm text-muted">Counsellor space</p>
        </div>

        {!isSupabaseConfigured && (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-waiting-fg/30 bg-waiting-bg p-3 text-sm text-waiting-fg"
          >
            Supabase environment variables (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) are not
            configured yet. See `README.md`.
          </div>
        )}

        {authError && (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-priority-fg/30 bg-priority-bg p-3 text-sm text-priority-fg"
          >
            {authError}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div>
            <label htmlFor="login-email" className="mb-1.5 block text-sm font-medium text-ink">
              Email address
            </label>
            <Input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="counselor@dekut.ac.ke"
            />
          </div>

          <div>
            <label htmlFor="login-password" className="mb-1.5 block text-sm font-medium text-ink">
              Password
            </label>
            <Input
              id="login-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
            />
          </div>

          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? 'Signing in…' : 'Sign in'}
          </Button>
        </form>

        <div className="mt-6 flex items-start gap-2.5 rounded-lg border border-border bg-surface-muted p-3 text-xs text-muted">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <p>Chats are confidential. Never share what you read here.</p>
        </div>
      </Card>
    </div>
  );
}



wrwbrewtwebteyhnenh5nyt45eyn5yn5ny5hnrny5yn6rrunjh676k76mi4yv5muum4y5y5y5m6nn5uyn67y67uyn67y67uyn67y67u656n56mk7k,77777777777777k7,76imn77in67i5m6ssss4ed4m66m5u6num7i777777777777777777777777777777777777777im7in6n7n7n7n7n7imn6,74n
v3aqwbtetnynnuyumkmkuymujnkkmuyjmnkuyuyjmnmkuyjnkuyuyjmnkuyykm7i7min6m7n6i6n7imniiiiiim7,o87o78o78o,4est34t4s3nnnnnd5