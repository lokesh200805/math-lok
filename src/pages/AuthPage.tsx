import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, KeyRound, Lock, Mail, ShieldCheck, Sparkles, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { MathBackground } from '../components/math/MathBackground';
import { KatexBlock } from '../components/math/KatexRenderer';

type AuthMode = 'login' | 'register' | 'forgot' | 'recovery';

export const AuthPage: React.FC = () => {
  const { signIn, signUp, requestPasswordReset, resendVerification, updatePassword, recoveryMode } = useAuth();
  const { notify } = useToast();
  const [searchParams] = useSearchParams();

  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pendingVerifyEmail, setPendingVerifyEmail] = useState<string | null>(null);

  useEffect(() => {
    if (recoveryMode || searchParams.get('mode') === 'recovery') {
      setMode('recovery');
    }
  }, [recoveryMode, searchParams]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === 'login') {
        const { error } = await signIn(email, password);
        if (error) {
          notify('Sign in failed', error, 'error');
        } else {
          notify('Welcome back to MATH LOK ∞', 'Your personal knowledge universe is unlocked.', 'success');
        }
      } else if (mode === 'register') {
        if (password.length < 6) {
          notify('Weak password', 'Please choose a password with at least 6 characters.', 'error');
          return;
        }
        const { error, needsEmailVerification } = await signUp(email, password, displayName);
        if (error) {
          notify('Registration failed', error, 'error');
        } else if (needsEmailVerification) {
          setPendingVerifyEmail(email.trim());
          notify('Verification email sent', 'Confirm your email link, then sign in.', 'info');
        } else {
          notify('Account created', 'Your MATH LOK ∞ universe is ready.', 'success');
        }
      } else if (mode === 'forgot') {
        const { error } = await requestPasswordReset(email);
        if (error) {
          notify('Reset request failed', error, 'error');
        } else {
          notify('Reset link sent', 'Check your email inbox to set a new password.', 'success');
          setMode('login');
        }
      } else if (mode === 'recovery') {
        if (password.length < 6) {
          notify('Password too short', 'Minimum 6 characters required.', 'error');
          return;
        }
        if (password !== confirmPassword) {
          notify('Mismatch', 'Passwords do not match.', 'error');
          return;
        }
        const { error } = await updatePassword(password);
        if (error) {
          notify('Could not update password', error, 'error');
        } else {
          notify('Password updated', 'You are now signed in with your new password.', 'success');
        }
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative min-h-dvh flex items-center justify-center p-4 sm:p-6">
      <MathBackground />

      <div className="relative z-10 w-full max-w-5xl grid lg:grid-cols-2 gap-6 items-stretch">
        {/* Scientific Universe Showcase */}
        <div className="hidden lg:flex flex-col justify-between math-card rounded-3xl p-8 border border-[#35D5F2]/25">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-[#D6B46A]/35 bg-[#D6B46A]/10 px-3 py-1 text-xs font-mono text-[#D6B46A]">
              <Sparkles className="h-3.5 w-3.5" />
              PERSONAL RESEARCH & KNOWLEDGE VAULT
            </div>
            <h1 className="mt-5 font-display text-4xl font-bold tracking-tight">
              MATH LOK <span className="text-[#D6B46A]">∞</span>
            </h1>
            <p className="mt-2 text-base text-slate-300">
              “Your Knowledge. Your Universe. Your Infinite Possibilities.”
            </p>

            <div className="mt-8 space-y-4">
              <div className="rounded-2xl border border-[#35D5F2]/20 bg-slate-950/45 p-4">
                <div className="text-xs font-mono text-[#35D5F2] mb-2">HARMONIC INVARIANT</div>
                <div className="text-lg text-slate-100">
                  <KatexBlock latex="e^{i\pi} + 1 = 0 \qquad \varphi = \frac{1 + \sqrt{5}}{2}" displayMode />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs text-slate-300">
                <div className="rounded-xl border border-[#35D5F2]/15 bg-slate-900/35 p-3">
                  <div className="font-semibold text-[#35D5F2]">Stories & Notes</div>
                  <p className="mt-1 text-slate-400">Rich text, LaTeX equations, PDF/DOCX exports, and version snapshots.</p>
                </div>
                <div className="rounded-xl border border-[#35D5F2]/15 bg-slate-900/35 p-3">
                  <div className="font-semibold text-[#D6B46A]">Encrypted Cloud Vault</div>
                  <p className="mt-1 text-slate-400">Row-level private storage for files, formulas, graphs, and whiteboards.</p>
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-400 pt-6 border-t border-[#35D5F2]/15">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <span>Private Row-Level Security • Persistent Cloud Storage • Offline-Ready PWA</span>
          </div>
        </div>

        {/* Auth Form Card */}
        <div className="math-panel rounded-3xl p-6 sm:p-8 border border-[#35D5F2]/25 shadow-2xl flex flex-col justify-center">
          <div className="lg:hidden mb-6 text-center">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#2979FF] to-[#35D5F2] text-white font-display font-bold text-2xl shadow-lg shadow-blue-500/30">
              ∞
            </div>
            <h1 className="mt-3 font-display text-2xl font-bold">
              MATH LOK <span className="text-[#D6B46A]">∞</span>
            </h1>
            <p className="text-xs text-slate-400 mt-1">Your Personal Universe of Knowledge</p>
          </div>

          {mode !== 'recovery' && (
            <div className="flex rounded-xl bg-slate-950/45 p-1 border border-[#35D5F2]/15 mb-6">
              {(
                [
                  ['login', 'Sign In'],
                  ['register', 'Create Account'],
                  ['forgot', 'Reset Password'],
                ] as const
              ).map(([tab, label]) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setMode(tab)}
                  className={`flex-1 rounded-lg py-2 text-xs sm:text-sm font-medium transition ${
                    mode === tab
                      ? 'bg-[#2979FF] text-white shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {pendingVerifyEmail && (
            <div className="mb-5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs text-emerald-200 space-y-2">
              <p>
                Verification link sent to <strong>{pendingVerifyEmail}</strong>. Open the link in your email to activate your account, then sign in below.
              </p>
              <button
                type="button"
                onClick={async () => {
                  const { error } = await resendVerification(pendingVerifyEmail);
                  if (error) notify('Resend failed', error, 'error');
                  else notify('Verification resent', 'Please check your inbox/spam.', 'success');
                }}
                className="underline font-semibold text-emerald-300"
              >
                Resend verification email
              </button>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Display Name</label>
                <div className="relative">
                  <User className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g. Lokesh Malvi"
                    className="w-full rounded-xl border border-[#35D5F2]/25 bg-slate-950/50 pl-10 pr-4 py-2.5 text-sm focus:border-[#35D5F2] focus:outline-none"
                  />
                </div>
              </div>
            )}

            {mode !== 'recovery' && (
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Email Address</label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@domain.com"
                    className="w-full rounded-xl border border-[#35D5F2]/25 bg-slate-950/50 pl-10 pr-4 py-2.5 text-sm focus:border-[#35D5F2] focus:outline-none"
                  />
                </div>
              </div>
            )}

            {mode !== 'forgot' && (
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {mode === 'recovery' ? 'New Password' : 'Password'}
                </label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-[#35D5F2]/25 bg-slate-950/50 pl-10 pr-10 py-2.5 text-sm focus:border-[#35D5F2] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label="Toggle password visibility"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            )}

            {mode === 'recovery' && (
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Confirm New Password</label>
                <div className="relative">
                  <KeyRound className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-[#35D5F2]/25 bg-slate-950/50 pl-10 pr-4 py-2.5 text-sm focus:border-[#35D5F2] focus:outline-none"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#2979FF] to-[#35D5F2] py-3 text-sm font-semibold text-white shadow-lg shadow-blue-500/25 hover:brightness-110 disabled:opacity-60 transition"
            >
              <span>
                {busy
                  ? 'Connecting to Universe...'
                  : mode === 'login'
                  ? 'Enter Knowledge Universe'
                  : mode === 'register'
                  ? 'Create Private Vault'
                  : mode === 'forgot'
                  ? 'Send Recovery Link'
                  : 'Update Password'}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
