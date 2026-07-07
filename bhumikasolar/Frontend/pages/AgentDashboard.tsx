
import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { UserRole, Project, StepStatus, BlockingType } from '../types';
import { getWorkflowStepsForProject, isStepLocked, normalizeRole } from '../services/workflowEngine';
import { Search, Filter, ArrowRight } from 'lucide-react';

interface AgentDashboardProps {
  user: { name: string; role: UserRole; agentCategory?: string };
  projects: Project[];
  activeProjectId: string | null;
  onSelectProject: (id: string | null) => void;
  onUpdateProject: (p: Project) => void;
}

export const AgentDashboard: React.FC<AgentDashboardProps> = ({ user, projects, activeProjectId, onSelectProject, onUpdateProject }) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const globalQ = String(searchParams.get('q') || '');
  const [searchQuery, setSearchQuery] = useState(globalQ);

  useEffect(() => {
    setSearchQuery(globalQ);
  }, [globalQ]);

  // Filter projects where current agent has an assigned step that is not yet complete
  const assignedProjects = useMemo(() => {
    const base = projects.filter(p => {
      const isAgent5 = normalizeRole(user.agentCategory || '') === 'AGENT_5';
      const steps = getWorkflowStepsForProject(p);
      return steps.some(ws => {
        const assignedTo = (p.stepAssignments?.[ws.code] || ws.responsibleRole);
        if (normalizeRole(assignedTo) !== normalizeRole(user.agentCategory || '')) return false;

        const ps = p.steps.find(ps => ps.stepCode === ws.code);
        const st = ps?.status;

        // Essential Rule: Plant Inspection stays until it is YES for Agent 5
        if (isAgent5 && ws.code === 'plant_inspection') {
          return st !== StepStatus.YES;
        }

        if (st === StepStatus.YES) return false;
        if (isStepLocked(p, ws.code)) return false;
        return true;
      });
    });
    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter(p =>
      p.customerName.toLowerCase().includes(q) ||
      p.id.toLowerCase().includes(q) ||
      String(p.city || '').toLowerCase().includes(q) ||
      String(p.state || '').toLowerCase().includes(q)
    );
  }, [projects, searchQuery, user.agentCategory]);

  return (
    <div className="space-y-6">
      <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-slate-800">Assigned Tasks Queue</h2>
            <p className="text-slate-500">Only showing projects with steps assigned to <span className="font-semibold text-primary">{user.agentCategory}</span></p>
          </div>
          <div className="flex items-center gap-3">
            <div className="relative">
              <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search projects..."
                value={searchQuery}
                onChange={(e) => {
                  const next = String(e.target.value || '');
                  setSearchQuery(next);
                  const p = new URLSearchParams(searchParams);
                  if (next.trim()) p.set('q', next);
                  else p.delete('q');
                  setSearchParams(p, { replace: true });
                }}
                className="pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 w-64"
              />
            </div>
            <button className="p-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-100">
              <Filter size={18} />
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {assignedProjects.length > 0 ? (
          assignedProjects.map(project => (
            <ProjectListItem
              key={project.id}
              project={project}
              userCategory={user.agentCategory!}
              onSelect={() => onSelectProject(project.id)}
            />
          ))
        ) : (
          <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-12 text-center">
            <div className="w-16 h-16 bg-slate-50 rounded-full flex items-center justify-center mx-auto mb-4">
              <CheckCircle size={32} className="text-slate-300" />
            </div>
            <h3 className="text-lg font-medium text-slate-900">All clear!</h3>
            <p className="text-slate-500">No active tasks assigned to your role right now.</p>
          </div>
        )}
      </div>
    </div>
  );
};

const ProjectListItem: React.FC<{ project: Project; userCategory: string; onSelect: () => void }> = ({ project, userCategory, onSelect }) => {
  const currentAssignedSteps = getWorkflowStepsForProject(project).filter(ws => {
    const assignedTo = project.stepAssignments?.[ws.code] || ws.responsibleRole;
    return normalizeRole(assignedTo) === normalizeRole(userCategory);
  });
  const activeTask = currentAssignedSteps.find(ws => {
    const st = project.steps.find(ps => ps.stepCode === ws.code)?.status;
    if (st === StepStatus.YES) return false;
    if (isStepLocked(project, ws.code)) return false;
    return true;
  });

  return (
    <div className="group bg-white rounded-xl border border-slate-200 p-5 hover:border-primary/30 hover:shadow-md transition-all flex items-center justify-between">
      <div className="flex items-center gap-6">
        <div className="w-12 h-12 bg-primary/10 text-primary rounded-xl flex items-center justify-center font-bold text-lg">
          {project.customerName.charAt(0)}
        </div>
        <div>
          <h3 className="font-bold text-slate-800 text-lg group-hover:text-primary transition-colors">{project.customerName}</h3>
          <div className="flex items-center gap-3 mt-1">
            <span className="text-xs px-2 py-0.5 bg-slate-100 text-slate-600 rounded">{project.id}</span>
            <span className="text-xs text-slate-400">{project.city}, {project.state}</span>
            <span className="text-xs font-semibold text-emerald-600">{project.capacityKW} kW System</span>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-8">
        <div className="text-right">
          <p className="text-[10px] text-slate-400 uppercase font-bold tracking-wider mb-1">Active Task</p>
          <div className="flex items-center gap-2 justify-end">
            {activeTask ? (
              <>
                <span className="text-sm font-medium text-slate-700">
                  {project.executionStatus === 'COMPLETED' && activeTask.code === 'plant_inspection'
                    ? 'Inspection Required'
                    : activeTask.name}
                </span>
                <span className={`w-2 h-2 rounded-full ${activeTask.blockingType === BlockingType.RED || project.executionStatus === 'COMPLETED' ? 'bg-red-500 animate-pulse' : 'bg-green-500'}`} />
              </>
            ) : (
              <span className="text-sm font-medium text-emerald-600">Pending Downstream</span>
            )}
          </div>
        </div>

        <button
          onClick={onSelect}
          className="px-4 py-2 bg-primary text-white text-sm font-semibold rounded-lg hover:bg-primary/90 transition-colors flex items-center gap-2"
        >
          Open Project <ArrowRight size={16} />
        </button>
      </div>
    </div>
  );
};

const CheckCircle: React.FC<{ size?: number; className?: string }> = ({ size = 20, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /><polyline points="22 4 12 14.01 9 11.01" />
  </svg>
);
