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
  const [clearedJobIds, setClearedJobIds] = useState<Set<string>>(new Set());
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

  function clearAllNotifications() {
    const next = new Set(clearedJobIds);
    jobs.forEach((j) => next.add(j.jobId));
    setClearedJobIds(next);
    const updated: Record<string, string> = {};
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

  function clearNotification(jobId: string) {
    const next = new Set(clearedJobIds);
    next.add(jobId);
    setClearedJobIds(next);
    const job = jobs.find((j) => j.jobId === jobId);
    const updated = { ...readMap, [jobId]: job ? getJobSignature(job) : `${jobId}:completed:done` };
    setReadMap(updated);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    } catch (e) {
      console.warn('Could not persist read notification:', e);
    }
  }

  // Count by color/status category (excluding cleared jobs)
  const nonClearedJobs = jobs.filter((j) => !clearedJobIds.has(j.jobId));
  const counts = {
    all: nonClearedJobs.length,
    completed: nonClearedJobs.filter((j) => j.status === 'completed').length,
    running: nonClearedJobs.filter((j) => j.status === 'running' || j.status === 'queued').length,
    failed: nonClearedJobs.filter((j) => j.status === 'failed' || j.status === 'canceled').length
  };

  const filteredJobs = jobs.filter((job) => {
    if (clearedJobIds.has(job.jobId)) return false;
    if (activeFilter === 'completed') return job.status === 'completed';
    if (activeFilter === 'running') return job.status === 'running' || job.status === 'queued';
    if (activeFilter === 'failed') return job.status === 'failed' || job.status === 'canceled';
    return true;
  });

  function getJobColorTheme(status: AnalysisJob['status'], kind?: string) {
    const isBp = kind === 'blueprint.generate';
    switch (status) {
      case 'completed':
        return {
          accent: '#10b981',
          border: '#10b981',
          bgGradient: 'linear-gradient(135deg, rgba(16, 185, 129, 0.08) 0%, rgba(15, 23, 42, 0.5) 100%)',
          badgeBg: 'rgba(16, 185, 129, 0.15)',
          badgeColor: '#34d399',
          icon: '✓',
          label: isBp ? 'Blueprint Ready' : 'Completed'
        };
      case 'running':
        return {
          accent: isBp ? '#a855f7' : '#3b82f6',
          border: isBp ? '#a855f7' : '#3b82f6',
          bgGradient: isBp
            ? 'linear-gradient(135deg, rgba(168, 85, 247, 0.09) 0%, rgba(15, 23, 42, 0.5) 100%)'
            : 'linear-gradient(135deg, rgba(59, 130, 246, 0.09) 0%, rgba(15, 23, 42, 0.5) 100%)',
          badgeBg: isBp ? 'rgba(168, 85, 247, 0.15)' : 'rgba(59, 130, 246, 0.15)',
          badgeColor: isBp ? '#c084fc' : '#60a5fa',
          icon: isBp ? '⚡' : '🔄',
          label: isBp ? 'Generating' : 'Analyzing'
        };
      case 'queued':
        return {
          accent: '#f59e0b',
          border: '#f59e0b',
          bgGradient: 'linear-gradient(135deg, rgba(245, 158, 11, 0.08) 0%, rgba(15, 23, 42, 0.5) 100%)',
          badgeBg: 'rgba(245, 158, 11, 0.15)',
          badgeColor: '#fbbf24',
          icon: '⏳',
          label: isBp ? 'BP Queued' : 'Queued'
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
                onClick={clearAllNotifications}
                style={{
                  background: 'rgba(239, 68, 68, 0.15)',
                  border: '1px solid rgba(239, 68, 68, 0.3)',
                  color: '#f87171',
                  fontSize: '0.75rem',
                  cursor: 'pointer',
                  padding: '4px 8px',
                  borderRadius: '4px',
                  fontWeight: 500
                }}
              >
                Clear All
              </button>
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
            className="no-scrollbar"
            style={{
              display: 'flex',
              gap: '0.4rem',
              padding: '0.5rem 0.875rem',
              borderBottom: '1px solid var(--border)',
              backgroundColor: 'rgba(15, 23, 42, 0.6)',
              overflowX: 'auto',
              scrollbarWidth: 'none',
              msOverflowStyle: 'none',
              alignItems: 'center'
            }}
          >
            {[
              {
                id: 'all' as const,
                label: 'All',
                count: counts.all,
                dotColor: '#38bdf8',
                activeBg: '#0284c7',
                activeBorder: '#38bdf8',
                activeText: '#ffffff',
                activeGlow: '0 0 10px rgba(56, 189, 248, 0.4)'
              },
              {
                id: 'completed' as const,
                label: 'Completed',
                count: counts.completed,
                dotColor: '#10b981',
                activeBg: '#059669',
                activeBorder: '#34d399',
                activeText: '#ffffff',
                activeGlow: '0 0 10px rgba(16, 185, 129, 0.4)'
              },
              ...(counts.running > 0
                ? [
                    {
                      id: 'running' as const,
                      label: 'In Progress',
                      count: counts.running,
                      dotColor: '#a855f7',
                      activeBg: '#7c3aed',
                      activeBorder: '#c084fc',
                      activeText: '#ffffff',
                      activeGlow: '0 0 10px rgba(168, 85, 247, 0.4)'
                    }
                  ]
                : []),
              ...(counts.failed > 0
                ? [
                    {
                      id: 'failed' as const,
                      label: 'Issues',
                      count: counts.failed,
                      dotColor: '#ef4444',
                      activeBg: '#dc2626',
                      activeBorder: '#f87171',
                      activeText: '#ffffff',
                      activeGlow: '0 0 10px rgba(239, 68, 68, 0.4)'
                    }
                  ]
                : [])
            ].map((cfg) => {
              const isActive = activeFilter === cfg.id;
              return (
                <button
                  key={cfg.id}
                  type="button"
                  onClick={() => setActiveFilter(cfg.id)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    fontSize: '0.75rem',
                    fontWeight: isActive ? 700 : 500,
                    padding: '3px 9px',
                    borderRadius: '9999px',
                    border: `1px solid ${isActive ? cfg.activeBorder : 'rgba(255, 255, 255, 0.1)'}`,
                    backgroundColor: isActive ? cfg.activeBg : 'rgba(255, 255, 255, 0.04)',
                    color: isActive ? cfg.activeText : 'var(--text-secondary)',
                    boxShadow: isActive ? cfg.activeGlow : 'none',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    transition: 'all 0.15s ease',
                    outline: 'none'
                  }}
                >
                  <span
                    style={{
                      width: '7px',
                      height: '7px',
                      borderRadius: '50%',
                      backgroundColor: isActive ? '#ffffff' : cfg.dotColor,
                      boxShadow: isActive ? '0 0 4px #ffffff' : 'none',
                      flexShrink: 0
                    }}
                  />
                  <span>{cfg.label}</span>
                  <span
                    style={{
                      fontSize: '0.7rem',
                      fontWeight: 600,
                      padding: '1px 6px',
                      borderRadius: '9999px',
                      backgroundColor: isActive ? 'rgba(0, 0, 0, 0.25)' : 'rgba(255, 255, 255, 0.08)',
                      color: isActive ? '#ffffff' : 'var(--text-secondary)',
                      lineHeight: 1.2
                    }}
                  >
                    {cfg.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* List of Notifications */}
          <div
            className="custom-scrollbar"
            style={{
              overflowY: 'auto',
              flex: 1,
              padding: '0.75rem',
              scrollbarWidth: 'thin',
              scrollbarColor: 'var(--border) transparent'
            }}
          >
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
                  const isBp = job.kind === 'blueprint.generate';
                  const theme = getJobColorTheme(job.status, job.kind);
                  const artifact = artifacts.find((a) => a._id === job.sourceArtifactId);
                  const baseName = artifact?.originalFilename || (isBp ? 'Application Blueprint' : 'Application Reverse Engineering');
                  const titleName = isBp && artifact?.originalFilename ? `${artifact.originalFilename} (Blueprint)` : baseName;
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
                                ? (isBp ? 'Blueprint generation complete' : 'Analysis complete')
                                : job.status === 'running'
                                ? (isBp ? `Generating Blueprint (${job.progressPercent}%)` : `Analyzing AST (${job.progressPercent}%)`)
                                : job.status === 'queued'
                                ? (isBp ? 'Blueprint generation queued' : 'Queued in pipeline')
                                : job.status === 'failed'
                                ? (isBp ? 'Blueprint generation failed' : 'Analysis failed')
                                : (isBp ? 'Blueprint generation stopped' : 'Analysis stopped')}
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

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              clearNotification(job.jobId);
                            }}
                            style={{
                              background: 'none',
                              border: 'none',
                              color: 'var(--text-secondary)',
                              cursor: 'pointer',
                              padding: '2px 4px',
                              borderRadius: '4px',
                              fontSize: '0.8rem',
                              lineHeight: 1,
                              transition: 'all 0.15s ease'
                            }}
                            title="Dismiss notification"
                          >
                            🗑️
                          </button>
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
                                backgroundColor: isBp ? '#a855f7' : '#3b82f6',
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