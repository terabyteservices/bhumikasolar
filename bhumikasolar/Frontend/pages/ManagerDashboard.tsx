
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Project, UserRole, ApprovalRequest, StepStatus } from '../types';
import { useSearchParams } from 'react-router-dom';
import { apiFetch } from '../services/apiClient';
import { isStepLocked, getWorkflowSteps, getWorkflowStepsForProject, normalizeStepStatus } from '../services/workflowEngine';
import {
  Clock,
  ShieldAlert,
  CheckCircle,
  ArrowUpRight,
  AlertTriangle,
  Zap,
  Percent,
  CreditCard,
  Search,
  Filter,
  ChevronRight,
  ShieldCheck,
  Info
} from 'lucide-react';
import { ScrollableTable, StickyTableHeader } from '../components/ScrollableTable';

interface ManagerDashboardProps {
  projects: Project[];
  onSelectProject: (id: string) => void;
  onUpdateProject: (p: Project) => void;
  view: 'dashboard' | 'approvals' | 'projects' | 'delay_alerts';
}

export const ManagerDashboard: React.FC<ManagerDashboardProps> = ({ projects, onSelectProject, onUpdateProject, view }) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const globalQ = String(searchParams.get('q') || '');
  const [searchQuery, setSearchQuery] = useState(globalQ);
  const [statusTab, setStatusTab] = useState<'PENDING' | 'ONGOING' | 'COMPLETED'>('PENDING');
  const [approvalsTab, setApprovalsTab] = useState<'PENDING' | 'APPROVED' | 'REJECTED'>('PENDING');
  const [approvalDates, setApprovalDates] = useState<Record<string, string>>({});
  const [approvalRemarks, setApprovalRemarks] = useState<Record<string, string>>({});

  const [showProjectDetails, setShowProjectDetails] = useState(false);
  const [projectDetailsData, setProjectDetailsData] = useState<Project | null>(null);

  const [showSurveyDetails, setShowSurveyDetails] = useState(false);

  const openProjectDetails = (p: Project) => {
    setProjectDetailsData(p);
    setShowProjectDetails(true);
  };

  useEffect(() => {
    setSearchQuery(globalQ);
  }, [globalQ]);

  const toast = (message: string, type: 'success' | 'error' | 'info' = 'info') => {
    window.dispatchEvent(new CustomEvent('app-toast', { detail: { message, type } }));
  };

  const toggleBypass80 = (projectId: string, enabled: boolean) => {
    const project = projects.find(p => p.id === projectId);
    if (!project) return;
    onUpdateProject({
      ...project,
      payments: {
        ...(project.payments as any),
        bypassApproved: enabled
      }
    });
  };

  // Delay Alerts Logic: Projects stuck in current step for > 48 hours
  const delayedProjects = useMemo(() => {
    const fortyEightHoursAgo = new Date(Date.now() - 48 * 60 * 60 * 1000);
    return projects.filter(p => {
      const currentStep = p.steps.find(s => s.stepCode === p.currentStepCode);
      return currentStep && new Date(currentStep.updatedAt) < fortyEightHoursAgo;
    });
  }, [projects]);

  // Approval Queue Logic
  const allRequests = useMemo(() => {
    const explicit = projects.flatMap(p => {
      const reqs = Array.isArray((p as any).pendingRequests) ? (p as any).pendingRequests : [];
      return reqs.map((r: any) => ({ ...r, projectName: p.customerName, projectId: p.id }));
    });

    const derived = projects.flatMap(p => {
      const wf = String((p as any)?.surveyData?.payment_type || p.workflowType || '').trim().toUpperCase();
      if (wf !== 'CASH') return [];

      const steps = Array.isArray((p as any).steps) ? (p as any).steps : [];
      const pay80 = steps.find((s: any) => s?.stepCode === 'payment_80');
      const special = steps.find((s: any) => s?.stepCode === 'special_approval');

      const pay80Status = String(pay80?.status || 'PENDING').toUpperCase();
      const specialStatus = String(special?.status || 'PENDING').toUpperCase();

      const needsApproval = ['NO', 'LATER', 'ISSUE', 'REMARKS'].includes(pay80Status) && specialStatus !== 'YES';
      if (!needsApproval) return [];

      const alreadyExplicit = explicit.some((r: any) => r?.projectId === p.id && r?.type === 'PAYMENT_BYPASS' && r?.status === 'PENDING');
      if (alreadyExplicit) return [];

      const details = `Cash 80% set to ${pay80Status}. Manager approval required.`;
      return [{
        id: `derived_payment_bypass_${p.id}`,
        type: 'PAYMENT_BYPASS',
        requestedBy: 'System',
        requestedAt: new Date().toISOString(),
        details,
        status: 'PENDING',
        projectName: p.customerName,
        projectId: p.id
      }];
    });

    return [...derived, ...explicit];
  }, [projects]);

  const approvalsCounts = useMemo(() => {
    const counts = { pending: 0, approved: 0, rejected: 0 };
    (allRequests || []).forEach((r: any) => {
      const st = String(r?.status || '').toUpperCase();
      if (st === 'APPROVED') counts.approved += 1;
      else if (st === 'REJECTED') counts.rejected += 1;
      else counts.pending += 1;
    });
    return counts;
  }, [allRequests]);

  const approvalsForTab = useMemo(() => {
    const tab = approvalsTab;
    return (allRequests || [])
      .filter((r: any) => String(r?.status || 'PENDING').toUpperCase() === tab)
      .sort((a: any, b: any) => {
        const ta = new Date(String((a as any)?.decidedAt || (a as any)?.requestedAt || '')).getTime();
        const tb = new Date(String((b as any)?.decidedAt || (b as any)?.requestedAt || '')).getTime();
        return tb - ta;
      });
  }, [allRequests, approvalsTab]);

  const approvalsSummary = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    projects.forEach(p => {
      const reqs = Array.isArray((p as any).pendingRequests) ? (p as any).pendingRequests : [];
      reqs.forEach((r: any) => {
        if (r.status === 'PENDING') pending += 1;
        else if (r.status === 'APPROVED') approved += 1;
        else if (r.status === 'REJECTED') rejected += 1;
      });
    });
    return { pending, approved, rejected, total: pending + approved + rejected };
  }, [projects]);

  const handleApproval = async (projectId: string, requestId: string, approved: boolean) => {
    const project = projects.find(p => p.id === projectId);
    if (!project) return;

    const selectedDate = approvalDates[requestId];
    if (approved && !selectedDate) {
      toast('Please select an approval date', 'error');
      return;
    }

    const reqs = Array.isArray((project as any).pendingRequests) ? (project as any).pendingRequests : [];
    const request = reqs.find((r: any) => r.id === requestId) || (() => {
      const id = String(requestId || '');
      if (!id.startsWith('derived_payment_bypass_')) return null;
      return {
        id,
        type: 'PAYMENT_BYPASS',
        requestedBy: 'System',
        requestedAt: new Date().toISOString(),
        details: 'Derived request',
        status: 'PENDING'
      } as any;
    })();
    if (!request) return;

    const updatedRequests = (() => {
      const exists = reqs.some((r: any) => r?.id === request.id);
      const decidedAt = new Date().toISOString();
      const decidedBy = 'Manager';
      const next = exists
        ? reqs.map((r: any) => (r.id === request.id ? { ...r, status: approved ? 'APPROVED' : 'REJECTED' as const, decidedAt, decidedBy, endDate: selectedDate } : r))
        : [{ ...request, status: approved ? 'APPROVED' : 'REJECTED' as const, decidedAt, decidedBy, endDate: selectedDate }, ...reqs];
      return next;
    })();

    let updatedProject = { ...project, pendingRequests: updatedRequests };

    if (approved) {
      if (request.type === 'PAYMENT_BYPASS') {
        updatedProject.payments = { ...updatedProject.payments, bypassApproved: true };
      } else if (request.type === 'WORKFLOW_OVERRIDE') {
        // Logic to jump current blocking step
        const currentStepIdx = updatedProject.steps.findIndex(s => s.stepCode === updatedProject.currentStepCode);
        if (currentStepIdx < updatedProject.steps.length - 1) {
          updatedProject.steps[currentStepIdx].status = StepStatus.YES;
          updatedProject.currentStepCode = updatedProject.steps[currentStepIdx + 1].stepCode;
        }
      } else if (request.type === 'DISCOUNT_5_10') {
        // Request approval recorded; quotation lock is not affected here.
      }
    }

    // Keep UI consistent immediately (Project list + View Details modal)
    // If this approval is about PAYMENT_BYPASS, reflect the manager decision on the special_approval step.
    if (request.type === 'PAYMENT_BYPASS') {
      const decidedStatus = approved ? StepStatus.YES : StepStatus.NO;
      const decidedAtIso = new Date().toISOString();
      updatedProject = {
        ...updatedProject,
        steps: (updatedProject.steps || []).map(s =>
          s.stepCode === 'special_approval'
            ? {
                ...s,
                status: decidedStatus,
                updatedAt: decidedAtIso,
                updatedBy: 'Manager',
                endDate: selectedDate || (s as any).endDate
              }
            : s
        )
      };

      if (showProjectDetails && projectDetailsData?.id === projectId) {
        setProjectDetailsData(updatedProject);
      }
    }

    onUpdateProject(updatedProject);
    toast(approved ? 'Request approved.' : 'Request rejected.', approved ? 'success' : 'info');

    const token = localStorage.getItem('auth_token') || '';
    if (!token) return;

    // Persist request status so approvals page stays correct after refresh.
    apiFetch(`/api/projects/${projectId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ ...updatedProject, pendingRequests: updatedRequests })
    }).catch(() => {
      return;
    });

    // If Manager approves payment bypass, mark special_approval step as YES.
    if (request.type === 'PAYMENT_BYPASS') {
      try {
        const remark = approvalRemarks[requestId];
        const endDate = approvalDates[requestId];

        await apiFetch(`/api/projects/${projectId}/execution/special_approval`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({
            status: approved ? StepStatus.YES : StepStatus.NO,
            remarks: remark,
            endDate: endDate
          })
        });

        if (approved) {
          // Also set plant_install start date to this approval end date
          await apiFetch(`/api/projects/${projectId}/execution/plant_install`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`
            },
            body: JSON.stringify({ 
              startDate: endDate 
            })
          });
        }
      } catch (error) {
        console.error(error);
      }
    }
  };

  const filteredProjects = useMemo(() => {
    const q = String(searchQuery || '').trim().toLowerCase();
    if (!q) return projects;
    return (projects || []).filter(p => {
      const name = String((p as any)?.customerName || '').toLowerCase();
      const id = String((p as any)?.id || '').toLowerCase();
      return name.includes(q) || id.includes(q);
    });
  }, [projects, searchQuery]);

  const delayedOnly = filteredProjects.filter(p => delayedProjects.some(dp => dp.id === p.id));

  const getSystemType = (p: Project) => {
    const t = (p.quotation as any)?.systemType;
    return t ? String(t) : 'UNKNOWN';
  };

  const projectKpis = useMemo(() => {
    const classify = (p: Project) => {
      if (p.executionStatus) return p.executionStatus;
      const total = p.steps.length || 0;
      const doneCount = p.steps.filter(s => {
        const st = normalizeStepStatus(s.status as any);
        return [StepStatus.YES, StepStatus.SUBMITTED, StepStatus.REDEEM].includes(st);
      }).length;
      if (total > 0 && doneCount === total) return 'COMPLETED' as const;
      if (doneCount === 0) return 'PENDING' as const;
      return 'ONGOING' as const;
    };

    let pending = 0;
    let ongoing = 0;
    let completed = 0;
    projects.forEach(p => {
      const st = classify(p);
      if (st === 'COMPLETED') completed += 1;
      else if (st === 'ONGOING') ongoing += 1;
      else pending += 1;
    });
    return { pending, ongoing, completed, total: pending + ongoing + completed };
  }, [projects]);

  const projectStatusDistribution = useMemo(() => {
    const total = Math.max(1, projectKpis.total);
    return {
      completedPct: Math.round((projectKpis.completed / total) * 100),
      inProgressPct: Math.round((projectKpis.ongoing / total) * 100),
      issuesPct: Math.round((projectKpis.pending / total) * 100)
    };
  }, [projectKpis]);

  const getProgress = (p: Project) => {
    const total = p.steps.length || 0;
    const yesCount = p.steps.filter(s => {
      const st = normalizeStepStatus(s.status as any);
      return [StepStatus.YES, StepStatus.SUBMITTED, StepStatus.REDEEM].includes(st);
    }).length;
    const pct = total > 0 ? Math.round((yesCount / total) * 100) : 0;
    const label = total > 0 ? `${yesCount}/${total} steps` : 'No steps';
    return { pct, label, yesCount, total };
  };

  const getProjectStatus = (p: Project) => {
    if (p.executionStatus) return p.executionStatus;
    const total = p.steps.length || 0;
    const yesCount = p.steps.filter(s => {
      const st = normalizeStepStatus(s.status as any);
      return [StepStatus.YES, StepStatus.SUBMITTED, StepStatus.REDEEM].includes(st);
    }).length;
    if (total > 0 && yesCount === total) return 'COMPLETED' as const;
    if (yesCount === 0) return 'PENDING' as const;
    return 'ONGOING' as const;
  };

  const prevCompletedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const completedIds = new Set(
      projects
        .filter(p => {
          const total = p.steps.length || 0;
          const yesCount = p.steps.filter(s => {
            const st = normalizeStepStatus(s.status as any);
            return [StepStatus.YES, StepStatus.SUBMITTED, StepStatus.REDEEM].includes(st);
          }).length;
          return total > 0 && yesCount === total;
        })
        .map(p => p.id)
    );
    const prev = prevCompletedRef.current;
    let hasNewCompleted = false;
    completedIds.forEach(id => {
      if (!prev.has(id)) hasNewCompleted = true;
    });
    if (hasNewCompleted && statusTab !== 'COMPLETED') {
      setStatusTab('COMPLETED');
    }
    prevCompletedRef.current = completedIds;
  }, [projects, statusTab]);

  const getStartDateText = (p: Project) => {
    const reg = (p.steps || []).find(s => s.stepCode === 'REG');
    const dt = reg?.updatedAt || p.steps?.[0]?.updatedAt;
    if (!dt) return '—';
    const d = new Date(dt);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString();
  };

  const filteredTrackerProjects = useMemo(() => {
    return filteredProjects.filter(p => getProjectStatus(p) === statusTab);
  }, [filteredProjects, statusTab]);

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      {view === 'dashboard' && (
        <div className="space-y-6">
          {/* Dashboard cards removed */}
        </div>
      )}

      {view === 'approvals' && (
        <div className="bg-white/70 dark:bg-slate-950/40 backdrop-blur-xl rounded-3xl border border-slate-200/70 dark:border-slate-800/60 shadow-sm overflow-hidden">
          <div className="p-8">
            <div className="space-y-6">
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                <div>
                  <div className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">Approvals</div>
                  <div className="text-sm text-slate-500 dark:text-slate-400 font-semibold">Approve or review previous decisions</div>
                </div>
                <div className="inline-flex items-center gap-2 bg-white/60 dark:bg-slate-900/40 border border-slate-200/70 dark:border-slate-700/60 rounded-2xl p-2 overflow-x-auto max-w-full">
                  <button
                    onClick={() => setApprovalsTab('PENDING')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition-colors ${approvalsTab === 'PENDING' ? 'bg-primary text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-900/60'}`}
                  >
                    Pending ({approvalsCounts.pending})
                  </button>
                  <button
                    onClick={() => setApprovalsTab('APPROVED')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition-colors ${approvalsTab === 'APPROVED' ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-200 border border-emerald-500/15' : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-900/60'}`}
                  >
                    Approved ({approvalsCounts.approved})
                  </button>
                  <button
                    onClick={() => setApprovalsTab('REJECTED')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition-colors ${approvalsTab === 'REJECTED' ? 'bg-rose-500/10 text-rose-700 dark:text-rose-200 border border-rose-500/15' : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-900/60'}`}
                  >
                    Rejected ({approvalsCounts.rejected})
                  </button>
                </div>
              </div>

              {approvalsForTab.length > 0 ? (
                <div className="grid grid-cols-1 gap-4">
                  {approvalsForTab.map((req: any) => {
                    const iconTone = req.type === 'PAYMENT_BYPASS' ? 'bg-amber-100 text-amber-600' : req.type === 'WORKFLOW_OVERRIDE' ? 'bg-red-100 text-red-600' : 'bg-blue-100 text-blue-600';
                    const statusPill = String(req.status || 'PENDING').toUpperCase() === 'APPROVED'
                      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-200 border-emerald-500/15'
                      : String(req.status || 'PENDING').toUpperCase() === 'REJECTED'
                        ? 'bg-rose-500/10 text-rose-700 dark:text-rose-200 border-rose-500/15'
                        : 'bg-amber-500/10 text-amber-700 dark:text-amber-200 border-amber-500/15';

                    return (
                      <div key={req.id} className="p-6 bg-white/60 dark:bg-slate-900/40 border border-slate-200/70 dark:border-slate-800/60 rounded-2xl hover:border-primary/30 transition-all flex flex-col md:flex-row md:items-center justify-between gap-6">
                        <div className="flex items-start gap-5">
                          <div className={`w-14 h-14 rounded-2xl flex items-center justify-center shrink-0 shadow-sm ${iconTone}`}>
                            {req.type === 'PAYMENT_BYPASS' ? <CreditCard size={28} /> : req.type === 'WORKFLOW_OVERRIDE' ? <Zap size={28} /> : <Percent size={28} />}
                          </div>
                          <div className="flex-1">
                            <div className="flex items-center gap-3 mb-1 flex-wrap">
                              <h4 className="font-black text-slate-800 dark:text-white text-lg">{req.projectName}</h4>
                              <span className="text-[10px] text-indigo-400 font-black uppercase tracking-widest">{req.projectId}</span>
                              <span className={`inline-flex items-center px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest border ${statusPill}`}>{String(req.status || 'PENDING')}</span>
                            </div>
                            <p className="text-sm font-bold text-slate-600 dark:text-slate-300 mb-2">
                              {req.type === 'PAYMENT_BYPASS' ? 'Payment Bypass Request' : req.type === 'WORKFLOW_OVERRIDE' ? 'Workflow Override' : 'Discount Approval (5-10%)'}
                            </p>
                            <div className="p-3 bg-white/70 dark:bg-slate-950/30 border border-slate-200/60 dark:border-slate-800/60 rounded-xl text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                              <span className="font-black text-slate-700 dark:text-slate-200 uppercase mr-2">Reason:</span> {req.details}
                            </div>
                            {String(req.status || 'PENDING').toUpperCase() !== 'PENDING' && req.endDate && (
                              <div className="mt-2 p-3 bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-100 dark:border-emerald-900/30 rounded-xl text-xs text-emerald-700 dark:text-emerald-300">
                                <span className="font-black uppercase mr-2 text-[10px]">Approved Installation Date:</span> 
                                {new Date(req.endDate).toLocaleDateString(undefined, { dateStyle: 'long' })}
                              </div>
                            )}
                            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] text-slate-400 font-bold uppercase">
                              <span>Requested by {req.requestedBy} • {req.requestedAt ? new Date(req.requestedAt).toLocaleDateString() : '—'}</span>
                              {req.status !== 'PENDING' && (
                                <span>Decided by {req.decidedBy || 'Manager'} • {req.decidedAt ? new Date(req.decidedAt).toLocaleString() : '—'}</span>
                              )}
                            </div>
                          </div>
                        </div>

                        {String(req.status || 'PENDING').toUpperCase() === 'PENDING' ? (
                          <div className="flex flex-col items-end gap-3">
                            <div className="flex flex-col gap-1 w-full max-w-[200px]">
                              <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Decision Date</label>
                              <input 
                                type="date"
                                required
                                value={approvalDates[req.id] || ''}
                                onChange={(e) => setApprovalDates(prev => ({ ...prev, [req.id]: e.target.value }))}
                                className={`px-3 py-2 bg-white dark:bg-slate-900 border rounded-xl text-xs font-bold outline-none focus:ring-2 focus:ring-primary/30 ${!approvalDates[req.id] ? 'border-rose-500/50' : 'border-slate-200 dark:border-slate-800'}`}
                              />
                            </div>
                            <div className="flex flex-col gap-1 w-full max-w-[200px]">
                              <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Decision Remark</label>
                              <textarea 
                                required
                                placeholder="Enter reason for approval/rejection"
                                value={approvalRemarks[req.id] || ''}
                                onChange={(e) => setApprovalRemarks(prev => ({ ...prev, [req.id]: e.target.value }))}
                                className={`px-3 py-2 bg-white dark:bg-slate-900 border rounded-xl text-xs font-bold outline-none focus:ring-2 focus:ring-primary/30 min-h-[60px] ${!approvalRemarks[req.id] ? 'border-rose-500/50' : 'border-slate-200 dark:border-slate-800'}`}
                              />
                            </div>
                            <div className="flex items-center gap-3">
                              <button
                                onClick={() => {
                                  if (!approvalDates[req.id] || !approvalRemarks[req.id]) {
                                    toast('Date and Remark are mandatory', 'error');
                                    return;
                                  }
                                  handleApproval(req.projectId!, req.id, false);
                                }}
                                className="px-5 py-2.5 text-sm font-black text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition-all"
                              >
                                Reject
                              </button>
                              <button
                                onClick={() => {
                                  if (!approvalDates[req.id] || !approvalRemarks[req.id]) {
                                    toast('Date and Remark are mandatory', 'error');
                                    return;
                                  }
                                  handleApproval(req.projectId!, req.id, true);
                                }}
                                className="px-5 py-2.5 bg-primary text-white text-sm font-black rounded-xl shadow-sm hover:bg-slate-900 transition-all"
                              >
                                Approve
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="hidden md:block" />
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="py-24 text-center">
                  <div className="w-20 h-20 bg-slate-900/5 dark:bg-slate-900/40 rounded-full flex items-center justify-center mx-auto mb-6 border border-slate-200/70 dark:border-slate-800/60">
                    <CheckCircle size={40} className="text-slate-200" />
                  </div>
                  <h3 className="text-xl font-black text-slate-800 dark:text-white">No items</h3>
                  <p className="text-slate-400 font-medium">Nothing to show in this tab.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {view === 'projects' && (
        <div className="bg-white/70 dark:bg-slate-950/40 backdrop-blur-xl rounded-3xl border border-slate-200/70 dark:border-slate-800/60 overflow-hidden shadow-sm">
          <div className="p-8">
            <div className="space-y-6">
              <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-5">
                <div>
                  <div className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">Projects</div>
                  <div className="text-sm text-slate-500 dark:text-slate-400 font-semibold"></div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 lg:items-center gap-4">
                <div />

                <div className="relative w-full lg:max-w-[520px] lg:justify-self-center">
                  <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Search by customer or project code..."
                    value={searchQuery}
                    onChange={(e) => {
                      const next = String(e.target.value || '');
                      setSearchQuery(next);
                      const p = new URLSearchParams(searchParams);
                      if (next.trim()) p.set('q', next);
                      else p.delete('q');
                      setSearchParams(p, { replace: true });
                    }}
                    className="w-full pl-12 pr-4 py-3 bg-white/70 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-700/70 rounded-2xl text-sm font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-primary/40"
                  />
                </div>

                <div className="inline-flex items-center gap-2 bg-white/60 dark:bg-slate-900/40 border border-slate-200/70 dark:border-slate-700/60 rounded-2xl p-2 lg:justify-self-end">
                  <button
                    onClick={() => setStatusTab('PENDING')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition-colors ${statusTab === 'PENDING' ? 'bg-primary text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-900/60'}`}
                  >
                    Pending ({projectKpis.pending})
                  </button>
                  <button
                    onClick={() => setStatusTab('ONGOING')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition-colors ${statusTab === 'ONGOING' ? 'bg-primary/15 text-primary border border-primary/15' : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-900/60'}`}
                  >
                    Ongoing ({projectKpis.ongoing})
                  </button>
                  <button
                    onClick={() => setStatusTab('COMPLETED')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition-colors ${statusTab === 'COMPLETED' ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-200 border border-emerald-500/15' : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-900/60'}`}
                  >
                    Completed ({projectKpis.completed})
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-5">
                {filteredTrackerProjects.map(p => {
                  const prog = getProgress(p);
                  const isDelayed = delayedProjects.some(dp => dp.id === p.id);
                  const status = getProjectStatus(p);

                  const hasIssue = (p.steps || []).some(s => s.status === StepStatus.ISSUE);
                  const timelineStatus = status === 'COMPLETED' ? 'COMPLETED' : hasIssue ? 'ISSUE' : status === 'ONGOING' ? 'ONGOING' : 'PENDING';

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
                              type="button"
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
                          <div className={`text-[10px] font-black uppercase tracking-widest ${timelineStatus === 'COMPLETED' ? 'text-emerald-400' : timelineStatus === 'ISSUE' ? 'text-rose-400' : timelineStatus === 'ONGOING' ? 'text-amber-400' : 'text-slate-400'}`}>
                            {timelineStatus === 'COMPLETED' ? 'Completed' : timelineStatus === 'ISSUE' ? 'Blocked' : timelineStatus === 'ONGOING' ? 'Ongoing' : 'Pending'}
                          </div>
                        </div>

                        <div className="mt-4 overflow-x-auto" style={{ scrollbarGutter: 'stable' }}>
                          <div
                            className="relative w-max min-w-full pb-8"
                            style={{
                              scrollbarWidth: 'thin' as any,
                              scrollbarColor: 'rgba(56,189,248,0.55) rgba(148,163,184,0.15)'
                            }}
                          >
                            {(() => {
                              const steps = (p.steps || []);
                              if (steps.length === 0) {
                                return (
                                  <div className="absolute left-6 right-6 top-4 h-[2px]">
                                    <div className="absolute inset-0 bg-sky-200/15" />
                                  </div>
                                );
                              }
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
                              const barPct = Math.max(0, Math.min(100, base + partial));

                              return (
                                <div className="absolute left-[3rem] right-[3rem] top-4 h-[2px]">
                                  <div className="absolute inset-0 bg-sky-200/15" />
                                  <div className="absolute inset-y-0 left-0 bg-sky-400/60 transition-all duration-500" style={{ width: `${barPct}%` }} />
                                </div>
                              );
                            })()}
                            <div className="relative z-10 inline-flex items-start gap-0 px-0">
                              {(p.steps || []).map((s, idx) => {
                                const blockingIdx = (p.steps || []).findIndex(x => {
                                  const st = normalizeStepStatus(x.status as any);
                                  return [StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE].includes(st);
                                });
                                const effectiveCurrentCode = blockingIdx >= 0 ? (p.steps || [])[blockingIdx]?.stepCode : p.currentStepCode;
                                const normStatus = normalizeStepStatus(s.status as any);
                                const isDone = [StepStatus.YES, StepStatus.SUBMITTED, StepStatus.REDEEM].includes(normStatus);
                                const isCurrent = !isStepLocked(p, s.stepCode) && !isDone;
                                const isCompleted = isDone;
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
                                    <div className={`w-8 h-8 rounded-full ring-4 ${dotClass} flex items-center justify-center text-[10px] font-black text-slate-950 transition-all duration-300 relative z-20`}>
                                      {idx + 1}
                                    </div>
                                    <div
                                      title={displayLabel}
                                      className={`mt-3 text-[9px] font-black uppercase tracking-tighter ${labelClass} leading-tight break-words max-w-[5.5rem] px-1`}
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

                {filteredTrackerProjects.length === 0 && (
                  <div className="rounded-3xl border border-dashed border-slate-300/70 dark:border-slate-700/60 bg-white/60 dark:bg-slate-900/40 p-10 text-center text-slate-500 dark:text-slate-400">
                    No projects match the current filters.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {view === 'delay_alerts' && (
        <div className="bg-white/70 dark:bg-slate-950/40 backdrop-blur-xl rounded-3xl border border-slate-200/70 dark:border-slate-800/60 shadow-sm overflow-hidden">
          <div className="p-8">
            <div className="space-y-6">
              <div className="flex items-center justify-between gap-4">
                <div className="relative flex-1">
                  <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Filter delayed projects..."
                    value={searchQuery}
                    onChange={(e) => {
                      const next = String(e.target.value || '');
                      setSearchQuery(next);
                      const p = new URLSearchParams(searchParams);
                      if (next.trim()) p.set('q', next);
                      else p.delete('q');
                      setSearchParams(p, { replace: true });
                    }}
                    className="w-full pl-12 pr-4 py-3 bg-white/70 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-700/70 rounded-2xl text-sm font-medium outline-none focus:ring-2 focus:ring-primary/40"
                  />
                </div>
              </div>

              <ScrollableTable className="rounded-2xl border border-slate-200/70 dark:border-slate-800/60 bg-white/60 dark:bg-slate-950/20">
                <StickyTableHeader className="bg-slate-50/95 dark:bg-slate-900/85 backdrop-blur text-slate-500 dark:text-slate-300 font-black uppercase tracking-widest text-[10px]">
                  <tr>
                    <th className="px-6 py-5">Customer Profile</th>
                    <th className="px-6 py-5">Site Survey Status</th>
                    <th className="px-6 py-5">Stuck Step</th>
                    <th className="px-6 py-5">Last Update</th>
                    <th className="px-6 py-5 text-right">Action</th>
                  </tr>
                </StickyTableHeader>
                  <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/60 font-medium">
                    {delayedOnly.map(p => {
                      const currentStep = p.steps.find(s => s.stepCode === p.currentStepCode);
                      const siteSurveyStatus = (() => {
                        const st = p.steps.find(s => s.stepCode === 'site_survey')?.status;
                        const norm = String(st || '').trim().toUpperCase();
                        return norm || 'PENDING';
                      })();
                      return (
                        <tr key={p.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-900/40 transition-colors">
                          <td className="px-6 py-5">
                            <div className="font-black text-slate-900 dark:text-white">{p.customerName}</div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400 font-bold uppercase">{p.city}</div>
                          </td>
                          <td className="px-6 py-5">
                            <span className={`inline-flex items-center px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border ${siteSurveyStatus === 'YES'
                              ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-200 border-emerald-500/15'
                              : siteSurveyStatus === 'ISSUE'
                                ? 'bg-rose-500/10 text-rose-700 dark:text-rose-200 border-rose-500/15'
                                : siteSurveyStatus === 'LATER'
                                  ? 'bg-amber-500/10 text-amber-700 dark:text-amber-200 border-amber-500/15'
                                  : siteSurveyStatus === 'NO'
                                    ? 'bg-slate-500/10 text-slate-700 dark:text-slate-200 border-slate-500/15'
                                    : 'bg-slate-500/10 text-slate-700 dark:text-slate-200 border-slate-500/15'
                              }`}>{siteSurveyStatus}</span>
                          </td>
                          <td className="px-6 py-5">
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-500/10 text-rose-700 dark:text-rose-200 border border-rose-500/15 text-[10px] font-black uppercase tracking-wider">
                              <Clock size={12} /> Delayed
                            </span>
                          </td>
                          <td className="px-6 py-5 text-xs text-slate-500 dark:text-slate-400">
                            {currentStep ? new Date(currentStep.updatedAt).toLocaleString() : 'N/A'}
                          </td>
                          <td className="px-6 py-5 text-right">
                            <button
                              onClick={() => openProjectDetails(p)}
                              className="w-10 h-10 flex items-center justify-center rounded-xl bg-white/70 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-700/70 text-slate-500 hover:text-primary hover:bg-primary/5 transition-all ml-auto"
                            >
                              <ArrowUpRight size={20} />
                            </button>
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
