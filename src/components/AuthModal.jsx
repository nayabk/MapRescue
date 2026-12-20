import React, { useState } from 'react';
import { X, Shield, Users, UserCheck, Compass, LogIn, Info } from 'lucide-react';
import { api } from '../utils/api';

function GoogleLogo() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

export default function AuthModal({
  authConfig,
  initialMessage = '',
  onSignedIn,
  onClose,
}) {
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(initialMessage);
  const [showOauthGuide, setShowOauthGuide] = useState(false);

  const handleRealGoogleRedirect = () => {
    const returnTo = window.location.pathname || '/';
    window.location.href = `/api/auth/google?returnTo=${encodeURIComponent(returnTo)}`;
  };

  const handleDevSignIn = async (targetEmail, targetName = '') => {
    setError('');
    setSubmitting(true);
    try {
      const data = await api.devGoogleLogin(targetEmail, targetName);
      onSignedIn(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    if (!email.trim()) return;
    handleDevSignIn(email.trim(), name.trim());
  };

  return (
    <div className="fixed inset-0 z-[1200] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950/70 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/20 text-sky-400">
              <LogIn className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-white">Sign in with Google</h2>
              <p className="text-xs text-slate-400">
                Authenticate as Volunteer, Rescue Organizer, or Administrator
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-700 bg-slate-800 p-1.5 text-slate-300 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="sar-scroll max-h-[80vh] overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2.5 text-xs text-rose-200">
              {error}
            </div>
          )}

          {/* Live Google OAuth 2.0 Button when configured */}
          {authConfig?.google_oauth_configured && (
            <button
              type="button"
              onClick={handleRealGoogleRedirect}
              className="w-full flex items-center justify-center gap-2.5 rounded-xl bg-white px-4 py-3 text-sm font-bold text-slate-900 shadow-md hover:bg-slate-100 transition"
            >
              <GoogleLogo />
              Continue with Google Account
            </button>
          )}

          {/* Local Dev Google Sign-In when live OAuth credentials are not yet set */}
          {authConfig?.dev_auth_enabled && (
            <div className="space-y-4">
              {!authConfig?.google_oauth_configured && (
                <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-[11px] text-amber-200 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold flex items-center gap-1.5">
                      <Info className="h-3.5 w-3.5 text-amber-400" />
                      Local Google Auth Mode
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowOauthGuide((v) => !v)}
                      className="underline text-amber-300 hover:text-white"
                    >
                      {showOauthGuide ? 'Hide setup' : 'Live OAuth setup'}
                    </button>
                  </div>
                  <p className="text-amber-100/80">
                    Sign in with any Google email below (defaults to <strong>Volunteer</strong>; founding admins receive <strong>Administrator</strong>).
                  </p>
                  {showOauthGuide && (
                    <div className="mt-2 rounded-lg bg-slate-950/90 p-2.5 font-mono text-[10px] text-slate-300 space-y-1">
                      <div>Add to <span className="text-amber-300">.env</span> and restart server:</div>
                      <div>GOOGLE_CLIENT_ID=your-client-id</div>
                      <div>GOOGLE_CLIENT_SECRET=your-secret</div>
                      <div>Callback: {window.location.origin}/api/auth/google/callback</div>
                    </div>
                  )}
                </div>
              )}

              {/* Google Email Form */}
              <form onSubmit={handleFormSubmit} className="space-y-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Google Email Address *
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="e.g., volunteer@gmail.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Display Name (optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g., Jordan Lee"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting || !email.trim()}
                  className="w-full flex items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-slate-900 shadow hover:bg-slate-100 disabled:opacity-50 transition"
                >
                  <GoogleLogo />
                  {submitting ? 'Signing in...' : 'Sign in with Google'}
                </button>
              </form>

              {/* Quick Admin Sign-in Shortcuts */}
              <div className="space-y-1.5 pt-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Quick Sign-In (Initial Administrators)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleDevSignIn('nayabk@gmail.com', 'Nayab K')}
                    className="flex flex-col items-start rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-left hover:bg-amber-500/20 transition"
                  >
                    <span className="text-xs font-bold text-amber-200">Nayab K (Admin)</span>
                    <span className="text-[10px] text-slate-400 truncate w-full">nayabk@gmail.com</span>
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleDevSignIn('khanzarah101@gmail.com', 'Zarah Khan')}
                    className="flex flex-col items-start rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-left hover:bg-amber-500/20 transition"
                  >
                    <span className="text-xs font-bold text-amber-200">Zarah Khan (Admin)</span>
                    <span className="text-[10px] text-slate-400 truncate w-full">khanzarah101@gmail.com</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Role Reference */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 space-y-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Platform Roles
            </div>
            <div className="space-y-1.5 text-[11px] text-slate-300">
              <div className="flex items-start gap-2">
                <Shield className="h-3.5 w-3.5 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-white">Administrator</strong> — Full access to all rescues, Controls, role upgrades, banning users, and deleting rescues.
                </span>
              </div>
              <div className="flex items-start gap-2">
                <Users className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-white">Rescue Organizer</strong> — Access to Controls &amp; organizer promotions for rescues they created or were promoted on.
                </span>
              </div>
              <div className="flex items-start gap-2">
                <UserCheck className="h-3.5 w-3.5 text-sky-400 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-white">Volunteer</strong> — Default role on Google sign-in. Can search, add info, and launch new rescues (becoming Organizer for them).
                </span>
              </div>
              <div className="flex items-start gap-2">
                <Compass className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-white">Searcher</strong> — Unauthenticated visitor. Can view maps, highlight searched areas, and submit tips without signing in.
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
