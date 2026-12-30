import { useState } from 'react';
import {
  Eye,
  EyeOff,
  Loader2,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { authApi, getApiErrorMessage, setAuthToken } from '../services/api.js';

export default function LockScreen({
  checking = false,
  setupRequired = false,
  notice = null,
  onUnlocked,
  onRetryStatus,
}) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleUnlock = async (event) => {
    event.preventDefault();
    if (submitting) return;

    if (!password) {
      setError('Please enter your application password.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const response = await authApi.unlock(password);
      const token = response?.data?.token;
      if (!token) {
        setError('Authentication response did not include a session token.');
        return;
      }
      setAuthToken(token);
      setPassword('');
      onUnlocked?.();
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetup = async (event) => {
    event.preventDefault();
    if (submitting) return;

    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Password and confirmation do not match.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const response = await authApi.setup({
        newPassword: password,
        confirmPassword,
      });
      const token = response?.data?.token;
      if (!token) {
        setError('Setup completed, please unlock with your new password.');
        onRetryStatus?.();
        return;
      }
      setAuthToken(token);
      setPassword('');
      setConfirmPassword('');
      onUnlocked?.();
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#F7F7F5] text-zinc-900 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white border border-zinc-200 rounded-2xl shadow-sm overflow-hidden">
        <div className="h-1.5 w-full bg-[#FE9A00]" aria-hidden="true" />

        <div className="p-6 sm:p-8 space-y-6">
          {/* Brand header */}
          <div className="flex flex-col items-center text-center space-y-3">
            <div className="w-12 h-12 rounded-xl bg-zinc-900 flex items-center justify-center shadow-sm">
              <span className="font-display text-xl font-bold text-[#FE9A00]" aria-hidden="true">
                A
              </span>
            </div>
            <div className="space-y-1">
              <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-zinc-900">
                AKorix Lead Management CRM
              </h1>
              <p className="text-sm text-zinc-500">
                {setupRequired
                  ? 'Set your initial application lock password to protect CRM data.'
                  : 'Enter your password to unlock the workspace.'}
              </p>
            </div>
          </div>

          {checking ? (
            <div className="py-8 flex flex-col items-center justify-center gap-3 text-sm text-zinc-600">
              <Loader2 className="w-6 h-6 animate-spin text-[#FE9A00]" />
              <span>Checking application security status...</span>
            </div>
          ) : (
            <>
              {notice?.text && !error && (
                <div
                  role="status"
                  className={`px-3.5 py-2.5 rounded-lg border text-xs sm:text-sm ${
                    notice.type === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-[#FFF6E5] border-[#F7C97E] text-zinc-900'
                  }`}
                >
                  {notice.text}
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 rounded-lg border bg-rose-50 border-rose-200 text-rose-800 text-xs sm:text-sm"
                >
                  {error}
                </div>
              )}

              <form
                onSubmit={setupRequired ? handleSetup : handleUnlock}
                className="space-y-4"
                autoComplete="off"
              >
                <div className="space-y-1.5">
                  <label
                    htmlFor="app-lock-password"
                    className="block text-sm font-medium text-zinc-700"
                  >
                    {setupRequired ? 'Create Password' : 'Application Password'}
                  </label>
                  <div className="relative">
                    <input
                      id="app-lock-password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (error) setError('');
                      }}
                      autoFocus
                      autoComplete={setupRequired ? 'new-password' : 'current-password'}
                      disabled={submitting}
                      placeholder={
                        setupRequired ? 'Minimum 8 characters' : 'Enter password to unlock'
                      }
                      className="w-full min-h-[46px] pl-3.5 pr-11 rounded-lg border border-zinc-300 bg-white text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:border-[#FE9A00] focus:ring-2 focus:ring-[#FE9A00]/20 disabled:opacity-60"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {setupRequired && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="app-lock-confirm"
                      className="block text-sm font-medium text-zinc-700"
                    >
                      Confirm Password
                    </label>
                    <div className="relative">
                      <input
                        id="app-lock-confirm"
                        type={showConfirm ? 'text' : 'password'}
                        value={confirmPassword}
                        onChange={(e) => {
                          setConfirmPassword(e.target.value);
                          if (error) setError('');
                        }}
                        autoComplete="new-password"
                        disabled={submitting}
                        placeholder="Re-enter password"
                        className="w-full min-h-[46px] pl-3.5 pr-11 rounded-lg border border-zinc-300 bg-white text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:border-[#FE9A00] focus:ring-2 focus:ring-[#FE9A00]/20 disabled:opacity-60"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirm((prev) => !prev)}
                        aria-label={showConfirm ? 'Hide confirmation password' : 'Show confirmation password'}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800"
                      >
                        {showConfirm ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 min-h-[46px] px-5 rounded-lg bg-[#FE9A00] text-zinc-950 text-sm font-semibold hover:bg-[#E58A00] disabled:opacity-60 transition-colors"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{setupRequired ? 'Saving...' : 'Verifying...'}</span>
                    </>
                  ) : (
                    <>
                      {setupRequired ? (
                        <ShieldCheck className="w-4 h-4" />
                      ) : (
                        <Lock className="w-4 h-4" />
                      )}
                      <span>{setupRequired ? 'Set Password & Unlock' : 'Unlock CRM'}</span>
                    </>
                  )}
                </button>
              </form>

              <div className="pt-4 border-t border-zinc-100 text-center space-y-1">
                <p className="text-xs font-medium text-zinc-700">AKorix Digital Solutions</p>
                <p className="text-xs text-zinc-500">
                  Protected workspace · Sessions clear automatically on page reload
                </p>
              </div>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
