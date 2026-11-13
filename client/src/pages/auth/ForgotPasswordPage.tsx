import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../services/api';

type Step = 'request' | 'verify' | 'done';

export const ForgotPasswordPage: React.FC = () => {
  const [step, setStep] = useState<Step>('request');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [infoMessage, setInfoMessage] = useState('');
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.requestPasswordReset(email.trim());
      setInfoMessage(res.message);
      setDevOtpHint(res.devOtp ?? null);
      setStep('verify');
    } catch (err: any) {
      setError(err?.message || 'Unable to send verification code.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!/^\d{6}$/.test(otp.trim())) {
      setError('Please enter the 6-digit verification code.');
      return;
    }
    if (newPassword.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.resetPassword(email.trim(), otp.trim(), newPassword);
      setInfoMessage(res.message);
      setStep('done');
    } catch (err: any) {
      setError(err?.message || 'Unable to reset password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <h2 style={{ fontSize: '1.35rem', fontWeight: 700, marginBottom: '0.25rem', textAlign: 'center' }}>
        Reset Password
      </h2>
      <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1.5rem', textAlign: 'center' }}>
        {step === 'request' && 'Enter your registered email address to receive a 6-digit verification code'}
        {step === 'verify' && `Enter the 6-digit code sent to ${email}`}
        {step === 'done' && 'Your password has been updated'}
      </p>

      {error && (
        <div
          role="alert"
          style={{
            marginBottom: '1rem',
            padding: '0.65rem 0.85rem',
            borderRadius: '6px',
            backgroundColor: 'rgba(239, 68, 68, 0.12)',
            border: '1px solid rgba(239, 68, 68, 0.4)',
            color: '#fca5a5',
            fontSize: '0.85rem'
          }}
        >
          {error}
        </div>
      )}

      {step === 'done' ? (
        <div style={{ textAlign: 'center', padding: '1rem 0' }}>
          <div style={{ fontSize: '2.5rem', marginBottom: '0.75rem' }}>✓</div>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 600, marginBottom: '0.5rem', color: '#86efac' }}>
            Password Reset Complete
          </h3>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: '1.5rem' }}>
            {infoMessage || 'You can now sign in with your new password.'}
          </p>
          <Link to="/login" className="btn btn-primary" style={{ width: '100%', padding: '0.55rem', textDecoration: 'none', display: 'inline-block' }}>
            Return to Sign In
          </Link>
        </div>
      ) : step === 'verify' ? (
        <form onSubmit={handleResetPassword}>
          {infoMessage && (
            <p style={{ fontSize: '0.82rem', color: '#86efac', marginBottom: '1rem', textAlign: 'center' }}>
              {infoMessage}
            </p>
          )}
          {devOtpHint && (
            <p style={{ fontSize: '0.8rem', color: '#fcd34d', marginBottom: '1rem', textAlign: 'center' }}>
              Dev preview code: <strong>{devOtpHint}</strong>
            </p>
          )}
          <div className="form-group" style={{ marginBottom: '1rem' }}>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>
              6-Digit Verification Code
            </label>
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              className="form-control"
              required
              placeholder="123456"
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
            />
          </div>

          <div className="form-group" style={{ marginBottom: '1rem' }}>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>
              New Password
            </label>
            <input
              type="password"
              className="form-control"
              required
              minLength={6}
              placeholder="Minimum 6 characters"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </div>

          <div className="form-group" style={{ marginBottom: '1.25rem' }}>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>
              Confirm New Password
            </label>
            <input
              type="password"
              className="form-control"
              required
              minLength={6}
              placeholder="Re-enter new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="btn btn-primary"
            style={{ width: '100%', padding: '0.6rem', fontSize: '0.9rem', fontWeight: 700 }}
          >
            {submitting ? 'Verifying & Updating...' : 'Verify Code & Reset Password'}
          </button>

          <div style={{ marginTop: '1rem', display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem' }}>
            <button
              type="button"
              onClick={() => {
                setStep('request');
                setOtp('');
                setError(null);
              }}
              style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', padding: 0 }}
            >
              Change email
            </button>
            <Link to="/login" style={{ color: 'var(--text-secondary)', textDecoration: 'none' }}>
              Back to Sign In
            </Link>
          </div>
        </form>
      ) : (
        <form onSubmit={handleRequestOtp}>
          <div className="form-group" style={{ marginBottom: '1.25rem' }}>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>
              Email Address
            </label>
            <input
              type="email"
              className="form-control"
              required
              placeholder="developer@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="btn btn-primary"
            style={{ width: '100%', padding: '0.6rem', fontSize: '0.9rem', fontWeight: 700 }}
          >
            {submitting ? 'Sending Code...' : 'Send Verification Code'}
          </button>

          <div style={{ marginTop: '1.5rem', textAlign: 'center', fontSize: '0.85rem' }}>
            <Link to="/login" style={{ color: 'var(--text-secondary)', textDecoration: 'none' }}>
              ← Back to Sign In
            </Link>
          </div>
        </form>
      )}
    </div>
  );
};
