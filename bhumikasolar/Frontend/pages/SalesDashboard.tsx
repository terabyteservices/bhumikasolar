import React, { useMemo, useState } from 'react';
import { Project, StepStatus } from '../types';
import { getWorkflowSteps } from '../services/workflowEngine';
import { useSearchParams } from 'react-router-dom';
import { Search, ArrowRight, Briefcase } from 'lucide-react';

interface SalesDashboardProps {
  projects: Project[];
  onSelectProject: (id: string | null) => void;
}

export const SalesDashboard: React.FC<SalesDashboardProps> = ({ projects, onSelectProject }) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const globalQ = String(searchParams.get('q') || '');
  const [searchQuery, setSearchQuery] = useState(globalQ);

  React.useEffect(() => {
    setSearchQuery(globalQ);
  }, [globalQ]);

  const salesQueueProjects = useMemo(() => {
    return projects.filter(p => {
      const wf = getWorkflowSteps(p.workflowType);
      const salesSteps = wf.filter(s => s.responsibleRole === 'Sales').map(s => s.code);
      if (salesSteps.length === 0) return false;
      return salesSteps.some(code => p.steps.find(ps => ps.stepCode === code)?.status !== StepStatus.YES);
    });
  }, [projects]);

  const filteredQueue = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return salesQueueProjects;
    return salesQueueProjects.filter(p => p.customerName.toLowerCase().includes(q) || p.id.toLowerCase().includes(q));
  }, [salesQueueProjects, searchQuery]);

  return (
    <div className="space-y-6">
      <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-slate-800">Sales</h2>
            <p className="text-slate-500">Registration + documents collection queue</p>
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
                className="pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 w-72"
              />
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4">
        {filteredQueue.length > 0 ? (
          filteredQueue.map(p => (
            <div key={p.id} className="bg-white rounded-xl border border-slate-200 p-5 flex items-center justify-between">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-primary/10 text-primary rounded-xl flex items-center justify-center">
                  <Briefcase size={22} />
                </div>
                <div>
                  <div className="font-bold text-slate-800">{p.customerName}</div>
                  <div className="text-xs text-slate-500">{p.city}, {p.state}</div>
                </div>
              </div>

              <button
                onClick={() => onSelectProject(p.id)}
                className="px-4 py-2 bg-primary text-white text-sm font-semibold rounded-lg hover:bg-primary/90 transition-colors flex items-center gap-2"
              >
                Open <ArrowRight size={16} />
              </button>
            </div>
          ))
        ) : (
          <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-12 text-center">
            <div className="w-16 h-16 bg-slate-50 rounded-full flex items-center justify-center mx-auto mb-4">
              <Briefcase size={32} className="text-slate-300" />
            </div>
            <h3 className="text-lg font-medium text-slate-900">Queue is clear</h3>
            <p className="text-slate-500">No pending Sales steps in workflow right now.</p>
          </div>
        )}
      </div>
    </div>
  );
};
