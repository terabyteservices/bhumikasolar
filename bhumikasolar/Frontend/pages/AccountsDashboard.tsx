import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Project, StepStatus, UserRole } from '../types';
import { apiFetch } from '../services/apiClient';
import { canEditStep, getWorkflowSteps, getWorkflowStepsForProject, isStepLocked, normalizeStepStatus } from '../services/workflowEngine';
import { Search, IndianRupee, CheckCircle, Clock, Info } from 'lucide-react';
import { ScrollableTable, StickyTableHeader } from '../components/ScrollableTable';

interface AccountsDashboardProps {
  projects: Project[];
  onSelectProject: (id: string | null) => void;
  onUpdateProject: (p: Project) => void;
  view: 'dashboard' | 'projects' | 'payments';
}

export const AccountsDashboard: React.FC<AccountsDashboardProps> = ({ projects, onSelectProject, onUpdateProject, view }) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const globalQ = String(searchParams.get('q') || '');
  const [searchQuery, setSearchQuery] = useState(globalQ);
  const [statusTab, setStatusTab] = useState<'PENDING' | 'ONGOING' | 'COMPLETED'>('PENDING');
  const [paymentsTab, setPaymentsTab] = useState<'LOAN' | 'CASH'>('CASH');
  const [rowSyncState, setRowSyncState] = useState<Record<string, 'idle' | 'saving' | 'saved'>>({});
  const [rowError, setRowError] = useState<Record<string, boolean>>({});
  const [paymentDraftRemarks, setPaymentDraftRemarks] = useState<Record<string, string>>({});
  const [paymentDraftEndDates, setPaymentDraftEndDates] = useState<Record<string, string>>({});

  const [showPaymentUpdateModal, setShowPaymentUpdateModal] = useState(false);
  const [paymentUpdateProjectId, setPaymentUpdateProjectId] = useState<string>('');
  const [paymentUpdateStepCode, setPaymentUpdateStepCode] = useState<string>('');
  const [paymentUpdateNextStatus, setPaymentUpdateNextStatus] = useState<StepStatus>(StepStatus.PENDING);
  const [paymentUpdateRemarks, setPaymentUpdateRemarks] = useState<string>('');
  const [paymentUpdateEndDate, setPaymentUpdateEndDate] = useState<string>('');

  const [showProjectDetails, setShowProjectDetails] = useState(false);
  const [projectDetailsData, setProjectDetailsData] = useState<Project | null>(null);

  const [showSurveyDetails, setShowSurveyDetails] = useState(false);

  const rowSyncTimersRef = useRef<Record<string, number>>({});

  const openProjectDetails = (p: Project) => {
    setProjectDetailsData(p);
    setShowProjectDetails(true);
  };

  const normalizeRole = (r: any) => String(r || '')
    .trim()
    .toUpperCase()
    .replace(/[- ]+/g, '_')
    .replace(/_+/g, '_');

  const toast = (message: string, type: 'success' | 'error' | 'info' = 'info') => {
    window.dispatchEvent(new CustomEvent('app-toast', { detail: { message, type } }));
  };

  useEffect(() => {
    setSearchQuery(globalQ);
  }, [globalQ]);

  const setSearchQueryAndUrl = (next: string) => {
    setSearchQuery(next);
    const p = new URLSearchParams(searchParams);
    if (next.trim()) p.set('q', next);
    else p.delete('q');
    setSearchParams(p, { replace: true });
  };

  const setRowSaving = (projectId: string) => {
    setRowSyncState(prev => ({ ...prev, [projectId]: 'saving' }));
    setRowError(prev => ({ ...prev, [projectId]: false }));
    const prevTimer = rowSyncTimersRef.current[projectId];
    if (prevTimer) window.clearTimeout(prevTimer);
    rowSyncTimersRef.current[projectId] = window.setTimeout(() => {
      setRowSyncState(prev => ({ ...prev, [projectId]: 'saved' }));
      const t2 = window.setTimeout(() => {
        setRowSyncState(prev => ({ ...prev, [projectId]: 'idle' }));
      }, 1400);
      rowSyncTimersRef.current[projectId] = t2;
    }, 450);
  };

  const markRowError = (projectId: string) => {
    const prevTimer = rowSyncTimersRef.current[projectId];
    if (prevTimer) window.clearTimeout(prevTimer);
    setRowSyncState(prev => ({ ...prev, [projectId]: 'idle' }));
    setRowError(prev => ({ ...prev, [projectId]: true }));
    toast('Failed to save. Please try again.', 'error');
  };

  const markRowValidationError = (projectId: string, message: string) => {
    const prevTimer = rowSyncTimersRef.current[projectId];
    if (prevTimer) window.clearTimeout(prevTimer);
    setRowSyncState(prev => ({ ...prev, [projectId]: 'idle' }));
    setRowError(prev => ({ ...prev, [projectId]: true }));
    toast(message, 'error');
  };

  const getStartDateText = (p: Project) => {
    const reg = (p.steps || []).find(s => s.stepCode === 'REG');
    const dt = reg?.updatedAt || p.steps?.[0]?.updatedAt;
    if (!dt) return '—';
    const d = new Date(dt);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString();
  };

  const getProgress = (p: Project) => {
    const total = p.steps.length || 0;
    const yesCount = p.steps.filter(s => {
      const st = normalizeStepStatus(s.status as any);
      return [StepStatus.YES, StepStatus.SUBMITTED, StepStatus.REDEEM].includes(st);
    }).length;
    const pct = total > 0 ? Math.round((yesCount / total) * 100) : 0;
    const label = total > 0 ? `${yesCount}/${total} steps` : 'No steps';
    return { pct, label };
  };

  const accountsQueueProjects = useMemo(() => {
    return projects.filter(p => {
      const wf = getWorkflowStepsForProject(p);
      const accountSteps = wf.filter(s => normalizeRole(s.responsibleRole) === normalizeRole('Accounts')).map(s => s.code);
      if (accountSteps.length === 0) return false;
      return accountSteps.some(code => p.steps.find(ps => ps.stepCode === code)?.status !== StepStatus.YES);
    });
  }, [projects]);

  const paymentCompletedCount = useMemo(() => {
    return projects.filter(p => {
      const pay10 = p.steps.find(s => s.stepCode === 'advance_10')?.status === StepStatus.YES;
      const payFinal = p.steps.find(s => s.stepCode === 'final_payment')?.status === StepStatus.YES;
      return Boolean(pay10 && payFinal);
    }).length;
  }, [projects]);

  const kpis = useMemo(() => {
    return {
      total: projects.length,
      pending: accountsQueueProjects.length,
      completed: paymentCompletedCount
    };
  }, [accountsQueueProjects.length, paymentCompletedCount, projects.length]);

  const filteredQueue = useMemo(() => {
    const q = String(searchQuery || '').trim().toLowerCase();
    if (!q) return accountsQueueProjects;
    return (accountsQueueProjects || []).filter(p => {
      const name = String((p as any)?.customerName || '').toLowerCase();
      const id = String((p as any)?.id || '').toLowerCase();
      return name.includes(q) || id.includes(q);
    });
  }, [accountsQueueProjects, searchQuery]);

  const filteredProjects = useMemo(() => {
    const q = String(searchQuery || '').trim().toLowerCase();
    if (!q) return projects;
    return (projects || []).filter(p => {
      const name = String((p as any)?.customerName || '').toLowerCase();
      const id = String((p as any)?.id || '').toLowerCase();
      return name.includes(q) || id.includes(q);
    });
  }, [projects, searchQuery]);

  const getProjectStatus = (p: Project) => {
    if (p.executionStatus) return p.executionStatus;
    const total = p.steps?.length || 0;
    if (total === 0) return 'PENDING' as const;
    const yesCount = (p.steps || []).filter(s => {
      const st = normalizeStepStatus(s.status as any);
      return [StepStatus.YES, StepStatus.SUBMITTED, StepStatus.REDEEM].includes(st);
    }).length;
    const hasIssue = (p.steps || []).some(s => normalizeStepStatus(s.status as any) === StepStatus.ISSUE);
    if (yesCount === total) return 'COMPLETED' as const;
    if (hasIssue) return 'ISSUE' as const;
    return yesCount > 0 ? 'ONGOING' as const : 'PENDING' as const;
  };

  const prevCompletedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const completedIds = new Set(projects.filter(p => getProjectStatus(p) === 'COMPLETED').map(p => p.id));
    const prev = prevCompletedRef.current;
    let hasNewCompleted = false;
    completedIds.forEach(id => {
      if (!prev.has(id)) hasNewCompleted = true;
    });
    if (hasNewCompleted && statusTab !== 'COMPLETED') {
      setStatusTab('COMPLETED');
    }
    prevCompletedRef.current = completedIds;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projects]);

  const projectStatusCounts = useMemo(() => {
    const counts = { pending: 0, ongoing: 0, completed: 0 };
    filteredProjects.forEach(p => {
      const st = getProjectStatus(p);
      if (st === 'COMPLETED') counts.completed += 1;
      else if (st === 'ONGOING') counts.ongoing += 1;
      else counts.pending += 1;
    });
    return counts;
  }, [filteredProjects]);

  const projectRowsForTab = useMemo(() => {
    return filteredProjects.filter(p => getProjectStatus(p) === statusTab);
  }, [filteredProjects, statusTab]);

  const getPaymentTypeForRow = (p: Project) => {
    const raw = String((p as any)?.surveyData?.payment_type || '').trim().toUpperCase();
    if (raw === 'LOAN' || raw === 'CASH') return raw as 'LOAN' | 'CASH';
    return p.workflowType === 'LOAN' ? 'LOAN' : 'CASH';
  };

  const filteredPayments = useMemo(() => {
    const q = String(searchQuery || '').trim().toLowerCase();
    const base = (projects || []).filter(p => getPaymentTypeForRow(p) === paymentsTab);
    if (!q) return base;
    return base.filter(p => {
      const name = String((p as any)?.customerName || '').toLowerCase();
      const id = String((p as any)?.id || '').toLowerCase();
      return name.includes(q) || id.includes(q);
    });
  }, [paymentsTab, projects, searchQuery]);

  const getPaymentsRowPriority = (p: Project) => {
    const row = getPaymentStepsForRow(p);
    const stepCodes: string[] = paymentsTab === 'LOAN'
      ? [String((row as any).step10), String((row as any).stepMid), String((row as any).stepLast), String((row as any).stepFinal)]
      : [String((row as any).step10), String((row as any).stepVerify10), String((row as any).step80), 'special_approval', String((row as any).stepFinal)];

    let hasPendingEditable = false;
    let hasPendingDisabled = false;

    for (const stepCode of stepCodes) {
      const step = (p.steps || []).find(s => s.stepCode === stepCode);
      const st = normalizeStepStatus(step?.status as any);
      if (st !== StepStatus.PENDING) continue;

      const locked = isStepLocked(p, stepCode);
      const canEdit = !locked && canEditStep(p, stepCode, 'Accounts');

      if (canEdit) hasPendingEditable = true;
      else hasPendingDisabled = true;
    }

    if (hasPendingEditable) return 0;
    if (hasPendingDisabled) return 1;
    return 2;
  };

  const filteredPaymentsSorted = useMemo(() => {
    return [...filteredPayments].sort((a, b) => {
      const pa = getPaymentsRowPriority(a);
      const pb = getPaymentsRowPriority(b);
      if (pa !== pb) return pa - pb;
      return String(a.customerName || '').localeCompare(String(b.customerName || ''));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filteredPayments, paymentsTab]);

  const paymentsCounts = useMemo(() => {
    const counts = { loan: 0, cash: 0 };
    projects.forEach(p => {
      const t = getPaymentTypeForRow(p);
      if (t === 'LOAN') counts.loan += 1;
      else counts.cash += 1;
    });
    return counts;
  }, [projects]);

  const allowedPaymentStatuses = [
    StepStatus.YES,
    StepStatus.NO,
    StepStatus.LATER,
    StepStatus.ISSUE,
  ];

  function getPaymentStepsForRow(p: Project) {
    const type = getPaymentTypeForRow(p);
    if (type === 'LOAN') {
      return {
        step10: 'advance_10',
        stepMid: 'loan_second_installment',
        stepLast: 'loan_payment_30',
        stepFinal: 'final_payment',
        label10: '10%',
        labelMid: '60%',
        labelLast: '30%',
        labelFinal: 'Final'
      } as const;
    }

    return {
      step10: 'advance_10',
      stepVerify10: 'cash_verify_10',
      step80: 'payment_80',
      stepFinal: 'final_payment',
      label10: '10%',
      labelVerify10: 'Verify 10%',
      label80: '80%',
      labelFinal: 'Final'
    } as const;
  }

  const openPaymentUpdateModal = (projectId: string, stepCode: string, nextStatus: StepStatus) => {
    const p = projects.find(x => x.id === projectId);
    if (!p) return;
    if (isStepLocked(p, stepCode)) return;
    if (!canEditStep(p, stepCode, 'Accounts')) return;

    const step = (p.steps || []).find(s => s.stepCode === stepCode);
    const remarkKey = `${projectId}::${stepCode}`;
    const endDateKey = `${projectId}::${stepCode}`;
    const existingRemarks = String(paymentDraftRemarks[remarkKey] ?? String((step as any)?.notes || '') ?? '').trim();
    const existingEndDate = String(paymentDraftEndDates[endDateKey] ?? String((step as any)?.endDate || '') ?? '').trim();

    setPaymentUpdateProjectId(projectId);
    setPaymentUpdateStepCode(stepCode);
    setPaymentUpdateNextStatus(nextStatus);
    setPaymentUpdateRemarks(existingRemarks);
    setPaymentUpdateEndDate(existingEndDate);
    setShowPaymentUpdateModal(true);
  };

  const submitPaymentStepStatus = (projectId: string, stepCode: string, status: StepStatus, endDate: string, remarks: string) => {
    const p = projects.find(x => x.id === projectId);
    if (!p) return;

    const actorRole = 'Accounts';
    if (isStepLocked(p, stepCode)) return;
    if (!canEditStep(p, stepCode, actorRole)) return;

    const token = localStorage.getItem('auth_token') || '';
    if (!token) {
      toast('Not logged in', 'error');
      return;
    }

    setRowSaving(projectId);

    const remarksSafe = String(remarks || '').trim();
    const endDateSafe = String(endDate || '').trim();

    if (status !== StepStatus.PENDING && !endDateSafe) {
      markRowValidationError(projectId, 'Status updated before date is mandatory.');
      return;
    }

    if ((status === StepStatus.NO || status === StepStatus.LATER || status === StepStatus.ISSUE) && !remarksSafe) {
      markRowValidationError(projectId, 'Remarks are mandatory for NO, LATER, or ISSUE.');
      return;
    }

    const toDbStatus = (s: StepStatus) => {
      if (s === StepStatus.YES) return 'Yes';
      if (s === StepStatus.NO) return 'No';
      if (s === StepStatus.LATER) return 'Later';
      if (s === StepStatus.ISSUE) return 'Issue';
      if (s === StepStatus.REMARKS) return 'Remarks';
      return null;
    };

    // Auto-mark special_approval if payment_80 is YES
    const isCash80Yes = stepCode === 'payment_80' && status === StepStatus.YES && getPaymentTypeForRow(p) === 'CASH';

    apiFetch(`/api/projects/${projectId}/execution/${stepCode}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        status: toDbStatus(status),
        remarks: remarksSafe || undefined,
        endDate: endDateSafe || undefined
      })
    })
      .then(res => {
        if (!res.ok) {
          markRowError(projectId);
          return;
        }

        const updatedSteps = (p.steps || []).map(s =>
          s.stepCode === stepCode
            ? {
              ...s,
              status,
              notes: remarksSafe ? ((s as any).remarks ? `${(s as any).remarks} | ${remarksSafe}` : remarksSafe) : (s as any).notes,
              remarks: remarksSafe ? ((s as any).remarks ? `${(s as any).remarks} | ${remarksSafe}` : remarksSafe) : (s as any).remarks,
              endDate: endDateSafe || (s as any).endDate,
              updatedAt: new Date().toISOString(),
              updatedBy: 'Accounts'
            }
            : s
        );

        onUpdateProject({ ...p, steps: updatedSteps });

        // If 80% was marked YES, auto-update special_approval to YES in the UI
        if (isCash80Yes) {
          const specStep = p.steps.find(s => s.stepCode === 'special_approval');
          if (specStep && specStep.status !== StepStatus.YES) {
            apiFetch(`/api/projects/${projectId}/execution/special_approval`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`
              },
              body: JSON.stringify({
                status: 'Yes',
                remarks: 'Auto-approved by 80% payment',
                endDate: endDateSafe
              })
            }).then(res => {
              if (res.ok) {
                const finalSteps = updatedSteps.map(s => 
                  s.stepCode === 'special_approval' 
                    ? { ...s, status: StepStatus.YES, notes: 'Auto-approved by 80% payment', endDate: endDateSafe }
                    : s
                );
                onUpdateProject({ ...p, steps: finalSteps });
              }
            });
          }
        }

        setRowError(prev => ({ ...prev, [projectId]: false }));

        const remarkKey = `${projectId}::${stepCode}`;
        const endDateKey = `${projectId}::${stepCode}`;
        setPaymentDraftRemarks(prev => ({ ...prev, [remarkKey]: remarksSafe }));
        setPaymentDraftEndDates(prev => ({ ...prev, [endDateKey]: endDateSafe }));
      })
      .catch(() => {
        markRowError(projectId);
      });
  };

  return (
    <div className="space-y-6">
      {view === 'dashboard' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-white/70 dark:bg-slate-950/40 backdrop-blur-xl p-6 rounded-3xl border border-slate-200/70 dark:border-slate-800/60 shadow-sm">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-amber-500/10 text-amber-700 dark:text-amber-200 rounded-2xl flex items-center justify-center border border-amber-500/15">
                  <Clock size={22} />
                </div>
                <div>
                  <p className="text-sm text-slate-500 dark:text-slate-400 font-black uppercase tracking-wider">Pending</p>
                  <p className="text-2xl font-black text-slate-900 dark:text-white">{kpis.pending}</p>
                </div>
              </div>
            </div>
            <div className="bg-white/70 dark:bg-slate-950/40 backdrop-blur-xl p-6 rounded-3xl border border-slate-200/70 dark:border-slate-800/60 shadow-sm">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-primary/10 text-primary rounded-2xl flex items-center justify-center border border-primary/15">
                  <IndianRupee size={22} />
                </div>
                <div>
                  <p className="text-sm text-slate-500 dark:text-slate-400 font-black uppercase tracking-wider">Total</p>
                  <p className="text-2xl font-black text-slate-900 dark:text-white">{kpis.total}</p>
                </div>
              </div>
            </div>
            <div className="bg-white/70 dark:bg-slate-950/40 backdrop-blur-xl p-6 rounded-3xl border border-slate-200/70 dark:border-slate-800/60 shadow-sm">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-emerald-500/10 text-emerald-700 dark:text-emerald-200 rounded-2xl flex items-center justify-center border border-emerald-500/15">
                  <CheckCircle size={22} />
                </div>
                <div>
                  <p className="text-sm text-slate-500 dark:text-slate-400 font-black uppercase tracking-wider">Completed</p>
                  <p className="text-2xl font-black text-slate-900 dark:text-white">{kpis.completed}</p>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white/70 dark:bg-slate-950/40 backdrop-blur-xl rounded-3xl border border-slate-200/70 dark:border-slate-800/60 overflow-hidden shadow-sm">
            <div className="p-6 border-b border-slate-200/60 dark:border-slate-800/60 flex items-center justify-between">
              <div>
                <div className="text-sm font-black text-slate-900 dark:text-white">Pending Payment Queue</div>
                <div className="text-xs text-slate-500 dark:text-slate-400 font-semibold">Projects requiring Accounts action</div>
              </div>
              <div className="text-[10px] font-black uppercase tracking-widest text-slate-400">{filteredQueue.length} items</div>
            </div>
            <div className="p-6 grid grid-cols-1 gap-4">
              {filteredQueue.slice(0, 6).map(p => (
                <button
                  key={p.id}
                  onClick={() => openProjectDetails(p)}
                  className="text-left bg-white/60 dark:bg-slate-900/40 rounded-2xl border border-slate-200/70 dark:border-slate-800/60 p-5 hover:border-primary/30 transition-colors"
                >
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="font-black text-slate-900 dark:text-white">{p.customerName}</div>
                      <div className="mt-1 text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400">{p.city}</div>
                    </div>
                    <div className="text-xs font-bold text-slate-500 dark:text-slate-400">{getProgress(p).pct}%</div>
                  </div>
                </button>
              ))}
              {filteredQueue.length === 0 && (
                <div className="rounded-2xl border border-dashed border-slate-300/70 dark:border-slate-700/60 bg-white/60 dark:bg-slate-900/40 p-10 text-center text-slate-500 dark:text-slate-400">
                  No pending Accounts steps right now.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {showPaymentUpdateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm"
            onClick={() => {
              setShowPaymentUpdateModal(false);
              setPaymentUpdateProjectId('');
              setPaymentUpdateStepCode('');
            }}
          />
          <div className="relative w-full max-w-md bg-white/95 backdrop-blur-2xl rounded-2xl shadow-2xl border border-slate-200/80 overflow-hidden">
            <div className="p-6 border-b border-slate-200/70 bg-gradient-to-r from-indigo-50/80 to-white/70 flex items-center justify-between">
              <div>
                <div className="text-sm font-black text-slate-900">Update Status</div>
                <div className="text-xs text-slate-500 font-semibold">{paymentUpdateNextStatus.replaceAll('_', ' ')}</div>
              </div>
              <button
                onClick={() => {
                  setShowPaymentUpdateModal(false);
                  setPaymentUpdateProjectId('');
                  setPaymentUpdateStepCode('');
                }}
                className="text-slate-500 hover:text-slate-800 font-black transition-colors"
              >
                ✕
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Date Mandatory</label>
                <input
                  type="date"
                  value={paymentUpdateEndDate}
                  onChange={(e) => setPaymentUpdateEndDate(e.target.value)}
                  className="w-full px-4 py-2 border border-slate-200/80 rounded-xl bg-white/70 focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                  Remarks {(paymentUpdateNextStatus === StepStatus.NO || paymentUpdateNextStatus === StepStatus.LATER || paymentUpdateNextStatus === StepStatus.ISSUE) ? '(required)' : '(optional)'}
                </label>
                <input
                  type="text"
                  value={paymentUpdateRemarks}
                  onChange={(e) => setPaymentUpdateRemarks(e.target.value)}
                  placeholder="Enter remarks"
                  className="w-full px-4 py-2 border border-slate-200/80 rounded-xl bg-white/70 focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
            </div>

            <div className="p-6 pt-0 flex justify-end gap-3">
              <button
                onClick={() => {
                  setShowPaymentUpdateModal(false);
                  setPaymentUpdateProjectId('');
                  setPaymentUpdateStepCode('');
                }}
                className="px-4 py-2 border border-slate-200/80 rounded-xl text-sm font-black text-slate-700 hover:bg-white transition-colors"
                disabled={rowSyncState[paymentUpdateProjectId] === 'saving'}
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  const endDateSafe = String(paymentUpdateEndDate || '').trim();
                  const remarksSafe = String(paymentUpdateRemarks || '').trim();

                  if (paymentUpdateNextStatus !== StepStatus.PENDING && !endDateSafe) {
                    toast('Date Mandatory.', 'error');
                    return;
                  }

                  if ((paymentUpdateNextStatus === StepStatus.NO || paymentUpdateNextStatus === StepStatus.LATER || paymentUpdateNextStatus === StepStatus.ISSUE) && !remarksSafe) {
                    toast('Remarks are mandatory for NO, LATER, or ISSUE.', 'error');
                    return;
                  }

                  submitPaymentStepStatus(paymentUpdateProjectId, paymentUpdateStepCode, paymentUpdateNextStatus, endDateSafe, remarksSafe);
                  setShowPaymentUpdateModal(false);
                  setPaymentUpdateProjectId('');
                  setPaymentUpdateStepCode('');
                }}
                disabled={rowSyncState[paymentUpdateProjectId] === 'saving'}
                className="px-4 py-2 bg-primary text-white rounded-xl text-sm font-black shadow-sm hover:bg-slate-900 hover:shadow-md hover:-translate-y-0.5 transition-all disabled:opacity-50"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {view === 'projects' && (
        <div className="space-y-6">
          <div className="bg-white/70 dark:bg-slate-950/40 backdrop-blur-xl p-6 rounded-3xl border border-slate-200/70 dark:border-slate-800/60 shadow-sm">
            <div className="grid grid-cols-1 lg:grid-cols-3 lg:items-center gap-4">
              <div>
                <div className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">Projects</div>
                <div className="text-sm text-slate-500 dark:text-slate-400 font-semibold"></div>
              </div>

              <div className="relative w-full lg:max-w-[520px] lg:justify-self-center">
                <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search by customer or project code..."
                  value={searchQuery}
                  onChange={(e) => setSearchQueryAndUrl(String(e.target.value || ''))}
                  className="w-full pl-12 pr-4 py-3 bg-white/70 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-700/70 rounded-2xl text-sm font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>

              <div className="inline-flex items-center gap-2 bg-white/60 dark:bg-slate-900/40 border border-slate-200/70 dark:border-slate-700/60 rounded-2xl p-2 lg:justify-self-end">
                <button
                  onClick={() => setStatusTab('PENDING')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black transition-colors ${statusTab === 'PENDING' ? 'bg-primary text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-900/60'}`}
                >
                  Pending ({projectStatusCounts.pending})
                </button>
                <button
                  onClick={() => setStatusTab('ONGOING')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black transition-colors ${statusTab === 'ONGOING' ? 'bg-primary/15 text-primary border border-primary/15' : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-900/60'}`}
                >
                  Ongoing ({projectStatusCounts.ongoing})
                </button>
                <button
                  onClick={() => setStatusTab('COMPLETED')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black transition-colors ${statusTab === 'COMPLETED' ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-200 border border-emerald-500/15' : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-900/60'}`}
                >
                  Completed ({projectStatusCounts.completed})
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-5">
            {projectRowsForTab.map(p => {
              const prog = getProgress(p);
              return (
                <div
                  key={p.id}
                  className="bg-white/70 dark:bg-slate-950/40 backdrop-blur-xl rounded-3xl border border-slate-200/70 dark:border-slate-800/60 p-6 shadow-sm"
                >
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <div className="text-xs font-semibold text-slate-900 dark:text-white">{p.customerName}</div>
                      <div className="text-slate-300 dark:text-slate-600">|</div>
                      <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">Start Date: {getStartDateText(p)}</div>
                    </div>

                    <div className="shrink-0 text-right">
                      <div className="flex items-center gap-3 justify-end">
                        <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">{prog.pct}% • {prog.label}</div>
                        <button
                          onClick={() => openProjectDetails(p)}
                          className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white/70 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-700/70 text-slate-700 dark:text-slate-200 text-xs font-black hover:bg-primary/5 hover:text-primary transition-colors"
                        >
                          <Info size={16} /> View Details
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="mt-5 rounded-3xl border border-sky-500/20 bg-sky-950/70 dark:bg-sky-950/50 p-4 overflow-hidden">
                    <div className="mb-4 flex items-center justify-between">
                      <div className="text-[10px] font-black uppercase tracking-widest text-sky-200/85">Timeline</div>
                      <div className={`text-[10px] font-black uppercase tracking-widest ${getProjectStatus(p) === 'COMPLETED' ? 'text-emerald-400' : getProjectStatus(p) === 'ISSUE' ? 'text-rose-400' : getProjectStatus(p) === 'ONGOING' ? 'text-amber-400' : 'text-slate-400'}`}>
                        {getProjectStatus(p) === 'COMPLETED' ? 'Completed' : getProjectStatus(p) === 'ISSUE' ? 'Blocked' : getProjectStatus(p) === 'ONGOING' ? 'Ongoing' : 'Pending'}
                      </div>
                    </div>

                    <div className="mt-4 overflow-x-auto" style={{ scrollbarGutter: 'stable' }}>
                      <div
                        className="relative w-max min-w-full pb-2"
                        style={{
                          scrollbarWidth: 'thin' as any,
                          scrollbarColor: 'rgba(56,189,248,0.55) rgba(148,163,184,0.15)'
                        }}
                      >
                        {(() => {
                          const steps = (p.steps || []);
                          const n = steps.length;
                          const blockingIdx = steps.findIndex(x => {
                            const st = normalizeStepStatus(x.status as any);
                            return [StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE].includes(st);
                          });
                          const effectiveCurrentCode = blockingIdx >= 0 ? steps[blockingIdx]?.stepCode : p.currentStepCode;
                          const currentIdx = Math.max(0, steps.findIndex(x => x.stepCode === effectiveCurrentCode));
                          const lastDone = Math.max(
                            -1,
                            ...steps.map((x, i) => {
                              const st = normalizeStepStatus(x.status as any);
                              return [StepStatus.YES, StepStatus.SUBMITTED, StepStatus.REDEEM].includes(st) ? i : -1;
                            })
                          );
                          const fillIdx = Math.max(lastDone, -1);
                          const base = n > 1 ? (fillIdx / (n - 1)) * 100 : 0;
                          const partial = n > 1 && currentIdx > fillIdx ? (0.5 / (n - 1)) * 100 : 0;
                          const pct = Math.max(0, Math.min(100, base + partial));

                          return (
                            <div className="absolute left-4 right-4 top-4 h-[2px]">
                              <div className="absolute inset-0 bg-sky-200/15" />
                              <div className="absolute inset-y-0 left-0 bg-sky-400/60 transition-all duration-500" style={{ width: `${pct}%` }} />
                            </div>
                          );
                        })()}<div className="relative z-10 inline-flex items-start gap-0 px-0">
                          {(p.steps || []).map((s, idx) => {
                            const blockingIdx = (p.steps || []).findIndex(x => {
                              const st = normalizeStepStatus(x.status as any);
                              return [StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE].includes(st);
                            });
                            const effectiveCurrentCode = blockingIdx >= 0 ? (p.steps || [])[blockingIdx]?.stepCode : p.currentStepCode;
                            const normStatus = normalizeStepStatus(s.status as any);
                            const isCompleted = [StepStatus.YES, StepStatus.SUBMITTED, StepStatus.REDEEM].includes(normStatus);
                            const isCurrent = !isStepLocked(p, s.stepCode) && !isCompleted;
                            const isIssue = normStatus === StepStatus.ISSUE;
                            const isLater = normStatus === StepStatus.LATER;
                            const isNo = normStatus === StepStatus.NO;

                            const displayLabel = (() => {
                              const norm = (v: any) => String(v || '')
                                .trim()
                                .toUpperCase()
                                .replace(/[^A-Z0-9]/g, '');

                              const ws = getWorkflowStepsForProject(p);
                              const matched = ws.find(w => norm(w.code) === norm(s.stepCode));
                              return matched?.name || String(s.stepCode || '').replaceAll('_', ' ');
                            })();

                            const dotClass = isIssue
                              ? 'bg-rose-500 ring-rose-500/30'
                              : isLater
                                ? `bg-amber-400 ring-amber-400/30 ${isCurrent ? 'animate-pulse' : ''}`
                                : isNo
                                  ? `bg-slate-300 ring-slate-300/30 ${isCurrent ? 'animate-pulse' : ''}`
                                  : isCurrent
                                    ? 'bg-amber-400 ring-amber-400/30 animate-pulse'
                                    : isCompleted
                                      ? 'bg-sky-400 ring-sky-400/30'
                                      : 'bg-slate-700 ring-slate-700/20';

                                // Special handling for plant_install blinking icon
                                const isPlantInstall = s.stepCode === 'plant_install';
                                const isSpecialApproved = p.steps?.find(st => st.stepCode === 'special_approval')?.status === StepStatus.YES;
                                const is80Done = p.steps?.find(st => st.stepCode === 'payment_80')?.status === StepStatus.YES;
                                
                                // Blinking yellow if it's plant install and it's unlocked by approval or 80%
                                const showBlinkingYellow = isPlantInstall && !isCompleted && (isSpecialApproved || is80Done);

                            const labelClass = isIssue
                              ? 'text-rose-200'
                              : isLater
                                ? (isCurrent ? 'text-amber-200 font-bold' : 'text-amber-200/70')
                                : isNo
                                  ? (isCurrent ? 'text-slate-100 font-bold' : 'text-slate-200/70')
                                  : isCurrent
                                    ? 'text-amber-200 font-bold'
                                    : isCompleted
                                      ? 'text-sky-200'
                                      : 'text-sky-200/40';

                            return (
                              <div key={s.stepCode} className="flex flex-col items-center text-center w-[6rem] shrink-0">
                                <div className={`w-8 h-8 rounded-full ring-4 ${showBlinkingYellow ? 'bg-amber-400 ring-amber-400/30 animate-pulse' : dotClass} flex items-center justify-center text-[10px] font-black text-slate-950 transition-all duration-300 relative z-20`}>
                                  {idx + 1}
                                </div>
                                <div
                                  title={displayLabel}
                                  className={`mt-3 text-[9px] font-black uppercase tracking-tighter ${showBlinkingYellow ? 'text-amber-200 font-bold' : labelClass} leading-tight break-words max-w-[5.5rem] px-1`}
                                >
                                  {displayLabel}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
            {projectRowsForTab.length === 0 && (
              <div className="rounded-2xl border border-dashed border-slate-300/70 dark:border-slate-700/60 bg-white/60 dark:bg-slate-900/40 p-10 text-center text-slate-500 dark:text-slate-400">
                No projects found.
              </div>
            )}
          </div>
        </div>
      )}

      {view === 'payments' && (
        <div className="bg-white/70 dark:bg-slate-950/40 backdrop-blur-xl rounded-2xl border border-slate-200/70 dark:border-slate-800/60 overflow-hidden shadow-sm">
          <div className="p-6 border-b border-slate-200/60 dark:border-slate-800/60">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div className="text-sm font-black text-slate-900 dark:text-white">Payments</div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <div className="relative w-full sm:w-72">
                  <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Search payments..."
                    value={searchQuery}
                    onChange={(e) => setSearchQueryAndUrl(String(e.target.value || ''))}
                    className="w-full pl-10 pr-4 py-2 bg-white/70 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-700/70 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                </div>

                <div className="inline-flex items-center gap-2 bg-white/60 dark:bg-slate-900/40 border border-slate-200/70 dark:border-slate-700/60 rounded-2xl p-2">
                  <button
                    onClick={() => setPaymentsTab('LOAN')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition-colors ${paymentsTab === 'LOAN' ? 'bg-primary text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-900/60'}`}
                  >
                    Loan ({paymentsCounts.loan})
                  </button>
                  <button
                    onClick={() => setPaymentsTab('CASH')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition-colors ${paymentsTab === 'CASH' ? 'bg-primary text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-900/60'}`}
                  >
                    Cash ({paymentsCounts.cash})
                  </button>
                </div>
              </div>
            </div>
          </div>
          <ScrollableTable>
            <StickyTableHeader className="bg-slate-50/95 backdrop-blur text-slate-400 font-black uppercase tracking-widest text-[10px]">
              <tr>
                <th className="px-6 py-4 min-w-[200px]">Project</th>
                <th className="px-6 py-4 min-w-[140px]">Payment Type</th>
                    {paymentsTab === 'LOAN' ? (
                      <>
                        <th className="px-6 py-4 min-w-[120px]">10%</th>
                        <th className="px-6 py-4 min-w-[120px]">60%</th>
                        <th className="px-6 py-4 min-w-[120px]">30%</th>
                        <th className="px-6 py-4 min-w-[140px]">Final</th>
                      </>
                    ) : (
                      <>
                        <th className="px-6 py-4 min-w-[120px]">10%</th>
                        <th className="px-6 py-4 min-w-[140px]">Verify 10%</th>
                        <th className="px-6 py-4 min-w-[120px]">80%</th>
                        <th className="px-6 py-4 min-w-[160px]">Manager Approval</th>
                        <th className="px-6 py-4 min-w-[160px]">10% + Final</th>
                      </>
                    )}
              </tr>
            </StickyTableHeader>
              <tbody className="divide-y divide-slate-100">
                {filteredPaymentsSorted.map(p => {
                  return (
                  <tr key={p.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="px-6 py-4 min-w-[200px]">
                      <div className="font-bold text-slate-800">{p.customerName}</div>
                      <div className="text-xs text-slate-500">{p.city}</div>
                      {rowSyncState[p.id] && rowSyncState[p.id] !== 'idle' && (
                        <div className="mt-2 text-[10px] font-black uppercase tracking-widest">
                          <span className={rowSyncState[p.id] === 'saving' ? 'text-amber-600' : 'text-emerald-700'}>
                            {rowSyncState[p.id] === 'saving' ? 'Saving…' : 'Saved'}
                          </span>
                        </div>
                      )}
                    </td>

                    <td className="px-6 py-4 min-w-[140px]">
                      <div className="w-32 px-3 py-2 border border-slate-200/70 dark:border-slate-700/70 rounded-xl text-xs bg-white/60 dark:bg-slate-900/40 text-slate-600 dark:text-slate-300">
                        {getPaymentTypeForRow(p)}
                      </div>
                    </td>

                    {(() => {
                      const row = getPaymentStepsForRow(p);

                      const getStatusCell = (stepCode: string, widthClass: string, readOnly?: boolean) => {
                        const stepDef = getWorkflowStepsForProject(p).find(s => s.code === stepCode);
                        const allowed = (stepDef?.allowedStatuses || allowedPaymentStatuses).filter(s => s !== StepStatus.PENDING && s !== StepStatus.REMARKS);
                        
                        const step = (p.steps || []).find(s => s.stepCode === stepCode);
                        const locked = isStepLocked(p, stepCode);
                        const isDone = (step?.status || StepStatus.PENDING) === StepStatus.YES;
                        const canEdit = !isDone && !readOnly && !locked && canEditStep(p, stepCode, 'Accounts');

                        const normStatus = normalizeStepStatus(step?.status as any);
                        const isPending = normStatus === StepStatus.PENDING;
                        const colorClass = isPending && canEdit
                          ? 'border-rose-300 bg-rose-50/70 text-rose-700'
                          : isPending && !canEdit
                            ? 'border-slate-300 bg-slate-100 text-slate-500'
                            : normStatus === StepStatus.YES
                              ? 'border-emerald-300 bg-emerald-50/70 text-emerald-700'
                              : 'border-orange-300 bg-orange-50/70 text-orange-700';

                        return (
                          <td className={`px-6 py-4 ${widthClass}`}>
                            {canEdit ? (
                              <select
                                value={step?.status || StepStatus.PENDING}
                                onChange={(e) => {
                                  openPaymentUpdateModal(p.id, stepCode, e.target.value as StepStatus);
                                  (e.target as HTMLSelectElement).blur();
                                }}
                                className={`w-full max-w-[140px] px-3 py-2 border dark:border-slate-700/70 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-primary/30 ${rowError[p.id] ? 'border-rose-300' : colorClass}`}
                              >
                                <option value={StepStatus.PENDING}>PENDING</option>
                                {allowed.map(s => (
                                  <option key={s} value={s}>{s.replaceAll('_', ' ')}</option>
                                ))}
                              </select>
                            ) : (
                              <div className={`w-full max-w-[140px] px-3 py-2 border dark:border-slate-700/70 rounded-xl text-xs ${colorClass}`}>
                                {(step?.status || StepStatus.PENDING).replaceAll('_', ' ')}
                              </div>
                            )}
                          </td>
                        );
                      };

                      if (paymentsTab === 'LOAN') {
                        return (
                          <>
                            {getStatusCell((row as any).step10, 'min-w-[120px]')}
                            {getStatusCell((row as any).stepMid, 'min-w-[120px]')}
                            {getStatusCell((row as any).stepLast, 'min-w-[120px]')}
                            {getStatusCell((row as any).stepFinal, 'min-w-[140px]')}
                          </>
                        );
                      }

                      // Cash view: show 6 columns for the new flow.
                      // - "10%" is advance_10
                      // - "Verify 10%" is cash_verify_10
                      // - "80%" is editable payment_80
                      // - "Receive" is a special UI field (maybe we can use a custom step or just UI logic)
                      // - "10% + Final" is editable final_payment
                      return (
                        <>
                          {getStatusCell((row as any).step10, 'min-w-[120px]')}
                          {getStatusCell((row as any).stepVerify10, 'min-w-[140px]')}
                          {getStatusCell((row as any).step80, 'min-w-[120px]')}
                          {(() => {
                             const spec = p.steps?.find(s => s.stepCode === 'special_approval');
                             const p80 = p.steps?.find(s => s.stepCode === 'payment_80');
                             
                             const status = normalizeStepStatus(spec?.status);
                             const p80Status = normalizeStepStatus(p80?.status);
                             
                             const isApproved = status === StepStatus.YES;
                             const isRejected = status === StepStatus.NO;
                             
                             // Logic: Show decision if it was previously made, even if 80% is now YES
                             const hasDecision = isApproved || isRejected;
                             const showDecision = hasDecision;
                             
                             return (
                               <td className="px-6 py-4 min-w-[160px]">
                                 <div className={`w-full max-w-[140px] px-3 py-2 border rounded-xl text-xs font-bold text-center ${
                                   isApproved ? 'bg-emerald-50 border-emerald-200 text-emerald-600' : 
                                   isRejected ? 'bg-rose-50 border-rose-200 text-rose-600' : 
                                   'bg-slate-50 border-slate-200 text-slate-400'
                                 }`}>
                                   {isApproved ? 'APPROVED' : isRejected ? 'REJECTED' : 'PENDING'}
                                 </div>
                               </td>
                             );
                          })()}
                          {(() => {
                            const stepCode = (row as any).stepFinal;
                            const step = (p.steps || []).find(s => s.stepCode === stepCode);
                            const locked = isStepLocked(p, stepCode);
                            const isDone = (step?.status || StepStatus.PENDING) === StepStatus.YES;
                            const canEdit = !isDone && !locked && canEditStep(p, stepCode, 'Accounts');
                            
                            const p80 = p.steps?.find(s => s.stepCode === 'payment_80');
                            const isReceived = p80?.remarks?.toUpperCase() === 'RECEIVED';

                            const normStatus = normalizeStepStatus(step?.status as any);
                            const isPending = normStatus === StepStatus.PENDING;
                            const colorClass = isPending && canEdit
                              ? 'border-rose-300 bg-rose-50/70 text-rose-700'
                              : isPending && !canEdit
                                ? 'border-slate-300 bg-slate-100 text-slate-500'
                                : normStatus === StepStatus.YES
                                  ? 'border-emerald-300 bg-emerald-50/70 text-emerald-700'
                                  : 'border-orange-300 bg-orange-50/70 text-orange-700';

                            return (
                              <td className="px-6 py-4 min-w-[160px]">
                                <div className="flex items-center gap-2">
                                  {canEdit ? (
                                    <select
                                      value={step?.status || StepStatus.PENDING}
                                      onChange={(e) => {
                                        openPaymentUpdateModal(p.id, stepCode, e.target.value as StepStatus);
                                        (e.target as HTMLSelectElement).blur();
                                      }}
                                      className={`w-full max-w-[140px] px-3 py-2 border dark:border-slate-700/70 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-primary/30 ${rowError[p.id] ? 'border-rose-300' : colorClass}`}
                                    >
                                      <option value={StepStatus.PENDING}>PENDING</option>
                                      {allowedPaymentStatuses.filter(s => s !== StepStatus.PENDING && s !== StepStatus.REMARKS).map(s => (
                                        <option key={s} value={s}>{s}</option>
                                      ))}
                                    </select>
                                  ) : (
                                    <div className={`w-full max-w-[140px] px-3 py-2 border dark:border-slate-700/70 rounded-xl text-xs ${colorClass}`}>
                                      {(step?.status || StepStatus.PENDING).replaceAll('_', ' ')}
                                    </div>
                                  )}
                                  {isReceived && !isDone && (
                                    <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shadow-[0_0_8px_rgba(16,185,129,0.6)]" title="Payment Received - Ready for Final" />
                                  )}
                                </div>
                              </td>
                            );
                          })()}
                        </>
                      );
                    })()}

                  </tr>
                );
                })}
                {filteredPayments.length === 0 && (
                  <tr>
                    <td className="px-6 py-10 text-center text-slate-400" colSpan={paymentsTab === 'LOAN' ? 6 : 6}>No projects found.</td>
                  </tr>
                )}
              </tbody>
          </ScrollableTable>
        </div>
      )}

      {showProjectDetails && projectDetailsData && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm" onClick={() => setShowProjectDetails(false)} />
          <div className="relative w-full max-w-4xl bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-white">
              <div>
                <h3 className="font-bold text-slate-800 text-lg">Project Details</h3>
                <div className="text-xs text-slate-500 font-bold uppercase">{projectDetailsData.customerName} • {projectDetailsData.id}</div>
              </div>
              <button onClick={() => setShowProjectDetails(false)} className="text-slate-400 hover:text-slate-700 font-bold">Close</button>
            </div>
            <div className="flex-1 overflow-auto p-0">
              <div className="p-6 border-b border-slate-100 bg-white">
                <div className="text-xs font-black text-slate-500 uppercase tracking-widest">Customer Info</div>

                <div className="mt-4 rounded-2xl border border-slate-200/70 bg-slate-50/50 px-4 py-3">
                  {(() => {
                    const p: any = projectDetailsData as any;
                    const email = String(p?.email ?? p?.customerEmail ?? p?.customer_email ?? p?.customer_email_id ?? p?.emailId ?? p?.email_id ?? '').trim() || '—';
                    const mobile = String(p?.mobile ?? p?.phone ?? p?.customerMobile ?? p?.customer_phone ?? p?.customer_phone_number ?? '').trim() || '—';
                    const address = String(p?.address ?? p?.customerAddress ?? p?.customer_address ?? p?.siteAddress ?? '').trim() || '—';
                    const city = String(p?.city ?? '').trim() || '—';
                    const paymentType = String(p?.workflowType ?? p?.workflow ?? '').trim() || '—';
                    const plantType = String(p?.surveyData?.plant_type ?? p?.surveyData?.plantType ?? p?.quotation?.systemType ?? p?.plantType ?? p?.plant_type ?? '').trim() || '—';

                    const rows: Array<{ label: string; value: any }> = [
                      { label: 'Name', value: String(p?.customerName ?? p?.name ?? '').trim() || '—' },
                      { label: 'Calling Team Member', value: String(p?.callingTeamMemberName ?? '').trim() || '—' },
                      { label: 'Salesman', value: String(p?.salesmanName ?? '').trim() || '—' },
                      { label: 'Email', value: email },
                      { label: 'Mobile', value: mobile },
                      { label: 'City', value: city },
                      { label: 'Address', value: address },
                      { label: 'Plant Type', value: plantType },
                      { label: 'Payment Type', value: paymentType }
                    ];

                    return (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-2">
                        {rows.map(r => (
                          <div key={r.label} className="flex items-start justify-between gap-6 py-1">
                            <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{r.label}</div>
                            <div className="text-xs font-black text-slate-900 text-right break-words max-w-[70%]">{r.value}</div>
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                </div>
              </div>
              <ScrollableTable>
                <StickyTableHeader className="bg-slate-50 text-slate-500 font-bold uppercase tracking-widest text-[10px] border-b border-slate-200">
                  <tr>
                    <th className="px-6 py-3">Step</th>
                    <th className="px-6 py-3">Status</th>
                    <th className="px-6 py-3">Start Date</th>
                    <th className="px-6 py-3">End Date</th>
                    <th className="px-6 py-3">Remarks</th>
                  </tr>
                </StickyTableHeader>
                <tbody className="divide-y divide-slate-100">
                  {getWorkflowStepsForProject(projectDetailsData).map((step) => {
                    const stepCodeNorm = String(step.code || '').trim().toLowerCase();
                    const ps = projectDetailsData.steps.find(s => String(s.stepCode || '').trim().toLowerCase() === stepCodeNorm);
                    const status = ps?.status || 'PENDING';
                    const technicianName = step.code === 'plant_install' ? String((ps as any)?.technicianName || (ps as any)?.technician_name || '').trim() : '';

                    return (
                      <tr key={step.code} className="hover:bg-slate-50/50">
                        <td className="px-6 py-4">
                          <div className="flex items-center justify-between gap-3">
                            <div className="font-bold text-slate-900">{step.name}</div>
                            {stepCodeNorm === 'site_survey' && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  setShowSurveyDetails(true);
                                }}
                                className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-primary hover:border-primary/30 hover:bg-primary/5 transition-colors"
                                title="View Site Survey Details"
                              >
                                <Info size={16} />
                              </button>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400 font-bold uppercase">{step.code}</div>
                        </td>
                        <td className="px-6 py-4">
                          <span className={`px-2 py-1 rounded text-[10px] font-bold uppercase tracking-wider ${status === 'YES' ? 'bg-emerald-100 text-emerald-700' :
                            status === 'ISSUE' ? 'bg-red-100 text-red-700' :
                              status === 'ONGOING' ? 'bg-amber-100 text-amber-700' :
                                'bg-slate-100 text-slate-500'
                            }`}>{status}</span>
                        </td>
                        <td className="px-6 py-4 text-slate-600">
                          {ps?.startDate ? new Date(ps.startDate as any).toLocaleDateString() : '—'}
                        </td>
                        <td className="px-6 py-4 text-slate-600">
                          {ps?.endDate ? new Date(ps.endDate as any).toLocaleDateString() : '—'}
                        </td>
                        <td className="px-6 py-4">
                          {(ps?.remarks || technicianName) ? (
                            <div className="text-xs text-slate-700 italic bg-yellow-50 p-2 rounded border border-yellow-100 inline-block max-w-xs">
                              {ps?.remarks ? <div>{ps.remarks}</div> : null}
                              {technicianName ? <div className="mt-1 not-italic font-black text-slate-900">Technician: {technicianName}</div> : null}
                            </div>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </ScrollableTable>
            </div>
          </div>
        </div>
      )}

      {showSurveyDetails && projectDetailsData && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => setShowSurveyDetails(false)} />
          <div className="relative w-full max-w-3xl bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-white">
              <div>
                <h3 className="font-bold text-slate-800 text-lg">Site Survey Details</h3>
                <div className="text-xs text-slate-500 font-bold uppercase">{projectDetailsData.customerName} • {projectDetailsData.id}</div>
              </div>
              <button onClick={() => setShowSurveyDetails(false)} className="text-slate-400 hover:text-slate-700 font-bold">Close</button>
            </div>
            <div className="flex-1 overflow-auto p-6">
              {(() => {
                const sd: any = (projectDetailsData as any)?.surveyData || {};

                const renderLink = (value: any) => {
                  const v = String(value || '').trim();
                  if (!v) return <span className="text-slate-300">—</span>;
                  const isUrl = v.startsWith('http://') || v.startsWith('https://') || v.startsWith('/');
                  if (!isUrl) return <span className="text-slate-900 font-black text-xs break-words">{v}</span>;
                  return (
                    <a
                      href={v}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-black text-primary hover:underline break-all"
                    >
                      Open
                    </a>
                  );
                };

                const fields: Array<{ label: string; value: any }> = [
                  { label: 'Name', value: sd.name ?? sd.customerName ?? projectDetailsData.customerName },
                  { label: 'Mobile', value: sd.contact_no ?? sd.contactNo ?? (projectDetailsData as any)?.mobile },
                  { label: 'Email', value: sd.email_id ?? sd.emailId ?? (projectDetailsData as any)?.email },
                  { label: 'Address', value: sd.address ?? (projectDetailsData as any)?.address },
                  { label: 'Google Location', value: sd.google_location ?? sd.googleLocation },
                  { label: 'Latitude', value: sd.latitude ?? sd.lat },
                  { label: 'Longitude', value: sd.longitude ?? sd.lng },
                  { label: 'Payment Type', value: sd.payment_type ?? sd.paymentType },
                  { label: 'Advance Amount', value: sd.advance_amount_received ?? sd.advanceAmountReceived },
                  { label: 'Advance Mode', value: sd.advance_payment_mode ?? sd.advancePaymentMode },
                  { label: 'Plant Type', value: sd.plant_type ?? sd.plantType },
                  { label: 'System Capacity', value: sd.system_capacity ?? sd.systemCapacity },
                  { label: 'Building Floors', value: sd.building_floors ?? sd.buildingFloors },
                  { label: 'Site Dimension (L)', value: sd.site_dimension_length ?? sd.siteDimensionLength },
                  { label: 'Site Dimension (W)', value: sd.site_dimension_width ?? sd.siteDimensionWidth },
                  { label: 'Dimension Unit', value: sd.site_dimension_unit ?? sd.siteDimensionUnit },
                  // { label: 'Roof Type', value: sd.roof_type ?? sd.roofType ?? '-' },
                  // { label: 'Roof Direction', value: sd.roof_direction ?? sd.roofDirection ?? '-' },
                  { label: 'Custom Structure Remarks', value: sd.custom_structure_remarks ?? sd.customStructureRemarks },
                  { label: 'Draft Remarks', value: sd.draft_remarks ?? sd.draftRemarks }
                ];

                return (
                  <div className="space-y-6">
                    <div className="rounded-2xl border border-slate-200/70 bg-slate-50/50 p-4">
                      <div className="text-xs font-black text-slate-500 uppercase tracking-widest">Survey</div>
                      <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-2">
                        {fields.map(f => (
                          <div key={f.label} className="flex items-start justify-between gap-6 py-1">
                            <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{f.label}</div>
                            <div className="text-right max-w-[70%]">
                              {renderLink(f.value)}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
