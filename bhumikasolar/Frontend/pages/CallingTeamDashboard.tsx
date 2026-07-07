import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Employee, Lead, Project, StepStatus, UserRole } from '../types';
import { getWorkflowSteps, getWorkflowStepsForProject, isStepLocked, normalizeStepStatus } from '../services/workflowEngine';
import { Search, Plus, PhoneCall, ArrowRight, FileSpreadsheet, Pencil, Trash2, Briefcase, Info } from 'lucide-react';
import { apiFetch } from '../services/apiClient';

interface CallingTeamDashboardProps {
  projects: Project[];
  onSelectProject: (id: string | null) => void;
  onUpdateProject: (p: Project) => void;
  refreshProjects: () => Promise<void>;
  view: 'dashboard' | 'leads' | 'projects';
}

type LeadExt = Lead & { salesPerson?: string };

const LEAD_SOURCE_OPTIONS = [
  'Reference',
  'Ads (AICC / Agency)',
  'Organic',
  'Newspaper',
  'Indiamart',
  'Justdial',
  'Other',
] as const;

export const CallingTeamDashboard: React.FC<CallingTeamDashboardProps> = ({ projects, onSelectProject, onUpdateProject, refreshProjects, view }) => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const globalQ = String(searchParams.get('q') || '');
  const [searchQuery, setSearchQuery] = useState(globalQ);
  const [statusTab, setStatusTab] = useState<'PENDING' | 'ONGOING' | 'COMPLETED'>('PENDING');
  const [leads, setLeads] = useState<LeadExt[]>([]);
  const [leadLoading, setLeadLoading] = useState(false);
  const [leadError, setLeadError] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newAddress, setNewAddress] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newCity, setNewCity] = useState('');
  const [newState, setNewState] = useState<'Uttarakhand' | 'Uttar Pradesh' | ''>('');
  const [newTeamId, setNewTeamId] = useState('');
  const [newSalesPerson, setNewSalesPerson] = useState('');
  const [newSource, setNewSource] = useState('');
  const [newReferredBy, setNewReferredBy] = useState('');

  const [showEditLead, setShowEditLead] = useState(false);
  const [editLeadId, setEditLeadId] = useState('');
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editCity, setEditCity] = useState('');
  const [editState, setEditState] = useState<'Uttarakhand' | 'Uttar Pradesh' | ''>('');
  const [editTeamId, setEditTeamId] = useState('');
  const [editSource, setEditSource] = useState('');
  const [editSalesPerson, setEditSalesPerson] = useState('');
  const [editReferredBy, setEditReferredBy] = useState('');

  const [referrerUsers, setReferrerUsers] = useState<{ id: string; name: string; role?: string }[]>([]);

  const [leadCityFilter, setLeadCityFilter] = useState('');
  const [leadTeamFilter, setLeadTeamFilter] = useState('');
  const [leadSourceFilter, setLeadSourceFilter] = useState('');

  const authToken = localStorage.getItem('auth_token') || '';

  const isValidEmail = (value: string) => {
    const v = String(value || '').trim();
    if (!v) return false;
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
  };

  const loadReferrerUsers = async () => {
    if (!authToken) return;
    try {
      const res = await apiFetch('/api/users/referrers', {
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setReferrerUsers([]);
        return;
      }
      const list = Array.isArray(data?.users) ? data.users : [];
      setReferrerUsers(
        list
          .map((u: any) => ({ id: String(u.id || ''), name: String(u.name || '').trim(), role: u.role ? String(u.role) : undefined }))
          .filter((u: any) => u.id && u.name)
      );
    } catch {
      setReferrerUsers([]);
    }
  };

  useEffect(() => {
    setSearchQuery(globalQ);
  }, [globalQ]);

  const toast = (message: string, type: 'success' | 'error' | 'info' = 'info') => {
    window.dispatchEvent(new CustomEvent('app-toast', { detail: { message, type } }));
  };

  const isDoneStatus = (status: any) => {
    const st = normalizeStepStatus(status);
    return [StepStatus.YES, StepStatus.SUBMITTED, StepStatus.REDEEM].includes(st);
  };

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [teams, setTeams] = useState<{ id: string; name: string; city: string; state?: string; isActive: boolean }[]>([]);
  const [assignLoading, setAssignLoading] = useState(false);

  const [teamMembers, setTeamMembers] = useState<{ teamId: string; userId: string; name: string; role: UserRole; agentCategory?: string; city?: string; status?: string }[]>([]);
  const [salesPersonDraft, setSalesPersonDraft] = useState<string>('');

  const [showProjectTeamAssign, setShowProjectTeamAssign] = useState(false);
  const [projectTeamAssignProjectId, setProjectTeamAssignProjectId] = useState('');
  const [projectTeamIdDraft, setProjectTeamIdDraft] = useState('');
  const [projectRoleDraft, setProjectRoleDraft] = useState<Record<string, string>>({});
  const [projectTeamAssignError, setProjectTeamAssignError] = useState('');
  const [projectTeamAssignSaving, setProjectTeamAssignSaving] = useState(false);

  const [showProjectDetails, setShowProjectDetails] = useState(false);
  const [projectDetailsData, setProjectDetailsData] = useState<Project | null>(null);

  const [showSurveyDetails, setShowSurveyDetails] = useState(false);

  const openProjectDetails = (p: Project) => {
    setProjectDetailsData(p);
    setShowProjectDetails(true);
  };

  const loadEmployees = async () => {
    setEmployees([]);
    return;
  };

  const loadTeams = async () => {
    if (!authToken) return;
    try {
      setAssignLoading(true);
      const res = await apiFetch('/api/teams', {
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        console.error('Teams API error:', data);
        return;
      }
      const t = Array.isArray(data.teams) ? data.teams : [];
      setTeams(t.map((x: any) => ({
        id: String(x.id || ''),
        name: String(x.name || ''),
        city: String(x.city || ''),
        state: x.state ? String(x.state) : undefined,
        isActive: Boolean(x.isActive ?? true)
      })));
    } catch (e) {
      console.error('Failed to load teams:', e);
      setTeams([]);
    } finally {
      setAssignLoading(false);
    }
  };

  const loadTeamMembers = async (teamId: string) => {
    if (!authToken) return;
    const tid = String(teamId || '').trim();
    if (!tid) {
      setTeamMembers([]);
      return;
    }
    try {
      setAssignLoading(true);
      const res = await apiFetch(`/api/teams/${encodeURIComponent(tid)}/members`, {
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setTeamMembers([]);
        return;
      }
      const m = Array.isArray(data.members) ? data.members : [];
      setTeamMembers(m.map((x: any) => ({
        teamId: String(x.teamId || ''),
        userId: String(x.userId || ''),
        name: String(x.name || ''),
        role: x.role as UserRole,
        agentCategory: x.agentCategory ? String(x.agentCategory) : undefined,
        city: x.city ? String(x.city) : undefined,
        status: x.status ? String(x.status) : undefined
      })));
    } catch (e) {
      console.error('Failed to load team members:', e);
      setTeamMembers([]);
    } finally {
      setAssignLoading(false);
    }
  };

  const assigneeOptions = useMemo(() => {
    const base = ['Agent-1', 'Agent-2', 'Agent-3', 'Agent-4', 'Agent-5', 'Agent-6', 'Accounts', 'Sales', 'Calling-Team', 'Installer'];
    return Array.from(new Set(base));
  }, []);

  const salesOptionsForSelectedTeam = useMemo(() => {
    console.log('DEBUG: teamMembers', teamMembers);
    const options = (teamMembers || [])
      .filter(m => {
        const r = String(m.role || '').toUpperCase().trim();
        // console.log(`DEBUG: Checking member ${m.name}, role=${r}, status=${m.status}`);
        return r === 'SALES_PERSON' || r === 'SALESMAN';
      })
      .filter(m => String(m.status || 'ACTIVE').toUpperCase() === 'ACTIVE')
      .map(m => ({ id: m.userId, name: m.name }))
      .filter(x => String(x.name || '').trim())
      .sort((a, b) => a.name.localeCompare(b.name));
    console.log('DEBUG: salesOptionsForSelectedTeam', options);
    return options;
  }, [teamMembers]);

  const openProjectTeamAssign = async () => {
    setProjectTeamAssignError('');
    if (!authToken) {
      setProjectTeamAssignError('Missing auth token. Please login again.');
      return;
    }
    if (teams.length === 0) await loadTeams();
    if (employees.length === 0) await loadEmployees();

    const first = projects[0]?.id || '';
    const pid = projectTeamAssignProjectId || first;
    setProjectTeamAssignProjectId(pid);
    const p = projects.find(pr => pr.id === pid);
    setProjectTeamIdDraft(String((p as any)?.teamId || ''));
    setProjectRoleDraft({ ...((p as any)?.roleAssignments || {}) });

    const existingSales = String(((p as any)?.roleAssignments || {})?.SALES_PERSON || '').trim();
    setSalesPersonDraft(existingSales);
    const teamId = String((p as any)?.teamId || '');
    if (teamId) await loadTeamMembers(teamId);
    setShowProjectTeamAssign(true);
  };

  const saveProjectTeamAssign = async () => {
    setProjectTeamAssignError('');
    const p = projects.find(pr => pr.id === projectTeamAssignProjectId);
    if (!p) {
      setProjectTeamAssignError('Please select a project.');
      return;
    }
    if (!projectTeamIdDraft) {
      setProjectTeamAssignError('Please select a team.');
      return;
    }

    if (!salesPersonDraft) {
      setProjectTeamAssignError('Please select a Sales Person.');
      return;
    }

    try {
      setProjectTeamAssignSaving(true);
      await onUpdateProject({
        ...p,
        teamId: projectTeamIdDraft,
        salesPerson: salesPersonDraft,
        roleAssignments: { ...(p.roleAssignments || {}), ...(projectRoleDraft || {}), SALES_PERSON: salesPersonDraft }
      });
      setShowProjectTeamAssign(false);
    } catch {
      setProjectTeamAssignError('Failed to save project assignment.');
    } finally {
      setProjectTeamAssignSaving(false);
    }
  };

  const loadLeads = async () => {
    setLeadError('');
    if (!authToken) return;
    try {
      setLeadLoading(true);
      const res = await apiFetch('/api/leads', {
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLeadError(data?.error ? String(data.error) : 'Failed to load leads');
        return;
      }
      const list = Array.isArray(data.leads) ? data.leads : [];
      setLeads(list.map((l: any) => ({
        id: String(l.id),
        name: String(l.name || ''),
        email: l.email ? String(l.email) : undefined,
        address: l.address ? String(l.address) : undefined,
        phone: String(l.phone || ''),
        city: String(l.city || ''),
        teamId: l.teamId ? String(l.teamId) : undefined,
        salesPerson: l.salesPerson ? String(l.salesPerson) : undefined,
        source: String(l.source || ''),
        referredBy: l.referredBy != null ? String(l.referredBy) : null,
        status: (l.status || 'NEW') as any,
        createdAt: String(l.createdAt || '')
      })));
    } catch {
      setLeadError('Failed to load leads.');
    } finally {
      setLeadLoading(false);
    }
  };

  useEffect(() => {
    if (view !== 'leads' && view !== 'dashboard') return;
    loadLeads();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  useEffect(() => {
    if (view !== 'leads') return;
    if (!authToken) return;
    loadTeams();
    loadReferrerUsers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, authToken]);

  const normalizeSourceForApi = (src: string) => {
    const s = String(src || '').trim();
    if (s === 'Referred By') return 'Reference';
    return s || 'Other';
  };

  const leadQueueProjects = useMemo(() => {
    return projects.filter(p => {
      const ws = getWorkflowSteps(p.workflowType);
      const leadStep = ws.find(s => s.code === 'LEAD');
      if (!leadStep) return false;
      const ps = p.steps.find(s => s.stepCode === 'LEAD');
      return ps?.status !== StepStatus.YES;
    });
  }, [projects]);

  const getStartDateText = useCallback((p: Project) => {
    const reg = (p.steps || []).find(s => s.stepCode === 'REG');
    const dt = reg?.updatedAt || p.steps?.[0]?.updatedAt;
    if (!dt) return '—';
    const d = new Date(dt);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString();
  }, []);

  const filteredQueue = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return leadQueueProjects;
    return leadQueueProjects.filter(p => p.customerName.toLowerCase().includes(q) || p.id.toLowerCase().includes(q));
  }, [leadQueueProjects, searchQuery]);

  const allProjectsFiltered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(p =>
      p.customerName.toLowerCase().includes(q)
    );
  }, [projects, searchQuery]);

  const dashboardStats = useMemo(() => {
    const totalProjects = projects.length;
    const q = searchQuery.trim().toLowerCase();
    const city = String(leadCityFilter || '').trim().toLowerCase();
    const teamId = String(leadTeamFilter || '').trim();
    const source = String(leadSourceFilter || '').trim().toLowerCase();

    return leads.filter(l => {
      if (city && String(l.city || '').trim().toLowerCase() !== city) return false;
      if (teamId && String(l.teamId || '') !== teamId) return false;
      if (source && String(l.source || '').trim().toLowerCase() !== source) return false;
      if (!q) return true;
      return (
        String(l.name || '').toLowerCase().includes(q) ||
        String(l.phone || '').toLowerCase().includes(q) ||
        String(l.city || '').toLowerCase().includes(q) ||
        String(l.email || '').toLowerCase().includes(q)
      );
    });
  }, [leads, searchQuery, leadCityFilter, leadTeamFilter, leadSourceFilter]);

  const filteredLeads = dashboardStats;

  const createLead = () => {
    if (!newName) {
      setLeadError('Customer name is required.');
      return;
    }
    if (!newPhone) {
      setLeadError('Customer phone is required.');
      return;
    }
    if (!/^\d{10}$/.test(newPhone)) {
      setLeadError('Customer phone must be exactly 10 digits.');
      return;
    }
    if (!newCity) {
      setLeadError('Customer city is required.');
      return;
    }
    if (!newSource) {
      setLeadError('Customer source is required.');
      return;
    }
    if (!newReferredBy.trim()) {
      setLeadError('Referred By is required.');
      return;
    }
    if (!newEmail) {
      setLeadError('Customer email is required.');
      return;
    }
    if (!isValidEmail(newEmail)) {
      setLeadError('Please enter a valid customer email address.');
      return;
    }
    if (!newTeamId) {
      setLeadError('Team assignment is required.');
      return;
    }
    if (!newSalesPerson) {
      setLeadError('Sales person assignment is required.');
      return;
    }
    if (!authToken) {
      setLeadError('Missing auth token. Please login again.');
      return;
    }

    (async () => {
      setLeadError('');
      try {
        setLeadLoading(true);
        const res = await apiFetch('/api/leads', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`
          },
          body: JSON.stringify({
            name: newName,
            email: newEmail || undefined,
            address: newAddress || undefined,
            phone: newPhone,
            city: newCity || undefined,
            state: newState || undefined,
            teamId: newTeamId,
            salesPerson: newSalesPerson,
            source: normalizeSourceForApi(newSource),
            referredBy: newReferredBy || null
          })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (data?.error === 'Mobile already exists' && data?.existingLead) {
            const existing = data.existingLead;
            setLeadError(`Mobile number already exists for ${existing.name} (${existing.status === 'PROJECT' ? 'Project' : 'Lead'} ID: ${existing.id})`);
          } else {
            setLeadError(data?.error ? String(data.error) : 'Failed to create lead');
          }
          return;
        }
        setShowCreate(false);
        setNewName('');
        setNewEmail('');
        setNewAddress('');
        setNewPhone('');
        setNewCity('');
        setNewState('');
        setNewTeamId('');
        setNewSalesPerson('');
        setNewSource('');
        setNewReferredBy('');
        await loadLeads();
        await refreshProjects();
        if (data?.id) {
          const pid = String(data.id);
          onSelectProject(pid);
          navigate(`/calling/project/${encodeURIComponent(pid)}`);
        }
      } catch {
        setLeadError('Failed to create lead.');
      } finally {
        setLeadLoading(false);
      }
    })();
  };

  const updateLead = (id: string, patch: Partial<LeadExt>) => {
    if (!authToken) {
      setLeadError('Missing auth token. Please login again.');
      return;
    }

    (async () => {
      setLeadError('');
      try {
        setLeadLoading(true);
        const res = await apiFetch(`/api/leads/${encodeURIComponent(id)}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`
          },
          body: JSON.stringify({
            name: patch.name,
            email: patch.email,
            address: patch.address,
            phone: patch.phone,
            city: patch.city,
            state: (patch as any)?.state,
            teamId: patch.teamId,
            salesPerson: patch.salesPerson,
            source: patch.source ? normalizeSourceForApi(String(patch.source)) : undefined,
            referredBy: (patch as any)?.referredBy
          })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (data?.error === 'Mobile already exists' && data?.existingLead) {
            const existing = data.existingLead;
            setLeadError(`Mobile number already exists for ${existing.name} (${existing.status === 'PROJECT' ? 'Project' : 'Lead'} ID: ${existing.id})`);
          } else {
            setLeadError(data?.error ? String(data.error) : 'Failed to update lead');
          }
          return;
        }
        await loadLeads();
        await refreshProjects();
      } catch {
        setLeadError('Failed to update lead.');
      } finally {
        setLeadLoading(false);
      }
    })();
  };

  const openEditLead = async (l: LeadExt) => {
    setEditLeadId(l.id);
    setEditName(l.name || '');
    setEditEmail(l.email || '');
    setEditAddress(l.address || '');
    setEditPhone(l.phone || '');
    setEditCity(l.city || '');
    setEditState((l as any)?.state || '');
    setEditTeamId(l.teamId || '');
    setEditSource(l.source || '');
    setEditSalesPerson(l.salesPerson || '');
    setEditReferredBy((l as any)?.referredBy ? String((l as any).referredBy) : '');

    // Load team members if team is already assigned
    if (l.teamId) {
      await loadTeamMembers(l.teamId);
    }

    setShowEditLead(true);
  };

  const saveEditLead = () => {
    if (!editLeadId) return;

    // Validation for required fields
    if (!editName || !editPhone) {
      setLeadError('Customer name and phone are required.');
      return;
    }
    if (!editTeamId) {
      setLeadError('Team assignment is required.');
      return;
    }
    if (!editSalesPerson) {
      setLeadError('Sales person assignment is required.');
      return;
    }

    if (!editEmail) {
      setLeadError('Customer email is required.');
      return;
    }
    if (!isValidEmail(editEmail)) {
      setLeadError('Please enter a valid customer email address.');
      return;
    }

    updateLead(editLeadId, {
      name: editName,
      email: editEmail,
      address: editAddress,
      phone: editPhone,
      city: editCity,
      teamId: editTeamId,
      salesPerson: editSalesPerson,
      source: normalizeSourceForApi(editSource),
      referredBy: editReferredBy || null,
    } as any);
    setShowEditLead(false);
  };

  const deleteLead = (id: string) => {
    if (!authToken) {
      setLeadError('Missing auth token. Please login again.');
      return;
    }
    if (!window.confirm('Delete this lead permanently? This cannot be undone.')) return;
    (async () => {
      setLeadError('');
      try {
        setLeadLoading(true);
        const res = await apiFetch(`/api/leads/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${authToken}` }
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setLeadError(data?.error ? String(data.error) : 'Failed to delete lead');
          return;
        }
        await loadLeads();
      } catch {
        setLeadError('Failed to delete lead.');
      } finally {
        setLeadLoading(false);
      }
    })();
  };

  const getProjectStatus = (p: Project) => {
    if (p.executionStatus) return p.executionStatus;
    const total = p.steps?.length || 0;
    if (total === 0) return 'PENDING' as const;
    const doneCount = (p.steps || []).filter(s => isDoneStatus((s as any).status)).length;
    if (doneCount === total) return 'COMPLETED' as const;
    if (doneCount === 0) return 'PENDING' as const;
    return 'ONGOING' as const;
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
    allProjectsFiltered.forEach(p => {
      const st = getProjectStatus(p);
      if (st === 'COMPLETED') counts.completed += 1;
      else if (st === 'ONGOING') counts.ongoing += 1;
      else counts.pending += 1;
    });
    return counts;
  }, [allProjectsFiltered]);

  const projectsForTab = useMemo(() => {
    return allProjectsFiltered.filter(p => getProjectStatus(p) === statusTab);
  }, [allProjectsFiltered, statusTab]);

  return (
    <div className="space-y-6">
      <div className="bg-white/70 dark:bg-slate-950/40 backdrop-blur-xl p-6 rounded-2xl border border-slate-200/70 dark:border-slate-800/60 shadow-sm">
        {view === 'leads' ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 items-center gap-6 lg:gap-12">
            <div className="flex justify-start">
              <h2 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">Leads</h2>
            </div>

            <div className="flex justify-center">
              <div className="relative w-full max-w-md">
                <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search leads..."
                  value={searchQuery}
                  onChange={(e) => {
                    const next = String(e.target.value || '');
                    setSearchQuery(next);
                    const p = new URLSearchParams(searchParams);
                    if (next.trim()) p.set('q', next);
                    else p.delete('q');
                    setSearchParams(p, { replace: true });
                  }}
                  className="pl-10 pr-4 py-2 bg-white/70 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-700/70 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-slate-200 w-full"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                onClick={() => {
                  setNewSource('Other');
                  setNewReferredBy('');
                  setShowCreate(true);
                }}
                className="px-4 py-2 rounded-xl bg-primary text-white text-sm font-black hover:bg-primary/90 transition-colors flex items-center justify-center gap-2"
              >
                Add Lead
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 lg:items-center gap-4">
            <div>
              <h2 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                {view === 'dashboard' ? 'Calling Team Dashboard' : 'Projects'}
              </h2>
              {view === 'dashboard' ? (
                <p className="text-slate-500 dark:text-slate-400 text-sm font-semibold">
                  Overview of lead pipeline and project handoff
                </p>
              ) : null}
            </div>

            <div className="relative w-full lg:max-w-[520px] lg:justify-self-center">
              <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder={view === 'projects' ? 'Search by customer name...' : 'Search projects...'}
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

            {view === 'projects' ? (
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
            ) : (
              <div className="hidden lg:block" />
            )}
          </div>
        )}

        {view === 'dashboard' && (
          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white/70 dark:bg-slate-950/40 backdrop-blur-xl rounded-2xl border border-slate-200/70 dark:border-slate-800/60 p-5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-black uppercase tracking-widest">Projects</div>
              <div className="mt-2 text-3xl font-black text-slate-900 dark:text-white">{dashboardStats.totalProjects}</div>
              <div className="mt-2 text-xs text-slate-400">Live</div>
            </div>
            <div className="bg-white/70 dark:bg-slate-950/40 backdrop-blur-xl rounded-2xl border border-slate-200/70 dark:border-slate-800/60 p-5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-black uppercase tracking-widest">Lead Queue</div>
              <div className="mt-2 text-3xl font-black text-slate-900 dark:text-white">{dashboardStats.queueCount}</div>
              <div className="mt-2 text-xs text-slate-400">Pending LEAD step</div>
            </div>
            <div className="bg-white/70 dark:bg-slate-950/40 backdrop-blur-xl rounded-2xl border border-slate-200/70 dark:border-slate-800/60 p-5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-black uppercase tracking-widest">Leads</div>
              <div className="mt-2 text-3xl font-black text-slate-900 dark:text-white">{dashboardStats.totalLeads}</div>
              <div className="mt-2 text-xs text-slate-400">Loaded from CRM</div>
            </div>
            <div className="bg-primary/5 rounded-2xl border border-primary/10 p-5 flex items-center justify-between gap-4">
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-black uppercase tracking-widest">Qualified</div>
                <div className="mt-2 text-3xl font-black text-slate-900 dark:text-white">{dashboardStats.qualified}</div>
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Ready to convert</div>
              </div>
              <div className="w-10 h-10 rounded-2xl bg-primary/10 text-primary flex items-center justify-center border border-primary/15">
                <Briefcase size={18} />
              </div>
            </div>
          </div>
        )}

        {view === 'leads' && null}
      </div>

      {view === 'dashboard' && (
        <div className="grid grid-cols-1 gap-4">
          <div className="bg-white/70 dark:bg-slate-950/40 backdrop-blur-xl rounded-2xl border border-slate-200/70 dark:border-slate-800/60 p-6 shadow-sm">
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-black text-slate-900 dark:text-white">Quick Access</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Open the projects list to work on lead-to-project conversion.</div>
              </div>
              <button
                onClick={() => navigate('/calling/projects')}
                className="px-4 py-2 bg-primary text-white text-sm font-black rounded-xl hover:bg-primary/90 transition-colors flex items-center gap-2"
              >
                Open Projects <FileSpreadsheet size={16} />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4">
            {filteredQueue.length > 0 ? (
              filteredQueue.slice(0, 5).map(p => (
                <div key={p.id} className="bg-white/70 dark:bg-slate-950/40 backdrop-blur-xl rounded-2xl border border-slate-200/70 dark:border-slate-800/60 p-5 flex items-center justify-between shadow-sm">
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 bg-primary/10 text-primary rounded-2xl flex items-center justify-center font-black text-lg ring-1 ring-primary/15">
                      {p.customerName.charAt(0)}
                    </div>
                    <div>
                      <div className="font-black text-slate-900 dark:text-white">{p.customerName}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">Start Date: {getStartDateText(p)}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">{p.city}, {p.state}</div>
                    </div>
                  </div>

                  <button
                    onClick={() => openProjectDetails(p)}
                    className="px-4 py-2 bg-primary text-white text-sm font-black rounded-xl hover:bg-primary/90 transition-colors flex items-center gap-2"
                  >
                    Open <ArrowRight size={16} />
                  </button>
                </div>
              ))
            ) : (
              <div className="bg-white/70 dark:bg-slate-950/40 backdrop-blur-xl rounded-2xl border border-dashed border-slate-300/70 dark:border-slate-700/60 p-12 text-center">
                <div className="w-16 h-16 bg-slate-900/5 dark:bg-slate-900/40 rounded-full flex items-center justify-center mx-auto mb-4 border border-slate-200/70 dark:border-slate-800/60">
                  <PhoneCall size={32} className="text-slate-400" />
                </div>
                <h3 className="text-lg font-black text-slate-900 dark:text-white">No pending lead tasks</h3>
                <p className="text-slate-500 dark:text-slate-400">Nothing is currently waiting on Calling Team in the workflow.</p>
              </div>
            )}
          </div>
        </div>
      )}

      {view === 'projects' && (
        <div className="grid grid-cols-1 gap-5">
          {projectsForTab.map(p => {
            const total = p.steps?.length || 0;
            const doneCount = (p.steps || []).filter(s => isDoneStatus((s as any).status)).length;
            const pct = total > 0 ? Math.round((doneCount / total) * 100) : 0;
            const hasIssue = (p.steps || []).some(s => normalizeStepStatus((s as any).status) === StepStatus.ISSUE);
            const status = p.executionStatus || (total > 0 && doneCount === total ? 'COMPLETED' : hasIssue ? 'ISSUE' : doneCount > 0 ? 'ONGOING' : 'PENDING');

            return (
              <div
                key={p.id}
                className="rounded-3xl border border-slate-200/70 dark:border-slate-800/60 bg-white/60 dark:bg-slate-900/40 p-6"
              >
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">{p.customerName}</div>
                    <div className="text-slate-300 dark:text-slate-600">|</div>
                    <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">Start Date: {getStartDateText(p)}</div>
                  </div>

                  <div className="shrink-0 text-right">
                    <div className="flex items-center gap-3 justify-end">
                      <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">{pct}% • {doneCount}/{total} steps</div>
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

                <div className="mt-5">
                  <div className="mt-3 rounded-3xl border border-sky-500/20 bg-sky-950/70 dark:bg-sky-950/50 p-4 overflow-hidden">
                    <div className="mb-4 flex items-center justify-between">
                      <div className="text-[10px] font-black uppercase tracking-widest text-sky-200/85">Timeline</div>
                      <div className={`text-[10px] font-black uppercase tracking-widest ${status === 'COMPLETED' ? 'text-emerald-400' : status === 'ISSUE' ? 'text-rose-400' : status === 'ONGOING' ? 'text-amber-400' : 'text-slate-400'}`}>
                        {status === 'COMPLETED' ? 'Completed' : status === 'ISSUE' ? 'Blocked' : status === 'ONGOING' ? 'Ongoing' : 'Pending'}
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
                          const currentIdx = Math.max(0, steps.findIndex(x => x.stepCode === p.currentStepCode));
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
                        })()}<div className="relative z-10 inline-flex items-start gap-0 px-0">
                          {(p.steps || []).map((s, idx) => {
                            const normStatus = normalizeStepStatus(s.status as any);
                            const isDone = [StepStatus.YES, StepStatus.SUBMITTED, StepStatus.REDEEM].includes(normStatus);
                            const isCurrent = !isStepLocked(p, s.stepCode) && !isDone;
                            const isCompleted = isDone;
                            const isIssue = normStatus === StepStatus.ISSUE;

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
                              : isCurrent
                                ? 'bg-amber-400 ring-amber-400/30 animate-pulse'
                                : isCompleted
                                  ? 'bg-sky-400 ring-sky-400/30'
                                  : 'bg-slate-700 ring-slate-700/20';

                            const labelClass = isIssue
                              ? 'text-rose-200'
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

              </div>
            );
          })}

          {projectsForTab.length === 0 && (
            <div className="rounded-3xl border border-dashed border-slate-300/70 dark:border-slate-700/60 bg-white/60 dark:bg-slate-900/40 p-10 text-center text-slate-500 dark:text-slate-400">
              No projects found.
            </div>
          )}
        </div>
      )}

      {view === 'leads' && (
        <div className="space-y-4">

          <div className="bg-white/70 dark:bg-slate-950/40 backdrop-blur-xl rounded-2xl border border-slate-200/70 dark:border-slate-800/60 p-4 shadow-sm">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400 mb-2">City</label>
                <select value={leadCityFilter} onChange={(e) => setLeadCityFilter(e.target.value)} className="w-full px-3 py-2 border border-slate-200/70 dark:border-slate-700/70 rounded-xl text-sm bg-white/70 dark:bg-slate-900/60 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary/40">
                  <option value="">All</option>
                  {Array.from(new Set(leads.map(l => String(l.city || '').trim()).filter(Boolean))).sort().map(c => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400 mb-2">Team</label>
                <select value={leadTeamFilter} onChange={(e) => setLeadTeamFilter(e.target.value)} className="w-full px-3 py-2 border border-slate-200/70 dark:border-slate-700/70 rounded-xl text-sm bg-white/70 dark:bg-slate-900/60 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary/40">
                  <option value="">All</option>
                  {teams.filter(t => t.isActive).map(t => (
                    <option key={t.id} value={String(t.id)}>{t.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400 mb-2">Source</label>
                <select value={leadSourceFilter} onChange={(e) => setLeadSourceFilter(e.target.value)} className="w-full px-3 py-2 border border-slate-200/70 dark:border-slate-700/70 rounded-xl text-sm bg-white/70 dark:bg-slate-900/60 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary/40">
                  <option value="">All</option>
                  {LEAD_SOURCE_OPTIONS.map(s => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="bg-white/70 dark:bg-slate-950/40 backdrop-blur-xl rounded-2xl border border-slate-200/70 dark:border-slate-800/60 overflow-hidden shadow-sm">
            <div className="overflow-auto custom-scrollbar max-h-[70vh]" style={{ scrollbarGutter: 'stable', scrollbarWidth: 'thin', scrollbarColor: 'rgba(148,163,184,0.60) transparent' }}>
              <table className="w-full text-left text-sm whitespace-nowrap">
                <thead className="sticky top-0 z-10 bg-slate-100/95 dark:bg-slate-900/90 backdrop-blur text-slate-600 dark:text-slate-200 font-black uppercase tracking-widest text-[10px]">
                  <tr>
                    <th className="px-6 py-4">Customer Name</th>
                    <th className="px-6 py-4">Email</th>
                    <th className="px-6 py-4">City</th>
                    <th className="px-6 py-4">Customer Mobile</th>
                    <th className="px-6 py-4">Team Name</th>
                    <th className="px-6 py-4">Sales Person</th>
                    <th className="px-6 py-4">Source</th>
                    <th className="px-6 py-4">Referred By</th>
                    <th className="px-6 py-4">Date</th>
                    <th className="px-6 py-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/60">
                  {filteredLeads.map((l, idx) => (
                    <tr
                      key={l.id}
                      className={`${idx % 2 === 0
                        ? 'bg-white/60 dark:bg-slate-950/20'
                        : 'bg-slate-50/70 dark:bg-slate-900/30'
                        } hover:bg-primary/5 dark:hover:bg-primary/10 transition-colors`}
                    >
                      <td className="px-6 py-4 text-slate-700 dark:text-slate-200 font-bold">{l.name}</td>
                      <td className="px-6 py-4 text-slate-700 dark:text-slate-200">{(l as any).email || '—'}</td>
                      <td className="px-6 py-4 text-slate-700 dark:text-slate-200">{l.city || '—'}</td>
                      <td className="px-6 py-4 text-slate-700 dark:text-slate-200">{l.phone || '—'}</td>
                      <td className="px-6 py-4 text-slate-700 dark:text-slate-200">
                        {teams.find(t => String(t.id) === String(l.teamId || ''))?.name || 'Unassigned'}
                      </td>
                      <td className="px-6 py-4 text-slate-700 dark:text-slate-200">{l.salesPerson || '—'}</td>
                      <td className="px-6 py-4 text-slate-700 dark:text-slate-200">{l.source || 'Other'}</td>
                      <td className="px-6 py-4 text-slate-700 dark:text-slate-200">{(l as any)?.referredBy || '—'}</td>
                      <td className="px-6 py-4 text-slate-700 dark:text-slate-200">{l.createdAt || '—'}</td>
                      <td className="px-6 py-4 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          <button
                            onClick={() => openEditLead(l)}
                            className="inline-flex items-center justify-center p-2 rounded-xl border border-slate-200 bg-white text-indigo-700 hover:bg-indigo-50 disabled:opacity-30"
                            disabled={leadLoading}
                            title="Edit"
                          >
                            <Pencil size={16} />
                          </button>
                          <button
                            onClick={() => deleteLead(l.id)}
                            className="p-2 rounded-xl text-red-400 hover:text-red-600 hover:bg-rose-50/70 dark:hover:bg-rose-500/10"
                            disabled={leadLoading}
                            title="Delete"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredLeads.length === 0 && (
                    <tr>
                      <td className="px-6 py-10 text-center text-slate-500 dark:text-slate-400" colSpan={9}>{leadLoading ? 'Loading...' : 'No leads found.'}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {showProjectTeamAssign && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setShowProjectTeamAssign(false)} />
          <div className="relative w-full max-w-3xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="p-6 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-800">Assign Project Team & Roles</h3>
              <button onClick={() => setShowProjectTeamAssign(false)} className="text-slate-400 hover:text-slate-700 font-bold">✕</button>
            </div>

            <div className="p-6 space-y-4">
              {projectTeamAssignError && (
                <div className="bg-rose-50 border border-rose-200 text-rose-700 rounded-xl p-4 text-sm font-bold">{projectTeamAssignError}</div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Project</label>
                  <select
                    value={projectTeamAssignProjectId}
                    onChange={(e) => {
                      const pid = e.target.value;
                      setProjectTeamAssignProjectId(pid);
                      const p = projects.find(pr => pr.id === pid);
                      setProjectTeamIdDraft(String((p as any)?.teamId || ''));
                      setProjectRoleDraft({ ...((p as any)?.roleAssignments || {}) });
                    }}
                    className="w-full px-4 py-2 border border-slate-200 rounded-lg"
                  >
                    {projects.map(p => (
                      <option key={p.id} value={p.id}>{p.customerName}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Team</label>
                  <select
                    value={projectTeamIdDraft}
                    onChange={async (e) => {
                      const nextTeamId = e.target.value;
                      setProjectTeamIdDraft(nextTeamId);
                      setSalesPersonDraft('');
                      await loadTeamMembers(nextTeamId);
                    }}
                    className="w-full px-4 py-2 border border-slate-200 rounded-lg"
                  >
                    <option value="">Select team</option>
                    {teams.filter(t => t.isActive).map(t => (
                      <option key={t.id} value={t.id}>{t.name} • {t.city}{t.state ? `, ${t.state}` : ''}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Sales Owner</label>
                  <select
                    value={salesPersonDraft}
                    onChange={(e) => setSalesPersonDraft(e.target.value)}
                    className="w-full px-4 py-2 border border-slate-200 rounded-lg"
                    disabled={!projectTeamIdDraft}
                  >
                    <option value="">Select Sales Person</option>
                    {salesOptionsForSelectedTeam.map(o => (
                      <option key={o.id} value={o.name}>{o.name}</option>
                    ))}
                  </select>
                  {projectTeamIdDraft && salesOptionsForSelectedTeam.length === 0 && (
                    <div className="mt-1 text-[11px] font-bold text-rose-600">No active sales person found for this team.</div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Calling Owner</label>
                  <select
                    value={projectRoleDraft?.CALLING_TEAM || 'Calling-Team'}
                    onChange={(e) => setProjectRoleDraft(prev => ({ ...(prev || {}), CALLING_TEAM: e.target.value }))}
                    className="w-full px-4 py-2 border border-slate-200 rounded-lg"
                  >
                    {assigneeOptions.map(o => (
                      <option key={o} value={o}>{o}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Accounts Owner</label>
                  <select
                    value={projectRoleDraft?.ACCOUNTS || 'Accounts'}
                    onChange={(e) => setProjectRoleDraft(prev => ({ ...(prev || {}), ACCOUNTS: e.target.value }))}
                    className="w-full px-4 py-2 border border-slate-200 rounded-lg"
                  >
                    {assigneeOptions.map(o => (
                      <option key={o} value={o}>{o}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Installer Owner</label>
                  <select
                    value={projectRoleDraft?.INSTALLER || 'Installer'}
                    onChange={(e) => setProjectRoleDraft(prev => ({ ...(prev || {}), INSTALLER: e.target.value }))}
                    className="w-full px-4 py-2 border border-slate-200 rounded-lg"
                  >
                    {assigneeOptions.map(o => (
                      <option key={o} value={o}>{o}</option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Agent Category (if applicable)</label>
                  <select
                    value={projectRoleDraft?.AGENT_CATEGORY || ''}
                    onChange={(e) => setProjectRoleDraft(prev => ({ ...(prev || {}), AGENT_CATEGORY: e.target.value }))}
                    className="w-full px-4 py-2 border border-slate-200 rounded-lg"
                  >
                    <option value="">None</option>
                    {assigneeOptions.filter(x => x.toLowerCase().startsWith('agent-')).map(o => (
                      <option key={o} value={o}>{o}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button onClick={() => setShowProjectTeamAssign(false)} className="px-4 py-2 border border-slate-200 rounded-lg text-sm font-bold">Cancel</button>
                <button onClick={saveProjectTeamAssign} disabled={projectTeamAssignSaving} className="px-4 py-2 bg-slate-900 text-white rounded-lg text-sm font-bold disabled:opacity-50">Save</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setShowCreate(false)} />
          <div className="relative w-full max-w-2xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="p-6 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-800">Create Lead</h3>
              <button onClick={() => setShowCreate(false)} className="text-slate-400 hover:text-slate-700 font-bold">✕</button>
            </div>
            <div className="p-6">
              {leadError && (
                <div className="mb-4 bg-rose-50 dark:bg-rose-500/10 rounded-xl border border-rose-200 dark:border-rose-500/20 p-4 text-sm font-bold text-rose-700 dark:text-rose-200">{leadError}</div>
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">Customer Name</label>
                  <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Enter customer name" className="w-full px-3 py-2 border border-slate-200/70 dark:border-slate-700/70 rounded-xl text-sm bg-white/70 dark:bg-slate-900/60 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary/40" />
                </div>
                <div>
                  <label className="block text-xs font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">Customer Mobile</label>
                  <input
                    value={newPhone}
                    onChange={(e) => {
                      const value = e.target.value.replace(/\D/g, '');
                      setNewPhone(value);
                    }}
                    maxLength={10}
                    placeholder="Enter 10 digit mobile number"
                    className="w-full px-3 py-2 border border-slate-200/70 dark:border-slate-700/70 rounded-xl text-sm bg-white/70 dark:bg-slate-900/60 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                </div>
                <div>
                  <label className="block text-xs font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">Customer Email</label>
                  <input value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder="Enter email address" className="w-full px-3 py-2 border border-slate-200/70 dark:border-slate-700/70 rounded-xl text-sm bg-white/70 dark:bg-slate-900/60 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary/40" />
                </div>
                <div>
                  <label className="block text-xs font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">Customer Address</label>
                  <input value={newAddress} onChange={(e) => setNewAddress(e.target.value)} placeholder="Enter full address" className="w-full px-3 py-2 border border-slate-200/70 dark:border-slate-700/70 rounded-xl text-sm bg-white/70 dark:bg-slate-900/60 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary/40" />
                </div>
                <div>
                  <label className="block text-xs font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">City</label>
                  <input value={newCity} onChange={(e) => setNewCity(e.target.value)} placeholder="Enter city name" className="w-full px-3 py-2 border border-slate-200/70 dark:border-slate-700/70 rounded-xl text-sm bg-white/70 dark:bg-slate-900/60 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary/40" />
                </div>
                <div>
                  <label className="block text-xs font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">State</label>
                  <select value={newState} onChange={(e) => setNewState(e.target.value as any)} className="w-full px-3 py-2 border border-slate-200/70 dark:border-slate-700/70 rounded-xl text-sm bg-white/70 dark:bg-slate-900/60 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary/40">
                    <option value="">Select</option>
                    <option value="Uttarakhand">Uttarakhand</option>
                    <option value="Uttar Pradesh">Uttar Pradesh</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">Assign Team *</label>
                  <select
                    value={newTeamId}
                    onChange={async (e) => {
                      const tid = e.target.value;
                      setNewTeamId(tid);
                      setNewSalesPerson('');
                      if (tid) await loadTeamMembers(tid);
                      else setTeamMembers([]);
                    }}
                    className="w-full px-3 py-2 border border-slate-200/70 dark:border-slate-700/70 rounded-xl text-sm bg-white/70 dark:bg-slate-900/60 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary/40"
                  >
                    <option value="">Select Team</option>
                    {teams.filter(t => t.isActive).map(t => (
                      <option key={t.id} value={t.id}>{t.name} • {t.city}{t.state ? `, ${t.state}` : ''}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">Assign Sales Person *</label>
                  <select
                    value={newSalesPerson}
                    onChange={(e) => setNewSalesPerson(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200/70 dark:border-slate-700/70 rounded-xl text-sm bg-white/70 dark:bg-slate-900/60 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary/40"
                    disabled={!newTeamId}
                  >
                    <option value="">Select Sales Person</option>
                    {salesOptionsForSelectedTeam.map(o => (
                      <option key={o.id} value={o.name}>{o.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">Source</label>
                  <select value={newSource || ''} onChange={(e) => setNewSource(e.target.value || '')} className="w-full px-3 py-2 border border-slate-200/70 dark:border-slate-700/70 rounded-xl text-sm bg-white/70 dark:bg-slate-900/60 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary/40">
                    <option value="">Select</option>
                    {LEAD_SOURCE_OPTIONS.map(s => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">Referred By</label>
                  <select value={newReferredBy} onChange={(e) => setNewReferredBy(e.target.value)} className="w-full px-3 py-2 border border-slate-200/70 dark:border-slate-700/70 rounded-xl text-sm bg-white/70 dark:bg-slate-900/60 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary/40">
                    <option value="">Select employee</option>
                    {referrerUsers.map(u => (
                      <option key={u.id} value={u.name}>{u.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="mt-4 flex items-center justify-end gap-2">
                <button onClick={() => setShowCreate(false)} className="px-4 py-2 text-sm font-black text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-900/60 rounded-xl">Cancel</button>
                <button onClick={createLead} disabled={leadLoading} className="px-4 py-2 bg-slate-900 text-white text-sm font-black rounded-xl hover:bg-primary transition-colors disabled:opacity-50">Create Lead</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showEditLead && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setShowEditLead(false)} />
          <div className="relative w-full max-w-2xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="p-6 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-800">Edit Lead</h3>
              <button onClick={() => setShowEditLead(false)} className="text-slate-400 hover:text-slate-700 font-bold">✕</button>
            </div>
            <div className="p-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-black text-slate-500 uppercase tracking-wider mb-2">Customer Name</label>
                  <input value={editName} onChange={(e) => setEditName(e.target.value)} className="w-full px-3 py-2 border border-slate-200/70 rounded-xl text-sm bg-white/70 text-slate-900 focus:outline-none focus:ring-2 focus:ring-primary/40" />
                </div>
                <div>
                  <label className="block text-xs font-black text-slate-500 uppercase tracking-wider mb-2">Customer Mobile</label>
                  <input value={editPhone} onChange={(e) => setEditPhone(e.target.value)} className="w-full px-3 py-2 border border-slate-200/70 rounded-xl text-sm bg-white/70 text-slate-900 focus:outline-none focus:ring-2 focus:ring-primary/40" />
                </div>
                <div>
                  <label className="block text-xs font-black text-slate-500 uppercase tracking-wider mb-2">Customer Email</label>
                  <input value={editEmail} onChange={(e) => setEditEmail(e.target.value)} className="w-full px-3 py-2 border border-slate-200/70 rounded-xl text-sm bg-white/70 text-slate-900 focus:outline-none focus:ring-2 focus:ring-primary/40" />
                </div>
                <div>
                  <label className="block text-xs font-black text-slate-500 uppercase tracking-wider mb-2">Customer Address</label>
                  <input value={editAddress} onChange={(e) => setEditAddress(e.target.value)} className="w-full px-3 py-2 border border-slate-200/70 rounded-xl text-sm bg-white/70 text-slate-900 focus:outline-none focus:ring-2 focus:ring-primary/40" />
                </div>
                <div>
                  <label className="block text-xs font-black text-slate-500 uppercase tracking-wider mb-2">City</label>
                  <input value={editCity} onChange={(e) => setEditCity(e.target.value)} className="w-full px-3 py-2 border border-slate-200/70 rounded-xl text-sm bg-white/70 text-slate-900 focus:outline-none focus:ring-2 focus:ring-primary/40" />
                </div>
                <div>
                  <label className="block text-xs font-black text-slate-500 uppercase tracking-wider mb-2">State</label>
                  <select value={editState} onChange={(e) => setEditState(e.target.value as any)} className="w-full px-3 py-2 border border-slate-200/70 rounded-xl text-sm bg-white/70 text-slate-900 focus:outline-none focus:ring-2 focus:ring-primary/40">
                    <option value="">Select</option>
                    <option value="Uttarakhand">Uttarakhand</option>
                    <option value="Uttar Pradesh">Uttar Pradesh</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-black text-slate-500 uppercase tracking-wider mb-2">Assign Team *</label>
                  <select value={editTeamId} onChange={async (e) => {
                    const tid = e.target.value;
                    setEditTeamId(tid);
                    setEditSalesPerson('');
                    if (tid) await loadTeamMembers(tid);
                    else setTeamMembers([]);
                  }} className="w-full px-3 py-2 border border-slate-200/70 rounded-xl text-sm bg-white/70 text-slate-900 focus:outline-none focus:ring-2 focus:ring-primary/40">
                    <option value="">Select Team</option>
                    {teams.filter(t => t.isActive).map(t => (
                      <option key={t.id} value={t.id}>{t.name} • {t.city}{t.state ? `, ${t.state}` : ''}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-black text-slate-500 uppercase tracking-wider mb-2">Assign Sales Person *</label>
                  <select
                    value={editSalesPerson}
                    onChange={(e) => setEditSalesPerson(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200/70 rounded-xl text-sm bg-white/70 text-slate-900 focus:outline-none focus:ring-2 focus:ring-primary/40"
                    disabled={!editTeamId}
                  >
                    <option value="">Select Sales Person</option>
                    {salesOptionsForSelectedTeam.map(o => (
                      <option key={o.id} value={o.name}>{o.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-black text-slate-500 uppercase tracking-wider mb-2">Source</label>
                  <select value={editSource || ''} onChange={(e) => setEditSource(e.target.value || '')} className="w-full px-3 py-2 border border-slate-200/70 rounded-xl text-sm bg-white/70 text-slate-900 focus:outline-none focus:ring-2 focus:ring-primary/40">
                    <option value="">Select</option>
                    {LEAD_SOURCE_OPTIONS.map(s => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-black text-slate-500 uppercase tracking-wider mb-2">Referred By</label>
                  <select value={editReferredBy} onChange={(e) => setEditReferredBy(e.target.value)} className="w-full px-3 py-2 border border-slate-200/70 rounded-xl text-sm bg-white/70 text-slate-900 focus:outline-none focus:ring-2 focus:ring-primary/40">
                    <option value="">Select employee</option>
                    {referrerUsers.map(u => (
                      <option key={u.id} value={u.name}>{u.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="mt-4 flex items-center justify-end gap-2">
                <button onClick={() => setShowEditLead(false)} className="px-4 py-2 text-sm font-black text-slate-600 hover:bg-white/60 rounded-xl">Cancel</button>
                <button onClick={saveEditLead} disabled={leadLoading} className="px-4 py-2 bg-slate-900 text-white text-sm font-black rounded-xl hover:bg-primary transition-colors disabled:opacity-50">Save</button>
              </div>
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
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-slate-500 font-bold uppercase tracking-widest text-[10px] sticky top-0 border-b border-slate-200">
                  <tr>
                    <th className="px-6 py-3">Step</th>
                    <th className="px-6 py-3">Status</th>
                    <th className="px-6 py-3">Start Date</th>
                    <th className="px-6 py-3">End Date</th>
                    <th className="px-6 py-3">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {getWorkflowStepsForProject(projectDetailsData).map((step) => {
                    const stepCodeNorm = String(step.code || '').trim().toLowerCase();
                    const ps = projectDetailsData.steps.find(s => String(s.stepCode || '').trim().toLowerCase() === stepCodeNorm);
                    const status = ps?.status || 'PENDING';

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
                          {ps?.remarks ? (
                            <div className="text-xs text-slate-700 italic bg-yellow-50 p-2 rounded border border-yellow-100 inline-block max-w-xs">{ps.remarks}</div>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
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
