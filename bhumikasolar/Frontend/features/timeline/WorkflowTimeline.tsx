
import React, { useEffect, useMemo, useState } from 'react';
import { Project, WorkflowStep, StepStatus, BlockingType } from '../../types';
import { STEP_ICONS } from '../../constants';
import { getWorkflowStepsForProject, isStepLocked, normalizeStepStatus } from '../../services/workflowEngine';
import { CheckCircle2, Circle, AlertCircle, Clock, ChevronRight, Lock } from 'lucide-react';

interface WorkflowTimelineProps {
  project: Project;
  onUpdateStep: (code: string, status: StepStatus, notes?: string, endDate?: string, technicianName?: string) => void;
  isEditable: (code: string) => boolean;
  canAssign?: boolean;
  onAssignStep?: (stepCode: string, assigneeRole: string) => void;
}

export const WorkflowTimeline: React.FC<WorkflowTimelineProps> = ({ project, onUpdateStep, isEditable, canAssign = false, onAssignStep }) => {
  const allWorkflowSteps = getWorkflowStepsForProject(project);
  const isAgent5 = String(project?.stepAssignments?.plant_inspection || 'Agent-5').includes('Agent-5'); // Heuristic or pass role
  const isCompleted = project.executionStatus === 'COMPLETED';
  const inspectionStep = project.steps?.find(s => s.stepCode === 'plant_inspection');
  const isInspectionNotDone = inspectionStep?.status !== StepStatus.YES && inspectionStep?.status !== StepStatus.PENDING; // Only if it was touched and not YES, or if user explicitly wants it even if PENDING

  // Refined rule: if it's "Completed" but Inspection is NO/ISSUE/LATER, only show that step to Agent 5
  const workflowSteps = useMemo(() => {
    // We check if the current project view should be restricted for Agent 5
    // Note: in a real app we'd pass the current user role to this component. 
    // For now we'll check if the project is completed and inspection is specifically NOT YES.
    if (isCompleted && inspectionStep?.status === StepStatus.NO) {
      // If we're likely Agent 5 (we can't know for sure without prop, but we can filter if any inspection issue exists)
      return allWorkflowSteps.filter(s => s.code === 'plant_inspection');
    }
    return allWorkflowSteps;
  }, [allWorkflowSteps, isCompleted, inspectionStep?.status]);

  const plantType = String(project?.surveyData?.plant_type || project?.surveyData?.plantType || '').trim();
  const assigneeOptions = ['Agent-1', 'Agent-2', 'Agent-3', 'Agent-4', 'Agent-5', 'Agent-6', 'Accounts', 'Sales', 'Calling-Team'];

  const getStatusStyles = (statusRaw: StepStatus) => {
    const status = normalizeStepStatus(statusRaw);
    if ([StepStatus.YES, StepStatus.SUBMITTED, StepStatus.REDEEM].includes(status)) {
      return {
        node: 'border-emerald-500 text-emerald-500 shadow-[0_0_15px_rgba(16,185,129,0.2)]',
        pill: 'bg-emerald-100 text-emerald-700',
        buttonActive: 'bg-emerald-600 border-emerald-600 text-white'
      };
    }
    if (status === StepStatus.NO) {
      return {
        node: 'border-slate-500 text-slate-500',
        pill: 'bg-slate-200 text-slate-700',
        buttonActive: 'bg-slate-600 border-slate-600 text-white'
      };
    }
    if (status === StepStatus.LATER) {
      return {
        node: 'border-orange-500 text-orange-500',
        pill: 'bg-orange-100 text-orange-700',
        buttonActive: 'bg-orange-600 border-orange-600 text-white'
      };
    }
    if (status === StepStatus.ISSUE) {
      return {
        node: 'border-red-500 text-red-500',
        pill: 'bg-red-100 text-red-700',
        buttonActive: 'bg-red-600 border-red-600 text-white'
      };
    }

    return {
      node: 'border-slate-100 text-slate-400',
      pill: 'bg-amber-100 text-amber-700',
      buttonActive: 'bg-amber-600 border-amber-600 text-white',
      ongoing: 'border-amber-400 text-amber-500 shadow-[0_0_15px_rgba(245,158,11,0.3)] animate-pulse'
    };
  };

  const notesByCode = useMemo(() => {
    const map: Record<string, string> = {};
    (project.steps || []).forEach(s => {
      map[s.stepCode] = String((s as any).notes || '');
    });
    return map;
  }, [project.steps]);

  const technicianNameByCode = useMemo(() => {
    const map: Record<string, string> = {};
    (project.steps || []).forEach(s => {
      map[s.stepCode] = String((s as any).technicianName || '');
    });
    return map;
  }, [project.steps]);

  const endDatesByCode = useMemo(() => {
    const map: Record<string, string> = {};
    (project.steps || []).forEach(s => {
      map[s.stepCode] = String((s as any).endDate || '');
    });
    return map;
  }, [project.steps]);

  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [draftEndDates, setDraftEndDates] = useState<Record<string, string>>({});
  const [draftTechnicianNames, setDraftTechnicianNames] = useState<Record<string, string>>({});

  useEffect(() => {
    setDraftNotes(notesByCode);
  }, [notesByCode]);

  useEffect(() => {
    setDraftTechnicianNames(technicianNameByCode);
  }, [technicianNameByCode]);

  useEffect(() => {
    setDraftEndDates(endDatesByCode);
  }, [endDatesByCode]);

  return (
    <div className="relative space-y-6 before:absolute before:left-6 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-100">
      {!plantType && (
        <div className="bg-amber-50 border border-amber-100 text-amber-800 rounded-xl p-4 text-sm">
          Select Plant Type in Site Survey to load the full workflow timeline.
        </div>
      )}
      {workflowSteps.map((step, index) => {
        const projectStep = project.steps.find(s => s.stepCode === step.code)!;
        const locked = isStepLocked(project, step.code);
        const editable = isEditable(step.code) && !locked;
        const assigned = project.stepAssignments?.[step.code];
        const displayRole = assigned || step.responsibleRole;
        const normStatus = normalizeStepStatus(projectStep.status);
        const isDone = [StepStatus.YES, StepStatus.SUBMITTED, StepStatus.REDEEM].includes(normStatus);
        const isOngoing = !locked && !isDone;
        const statusStyles = getStatusStyles(projectStep.status);

        return (
          <div key={step.code} className={`relative flex gap-6 items-start group ${locked ? 'opacity-50' : ''}`}>
            {/* Icon Node */}
            <div className={`relative z-10 w-12 h-12 shrink-0 rounded-full flex items-center justify-center transition-all border-4 bg-white ${isOngoing ? statusStyles.ongoing : statusStyles.node}`}>
              {isDone ? <CheckCircle2 size={24} /> : STEP_ICONS[step.code]}
            </div>

            {/* Content Card */}
            <div className={`flex-1 bg-white p-5 rounded-xl border border-slate-100 transition-all ${!locked && 'hover:border-indigo-200 hover:shadow-sm'}`}>
              <div className="flex items-center justify-between mb-2">
                <div>
                  <h4 className="font-bold text-slate-800 flex items-center gap-2">
                    {step.name}
                    {step.blockingType === BlockingType.RED && (
                      <span className="text-[10px] bg-red-100 text-red-600 px-1.5 py-0.5 rounded font-bold uppercase tracking-wider">Red Step</span>
                    )}
                  </h4>
                  <p className="text-xs text-slate-400 font-medium">Responsibility: {displayRole}</p>
                </div>
                <div className="flex items-center gap-2">
                  {canAssign && onAssignStep && (
                    <select
                      value={displayRole}
                      onChange={(e) => onAssignStep(step.code, e.target.value)}
                      className="text-[10px] bg-slate-50 border border-slate-200 rounded px-2 py-1 text-slate-600"
                    >
                      {assigneeOptions.map(o => (
                        <option key={o} value={o}>{o}</option>
                      ))}
                    </select>
                  )}
                  {locked && <Lock size={16} className="text-slate-300" />}
                </div>
              </div>

              {editable ? (
                <div className="mt-4 space-y-3">
                  <div className="flex flex-wrap gap-2">
                    {step.allowedStatuses.map(status => {
                      const st = getStatusStyles(status);
                      return (
                        <button
                          key={status}
                          onClick={() => onUpdateStep(step.code, status, draftNotes[step.code] || '', draftEndDates[step.code] || '', draftTechnicianNames[step.code] || '')}
                          className={`px-3 py-1.5 text-xs font-bold rounded-lg border transition-all ${projectStep.status === status
                            ? st.buttonActive
                            : 'bg-white border-slate-200 text-slate-600 hover:border-slate-400'
                            }`}
                        >
                          {status}
                        </button>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Date</label>
                      <input
                        type="date"
                        value={draftEndDates[step.code] || ''}
                        onChange={(e) => setDraftEndDates(prev => ({ ...prev, [step.code]: e.target.value }))}
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-slate-50"
                      />
                    </div>
                    {step.code === 'plant_install' && (
                      <div>
                        <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Technician Name</label>
                        <input
                          type="text"
                          value={draftTechnicianNames[step.code] || ''}
                          onChange={(e) => setDraftTechnicianNames(prev => ({ ...prev, [step.code]: e.target.value }))}
                          className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-slate-50"
                          placeholder="Enter technician name"
                        />
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="mt-2 text-xs">
                  {projectStep.status === StepStatus.PENDING ? (
                    <span className="text-slate-400 italic">Awaiting completion of previous steps</span>
                  ) : (
                    <div className="flex items-center gap-2">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${statusStyles.pill}`}>
                        {projectStep.status}
                      </span>
                      <span className="text-slate-400">
                        • {projectStep.startDate ? new Date(projectStep.startDate as any).toLocaleDateString() : '—'}
                        {projectStep.startDate && projectStep.endDate ? ' - ' : ''}
                        {projectStep.endDate ? new Date(projectStep.endDate as any).toLocaleDateString() : ''}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {step.code === 'plant_install' && !editable && String((projectStep as any).technicianName || '').trim() && (
                <div className="mt-3 text-xs text-slate-600">
                  Technician: <span className="font-semibold">{String((projectStep as any).technicianName)}</span>
                </div>
              )}

              <div className="mt-4">
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Remarks History</label>
                {String((projectStep as any).remarks || (projectStep as any).notes || '').split('|').map((r, i) => (
                  <div key={i} className="text-xs text-slate-600 bg-slate-50 p-2 rounded mb-1 border border-slate-100">
                    {r.trim()}
                  </div>
                ))}
                
                {editable && (
                  <div className="mt-2">
                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">New Remark</label>
                    <textarea
                      value={draftNotes[step.code] || ''}
                      onChange={(e) => setDraftNotes(prev => ({ ...prev, [step.code]: e.target.value }))}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-slate-50"
                      rows={2}
                      placeholder="Add a new remark..."
                    />
                  </div>
                )}
              </div>

              {projectStep.documents.length > 0 && (
                <div className="mt-4 pt-4 border-t border-slate-50 flex gap-2 overflow-x-auto">
                  {projectStep.documents.map((doc) => (
                    <div key={doc} className="flex items-center gap-2 px-2 py-1 bg-slate-50 border border-slate-100 rounded text-[10px] text-slate-600">
                      <FileText size={12} /> {doc}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};

const FileText: React.FC<{ size?: number; className?: string }> = ({ size = 20, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" />
    <polyline points="14.5 2 14.5 7.5 20 7.5" />
    <line x1="16" y1="13" x2="8" y2="13" />
    <line x1="16" y1="17" x2="8" y2="17" />
    <line x1="10" y1="9" x2="8" y2="9" />
  </svg>
);
