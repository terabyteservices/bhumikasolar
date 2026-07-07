
import React, { useEffect, useState } from 'react';
import { Navigate, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import { UserRole, Project, AuditLog } from './types';
import { ensureProjectSteps } from './services/workflowEngine';
import { Layout } from './layouts/MainLayout';
import { AdminDashboard } from './pages/AdminDashboard';
import { ManagerDashboard } from './pages/ManagerDashboard';
import { AgentDashboard } from './pages/AgentDashboard';
import { AgentProjectPage } from './pages/AgentProjectPage';
import { CallingTeamDashboard } from './pages/CallingTeamDashboard';
import { AccountsDashboard } from './pages/AccountsDashboard';
import { TeamManagement } from './pages/TeamManagement';

import { AccountsProjectPage } from './pages/AccountsProjectPage';
import { SalesDashboard } from './pages/SalesDashboard';
import { SalesProjectPage } from './pages/SalesProjectPage';
import { ProjectDetail } from './pages/ProjectDetail';
import { LoginPage } from './pages/LoginPage';
import { ArrowLeft } from 'lucide-react';
import { apiFetch } from './services/apiClient';

function tryGetUserFromToken(): { name: string; role: UserRole; agentCategory?: string } | null {
  const token = localStorage.getItem('auth_token') || '';
  if (!token) return null;
  try {
    const parts = token.split('.');
    if (parts.length < 2) return null;
    const payloadBase64 = parts[1]
      .replace(/-/g, '+')
      .replace(/_/g, '/');
    const payloadJson = decodeURIComponent(
      atob(payloadBase64)
        .split('')
        .map((c) => `%${`00${c.charCodeAt(0).toString(16)}`.slice(-2)}`)
        .join('')
    );
    const payload = JSON.parse(payloadJson);
    const role = payload?.role as UserRole | undefined;
    const name = String(payload?.name || '').trim();
    if (!role || !name) return null;
    return {
      name,
      role,
      agentCategory: payload?.agentCategory ? String(payload.agentCategory) : undefined
    };
  } catch {
    localStorage.removeItem('auth_token');
    return null;
  }
}

function normalizeNameKey(value: any): string {
  return String(value ?? '').trim().toLowerCase();
}

const AgentProjectRoute: React.FC<{
  user: { name: string; role: UserRole; agentCategory?: string };
  projects: Project[];
  activeProjectId: string | null;
  onSelectProject: (id: string | null) => void;
  onUpdateProject: (p: Project) => void;
}> = ({ user, projects, activeProjectId, onSelectProject, onUpdateProject }) => {
  const { projectId } = useParams();
  const navigate = useNavigate();

  useEffect(() => {
    if (projectId) {
      onSelectProject(projectId);
      return;
    }

    onSelectProject(null);
  }, [projectId, onSelectProject]);

  return (
    <AgentDashboard
      user={user}
      projects={projects}
      activeProjectId={activeProjectId}
      onSelectProject={(id) => {
        onSelectProject(id);
        if (id) {
          navigate(`/agent/project/${encodeURIComponent(id)}/workflow`);
        } else {
          navigate('/agent/queue');
        }
      }}
      onUpdateProject={onUpdateProject}
    />
  );
};

const ManagerRoute: React.FC<{
  projects: Project[];
  activeProjectId: string | null;
  onSelectProject: (id: string | null) => void;
  onUpdateProject: (p: Project) => void;
  view: 'dashboard' | 'approvals' | 'projects' | 'delay_alerts';
}> = ({ projects, activeProjectId, onSelectProject, onUpdateProject, view }) => {
  const navigate = useNavigate();

  return (
    <ManagerDashboard
      view={view}
      projects={projects}
      onUpdateProject={onUpdateProject}
      onSelectProject={(id) => {
        onSelectProject(id);
        if (id) {
          navigate(`/manager/project/${encodeURIComponent(id)}`);
        } else if (activeProjectId) {
          navigate('/manager/projects');
        }
      }}
    />
  );
};

const SalesRoute: React.FC<{
  projects: Project[];
  activeProjectId: string | null;
  onSelectProject: (id: string | null) => void;
}> = ({ projects, activeProjectId, onSelectProject }) => {
  const navigate = useNavigate();

  return (
    <SalesDashboard
      projects={projects}
      onSelectProject={(id) => {
        onSelectProject(id);
        if (id) {
          navigate(`/sales/project/${encodeURIComponent(id)}`);
        } else if (activeProjectId) {
          navigate('/sales/queue');
        }
      }}
    />
  );
};

const CallingTeamRoute: React.FC<{
  projects: Project[];
  activeProjectId: string | null;
  onSelectProject: (id: string | null) => void;
  onUpdateProject: (p: Project) => void;
  refreshProjects: () => Promise<void>;
  view: 'dashboard' | 'leads' | 'projects';
}> = ({ projects, activeProjectId, onSelectProject, onUpdateProject, refreshProjects, view }) => {
  const navigate = useNavigate();

  return (
    <CallingTeamDashboard
      projects={projects}
      view={view}
      onUpdateProject={onUpdateProject}
      refreshProjects={refreshProjects}
      onSelectProject={(id) => {
        onSelectProject(id);
        if (id) {
          navigate(`/calling/project/${encodeURIComponent(id)}`);
        } else if (activeProjectId) {
          navigate('/calling/projects');
        }
      }}
    />
  );
};

const AccountsRoute: React.FC<{
  projects: Project[];
  activeProjectId: string | null;
  onSelectProject: (id: string | null) => void;
  onUpdateProject: (p: Project) => void;
  view: 'dashboard' | 'projects' | 'payments';
}> = ({ projects, activeProjectId, onSelectProject, onUpdateProject, view }) => {
  const navigate = useNavigate();

  return (
    <AccountsDashboard
      projects={projects}
      view={view}
      onUpdateProject={onUpdateProject}
      onSelectProject={(id) => {
        onSelectProject(id);
        if (id) {
          navigate(`/accounts/project/${encodeURIComponent(id)}`);
        } else if (activeProjectId) {
          navigate('/accounts/dashboard');
        }
      }}
    />
  );
};

const AgentProjectSectionRoute: React.FC<{
  user: { name: string; role: UserRole; agentCategory?: string };
  projects: Project[];
  onSelectProject: (id: string | null) => void;
  onUpdateProject: (p: Project) => void;
}> = ({ user, projects, onSelectProject, onUpdateProject }) => {
  const { projectId } = useParams();

  useEffect(() => {
    if (projectId) {
      onSelectProject(projectId);
      return;
    }
    onSelectProject(null);
  }, [projectId, onSelectProject]);

  return (
    <AgentProjectPage
      user={user}
      projects={projects}
      onUpdateProject={onUpdateProject}
    />
  );
};

const AdminProjectPage: React.FC<{
  projects: Project[];
  onUpdateProject: (p: Project) => void;
}> = ({ projects, onUpdateProject }) => {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const idRaw = String(projectId || '');
  const id = (() => {
    try {
      return decodeURIComponent(idRaw);
    } catch {
      return idRaw;
    }
  })();
  const project = React.useMemo(() => projects.find(p => p.id === id) || null, [projects, id]);

  // Auto-redirect if project not found
  React.useEffect(() => {
    if (!project && projectId) {
      navigate('/admin/projects', { replace: true });
    }
  }, [project, projectId, navigate]);

  if (!project) {
    return null; // Don't render anything while redirecting
  }

  return (
    <div className="space-y-4">
      <button onClick={() => navigate('/admin/projects')} className="text-sm font-black text-primary hover:underline flex items-center gap-2">
        <ArrowLeft size={16} /> Back
      </button>
      <ProjectDetail
        project={project}
        user={{ name: 'Admin', role: UserRole.ADMIN, agentCategory: 'Admin' }}
        onUpdate={onUpdateProject}
      />
    </div>
  );
};

const ManagerProjectPage: React.FC<{
  projects: Project[];
  onUpdateProject: (p: Project) => void;
}> = ({ projects, onUpdateProject }) => {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const idRaw = String(projectId || '');
  const id = (() => {
    try {
      return decodeURIComponent(idRaw);
    } catch {
      return idRaw;
    }
  })();
  const project = React.useMemo(() => projects.find(p => p.id === id) || null, [projects, id]);

  // Auto-redirect if project not found
  React.useEffect(() => {
    if (!project && projectId) {
      navigate('/manager/projects', { replace: true });
    }
  }, [project, projectId, navigate]);

  if (!project) {
    return null; // Don't render anything while redirecting
  }

  return (
    <div className="space-y-4">
      <button onClick={() => navigate('/manager/projects')} className="text-sm font-black text-primary hover:underline flex items-center gap-2">
        <ArrowLeft size={16} /> Back
      </button>
      <ProjectDetail
        project={project}
        user={{ name: 'Manager', role: UserRole.MANAGER, agentCategory: 'Manager' }}
        onUpdate={onUpdateProject}
      />
    </div>
  );
};

const App: React.FC = () => {
  const [authReady, setAuthReady] = useState(false);
  const [currentUser, setCurrentUser] = useState<{
    name: string;
    role: UserRole;
    agentCategory?: string;
  } | null>(() => tryGetUserFromToken());

  useEffect(() => {
    setAuthReady(true);
  }, []);

  const roleToAssigneeCategory: Partial<Record<UserRole, string>> = {
    [UserRole.CALLING_TEAM]: 'Calling-Team',
    [UserRole.SALES_PERSON]: 'Sales',
    [UserRole.ACCOUNTS]: 'Accounts'
  };

  const [projects, setProjects] = useState<Project[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);

  const salesScopedProjects = React.useMemo(() => {
    if (!currentUser) return projects;
    if (currentUser.role !== UserRole.SALES_PERSON) return projects;

    const me = normalizeNameKey(currentUser.name);
    if (!me) return projects;

    return (projects || []).filter((p: any) => {
      const assigned = normalizeNameKey(p?.salesPerson ?? p?.sales_person ?? p?.sales_person_name);
      if (!assigned) return false;
      return assigned === me;
    });
  }, [currentUser, projects]);

  const [projectsRefreshing, setProjectsRefreshing] = useState(false);

  const refreshProjects = async () => {
    if (!currentUser) return;
    const token = localStorage.getItem('auth_token') || '';
    if (!token) return;
    if (projectsRefreshing) return;
    try {
      setProjectsRefreshing(true);
      const res = await apiFetch('/api/projects', {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const list = Array.isArray((data as any)?.projects) ? (data as any).projects : [];
        setProjects(
          list.map((p: Project) => ({
            ...p,
            pendingRequests: Array.isArray((p as any).pendingRequests) ? (p as any).pendingRequests : [],
            steps: ensureProjectSteps(p)
          }))
        );
      }
    } catch {
      // keep fallback
    } finally {
      setProjectsRefreshing(false);
    }
  };

  useEffect(() => {
    refreshProjects();
  }, [currentUser]);

  useEffect(() => {
    if (!currentUser) return;
    const token = localStorage.getItem('auth_token') || '';
    if (!token) return;

    let cancelled = false;
    const interval = window.setInterval(async () => {
      if (cancelled) return;
      await refreshProjects();
    }, 8000);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [currentUser, projectsRefreshing]);

  const handleLogin = (user: { name: string; role: UserRole; agentCategory?: string }) => {
    setCurrentUser(user);
  };

  const handleLogout = () => {
    setCurrentUser(null);
    setActiveProjectId(null);
    localStorage.removeItem('auth_token');
  };

  const handleRoleChange = (_role: UserRole, _category?: string) => {
    // role switching is now controlled by real users in DB
    setActiveProjectId(null);
  };

  const updateProject = async (updated: Project, opts?: { skipSave?: boolean }) => {
    setProjects(prev => {
      const exists = prev.some(p => p.id === updated.id);
      if (exists) return prev.map(p => (p.id === updated.id ? updated : p));
      return [updated, ...prev];
    });

    if (opts?.skipSave) {
      const newLog: AuditLog = {
        id: Math.random().toString(36).substr(2, 9),
        projectId: updated.id,
        userId: currentUser?.name || 'System',
        userName: currentUser?.name || 'System',
        action: 'Project Updated',
        timestamp: new Date().toISOString(),
        details: 'Modified project workflow or details'
      };
      setAuditLogs(prev => [newLog, ...prev]);
      return;
    }

    const token = localStorage.getItem('auth_token') || '';
    if (token) {
      try {
        const res = await apiFetch(`/api/projects/${updated.id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify(updated)
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          const message = data?.error ? String(data.error) : 'Failed to save project';

          // Revert local optimistic update if backend rejected it.
          setProjects(prev => prev.map(p => (p.id === updated.id ? { ...p } : p)));

          window.dispatchEvent(new CustomEvent('app-toast', { detail: { message, type: 'error' } }));
          console.warn('Failed to save project', updated.id, data);
        }
      } catch {
        console.warn('Failed to save project (network error)', updated.id);
      }
    }

    const newLog: AuditLog = {
      id: Math.random().toString(36).substr(2, 9),
      projectId: updated.id,
      userId: currentUser?.name || 'System',
      userName: currentUser?.name || 'System',
      action: 'Project Updated',
      timestamp: new Date().toISOString(),
      details: 'Modified project workflow or details'
    };
    setAuditLogs(prev => [newLog, ...prev]);
  };

  if (!authReady) {
    return null;
  }

  if (!currentUser) {
    return <LoginPage onLogin={handleLogin} />;
  }

  const defaultPath =
    currentUser.role === UserRole.ADMIN
      ? '/admin/projects'
      : currentUser.role === UserRole.MANAGER
        ? '/manager/projects'
        : currentUser.role === UserRole.CALLING_TEAM
          ? '/calling/leads'
          : currentUser.role === UserRole.SALES_PERSON
            ? '/sales'
            : currentUser.role === UserRole.ACCOUNTS
              ? '/accounts/projects'
              : '/agent';

  const effectiveUser = {
    ...currentUser,
    agentCategory: currentUser.agentCategory || roleToAssigneeCategory[currentUser.role]
  };

  return (
    <Layout
      user={currentUser}
      onRoleChange={handleRoleChange}
      onLogout={handleLogout}
      auditLogs={auditLogs.filter(log => !activeProjectId || log.projectId === activeProjectId)}
      activeProjectId={activeProjectId}
    >
      <Routes>
        <Route path="/" element={<Navigate to={defaultPath} replace />} />

        {currentUser.role === UserRole.ADMIN ? (
          <>
            <Route path="/admin" element={<Navigate to="/admin/projects" replace />} />
            <Route path="/admin/overview" element={<Navigate to="/admin/projects" replace />} />
            <Route path="/admin/projects" element={<AdminDashboard view="projects" projects={projects} onSelectProject={setActiveProjectId} onUpdateProject={updateProject} />} />
            <Route path="/admin/project/:projectId" element={<AdminProjectPage projects={projects} onUpdateProject={updateProject} />} />
            <Route path="/admin/leads" element={<AdminDashboard view="leads" projects={projects} onSelectProject={setActiveProjectId} onUpdateProject={updateProject} />} />
            <Route path="/admin/employees" element={<AdminDashboard view="employees" projects={projects} onSelectProject={setActiveProjectId} onUpdateProject={updateProject} />} />
            <Route path="/admin/team-management" element={<TeamManagement />} />
            <Route path="/admin/materials" element={<AdminDashboard view="materials" projects={projects} onSelectProject={setActiveProjectId} onUpdateProject={updateProject} />} />
            <Route path="/admin/documents" element={<AdminDashboard view="documents" projects={projects} onSelectProject={setActiveProjectId} onUpdateProject={updateProject} />} />
            <Route path="/admin/street-lights" element={<AdminDashboard view="street_lights" projects={projects} onSelectProject={setActiveProjectId} onUpdateProject={updateProject} />} />
            <Route path="/admin/reviews" element={<AdminDashboard view="reviews" projects={projects} onSelectProject={setActiveProjectId} onUpdateProject={updateProject} />} />
            <Route path="/admin/plant-types" element={<AdminDashboard view="plant_types" projects={projects} onSelectProject={setActiveProjectId} onUpdateProject={updateProject} />} />
            <Route path="/admin/workflow" element={<AdminDashboard view="workflow" projects={projects} onSelectProject={setActiveProjectId} onUpdateProject={updateProject} />} />
            <Route path="/admin/mapping" element={<AdminDashboard view="mapping" projects={projects} onSelectProject={setActiveProjectId} onUpdateProject={updateProject} />} />
            <Route path="/admin/finance" element={<AdminDashboard view="finance" projects={projects} onSelectProject={setActiveProjectId} onUpdateProject={updateProject} />} />
            <Route path="/admin/reports" element={<AdminDashboard view="reports" projects={projects} onSelectProject={setActiveProjectId} onUpdateProject={updateProject} />} />
            <Route path="/admin/analytics" element={<AdminDashboard view="analytics" projects={projects} onSelectProject={setActiveProjectId} onUpdateProject={updateProject} />} />
            <Route path="/admin/audit" element={<AdminDashboard view="audit" projects={projects} onSelectProject={setActiveProjectId} onUpdateProject={updateProject} />} />
          </>
        ) : (
          <Route path="/admin/*" element={<Navigate to={defaultPath} replace />} />
        )}

        {currentUser.role === UserRole.MANAGER ? (
          <>
            <Route path="/manager" element={<Navigate to="/manager/projects" replace />} />
            <Route path="/manager/dashboard" element={<Navigate to="/manager/projects" replace />} />
            <Route
              path="/manager/approvals"
              element={
                <ManagerRoute
                  view="approvals"
                  projects={projects}
                  activeProjectId={activeProjectId}
                  onSelectProject={setActiveProjectId}
                  onUpdateProject={updateProject}
                />
              }
            />
            <Route
              path="/manager/projects"
              element={
                <ManagerRoute
                  view="projects"
                  projects={projects}
                  activeProjectId={activeProjectId}
                  onSelectProject={setActiveProjectId}
                  onUpdateProject={updateProject}
                />
              }
            />
            <Route path="/manager/reports" element={<AdminDashboard view="reports" projects={projects} onSelectProject={setActiveProjectId} onUpdateProject={updateProject} />} />
            <Route path="/manager/project/:projectId" element={<ManagerProjectPage projects={projects} onUpdateProject={updateProject} />} />
            <Route
              path="/manager/delay-alerts"
              element={
                <ManagerRoute
                  view="delay_alerts"
                  projects={projects}
                  activeProjectId={activeProjectId}
                  onSelectProject={setActiveProjectId}
                  onUpdateProject={updateProject}
                />
              }
            />
          </>
        ) : (
          <Route path="/manager/*" element={<Navigate to={defaultPath} replace />} />
        )}

        {currentUser.role === UserRole.CALLING_TEAM ? (
          <>
            <Route path="/calling" element={<Navigate to="/calling/leads" replace />} />
            <Route
              path="/calling/dashboard"
              element={<Navigate to="/calling/leads" replace />}
            />
            <Route
              path="/calling/leads"
              element={
                <CallingTeamRoute
                  projects={projects}
                  activeProjectId={activeProjectId}
                  onSelectProject={setActiveProjectId}
                  onUpdateProject={updateProject}
                  refreshProjects={refreshProjects}
                  view="leads"
                />
              }
            />
            <Route
              path="/calling/projects"
              element={
                <CallingTeamRoute
                  projects={projects}
                  activeProjectId={activeProjectId}
                  onSelectProject={setActiveProjectId}
                  onUpdateProject={updateProject}
                  refreshProjects={refreshProjects}
                  view="projects"
                />
              }
            />

          </>
        ) : (
          <Route path="/calling/*" element={<Navigate to={defaultPath} replace />} />
        )}

        {currentUser.role === UserRole.ACCOUNTS ? (
          <>
            <Route path="/accounts" element={<Navigate to="/accounts/projects" replace />} />
            <Route
              path="/accounts/dashboard"
              element={<Navigate to="/accounts/projects" replace />}
            />
            <Route
              path="/accounts/projects"
              element={
                <AccountsRoute
                  projects={projects}
                  activeProjectId={activeProjectId}
                  onSelectProject={setActiveProjectId}
                  onUpdateProject={updateProject}
                  view="projects"
                />
              }
            />
            <Route
              path="/accounts/payments"
              element={
                <AccountsRoute
                  projects={projects}
                  activeProjectId={activeProjectId}
                  onSelectProject={setActiveProjectId}
                  onUpdateProject={updateProject}
                  view="payments"
                />
              }
            />
            <Route
              path="/accounts/project/:projectId"
              element={<AccountsProjectPage projects={projects} onUpdateProject={updateProject} />}
            />
          </>
        ) : (
          <Route path="/accounts/*" element={<Navigate to={defaultPath} replace />} />
        )}

        {currentUser.role === UserRole.SALES_PERSON ? (
          <>
            <Route path="/sales" element={<Navigate to="/sales/queue" replace />} />
            <Route
              path="/sales/*"
              element={
                <SalesRoute
                  projects={salesScopedProjects}
                  activeProjectId={activeProjectId}
                  onSelectProject={setActiveProjectId}
                />
              }
            />
            <Route
              path="/sales/project/:projectId"
              element={<SalesProjectPage user={effectiveUser} projects={salesScopedProjects} onUpdateProject={updateProject} />}
            />
          </>
        ) : (
          <Route path="/sales/*" element={<Navigate to={defaultPath} replace />} />
        )}

        {currentUser.role !== UserRole.ADMIN && currentUser.role !== UserRole.MANAGER && currentUser.role !== UserRole.CALLING_TEAM && currentUser.role !== UserRole.ACCOUNTS && currentUser.role !== UserRole.SALES_PERSON ? (
          <>
            <Route path="/agent" element={<Navigate to="/agent/queue" replace />} />
            <Route
              path="/agent/queue"
              element={
                <AgentProjectRoute
                  user={effectiveUser}
                  projects={projects}
                  activeProjectId={activeProjectId}
                  onSelectProject={setActiveProjectId}
                  onUpdateProject={updateProject}
                />
              }
            />
            <Route
              path="/agent/project/:projectId"
              element={
                <AgentProjectSectionRoute
                  user={effectiveUser}
                  projects={projects}
                  onSelectProject={setActiveProjectId}
                  onUpdateProject={updateProject}
                />
              }
            />
            <Route
              path="/agent/project/:projectId/:section"
              element={
                <AgentProjectSectionRoute
                  user={effectiveUser}
                  projects={projects}
                  onSelectProject={setActiveProjectId}
                  onUpdateProject={updateProject}
                />
              }
            />
          </>
        ) : (
          <Route path="/agent/*" element={<Navigate to={defaultPath} replace />} />
        )}

        <Route path="*" element={<Navigate to={defaultPath} replace />} />
      </Routes>
    </Layout>
  );
};

export default App;
