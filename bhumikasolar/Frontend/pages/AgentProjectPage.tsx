import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Project, UserRole } from '../types';
import { WorkflowTimeline } from '../features/timeline/WorkflowTimeline';
import { DocumentVault } from '../features/documents/DocumentVault';
import { QuotationModule } from '../features/materials/QuotationModule';
import { canEditStep, ensureProjectSteps } from '../services/workflowEngine';
import { uploadProjectDocument } from '../services/documentService';
import { ArrowLeft } from 'lucide-react';
import { apiFetch } from '../services/apiClient';

interface AgentProjectPageProps {
  user: { name: string; role: UserRole; agentCategory?: string };
  projects: Project[];
  onUpdateProject: (p: Project) => void;
}

type AgentProjectSection = 'workflow' | 'quotation' | 'documents';

export const AgentProjectPage: React.FC<AgentProjectPageProps> = ({ user, projects, onUpdateProject }) => {
  const params = useParams();
  const navigate = useNavigate();

  const projectId = String(params.projectId || '');
  const sectionParam = String(params.section || 'workflow');
  const section: AgentProjectSection = (sectionParam === 'workflow' || sectionParam === 'quotation' || sectionParam === 'documents')
    ? sectionParam
    : 'workflow';

  const project = useMemo(() => projects.find(p => p.id === projectId) || null, [projects, projectId]);

  const [materials, setMaterials] = useState<{ id: string; name: string; category: string; price: number; gstPercent: number; isActive: boolean }[]>([]);
  const [options, setOptions] = useState<{ id: string; materialId: string; name: string; price?: number | null; ratePerWatt?: number | null; isActive: boolean }[]>([]);

  const token = localStorage.getItem('auth_token') || '';

  const webEditAllowed =
    user.role === UserRole.ADMIN ||
    user.role === UserRole.MANAGER ||
    user.role === UserRole.CALLING_TEAM ||
    user.role === UserRole.ACCOUNTS ||
    user.role === UserRole.AGENT ||
    user.role === UserRole.INSTALLER;

  const isStepEditable = (stepCode: string) => {
    if (!webEditAllowed) return false;
    if (user.role === UserRole.ADMIN || user.role === UserRole.MANAGER) return true;
    return canEditStep(project as Project, stepCode, user.agentCategory || '');
  };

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


  const clientFolderName = project?.clientFolder?.localId || `${project?.customerName || 'client'}_${project?.id || ''}`;

  useEffect(() => {
    if (!project) return;
    if (section === 'quotation') {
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
            gstPercent: Number(m.gstPercent || 0),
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
    }
  }, [project, section, token]);

  useEffect(() => {
    if (!project) return;
    if (section !== sectionParam) {
      navigate(`/agent/project/${project.id}/workflow`, { replace: true });
    }
  }, [project, section, sectionParam, navigate]);

  // Auto-redirect if project not found
  useEffect(() => {
    if (!project && projectId) {
      navigate('/agent/queue', { replace: true });
    }
  }, [project, projectId, navigate]);

  if (!project) {
    return null; // Don't render anything while redirecting
  }

  const canEditQuotation =
    webEditAllowed &&
    (user.role === UserRole.ADMIN || user.role === UserRole.MANAGER);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <button onClick={() => navigate('/agent/queue')} className="text-sm font-medium text-indigo-600 hover:text-indigo-700 flex items-center gap-2">
          <ArrowLeft size={16} /> Back to Project Queue
        </button>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="sticky top-0 z-20 bg-slate-900 p-6 text-white shadow-md">
          <div className="flex items-center justify-between mb-4">
            <span className="text-xs font-bold uppercase tracking-widest text-slate-400">Project ID: {project.id}</span>
            <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-400">{project.workflowType} FLOW</span>
          </div>
          <h2 className="text-3xl font-bold mb-1">{project.customerName}</h2>
          <p className="text-slate-400">{project.city}, {project.state} • {project.capacityKW} kW System</p>
        </div>

        <div className="p-6">
          {section === 'workflow' && (
            <WorkflowTimeline
              project={project}
              onUpdateStep={(stepCode, status, notes, endDate, technicianName) => {
                const step = project.steps.find(s => s.stepCode === stepCode);
                const existingRemarks = String((step as any)?.remarks || (step as any)?.notes || '').trim();
                const newRemark = String(notes || '').trim();

                // Append new remark to history if it's not empty
                const combinedRemarks = newRemark
                  ? (existingRemarks ? `${existingRemarks} | ${newRemark}` : newRemark)
                  : existingRemarks;

                const updatedSteps = project.steps.map(s =>
                  s.stepCode === stepCode
                    ? { ...s, status, notes: combinedRemarks, remarks: combinedRemarks, endDate: endDate || s.endDate, technicianName: technicianName || (s as any).technicianName, updatedAt: new Date().toISOString(), updatedBy: user.name }
                    : s
                );
                onUpdateProject({ ...project, steps: updatedSteps });

                const authToken = localStorage.getItem('auth_token') || '';
                if (!authToken) return;
                apiFetch(`/api/projects/${project.id}/execution/${stepCode}`, {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${authToken}`
                  },
                  body: JSON.stringify({
                    status,
                    remarks: combinedRemarks,
                    endDate,
                    technicianName
                  })
                }).catch(() => {
                  return;
                });
              }}
              isEditable={(code) => isStepEditable(code)}
              canAssign={user.role === UserRole.ADMIN || user.role === UserRole.CALLING_TEAM}
              onAssignStep={(stepCode, assigneeRole) => {
                onUpdateProject({
                  ...project,
                  stepAssignments: {
                    ...(project.stepAssignments || {}),
                    [stepCode]: assigneeRole
                  }
                });
              }}
            />
          )}

          {section === 'quotation' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <div>
                  <h3 className="text-lg font-bold text-slate-800">Quotation</h3>
                  <p className="text-xs text-slate-400">Materials come from the Materials master (database).</p>
                </div>
                <div className="flex items-center gap-3">
                  <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Finance Type</label>
                  <select
                    value={project.workflowType}
                    onChange={(e) => {
                      const nextType = e.target.value as Project['workflowType'];
                      const updated = { ...project, workflowType: nextType };
                      const withSteps = { ...updated, steps: ensureProjectSteps(updated) };
                      onUpdateProject(withSteps);
                    }}
                    className="px-3 py-2 border border-slate-200 rounded-lg text-sm"
                    disabled={user.role !== UserRole.ADMIN && user.role !== UserRole.MANAGER}
                  >
                    <option value="NON_LOAN">NON_LOAN</option>
                    <option value="LOAN">LOAN</option>
                    <option value="CASH">CASH</option>
                  </select>
                </div>
              </div>

              <QuotationModule
                project={project}
                onUpdate={(updatedQuotation) => onUpdateProject({ ...project, quotation: updatedQuotation })}
                isLocked={project.quotation.isLocked}
                canEdit={canEditQuotation}
                canUnlock={user.role === UserRole.ADMIN && project.quotation.isLocked}
                canApprove={user.role === UserRole.ADMIN || user.role === UserRole.MANAGER}
                generatedByName={user.name}
                materials={materials.filter(m => m.isActive)}
                options={options.filter(o => o.isActive)}
              />
            </div>
          )}

          {section === 'documents' && (
            <DocumentVault
              project={project}
              canUpload={(stepCode) => isStepEditable(stepCode)}
              clientFolderName={clientFolderName}
              onChangeClientFolderName={(name) => {
                const trimmed = String(name || '').trim();
                const safe = trimmed || `client_${project.id}`;
                onUpdateProject({
                  ...project,
                  clientFolder: {
                    localId: safe,
                    createdAt: project.clientFolder?.createdAt || new Date().toISOString()
                  }
                });
              }}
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

                onUpdateProject({ ...project, documents: nextDocs, steps: nextSteps });
              }}
              onUpload={async (stepCode, tag, file) => {
                const updatedProject = uploadProjectDocument({
                  project,
                  stepCode,
                  tag,
                  fileName: file.name,
                  uploadedBy: user.name
                });

                onUpdateProject(updatedProject);
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
};
