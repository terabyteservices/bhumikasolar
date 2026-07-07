import React, { useEffect, useState } from 'react';
import { UserRole, AuditLog } from '../types';
import { NavLink, useLocation } from 'react-router-dom';
import { LayoutDashboard, FileText, Settings, History, LogOut, Shield, UserCircle, Briefcase, PhoneCall, UsersRound, ShieldCheck, MapPin, IndianRupee, FileSpreadsheet, BarChart3, Lightbulb, Star, Droplet, Menu, X, FolderOpen, TrendingUp } from 'lucide-react';

interface LayoutProps {
  children: React.ReactNode;
  user: { name: string; role: UserRole; agentCategory?: string };
  onRoleChange: (role: UserRole, category?: string) => void;
  onLogout: () => void;
  auditLogs: AuditLog[];
  activeProjectId?: string | null;
}

export const Layout: React.FC<LayoutProps> = ({ children, user, onRoleChange: _onRoleChange, onLogout, auditLogs, activeProjectId }) => {
  const [isAuditOpen, setIsAuditOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [logoError, setLogoError] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const location = useLocation();

  const [toasts, setToasts] = useState<{ id: string; message: string; type: 'success' | 'error' | 'info' }[]>([]);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem('sidebar_collapsed');
      if (raw === '1') setSidebarCollapsed(true);
      if (raw === '0') setSidebarCollapsed(false);
    } catch {
      return;
    }
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem('sidebar_collapsed', sidebarCollapsed ? '1' : '0');
    } catch {
      return;
    }
  }, [sidebarCollapsed]);

  useEffect(() => {
    const onToast = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail || {};
      const message = String(detail?.message || '').trim();
      if (!message) return;
      const type = (detail?.type === 'success' || detail?.type === 'error' || detail?.type === 'info') ? detail.type : 'info';
      const id = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
      setToasts(prev => [...prev, { id, message, type }]);
      window.setTimeout(() => {
        setToasts(prev => prev.filter(t => t.id !== id));
      }, 2600);
    };

    window.addEventListener('app-toast', onToast as any);
    return () => window.removeEventListener('app-toast', onToast as any);
  }, []);

  const agentProjectBase = activeProjectId ? `/agent/project/${activeProjectId}` : '/agent/queue';
  const salesProjectBase = activeProjectId ? `/sales/project/${activeProjectId}` : '/sales/queue';

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50 dark:bg-slate-900">
      {/* Mobile Menu Overlay */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 bg-slate-900/60 z-40 lg:hidden backdrop-blur-sm"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 ${sidebarCollapsed ? 'w-20 px-3' : 'w-72 px-4'} app-sidebar-bg dark:from-slate-950/60 dark:via-slate-950/40 dark:to-slate-900/40 backdrop-blur-xl border-r border-white/10 dark:border-slate-800/60 flex flex-col py-6 transition-transform duration-300 lg:translate-x-0 lg:static ${sidebarCollapsed ? 'lg:w-20' : 'lg:w-64'} ${mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
      >
        <div className={`flex flex-col items-center gap-3 mb-8 w-full relative ${sidebarCollapsed ? 'px-0' : 'px-2'}`}>
          {/* Mobile Close Button */}
          <button
            onClick={() => setMobileMenuOpen(false)}
            className="absolute top-0 right-0 p-2 text-white/70 hover:text-white lg:hidden"
          >
            <X size={20} />
          </button>

          <div className={`${sidebarCollapsed ? 'w-14 h-14 rounded-xl' : 'w-20 h-20 rounded-2xl'} bg-white flex items-center justify-center shadow-sm border border-slate-200 overflow-hidden`}
          >
            {!logoError ? (
              <img
                src="/logo.png"
                alt="Bhumika Solar"
                className="w-full h-full object-contain"
                onError={() => setLogoError(true)}
              />
            ) : (
              <div className="bg-primary rounded-2xl w-20 h-20 flex items-center justify-center">
                <Shield className="text-white w-5 h-5" />
              </div>
            )}
          </div>
          {!sidebarCollapsed && (
            <div className="flex flex-col items-center">
              <div className="text-white text-lg font-bold leading-none text-center">Bhumi ka Solar</div>
            </div>
          )}
          <div className="w-full border-b border-white/10 dark:border-slate-800/70 pt-2" />
        </div>

        <nav className={`flex-1 w-full space-y-2 overflow-y-auto custom-scrollbar ${sidebarCollapsed ? 'px-0' : 'px-2'}`}>
          {user.role === UserRole.ADMIN ? (
            <>
              {/* <NavLinkItem to="/admin/overview" icon={<LayoutDashboard size={20} />} label="Dashboard" /> */}
              <NavLinkItem to="/admin/projects" icon={<FileSpreadsheet size={20} />} label="Projects" collapsed={sidebarCollapsed} />
              <NavLinkItem to="/admin/employees" icon={<UsersRound size={20} />} label="Employee Management" collapsed={sidebarCollapsed} />
              <NavLinkItem to="/admin/mapping" icon={<MapPin size={20} />} label="Team Management" collapsed={sidebarCollapsed} />
              <NavLinkItem to="/admin/materials" icon={<FileText size={20} />} label="Quotation Calculation" collapsed={sidebarCollapsed} />
              <NavLinkItem to="/admin/documents" icon={<FolderOpen size={20} />} label="Documents" collapsed={sidebarCollapsed} />
              <NavLinkItem to="/admin/reviews" icon={<Star size={20} />} label="Reviews" collapsed={sidebarCollapsed} />
              <NavLinkItem to="/admin/reports" icon={<BarChart3 size={20} />} label="Project Status Report" collapsed={sidebarCollapsed} />
            </>
          ) : user.role === UserRole.MANAGER ? (
            <>
              <NavLinkItem to="/manager/projects" icon={<FileSpreadsheet size={20} />} label="Projects" collapsed={sidebarCollapsed} />
              <NavLinkItem to="/manager/approvals" icon={<Briefcase size={20} />} label="Approvals" collapsed={sidebarCollapsed} />
              <NavLinkItem to="/manager/reports" icon={<BarChart3 size={20} />} label="Project Status Report" collapsed={sidebarCollapsed} />
            </>
          ) : user.role === UserRole.CALLING_TEAM ? (
            <>
              {/* <NavLinkItem to="/calling/dashboard" icon={<LayoutDashboard size={20} />} label="Dashboard" /> */}
              <NavLinkItem to="/calling/leads" icon={<PhoneCall size={20} />} label="Leads" collapsed={sidebarCollapsed} />
              <NavLinkItem to="/calling/projects" icon={<FileSpreadsheet size={20} />} label="Projects" collapsed={sidebarCollapsed} />
            </>
          ) : user.role === UserRole.ACCOUNTS ? (
            <>
              <NavLinkItem to="/accounts/projects" icon={<FileSpreadsheet size={20} />} label="Projects" collapsed={sidebarCollapsed} />
              <NavLinkItem to="/accounts/payments" icon={<IndianRupee size={20} />} label="Payments" collapsed={sidebarCollapsed} />
            </>
          ) : user.role === UserRole.SALES_PERSON ? (
            <>
              <NavLinkItem to="/sales/queue" icon={<LayoutDashboard size={20} />} label="Sales Queue" collapsed={sidebarCollapsed} />
              <NavLinkItem to={salesProjectBase} icon={<History size={20} />} label="Project" collapsed={sidebarCollapsed} />
            </>
          ) : (
            <>
              <NavLinkItem to="/agent/queue" icon={<LayoutDashboard size={20} />} label="Assigned Queue" collapsed={sidebarCollapsed} />
              <NavLinkItem to={`${agentProjectBase}/workflow`} icon={<History size={20} />} label="Workflow" collapsed={sidebarCollapsed} />
              <NavLinkItem to={`${agentProjectBase}/quotation`} icon={<FileText size={20} />} label="Quotation" collapsed={sidebarCollapsed} />
              <NavLinkItem to={`${agentProjectBase}/documents`} icon={<Settings size={20} />} label="Documents" collapsed={sidebarCollapsed} />
            </>
          )}
        </nav>

        <div className="w-full mt-auto space-y-4 pt-4">
          <div className="w-full border-t border-white/10 dark:border-slate-800 pt-4">
            {sidebarCollapsed ? (
              <div className="flex flex-col items-center gap-2 px-0">
                <div
                  className="size-10 rounded-full bg-white/10 dark:bg-slate-800 border border-white/10 dark:border-slate-700 flex items-center justify-center font-bold text-sm text-white dark:text-slate-200"
                  title={user.name}
                >
                  {user.name.charAt(0)}
                </div>
                <button
                  onClick={onLogout}
                  className="size-10 rounded-full flex items-center justify-center text-red-200 hover:bg-white/10 dark:hover:bg-slate-800"
                  title="Logout"
                >
                  <LogOut size={18} />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-3 px-2">
                <div className="size-10 rounded-full bg-white/10 dark:bg-slate-800 border border-white/10 dark:border-slate-700 flex items-center justify-center font-bold text-sm text-white dark:text-slate-200 shrink-0">
                  {user.name.charAt(0)}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold leading-none truncate text-white dark:text-slate-100">{user.name}</p>
                  <p className="text-[10px] text-white/70 dark:text-slate-400 font-medium uppercase tracking-tighter truncate">{user.role}{user.agentCategory ? ` / ${user.agentCategory}` : ''}</p>
                </div>
                <button onClick={onLogout} className="size-10 rounded-full flex items-center justify-center text-red-200 hover:bg-white/10 dark:hover:bg-slate-800 shrink-0" title="Logout">
                  <LogOut size={18} />
                </button>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col overflow-hidden min-w-0">
        <div className="fixed top-6 right-6 z-[100] space-y-3 pointer-events-none">
          {toasts.map(t => (
            <div
              key={t.id}
              className={`pointer-events-auto min-w-[280px] max-w-[420px] rounded-2xl border px-4 py-3 shadow-lg backdrop-blur-xl text-sm font-bold transition-all ${t.type === 'success'
                ? 'bg-emerald-50/90 border-emerald-200 text-emerald-800'
                : t.type === 'error'
                  ? 'bg-rose-50/90 border-rose-200 text-rose-800'
                  : 'bg-slate-50/90 border-slate-200 text-slate-800'
                }`}
            >
              {t.message}
            </div>
          ))}
        </div>

        <header className="h-16 lg:h-20 sticky top-0 z-40 app-header-bg dark:from-slate-950/60 dark:via-slate-950/40 dark:to-slate-900/40 backdrop-blur-xl border-b border-white/10 dark:border-slate-800/60 px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 flex-1 min-w-0">
            {/* Mobile Menu Toggle */}
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden text-white/80 hover:text-white p-1"
            >
              <Menu size={24} />
            </button>

            <button
              type="button"
              onClick={() => setSidebarCollapsed(v => !v)}
              className="hidden lg:inline-flex size-10 rounded-full items-center justify-center text-white/80 hover:bg-white/10 transition-colors"
              title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              <Menu size={20} />
            </button>
          </div>

          <div className="flex items-center gap-2 lg:gap-4 shink-0">
            <button
              onClick={() => setIsAuditOpen(!isAuditOpen)}
              className="size-10 rounded-full flex items-center justify-center text-white/80 hover:bg-white/10 transition-colors"
              title="Audit"
            >
              <History size={20} />
            </button>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto">
          <div className="p-4 lg:p-8 space-y-6 lg:space-y-8 max-w-7xl mx-auto w-full min-h-full flex flex-col">
            {children}
          </div>
        </div>

        {/* Audit Sidebar */}
        <div className={`fixed inset-y-0 right-0 w-80 bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl transition-transform duration-300 transform z-50 ${isAuditOpen ? 'translate-x-0' : 'translate-x-full'}`}>
          <div className="p-6 h-full flex flex-col">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-lg font-bold flex items-center gap-2">
                <History size={20} className="text-primary" />
                Audit Trail
              </h2>
              <button onClick={() => setIsAuditOpen(false)} className="text-slate-500 hover:text-slate-900 dark:hover:text-white">✕</button>
            </div>
            <div className="flex-1 overflow-y-auto space-y-4 pr-2 custom-scrollbar">
              {auditLogs.length > 0 ? auditLogs.map((log) => (
                <div key={log.id} className="p-3 bg-slate-50 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 text-xs">
                  <div className="flex justify-between items-start mb-1">
                    <span className="font-bold text-primary">{log.action}</span>
                    <span className="text-slate-400">{new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                  </div>
                  <p className="text-slate-700 dark:text-slate-200 mb-1">{log.details}</p>
                  <div className="flex items-center gap-1 text-[10px] text-slate-400">
                    <UserCircle size={10} /> {log.userName}
                  </div>
                </div>
              )) : (
                <p className="text-center text-slate-400 text-sm italic">No recent logs</p>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};

const NavLinkItem: React.FC<{ to: string; icon: React.ReactNode; label: string; collapsed?: boolean }> = ({ to, icon, label, collapsed }) => (
  <NavLink
    to={to}
    className={({ isActive }) =>
      `w-full flex items-center ${collapsed ? 'justify-center' : 'justify-start gap-4'} px-3 py-3 rounded-xl transition-colors ${isActive
        ? 'bg-white/12 text-white shadow-sm border border-white/15'
        : 'text-white/75 hover:bg-white/10'
      }`
    }
    end
    title={collapsed ? label : undefined}
  >
    <span className="flex items-center justify-center shrink-0">
      {icon}
    </span>
    {!collapsed && <p className="font-medium text-sm truncate">{label}</p>}
  </NavLink>
);
