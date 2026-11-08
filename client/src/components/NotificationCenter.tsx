import { useState, useEffect, useRef } from 'react';
import type { AnalysisJob, SourceArtifact } from '../services/api.ts';

interface NotificationCenterProps {
  jobs: AnalysisJob[];
  artifacts?: SourceArtifact[];
  onCancelJob?: (jobId: string) => void;
}

const STORAGE_KEY = 'reforge_read_notifications';

function getJobSignature(job: AnalysisJob): string {
  return `${job.status}:${job.stage}:${job.progressPercent === 100 ? 'done' : job.progressPercent}`;
}

function formatRelativeTime(dateStr?: string): string {
  if (!dateStr) return '';
  try {
    const diffMs = Date.now() - new Date(dateStr).getTime();
    const diffSec = Math.floor(diffMs / 1000);
    if (diffSec < 60) return 'Just now';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHours = Math.floor(diffMin / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    const diffDays = Math.floor(diffHours / 24);
    return `${diffDays}d ago`;
  } catch {
    return '';
  }
}

type FilterCategory = 'all' | 'completed' | 'running' | 'failed';

export function NotificationCenter({ jobs, artifacts = [], onCancelJob }: NotificationCenterProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeFilter, setActiveFilter] = useState<FilterCategory>('all');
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

  // Count by color/status category
  const counts = {
    all: jobs.length,
    completed: jobs.filter((j) => j.status === 'completed').length,
    running: jobs.filter((j) => j.status === 'running' || j.status === 'queued').length,
    failed: jobs.filter((j) => j.status === 'failed' || j.status === 'canceled').length
  };

  const filteredJobs = jobs.filter((job) => {
    if (activeFilter === 'completed') return job.status === 'completed';
    if (activeFilter === 'running') return job.status === 'running' || job.status === 'queued';
    if (activeFilter === 'failed') return job.status === 'failed' || job.status === 'canceled';
    return true;
  });

  function getJobColorTheme(status: AnalysisJob['status']) {
    switch (status) {
      case 'completed':
        return {
          accent: '#10b981',
          border: '#10b981',
          bgGradient: 'linear-gradient(135deg, rgba(16, 185, 129, 0.08) 0%, rgba(15, 23, 42, 0.5) 100%)',
          badgeBg: 'rgba(16, 185, 129, 0.15)',
          badgeColor: '#34d399',
          icon: '✓',
          label: 'Completed'
        };
      case 'running':
        return {
          accent: '#3b82f6',
          border: '#3b82f6',
          bgGradient: 'linear-gradient(135deg, rgba(59, 130, 246, 0.09) 0%, rgba(15, 23, 42, 0.5) 100%)',
          badgeBg: 'rgba(59, 130, 246, 0.15)',
          badgeColor: '#60a5fa',
          icon: '🔄',
          label: 'Analyzing'
        };
      case 'queued':
        return {
          accent: '#f59e0b',
          border: '#f59e0b',
          bgGradient: 'linear-gradient(135deg, rgba(245, 158, 11, 0.08) 0%, rgba(15, 23, 42, 0.5) 100%)',
          badgeBg: 'rgba(245, 158, 11, 0.15)',
          badgeColor: '#fbbf24',
          icon: '⏳',
          label: 'Queued'
        };
      case 'failed':
        return {
          accent: '#ef4444',
          border: '#ef4444',
          bgGradient: 'linear-gradient(135deg, rgba(239, 68, 68, 0.09) 0%, rgba(15, 23, 42, 0.5) 100%)',
          badgeBg: 'rgba(239, 68, 68, 0.15)',
          badgeColor: '#f87171',
          icon: '⚠️',
          label: 'Failed'
        };
      case 'canceled':
      default:
        return {
          accent: '#64748b',
          border: '#64748b',
          bgGradient: 'linear-gradient(135deg, rgba(100, 116, 139, 0.08) 0%, rgba(15, 23, 42, 0.5) 100%)',
          badgeBg: 'rgba(100, 116, 139, 0.2)',
          badgeColor: '#94a3b8',
          icon: '⊘',
          label: status
        };
    }
  }

  // Parse friendly findings breakdown e.g. "(0 observed, 0 inferred, 1 unknown)"
  function parseMilestoneDetails(milestone: string) {
    const match = milestone.match(/(\d+)\s*observed,\s*(\d+)\s*inferred,\s*(\d+)\s*unknown/i);
    if (!match) return null;
    const [, observed, inferred, unknown] = match;
    return {
      observed: parseInt(observed, 10),
      inferred: parseInt(inferred, 10),
      unknown: parseInt(unknown, 10)
    };
  }

  return (
    <div ref={dropdownRef} style={{ position: 'relative', display: 'inline-block' }}>
      {/* Bell Icon Trigger */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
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
          transition: 'all 0.15s ease'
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
              boxShadow: '0 0 0 2px var(--bg-secondary)'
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
            width: '450px',
            maxWidth: '92vw',
            maxHeight: '560px',
            backgroundColor: 'var(--bg-secondary)',
            border: '1px solid var(--border)',
            borderRadius: '0.75rem',
            boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.5), 0 10px 10px -5px rgba(0, 0, 0, 0.3)',
            zIndex: 100,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden'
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
              backgroundColor: 'rgba(15, 23, 42, 0.7)'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span style={{ fontWeight: 700, fontSize: '0.9375rem', color: 'var(--text-primary)' }}>
                Activity & Notifications
              </span>
              {unreadCount > 0 && (
                <span
                  style={{
                    backgroundColor: 'rgba(239, 68, 68, 0.2)',
                    color: '#f87171',
                    fontSize: '0.7rem',
                    padding: '2px 7px',
                    borderRadius: '9999px',
                    fontWeight: 600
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
                    fontWeight: 500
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
                  fontSize: '1.1rem',
                  padding: '0 0.25rem',
                  lineHeight: 1
                }}
              >
                ✕
              </button>
            </div>
          </div>

          {/* Color-Coded Filter / Grouping Pills */}
          <div
            style={{
              display: 'flex',
              gap: '0.35rem',
              padding: '0.5rem 0.875rem',
              borderBottom: '1px solid var(--border)',
              backgroundColor: 'rgba(15, 23, 42, 0.4)',
              overflowX: 'auto'
            }}
          >
            <button
              type="button"
              onClick={() => setActiveFilter('all')}
              style={{
                fontSize: '0.75rem',
                fontWeight: 600,
                padding: '3px 10px',
                borderRadius: '9999px',
                border: '1px solid',
                borderColor: activeFilter === 'all' ? 'var(--accent)' : 'transparent',
                backgroundColor: activeFilter === 'all' ? 'rgba(59, 130, 246, 0.15)' : 'transparent',
                color: activeFilter === 'all' ? '#60a5fa' : 'var(--text-secondary)',
                cursor: 'pointer',
                whiteSpace: 'nowrap'
              }}
            >
              All ({counts.all})
            </button>

            <button
              type="button"
              onClick={() => setActiveFilter('completed')}
              style={{
                fontSize: '0.75rem',
                fontWeight: 600,
                padding: '3px 10px',
                borderRadius: '9999px',
                border: '1px solid',
                borderColor: activeFilter === 'completed' ? '#10b981' : 'transparent',
                backgroundColor: activeFilter === 'completed' ? 'rgba(16, 185, 129, 0.15)' : 'transparent',
                color: activeFilter === 'completed' ? '#34d399' : 'var(--text-secondary)',
                cursor: 'pointer',
                whiteSpace: 'nowrap'
              }}
            >
              🟢 Completed ({counts.completed})
            </button>

            {counts.running > 0 && (
              <button
                type="button"
                onClick={() => setActiveFilter('running')}
                style={{
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  padding: '3px 10px',
                  borderRadius: '9999px',
                  border: '1px solid',
                  borderColor: activeFilter === 'running' ? '#3b82f6' : 'transparent',
                  backgroundColor: activeFilter === 'running' ? 'rgba(59, 130, 246, 0.15)' : 'transparent',
                  color: activeFilter === 'running' ? '#60a5fa' : 'var(--text-secondary)',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap'
                }}
              >
                🔵 In Progress ({counts.running})
              </button>
            )}

            {counts.failed > 0 && (
              <button
                type="button"
                onClick={() => setActiveFilter('failed')}
                style={{
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  padding: '3px 10px',
                  borderRadius: '9999px',
                  border: '1px solid',
                  borderColor: activeFilter === 'failed' ? '#ef4444' : 'transparent',
                  backgroundColor: activeFilter === 'failed' ? 'rgba(239, 68, 68, 0.15)' : 'transparent',
                  color: activeFilter === 'failed' ? '#f87171' : 'var(--text-secondary)',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap'
                }}
              >
                🔴 Issues ({counts.failed})
              </button>
            )}
          </div>

          {/* List of Notifications */}
          <div style={{ overflowY: 'auto', flex: 1, padding: '0.75rem' }}>
            {filteredJobs.length === 0 ? (
              <div
                style={{
                  padding: '2.5rem 1rem',
                  textAlign: 'center',
                  color: 'var(--text-secondary)',
                  fontSize: '0.875rem'
                }}
              >
                <div style={{ fontSize: '1.75rem', marginBottom: '0.5rem' }}>
                  {activeFilter === 'all' ? '📭' : '✨'}
                </div>
                {activeFilter === 'all' ? 'No notifications yet.' : `No ${activeFilter} activities.`}
                <div style={{ fontSize: '0.75rem', marginTop: '0.25rem', color: 'var(--text-secondary)' }}>
                  Reverse engineering analyses and verification alerts will appear here.
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {filteredJobs.map((job) => {
                  const unread = isJobUnread(job);
                  const theme = getJobColorTheme(job.status);
                  const artifact = artifacts.find((a) => a._id === job.sourceArtifactId);
                  const titleName = artifact?.originalFilename || 'Application Reverse Engineering';
                  const milestoneDetails = parseMilestoneDetails(job.currentMilestone || '');
                  const relativeTime = formatRelativeTime(job.createdAt);

                  return (
                    <div
                      key={job.jobId}
                      onClick={() => unread && markJobAsRead(job)}
                      style={{
                        background: theme.bgGradient,
                        border: unread ? `1px solid ${theme.border}` : '1px solid var(--border)',
                        borderLeft: `4px solid ${theme.border}`,
                        borderRadius: '0.5rem',
                        padding: '0.875rem',
                        position: 'relative',
                        transition: 'transform 0.1s ease, box-shadow 0.1s ease',
                        cursor: 'default'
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
                            backgroundColor: '#ef4444'
                          }}
                          title="New notification"
                        />
                      )}

                      {/* Header Row: Icon + Human Title + Status Badge */}
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          justifyContent: 'space-between',
                          gap: '0.5rem',
                          marginBottom: '0.35rem',
                          paddingRight: unread ? '12px' : '0'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              width: '24px',
                              height: '24px',
                              borderRadius: '50%',
                              backgroundColor: theme.badgeBg,
                              color: theme.badgeColor,
                              fontSize: '0.8rem',
                              fontWeight: 700,
                              flexShrink: 0
                            }}
                          >
                            {theme.icon}
                          </span>
                          <div>
                            <div
                              style={{
                                fontWeight: 600,
                                fontSize: '0.875rem',
                                color: 'var(--text-primary)',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.35rem'
                              }}
                            >
                              {titleName}
                            </div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
                              {job.status === 'completed'
                                ? 'Analysis complete'
                                : job.status === 'running'
                                ? `Analyzing AST (${job.progressPercent}%)`
                                : job.status === 'queued'
                                ? 'Queued in pipeline'
                                : job.status === 'failed'
                                ? 'Analysis failed'
                                : 'Analysis stopped'}
                              {relativeTime ? ` • ${relativeTime}` : ''}
                            </div>
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          <span
                            style={{
                              backgroundColor: theme.badgeBg,
                              color: theme.badgeColor,
                              padding: '2px 8px',
                              borderRadius: '4px',
                              fontSize: '0.7rem',
                              fontWeight: 600
                            }}
                          >
                            {theme.label}
                          </span>

                          {(job.status === 'queued' || job.status === 'running') && onCancelJob && (
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{
                                fontSize: '0.65rem',
                                padding: '2px 6px'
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
                      </div>

                      {/* Active Progress Bar (only while actively running or queued) */}
                      {(job.status === 'running' || job.status === 'queued') && (
                        <div style={{ marginTop: '0.5rem', marginBottom: '0.5rem' }}>
                          <div
                            style={{
                              width: '100%',
                              height: '4px',
                              backgroundColor: 'rgba(255, 255, 255, 0.1)',
                              borderRadius: '2px',
                              overflow: 'hidden'
                            }}
                          >
                            <div
                              style={{
                                width: `${job.progressPercent}%`,
                                height: '100%',
                                backgroundColor: '#3b82f6',
                                transition: 'width 0.4s ease'
                              }}
                            />
                          </div>
                        </div>
                      )}

                      {/* Humanized Result Badges or Milestone */}
                      <div style={{ marginTop: '0.4rem', fontSize: '0.8rem', color: 'var(--text-primary)' }}>
                        {milestoneDetails ? (
                          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', alignItems: 'center' }}>
                            <span
                              style={{
                                backgroundColor: 'rgba(16, 185, 129, 0.15)',
                                color: '#34d399',
                                fontSize: '0.72rem',
                                padding: '2px 6px',
                                borderRadius: '4px',
                                fontWeight: 500
                              }}
                            >
                              ✓ {milestoneDetails.observed} Proven
                            </span>
                            <span
                              style={{
                                backgroundColor: 'rgba(59, 130, 246, 0.15)',
                                color: '#60a5fa',
                                fontSize: '0.72rem',
                                padding: '2px 6px',
                                borderRadius: '4px',
                                fontWeight: 500
                              }}
                            >
                              💡 {milestoneDetails.inferred} Inferred
                            </span>
                            <span
                              style={{
                                backgroundColor: 'rgba(148, 163, 184, 0.15)',
                                color: '#cbd5e1',
                                fontSize: '0.72rem',
                                padding: '2px 6px',
                                borderRadius: '4px',
                                fontWeight: 500
                              }}
                            >
                              ❓ {milestoneDetails.unknown} Gaps
                            </span>
                            <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                              • Ready for review
                            </span>
                          </div>
                        ) : (
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                            {job.currentMilestone || 'Processing...'}
                          </div>
                        )}
                      </div>

                      {/* Error message if failed */}
                      {job.errorSummary && (
                        <div
                          style={{
                            marginTop: '0.4rem',
                            backgroundColor: 'rgba(239, 68, 68, 0.15)',
                            border: '1px solid rgba(239, 68, 68, 0.3)',
                            borderRadius: '4px',
                            padding: '0.4rem 0.6rem',
                            color: '#fca5a5',
                            fontSize: '0.72rem'
                          }}
                        >
                          {job.errorSummary}
                        </div>
                      )}

                      {/* Diagnostic Logs & Job ID footer */}
                      <div
                        style={{
                          marginTop: '0.5rem',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          borderTop: '1px solid rgba(255, 255, 255, 0.05)',
                          paddingTop: '0.35rem',
                          fontSize: '0.68rem',
                          color: 'var(--text-secondary)'
                        }}
                      >
                        <span>
                          Ref: <code style={{ color: 'var(--text-secondary)', fontSize: '0.65rem' }}>{job.jobId.slice(0, 16)}...</code>
                        </span>

                        {job.logs && job.logs.length > 0 && (
                          <details
                            style={{ cursor: 'pointer' }}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <summary style={{ outline: 'none', userSelect: 'none' }}>
                              Diagnostic Logs ({job.logs.length})
                            </summary>
                            <div
                              style={{
                                position: 'relative',
                                backgroundColor: '#020617',
                                border: '1px solid var(--border)',
                                padding: '0.5rem',
                                borderRadius: '4px',
                                fontFamily: 'monospace',
                                marginTop: '0.35rem',
                                maxHeight: '90px',
                                overflowY: 'auto',
                                fontSize: '0.62rem',
                                color: '#94a3b8',
                                textAlign: 'left'
                              }}
                            >
                              {job.logs.map((log, idx) => (
                                <div key={idx} style={{ whiteSpace: 'pre-wrap', lineHeight: 1.3 }}>
                                  {log}
                                </div>
                              ))}
                            </div>
                          </details>
                        )}
                      </div>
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