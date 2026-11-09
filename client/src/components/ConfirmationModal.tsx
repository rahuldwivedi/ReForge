import React, { useState, useEffect } from 'react';

export interface ConfirmationModalProps {
  isOpen: boolean;
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  isDanger?: boolean;
  requireConfirmationText?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmationModal: React.FC<ConfirmationModalProps> = ({
  isOpen,
  title = 'Confirm Action',
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  isDanger = true,
  requireConfirmationText,
  onConfirm,
  onCancel
}) => {
  const [typedText, setTypedText] = useState('');

  useEffect(() => {
    if (isOpen) {
      setTypedText('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const isConfirmDisabled = requireConfirmationText
    ? typedText.trim().toLowerCase() !== requireConfirmationText.trim().toLowerCase()
    : false;

  return (
    <div className="modal-backdrop" onClick={onCancel} style={{ zIndex: 100 }}>
      <div
        className="modal"
        style={{
          maxWidth: '460px',
          width: '100%',
          padding: '1.5rem',
          backgroundColor: 'var(--bg-secondary)',
          border: '1px solid var(--border)',
          borderRadius: '0.5rem',
          boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.5), 0 10px 10px -5px rgba(0, 0, 0, 0.4)'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.75rem' }}>
          {isDanger && (
            <div style={{
              width: '36px',
              height: '36px',
              borderRadius: '50%',
              backgroundColor: 'rgba(239, 68, 68, 0.15)',
              color: 'var(--danger)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '1.15rem',
              flexShrink: 0
            }}>
              ⚠️
            </div>
          )}
          <h3 style={{ fontSize: '1.15rem', fontWeight: 600, margin: 0, color: 'var(--text-primary)' }}>
            {title}
          </h3>
        </div>

        <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', lineHeight: 1.5, marginBottom: '1rem' }}>
          {message}
        </p>

        {requireConfirmationText && (
          <div style={{ marginBottom: '1.25rem' }}>
            <label style={{ display: 'block', fontSize: '0.8125rem', color: 'var(--text-secondary)', marginBottom: '0.5rem' }}>
              To confirm, type <strong style={{ color: 'var(--text-primary)', fontFamily: 'monospace' }}>{requireConfirmationText}</strong> below:
            </label>
            <input
              type="text"
              className="form-control"
              style={{ fontFamily: 'monospace', fontSize: '0.875rem' }}
              value={typedText}
              onChange={(e) => setTypedText(e.target.value)}
              placeholder={`Type "${requireConfirmationText}" to confirm`}
              autoFocus
            />
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
          <button type="button" className="btn btn-secondary" onClick={onCancel}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={isDanger ? 'btn btn-danger' : 'btn btn-primary'}
            onClick={onConfirm}
            disabled={isConfirmDisabled}
            autoFocus={!requireConfirmationText}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
