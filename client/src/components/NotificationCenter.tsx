import { useState, useEffect, useRef } from 'react';
import type { AnalysisJob } from '../services/api.ts';

interface NotificationCenterProps {
  jobs: AnalysisJob[];
  onCancelJob?: (jobId: string) => void;
}

const STORAGE_KEY = 'reforge_read_notifications';

function getJobSignature(job: AnalysisJob): string {
  return `${job.status}:${job.stage}:${job.progressPercent === 100 ? 'done' : job.progressPercent}`;
}

export function NotificationCenter({ jobs, onCancelJob }: NotificationCenterProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [readMap, setReadMap] = useState<Record<string, string>>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      return stored ? JSON.parse(stored) : {};
    } catch {
      return {};
    }
  });

  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown on click outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  // Close on Escape key
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  function isJobUnread(job: AnalysisJob): boolean {
    const sig = getJobSignature(job);
    return readMap[job.jobId] !== sig;
  }

  const unreadCount = jobs.filter(isJobUnread).length;

  function markAllAsRead() {
    const updated: Record<string, string> = { ...readMap };
    jobs.forEach((j) => {
      updated[j.jobId] = getJobSignature(j);
    });
    setReadMap(updated);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    } catch (e) {
      console.warn('Could not persist read notifications:', e);
    }
  }

  function markJobAsRead(job: AnalysisJob) {
    const updated = { ...readMap, [job.jobId]: getJobSignature(job) };
    setReadMap(updated);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    } catch (e) {
      console.warn('Could not persist read notification:', e);
    }
  }

  function toggleOpen() {
    setIsOpen((prev) => !prev);
  }

  function getStatusStyle(status: AnalysisJob['status']) {
    switch (status) {
      case 'completed':
        return { bg: 'rgba(16, 185, 129, 0.15)', color: '#34d399', label: 'Completed' };
      case 'running':
        return { bg: 'rgba(59, 130, 246, 0.15)', color: '#60a5fa', label: 'Running' };
      case 'failed':
        return { bg: 'rgba(239, 68, 68, 0.15)', color: '#f87171', label: 'Failed' };
      case 'queued':
        return { bg: 'rgba(234, 179, 8, 0.15)', color: '#facc15', label: 'Queued' };
      case 'partial':
        return { bg: 'rgba(249, 115, 22, 0.15)', color: '#fb923c', label: 'Partial' };
      case 'canceled':
      default:
        return { bg: 'rgba(100, 116, 139, 0.2)', color: '#94a3b8', label: status };
    }
  }

  return (
    <div ref={dropdownRef} style={{ position: 'relative', display: 'inline-block' }}>
      {/* Bell Icon Trigger */}
      <button
        type="button"
        onClick={toggleOpen}
        aria-label="Notifications"
        style={{
          position: 'relative',
          background: isOpen ? 'var(--bg-card)' : 'transparent',
          border: '1px solid var(--border)',
          borderRadius: '0.375rem',
          color: 'var(--text-primary)',
          padding: '0.45rem 0.6rem',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          transition: 'background-color 0.15s ease',
        }}
        title={unreadCount > 0 ? `${unreadCount} unread notification${unreadCount > 1 ? 's' : ''}` : 'Notifications'}
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>

        {/* Red Dot Unread Badge */}
        {unreadCount > 0 && (
          <span
            style={{
              position: 'absolute',
              top: '-3px',
              right: '-3px',
              width: '10px',
              height: '10px',
              backgroundColor: '#ef4444',
              borderRadius: '50%',
              boxShadow: '0 0 0 2px var(--bg-secondary)',
            }}
          />
        )}
      </button>

      {/* Notifications Dropdown Panel */}
      {isOpen && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 8px)',
            right: 0,
            width: '420px',
            maxWidth: '92vw',
            maxHeight: '520px',
            backgroundColor: 'var(--bg-secondary)',
            border: '1px solid var(--border)',
            borderRadius: '0.5rem',
            boxShadow: '0 12px 28px -4px rgba(0, 0, 0, 0.5), 0 8px 12px -6px rgba(0, 0, 0, 0.4)',
            zIndex: 100,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          }}
        >
          {/* Header */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '0.875rem 1rem',
              borderBottom: '1px solid var(--border)',
              backgroundColor: 'rgba(15, 23, 42, 0.6)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span style={{ fontWeight: 600, fontSize: '0.9375rem', color: 'var(--text-primary)' }}>
                Notifications
              </span>
              {unreadCount > 0 && (
                <span
                  style={{
                    backgroundColor: 'rgba(239, 68, 68, 0.2)',
                    color: '#f87171',
                    fontSize: '0.75rem',
                    padding: '1px 6px',
                    borderRadius: '9999px',
                    fontWeight: 600,
                  }}
                >
                  {unreadCount} new
                </span>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllAsRead}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'var(--accent)',
                    fontSize: '0.75rem',
                    cursor: 'pointer',
                    padding: 0,
                  }}
                >
                  Mark all as read
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Close notifications"
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--text-secondary)',
                  cursor: 'pointer',
                  fontSize: '1rem',
                  padding: '0 0.25rem',
                  lineHeight: 1,
                }}
              >
                ✕
              </button>
            </div>
          </div>

          {/* List of Notifications */}
          <div style={{ overflowY: 'auto', flex: 1, padding: '0.5rem' }}>
            {jobs.length === 0 ? (
              <div
                style={{
                  padding: '2.5rem 1rem',
                  textAlign: 'center',
                  color: 'var(--text-secondary)',
                  fontSize: '0.875rem',
                }}
              >
                <div style={{ fontSize: '1.5rem', marginBottom: '0.5rem' }}>📭</div>
                No notifications yet.
                <div style={{ fontSize: '0.75rem', marginTop: '0.25rem', color: 'var(--text-secondary)' }}>
                  Background analysis jobs and verification alerts will appear here.
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {jobs.map((job) => {
                  const unread = isJobUnread(job);
                  const statusInfo = getStatusStyle(job.status);

                  return (
                    <div
                      key={job.jobId}
                      onClick={() => unread && markJobAsRead(job)}
                      style={{
                        backgroundColor: unread ? 'rgba(56, 189, 248, 0.07)' : 'rgba(15, 23, 42, 0.4)',
                        border: unread ? '1px solid rgba(56, 189, 248, 0.3)' : '1px solid var(--border)',
                        borderRadius: '0.375rem',
                        padding: '0.75rem',
                        position: 'relative',
                        transition: 'background-color 0.15s ease',
                      }}
                    >
                      {/* Unread indicator pip */}
                      {unread && (
                        <span
                          style={{
                            position: 'absolute',
                            top: '10px',
                            right: '10px',
                            width: '8px',
                            height: '8px',
                            borderRadius: '50%',
                            backgroundColor: '#ef4444',
                          }}
                          title="Unread notification"
                        />
                      )}

                      {/* Top row: Job ID + Status + Cancel if active */}
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.5rem',
                          flexWrap: 'wrap',
                          marginBottom: '0.375rem',
                          paddingRight: unread ? '14px' : '0',
                        }}
                      >
                        <span style={{ fontWeight: 600, fontSize: '0.8125rem' }}>
                          Job: <code>{job.jobId}</code>
                        </span>
                        <span
                          style={{
                            backgroundColor: statusInfo.bg,
                            color: statusInfo.color,
                            padding: '2px 6px',
                            borderRadius: '4px',
                            fontSize: '0.7rem',
                            fontWeight: 600,
                          }}
                        >
                          {statusInfo.label}
                        </span>
                        <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
                          Stage: <strong>{job.stage}</strong>
                        </span>

                        {(job.status === 'queued' || job.status === 'running') && onCancelJob && (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{
                              fontSize: '0.65rem',
                              padding: '1px 6px',
                              marginLeft: 'auto',
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              onCancelJob(job.jobId);
                            }}
                          >
                            Cancel
                          </button>
                        )}
                      </div>

                      {/* Milestone Summary */}
                      <div
                        style={{
                          fontSize: '0.75rem',
                          color: 'var(--text-primary)',
                          marginBottom: '0.375rem',
                          lineHeight: 1.4,
                        }}
                      >
                        {job.currentMilestone || 'Processing...'}
                      </div>

                      {/* Progress Bar */}
                      <div
                        style={{
                          width: '100%',
                          height: '4px',
                          backgroundColor: 'var(--border)',
                          borderRadius: '2px',
                          overflow: 'hidden',
                          marginBottom: '0.375rem',
                        }}
                      >
                        <div
                          style={{
                            width: `${job.progressPercent}%`,
                            height: '100%',
                            backgroundColor:
                              job.status === 'completed'
                                ? '#10b981'
                                : job.status === 'failed'
                                ? '#ef4444'
                                : job.status === 'canceled'
                                ? '#64748b'
                                : 'var(--accent)',
                            transition: 'width 0.3s ease',
                          }}
                        />
                      </div>

                      {/* Error message */}
                      {job.errorSummary && (
                        <div style={{ color: '#fca5a5', fontSize: '0.7rem', marginBottom: '0.375rem' }}>
                          Error: {job.errorSummary}
                        </div>
                      )}

                      {/* Logs drawer */}
                      {job.logs && job.logs.length > 0 && (
                        <details
                          style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <summary style={{ cursor: 'pointer' }}>View Execution Logs ({job.logs.length})</summary>
                          <div
                            style={{
                              backgroundColor: '#050811',
                              padding: '0.375rem 0.5rem',
                              borderRadius: '4px',
                              fontFamily: 'monospace',
                              marginTop: '0.25rem',
                              maxHeight: '100px',
                              overflowY: 'auto',
                              fontSize: '0.65rem',
                            }}
                          >
                            {job.logs.map((log, idx) => (
                              <div key={idx} style={{ whiteSpace: 'pre-wrap' }}>
                                {log}
                              </div>
                            ))}
                          </div>
                        </details>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
