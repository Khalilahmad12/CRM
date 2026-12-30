import { useState } from 'react';
import {
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { authApi, getApiErrorMessage } from '../services/api.js';

function PasswordField({
  id,
  label,
  value,
  onChange,
  show,
  onToggleShow,
  placeholder,
  autoComplete,
  disabled,
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-zinc-700">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={show ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          disabled={disabled}
          className="w-full min-h-[44px] pl-3.5 pr-11 rounded-lg border border-zinc-300 bg-white text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:border-[#FE9A00] focus:ring-2 focus:ring-[#FE9A00]/20 disabled:opacity-60"
        />
        <button
          type="button"
          onClick={onToggleShow}
          aria-label={show ? `Hide ${label}` : `Show ${label}`}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800"
        >
          {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );
}

export default function ApplicationSecurityPage({
  onPasswordChanged,
  onLockNow,
}) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;
    setFeedback(null);

    if (!currentPassword) {
      setFeedback({ type: 'error', text: 'Please enter your current password.' });
      return;
    }
    if (newPassword.length < 8) {
      setFeedback({
        type: 'error',
        text: 'New password must be at least 8 characters long.',
      });
      return;
    }
    if (newPassword.length > 128) {
      setFeedback({
        type: 'error',
        text: 'New password must not exceed 128 characters.',
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setFeedback({
        type: 'error',
        text: 'New password and confirmation do not match.',
      });
      return;
    }
    if (newPassword === currentPassword) {
      setFeedback({
        type: 'error',
        text: 'New password must be different from your current password.',
      });
      return;
    }

    setSubmitting(true);
    try {
      const response = await authApi.changePassword({
        currentPassword,
        newPassword,
        confirmPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setFeedback({
        type: 'success',
        text:
          response?.data?.message ||
          'Password updated successfully. Please unlock with your new password.',
      });
      onPasswordChanged?.(
        response?.data?.message ||
          'Password changed successfully. Please unlock with your new password.'
      );
    } catch (err) {
      setFeedback({ type: 'error', text: getApiErrorMessage(err) });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h2 className="font-display text-xl lg:text-2xl font-bold text-zinc-900">
          Application Security
        </h2>
        <p className="text-sm text-zinc-600 mt-0.5">
          Manage the workspace unlock password protecting all AKorix CRM records and APIs.
        </p>
      </div>

      <section className="bg-white border border-zinc-200 rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#FFF6E5] border border-[#F7C97E] flex items-center justify-center shrink-0">
            <KeyRound className="w-5 h-5 text-[#CC7A00]" />
          </div>
          <div className="space-y-0.5">
            <h3 className="font-display text-base font-semibold text-zinc-900">
              Change Application Password
            </h3>
            <p className="text-xs sm:text-sm text-zinc-500">
              Passwords are stored securely as salted hashes on the backend. Changing your
              password immediately signs out all active sessions and requires unlocking again.
            </p>
          </div>
        </div>

        {feedback && (
          <div
            role="status"
            className={`px-4 py-3 rounded-lg border text-sm ${
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {feedback.text}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4" autoComplete="off">
          <PasswordField
            id="sec-current-password"
            label="Current Password"
            value={currentPassword}
            onChange={(val) => {
              setCurrentPassword(val);
              if (feedback) setFeedback(null);
            }}
            show={showCurrent}
            onToggleShow={() => setShowCurrent((v) => !v)}
            placeholder="Enter current password"
            autoComplete="current-password"
            disabled={submitting}
          />

          <PasswordField
            id="sec-new-password"
            label="New Password"
            value={newPassword}
            onChange={(val) => {
              setNewPassword(val);
              if (feedback) setFeedback(null);
            }}
            show={showNew}
            onToggleShow={() => setShowNew((v) => !v)}
            placeholder="Minimum 8 characters"
            autoComplete="new-password"
            disabled={submitting}
          />

          <PasswordField
            id="sec-confirm-password"
            label="Confirm New Password"
            value={confirmPassword}
            onChange={(val) => {
              setConfirmPassword(val);
              if (feedback) setFeedback(null);
            }}
            show={showConfirm}
            onToggleShow={() => setShowConfirm((v) => !v)}
            placeholder="Re-enter new password"
            autoComplete="new-password"
            disabled={submitting}
          />

          <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-zinc-500">
              Minimum 8 characters · Cannot match current password
            </p>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-lg bg-[#FE9A00] text-zinc-950 text-sm font-semibold hover:bg-[#E58A00] disabled:opacity-60 transition-colors"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Updating Password...</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  <span>Change Password</span>
                </>
              )}
            </button>
          </div>
        </form>
      </section>

      <section className="bg-white border border-zinc-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-0.5">
          <h3 className="font-display text-base font-semibold text-zinc-900">
            Session Protection
          </h3>
          <p className="text-xs sm:text-sm text-zinc-500">
            Authentication tokens stay strictly in memory and expire automatically after inactivity
            or whenever the browser reloads.
          </p>
        </div>
        <button
          type="button"
          onClick={onLockNow}
          className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 rounded-lg border border-zinc-300 bg-white text-sm font-medium text-zinc-800 hover:bg-zinc-50 shrink-0"
        >
          <Lock className="w-4 h-4" />
          <span>Lock CRM Now</span>
        </button>
      </section>
    </div>
  );
}
