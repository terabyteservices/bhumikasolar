import React from 'react';
import { ProjectExecution } from '../types';

interface ProjectTimelineProps {
  execution: ProjectExecution | null | undefined;
}

const timelineSteps = [
  { key: 'site_survey_done', label: 'Site Survey', icon: '📍' },
  { key: 'registration_done', label: 'Registration', icon: '📋' },
  { key: 'ppa_va_prepared', label: 'PPA / VA Document Prepared', icon: '📝' },
  { key: 'ppa_va_notary_done', label: 'PPA / VA Notary + Sign Done', icon: '✍️' },
  { key: 'va_portal_uploaded', label: 'VA Portal Uploaded', icon: '🌐' },
  { key: 'ppa_signed_received', label: 'PPA Signed', icon: '📑' },
  { key: 'ppa_saved_client_folder', label: 'Client Folder', icon: '📁' },
  { key: 'advance_payment_verified', label: 'Advance 10 Verified', icon: '💰' },
  { key: 'meter_paper_ready', label: 'Meter Paper', icon: '📋' },
  { key: 'material_dispatch', label: 'Material Dispatch', icon: '🚚' },
  { key: 'accounts_approval', label: 'Accounts Approval', icon: '✅' },
  { key: 'plant_installation_date', label: 'Installation', icon: '⚡' },
  { key: 'plant_inspection_done', label: 'Inspection', icon: '🔍' },
  { key: 'meter_receipt_generated', label: 'Meter Receipt', icon: '🧾' },
  { key: 'meter_installed', label: 'Meter Installed', icon: '⚡' },
  { key: 'final_payment_received', label: 'Final Payment', icon: '💵' },
  { key: 'inc_details_checked', label: 'INC Checked', icon: '📊' },
  { key: 'jir_submitted', label: 'JIR Submitted', icon: '📤' },
  { key: 'subsidy_redeemed', label: 'Subsidy Redeemed', icon: '🎯' }
];

export const ProjectTimeline: React.FC<ProjectTimelineProps> = ({ execution }) => {
  if (!execution) {
    return (
      <div className="p-4 text-center text-slate-500 dark:text-slate-400">
        <div className="text-sm">No timeline data available</div>
      </div>
    );
  }

  const getStatusColor = (status: string | null) => {
    if (!status) return 'bg-slate-200 text-slate-500 dark:bg-slate-700 dark:text-slate-400';
    if (status === 'Yes') return 'bg-emerald-500 text-white';
    if (status === 'No') return 'bg-slate-500 text-white';
    if (status === 'Later') return 'bg-amber-500 text-white';
    if (status === 'Issue') return 'bg-red-500 text-white';
    if (status === 'Remarks') return 'bg-blue-500 text-white';
    if (status === 'Filled') return 'bg-emerald-500 text-white';
    if (status === 'Submitted') return 'bg-blue-500 text-white';
    if (status === 'Not Filled') return 'bg-slate-200 text-slate-500 dark:bg-slate-700 dark:text-slate-400';
    if (status === 'Not Submitted') return 'bg-slate-200 text-slate-500 dark:bg-slate-700 dark:text-slate-400';
    if (status.includes('Redeem')) return 'bg-purple-500 text-white';
    return 'bg-slate-200 text-slate-500 dark:bg-slate-700 dark:text-slate-400';
  };

  const getStepStatus = (stepKey: string) => {
    const status = execution[stepKey as keyof ProjectExecution];
    return status;
  };

  return (
    <div className="p-4">
      <div className="flex flex-wrap gap-2">
        {timelineSteps.map((step, index) => {
          const status = getStepStatus(step.key);
          const colorClass = getStatusColor(status);
          
          return (
            <div
              key={step.key}
              className={`
                flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs font-medium
                transition-all duration-200 hover:scale-105
                ${colorClass}
              `}
              title={`${step.label}: ${status || 'Not Started'}`}
            >
              <span className="text-xs">{step.icon}</span>
              <span className="hidden sm:inline">{step.label}</span>
              <span className="sm:hidden">{step.label.split(' ')[0]}</span>
              {status === 'Yes' && <span className="text-xs">✓</span>}
              {status === 'Issue' && <span className="text-xs">!</span>}
              {status === 'Later' && <span className="text-xs">⏰</span>}
            </div>
          );
        })}
      </div>
      
      <div className="mt-3 text-xs text-slate-500 dark:text-slate-400">
        <div className="flex flex-wrap gap-4">
          <div className="flex items-center gap-1">
            <div className="w-2 h-2 bg-emerald-500 rounded-full"></div>
            <span>Completed</span>
          </div>
          <div className="flex items-center gap-1">
            <div className="w-2 h-2 bg-slate-500 rounded-full"></div>
            <span>No</span>
          </div>
          <div className="flex items-center gap-1">
            <div className="w-2 h-2 bg-amber-500 rounded-full"></div>
            <span>Later</span>
          </div>
          <div className="flex items-center gap-1">
            <div className="w-2 h-2 bg-red-500 rounded-full"></div>
            <span>Issue</span>
          </div>
          <div className="flex items-center gap-1">
            <div className="w-2 h-2 bg-slate-200 dark:bg-slate-700 rounded-full"></div>
            <span>Not Started</span>
          </div>
        </div>
      </div>
    </div>
  );
};
