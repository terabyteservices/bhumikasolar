import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Project, UserRole, StepStatus } from '../types';
import { WorkflowTimeline } from '../features/timeline/WorkflowTimeline';
import { DocumentVault } from '../features/documents/DocumentVault';
import { QuotationModule } from '../features/materials/QuotationModule';
import { canEditStep, ensureProjectSteps, getWorkflowStepsForProject } from '../services/workflowEngine';
import { uploadProjectDocument } from '../services/documentService';
import { ArrowLeft, History, Calculator, FileText, CheckCircle2, AlertCircle } from 'lucide-react';
import { apiFetch } from '../services/apiClient';
import { calculateQuotationTotals } from '../services/quotationCalc';

interface ProjectDetailProps {
  project: Project;
  user: { name: string; role: UserRole; agentCategory?: string };
  onUpdate: (p: Project) => void;
}

export const ProjectDetail: React.FC<ProjectDetailProps> = ({ project, user, onUpdate }) => {
  const [activeTab, setActiveTab] = useState<'workflow' | 'quotation' | 'documents'>('workflow');
  const totals = calculateQuotationTotals(project);

  const [materials, setMaterials] = useState<{ id: string; name: string; category: string; price: number; gstPercent: number; isActive: boolean }[]>([]);
  const [options, setOptions] = useState<{ id: string; materialId: string; name: string; price?: number | null; ratePerWatt?: number | null; isActive: boolean }[]>([]);

  const token = localStorage.getItem('auth_token') || '';


  const webEditAllowed =
    user.role === UserRole.ADMIN ||
    user.role === UserRole.MANAGER ||
    user.role === UserRole.CALLING_TEAM ||
    user.role === UserRole.ACCOUNTS ||
    user.role === UserRole.SALES_PERSON;

  const effectiveExecutionStatus = (() => {
    const raw = String(project.executionStatus || '').trim().toUpperCase();
    if (raw === 'COMPLETED') return 'COMPLETED';
    const steps = project.steps || [];
    if (steps.length === 0) return project.executionStatus || 'PENDING';

    const doneStatuses = new Set(['YES', 'FILLED', 'SUBMITTED', 'REDEEM', 'REDEEMED']);
    const doneCount = steps.filter(s => doneStatuses.has(String(s.status || '').trim().toUpperCase())).length;
    if (doneCount === steps.length) return 'COMPLETED';
    if (doneCount === 0) return 'PENDING';
    return 'ONGOING';
  })();

  const toBase64 = (file: File) => {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Failed to read file'));
      reader.onload = () => {
        const res = String(reader.result || '');
        const commaIdx = res.indexOf(',');
        resolve(commaIdx >= 0 ? res.slice(commaIdx + 1) : res);
      };
      reader.readAsDataURL(file);
    });
  };

  // Logic to determine if a step is editable by the current agent
  const isStepEditable = (stepCode: string) => {
    if (!webEditAllowed) return false;
    if (user.role === UserRole.ADMIN || user.role === UserRole.MANAGER) return true;
    return canEditStep(project, stepCode, user.agentCategory || '');
  };

  const canEditQuotation = user.role === UserRole.ADMIN || user.role === UserRole.MANAGER;

  useEffect(() => {
    if (activeTab !== 'quotation') return;
    if (!token) return;
    (async () => {
      try {
        const res = await apiFetch('/api/materials', {
          cache: 'no-store',
          headers: { Authorization: `Bearer ${token}` }
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) return;
        const mats = Array.isArray(data.materials) ? data.materials : [];
        const opts = Array.isArray(data.options) ? data.options : [];
        setMaterials(mats.map((m: any) => ({
          id: String(m.id),
          name: String(m.name),
          category: String(m.category),
          price: Number(m.price || 0),
          gstPercent: Number(m.gstPercent ?? m.gst ?? 0),
          isActive: Boolean(m.isActive)
        })));
        setOptions(opts.map((o: any) => ({
          id: String(o.id),
          materialId: String(o.materialId),
          name: String(o.name),
          price: o.price == null ? null : Number(o.price),
          ratePerWatt: o.ratePerWatt == null ? null : Number(o.ratePerWatt),
          isActive: Boolean(o.isActive)
        })));
      } catch {
        return;
      }
    })();
  }, [activeTab, token]);

  const canUploadAnyDocument = () => {
    const steps = project.steps || [];
    return steps.some(s => isStepEditable(s.stepCode));
  };

  const currentStepLabel = useMemo(() => {
    const code = String(project.currentStepCode || '').trim();
    if (!code) return '—';
    const wf = getWorkflowStepsForProject(project);
    const match = wf.find(s => String(s.code) === code);
    return match?.name || code;
  }, [project]);

  const hasAnyEditableWorkflowStep = () => {
    const steps = project.steps || [];
    return steps.some(s => isStepEditable(s.stepCode));
  };

  const handleUpdateStep = (stepCode: string, status: StepStatus, notes?: string, endDate?: string, technicianName?: string) => {
    const step = project.steps.find(s => s.stepCode === stepCode);
    const existingRemarks = String((step as any)?.remarks || (step as any)?.notes || '').trim();
    const newRemark = String(notes || '').trim();
    const combinedRemarks = newRemark
      ? (existingRemarks ? `${existingRemarks} | ${newRemark}` : newRemark)
      : existingRemarks;

    const updatedSteps = project.steps.map(s =>
      s.stepCode === stepCode
        ? {
          ...s,
          status,
          notes: combinedRemarks,
          remarks: combinedRemarks,
          endDate: endDate || s.endDate,
          technicianName: technicianName || (s as any).technicianName,
          updatedAt: new Date().toISOString(),
          updatedBy: user.name
        }
        : s
    );
    onUpdate({ ...project, steps: updatedSteps });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
      {/* Left Column: Summary & Tabs */}
      <div className="lg:col-span-2 space-y-6">
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="p-6 bg-white/70 dark:bg-slate-950/40 backdrop-blur-xl">
            <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
              <div>
                <div className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400">Project ID: {project.id}</div>
                <h2 className="mt-2 text-2xl md:text-3xl font-black text-slate-900 dark:text-white tracking-tight">{project.customerName}</h2>
                <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                  {project.city}, {project.state} • {project.capacityKW} kW System
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest border ${project.workflowType === 'LOAN'
                  ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-200 dark:border-amber-500/20'
                  : 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-200 dark:border-emerald-500/20'
                  }`}>
                  {project.workflowType}
                </span>
                <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest border ${project.executionStatus === 'COMPLETED'
                  ? 'bg-green-100 text-green-700 border-green-200'
                  : effectiveExecutionStatus === 'ONGOING'
                    ? 'bg-orange-100 text-orange-700 border-orange-200'
                    : 'bg-slate-100 text-slate-500 border-slate-200'
                  }`}>
                  {effectiveExecutionStatus || 'PENDING'}
                </span>
                <span className="px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest bg-primary/10 text-primary border border-primary/10">
                  {currentStepLabel}
                </span>
              </div>
            </div>
          </div>

          <div className="flex border-b border-slate-200/60 dark:border-slate-800/60">
            <TabButton
              active={activeTab === 'workflow'}
              onClick={() => setActiveTab('workflow')}
              icon={<History size={18} />}
              label="Workflow Progress"
              disabled={!hasAnyEditableWorkflowStep() && user.role !== UserRole.ADMIN && user.role !== UserRole.MANAGER}
            />
            <TabButton
              active={activeTab === 'quotation'}
              onClick={() => setActiveTab('quotation')}
              icon={<Calculator size={18} />}
              label="Quotation & Net Payable"
              disabled={!canEditQuotation}
            />
            <TabButton
              active={activeTab === 'documents'}
              onClick={() => setActiveTab('documents')}
              icon={<FileText size={18} />}
              label="Document Vault"
            />
          </div>

          <div className="p-6">
            {activeTab === 'workflow' && (
              <WorkflowTimeline
                project={project}
                onUpdateStep={handleUpdateStep}
                isEditable={isStepEditable}
                canAssign={user.role === UserRole.ADMIN || user.role === UserRole.CALLING_TEAM}
                onAssignStep={(stepCode, assigneeRole) => {
                  onUpdate({
                    ...project,
                    stepAssignments: {
                      ...(project.stepAssignments || {}),
                      [stepCode]: assigneeRole
                    }
                  });
                }}
              />
            )}
            {activeTab === 'quotation' && (
              <QuotationModule
                project={project}
                onUpdate={(updated) => onUpdate({ ...project, quotation: updated })}
                isLocked={project.quotation.isLocked}
                canEdit={canEditQuotation}
                canEditGst={user.role === UserRole.ADMIN || user.role === UserRole.ACCOUNTS}
                canUnlock={user.role === UserRole.ADMIN && project.quotation.isLocked}
                canApprove={user.role === UserRole.ADMIN || user.role === UserRole.MANAGER}
                generatedByName={user.name}
                materials={materials.filter(m => m.isActive)}
                options={options.filter(o => o.isActive)}
              />
            )}
            {activeTab === 'documents' && (
              <DocumentVault
                project={project}
                canUpload={(stepCode) => isStepEditable(stepCode)}
                onOpen={(docId) => {
                  const doc = (project.documents || []).find(d => d.id === docId);
                  if (!doc) return;

                  if (doc.url) {
                    const fullUrl = doc.url.startsWith('http') ? doc.url : `${import.meta.env.VITE_API_BASE_URL || ''}${doc.url}`;
                    window.open(fullUrl, '_blank', 'noopener,noreferrer');
                  }
                }}
                onDownload={(docId) => {
                  const doc = (project.documents || []).find(d => d.id === docId);
                  if (!doc) return;

                  if (doc.url) {
                    const fullUrl = doc.url.startsWith('http') ? doc.url : `${import.meta.env.VITE_API_BASE_URL || ''}${doc.url}`;
                    const link = document.createElement('a');
                    link.href = fullUrl;
                    link.download = doc.fileName || 'document';
                    link.target = '_blank';
                    link.rel = 'noopener noreferrer';
                    document.body.appendChild(link);
                    link.click();
                    document.body.removeChild(link);
                  }
                }}
                onDelete={async (docId) => {
                  const doc = (project.documents || []).find(d => d.id === docId);
                  if (!doc) return;

                  try {
                    // Delete from backend uploads folder via API
                    if (doc.url && token) {
                      try {
                        await fetch(`/api/documents/delete-file`, {
                          method: 'DELETE',
                          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                          body: JSON.stringify({ url: doc.url, projectId: project.id })
                        });
                      } catch (e) {
                        console.warn('[DocumentVault] Backend file delete failed:', e);
                      }
                    }
                  } catch {
                    return;
                  }

                  const nextDocs = (project.documents || []).filter(d => d.id !== docId);
                  const nextSteps = (project.steps || []).map(s => {
                    if (s.stepCode !== doc.stepCode) return s;
                    const suffix = ` (v${doc.version})`;
                    const label = `${doc.fileName}${suffix}`;
                    return {
                      ...s,
                      documents: (s.documents || []).filter(x => x !== label)
                    };
                  });

                  onUpdate({ ...project, documents: nextDocs, steps: nextSteps });
                }}
                onUpload={async (stepCode, tag, file) => {
                  const updatedProject = uploadProjectDocument({
                    project,
                    stepCode,
                    tag,
                    fileName: file.name,
                    uploadedBy: user.name
                  });

                  onUpdate(updatedProject);
                }}
              />
            )}
          </div>
        </div>
      </div>

      {/* Right Column: Status & Milestones */}
      <div className="space-y-6">
        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
          <h3 className="font-bold text-slate-800 mb-4">Customer Info</h3>
          <div className="space-y-3 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-500">Mobile</span>
              <span className="font-medium text-slate-900">{project.mobile}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Email</span>
              <span className="font-medium text-slate-900">{project.email || '-'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Calling Team Member</span>
              <span className="font-medium text-slate-900">{project.callingTeamMemberName || '-'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Salesman</span>
              <span className="font-medium text-slate-900">{project.salesmanName || '-'}</span>
            </div>
          </div>
        </div>

        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
          <h3 className="font-bold text-slate-800 mb-4 flex items-center gap-2">
            <CheckCircle2 className="text-emerald-500" />
            Payment Status
          </h3>
          <div className="space-y-4">
            <MilestoneItem label={`70% Advance Payment (₹${totals.milestones.initial10.toLocaleString()})`} completed={project.payments.milestones.initial10} />
            <MilestoneItem label={`30% Final (₹${totals.milestones.final10.toLocaleString()})`} completed={project.payments.milestones.final10} />
          </div>
          {!project.payments.milestones.initial10 && (
            <div className="mt-6 p-4 bg-amber-50 rounded-xl border border-amber-100 flex gap-3">
              <AlertCircle className="text-amber-600 shrink-0" size={20} />
              <p className="text-xs text-amber-800 leading-relaxed">
                <strong>Blocking:</strong> Material dispatch is disabled until 70% payment is verified.
              </p>
            </div>
          )}
        </div>

        <div className="bg-slate-50 p-6 rounded-2xl border border-slate-200">
          <h3 className="font-bold text-slate-800 mb-4">Quick Summary</h3>
          <div className="space-y-3 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-500">Gross Amount</span>
              <span className="font-medium text-slate-900">₹{totals.finalDealAmount.toLocaleString()}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Total Subsidy</span>
              <span className="font-medium text-emerald-600">-₹{totals.totalSubsidy.toLocaleString()}</span>
            </div>
            <div className="pt-3 border-t border-slate-200 flex justify-between">
              <span className="font-bold text-slate-800">Net Payable</span>
              <span className="font-bold text-indigo-600 text-lg">₹{totals.netPayable.toLocaleString()}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

const TabButton: React.FC<{ active: boolean; onClick: () => void; icon: React.ReactNode; label: string; disabled?: boolean }> = ({ active, onClick, icon, label, disabled = false }) => (
  <button
    onClick={() => {
      if (disabled) return;
      onClick();
    }}
    disabled={disabled}
    className={`flex-1 flex items-center justify-center gap-2 py-4 text-sm font-semibold transition-all border-b-2 ${active
      ? 'border-indigo-600 text-indigo-600 bg-indigo-50/50'
      : disabled
        ? 'border-transparent text-slate-300 bg-slate-50 cursor-not-allowed'
        : 'border-transparent text-slate-400 hover:text-slate-600 hover:bg-slate-50'
      }`}
  >
    {icon}
    {label}
    {disabled && <span className="text-[10px] text-slate-300 font-bold uppercase">View Only</span>}
  </button>
);

const MilestoneItem: React.FC<{ label: string; completed: boolean }> = ({ label, completed }) => (
  <div className="flex items-center justify-between">
    <span className={`text-sm ${completed ? 'text-slate-500' : 'text-slate-800 font-medium'}`}>{label}</span>
    {completed ? (
      <CheckCircle2 size={18} className="text-emerald-500" />
    ) : (
      <div className="w-4 h-4 rounded-full border-2 border-slate-200" />
    )}
  </div>
);

// Helper calculation functions moved to services/quotationCalc
