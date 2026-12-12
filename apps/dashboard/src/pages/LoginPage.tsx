import { useState, type FormEvent } from 'react';
import { ArrowRight, LockKeyhole, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext.js';
import { isSupabaseConfigured } from '../lib/supabase.js';
import { Button, Input } from '../components/ui.js';

function ConversationIllustration() {
  return (
    <svg
      className="login-illustration"
      viewBox="0 0 640 460"
      role="img"
      aria-label="Two people sharing a calm conversation in a sunlit room surrounded by plants"
    >
      <defs>
        <linearGradient id="room-wall" x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor="#f8ead8" />
          <stop offset="1" stopColor="#f1ddc6" />
        </linearGradient>
        <linearGradient id="sunlight" x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor="#fff8e9" stopOpacity=".9" />
          <stop offset="1" stopColor="#fff8e9" stopOpacity="0" />
        </linearGradient>
      </defs>
      <ellipse cx="326" cy="421" rx="244" ry="19" fill="#806b50" opacity=".12" />
      <rect x="73" y="34" width="494" height="370" rx="26" fill="url(#room-wall)" />
      <path d="M94 55h452v326H94z" fill="#f7ead8" />
      <path d="M96 56h171v187H96z" fill="#dbe7db" />
      <path d="M109 68h145v164H109z" fill="#c6d9cd" />
      <path d="M179 68v164M109 150h145" stroke="#f8f2e8" strokeWidth="8" />
      <path d="m254 68 156 0 122 210H325z" fill="url(#sunlight)" />
      <path d="M458 62h74v87h-74z" fill="#d8c8ad" />
      <path d="M465 70h60v70h-60z" fill="#f1d8b8" />
      <path d="M493 70v70" stroke="#d8c8ad" strokeWidth="5" />
      <path d="M94 382h452" stroke="#dfcfb8" strokeWidth="3" />

      <path d="M118 320c-5-53-4-91 0-132M117 245c-21-26-35-32-53-33 10 24 26 38 53 43M120 210c15-28 31-39 49-43-3 25-18 44-48 54M117 276c-18-15-34-18-51-14 12 21 29 30 52 30M119 184c-11-25-10-42-2-58 17 20 21 38 7 61" fill="none" stroke="#506e58" strokeLinecap="round" strokeLinejoin="round" strokeWidth="5" />
      <path d="M77 319h83l-9 49H87z" fill="#ba765c" />
      <path d="M83 319h71l-4 12H87z" fill="#d39073" />

      <path d="M520 320c5-55 2-92-4-133M517 258c21-26 35-31 52-31-9 24-25 38-52 42M516 218c-15-28-30-39-48-43 2 25 17 44 47 54M519 284c19-15 35-18 52-14-12 21-29 30-52 30M516 188c12-24 12-42 4-59-17 20-21 38-7 61" fill="none" stroke="#56745d" strokeLinecap="round" strokeLinejoin="round" strokeWidth="5" />
      <path d="M478 319h83l-9 49h-64z" fill="#c9a477" />
      <path d="M483 319h72l-4 12h-66z" fill="#dfbd91" />

      <g transform="translate(-76 0)">
      <path d="M213 296c4-48 28-77 72-77 44 0 68 29 72 77l4 55H209z" fill="#8b9b79" />
      <path d="M231 296c9-30 27-44 54-44 28 0 46 14 55 44l-9 61h-92z" fill="#97a486" />
      <path d="M262 226c0-25 14-42 34-42s34 17 34 42c0 27-15 45-34 45s-34-18-34-45" fill="#a96f51" />
      <path d="M259 219c-2-32 11-50 37-50 25 0 41 18 38 45-10-6-17-15-22-26-9 14-26 23-53 31" fill="#352e2b" />
      <path d="M290 249c5 4 11 4 16 0" fill="none" stroke="#734936" strokeLinecap="round" strokeWidth="2.5" />
      <path d="M281 229h2M309 229h2" stroke="#352e2b" strokeLinecap="round" strokeWidth="4" />
      <path d="M254 288c-23 13-38 34-49 57l56 25 20-57z" fill="#d4ab80" />
      <path d="M340 288c25 15 38 36 47 61l-54 21-21-56z" fill="#d4ab80" />
      <path d="m222 348 65 15-3 14-69-7zM327 364l65-17 7 14-67 18z" fill="#a96f51" />
      </g>

      <g transform="translate(76 0)">
      <path d="M365 296c-4-48-28-77-72-77-44 0-68 29-72 77l-4 55h156z" fill="#cf8068" />
      <path d="M347 296c-9-30-27-44-54-44-28 0-46 14-55 44l9 61h92z" fill="#d88c72" />
      <path d="M282 226c0-25 14-42 34-42s34 17 34 42c0 27-15 45-34 45s-34-18-34-45" fill="#d5a77f" />
      <path d="M281 223c-3-31 12-53 40-53 26 0 42 21 36 51-8-4-14-13-19-24-11 13-30 22-57 26" fill="#46332d" />
      <path d="M309 249c5 4 11 4 16 0" fill="none" stroke="#9e684c" strokeLinecap="round" strokeWidth="2.5" />
      <path d="M301 229h2M329 229h2" stroke="#46332d" strokeLinecap="round" strokeWidth="4" />
      <path d="M287 288c-25 15-38 36-47 61l54 21 21-56z" fill="#f1d3b1" />
      <path d="M373 288c23 13 38 34 49 57l-56 25-20-57z" fill="#f1d3b1" />
      <path d="m396 348-65 15 3 14 69-7zM291 364l-65-17-7 14 67 18z" fill="#d5a77f" />
      </g>

      <path d="M305 164c-21 0-36-14-36-33 0-17 14-30 31-30s31 13 31 30" fill="none" stroke="#c98268" strokeLinecap="round" strokeWidth="3" />
      <path d="M299 117h3M310 117h3" stroke="#c98268" strokeLinecap="round" strokeWidth="3" />
      <path d="M301 127c3 3 8 3 11 0" fill="none" stroke="#c98268" strokeLinecap="round" strokeWidth="2.5" />
      <path d="M462 204c-12 0-21-9-21-20 0-10 8-18 18-18s18 8 18 18" fill="none" stroke="#789078" strokeLinecap="round" strokeWidth="3" />
    </svg>
  );
}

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
    <main className="login-page">
      <section className="login-story" aria-labelledby="login-welcome">
        <div className="login-story-inner">
          <a href="/" className="login-brand" aria-label="MSaada home">
            <span className="login-brand-mark">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <span>MSaada</span>
          </a>
          <div className="login-story-copy">
            <p className="login-eyebrow">A little space to listen</p>
            <h1 id="login-welcome">Every conversation can be a beginning.</h1>
            <p>
              A calmer place to connect, support, and make room for what matters.
            </p>
          </div>
          <div className="login-art-frame">
            <ConversationIllustration />
          </div>
          <p className="login-story-foot">Care starts with being heard.</p>
        </div>
      </section>

      <section className="login-panel" aria-labelledby="login-heading">
        <div className="login-form-wrap">
          <div className="login-mobile-brand">
            <span className="login-brand-mark">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <span>MSaada</span>
          </div>
          <div className="login-heading">
            <p className="login-eyebrow">Welcome back</p>
            <h2 id="login-heading">Sign in to your space</h2>
            <p>Pick up where your care and conversations continue.</p>
          </div>

          {!isSupabaseConfigured && (
            <div
              role="alert"
              className="mb-5 rounded-xl border border-waiting-fg/30 bg-waiting-bg p-3 text-sm text-waiting-fg"
            >
              Supabase environment variables (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) are not
              configured yet. See `README.md`.
            </div>
          )}

          {authError && (
            <div
              role="alert"
              className="mb-5 rounded-xl border border-priority-fg/30 bg-priority-bg p-3 text-sm text-priority-fg"
            >
              {authError}
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="login-form">
            <div>
              <label htmlFor="login-email" className="login-label">
                Email address
              </label>
              <Input
                id="login-email"
                className="login-input"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="counselor@dekut.ac.ke"
              />
            </div>

            <div>
              <label htmlFor="login-password" className="login-label">
                Password
              </label>
              <Input
                id="login-password"
                className="login-input"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
              />
            </div>

            <Button type="submit" className="login-submit" disabled={submitting}>
              {submitting ? 'Signing in…' : 'Sign in'}
              {!submitting && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
            </Button>
          </form>

          <div className="login-privacy">
            <LockKeyhole className="h-4 w-4 shrink-0" aria-hidden="true" />
            <p>Chats are confidential. Never share what you read here.</p>
          </div>
        </div>
        <p className="login-panel-footer">MSaada · Counsellor space</p>
      </section>
    </main>
  );
}
