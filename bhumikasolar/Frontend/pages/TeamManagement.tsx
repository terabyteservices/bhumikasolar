import React, { useEffect, useRef, useState } from 'react';
import { Search, Plus, Users, UserPlus, Edit, Trash2, X, AlertCircle, ChevronDown } from 'lucide-react';
import { apiFetch } from '../services/apiClient';
import { UserRole, Employee, StateLocation } from '../types';

interface Team {
  id: string;
  name: string;
  city: string;
  state?: string;
  isActive: boolean;
  members?: TeamMember[];
}

interface TeamMember {
  id: string;
  userId: string;
  name: string;
  role: string;
  status: string;
}

interface CityState {
  id: string;
  city: string;
  state: string;
  team: string;
  status: string;
}

interface Assignment {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  role: string;
  state: string;
  city: string;
  agentCategories: string[];
  teamId: string;
  teamName: string;
}

export const TeamManagement: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'assign' | 'add'>('assign');
  const [teams, setTeams] = useState<Team[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [cityStates, setCityStates] = useState<CityState[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Assign Team Modal State
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [selectedEmployee, setSelectedEmployee] = useState<Employee | null>(null);

  // Add Team Modal State
  const [showAddTeamModal, setShowAddTeamModal] = useState(false);
  const [newTeamName, setNewTeamName] = useState('');
  const [newTeamCity, setNewTeamCity] = useState('');
  const [newTeamState, setNewTeamState] = useState('');
  const [addingTeam, setAddingTeam] = useState(false);
  const [addTeamError, setAddTeamError] = useState('');
  const [editingTeam, setEditingTeam] = useState<Team | null>(null);
  const [showEditTeamModal, setShowEditTeamModal] = useState(false);
  const [editTeamName, setEditTeamName] = useState('');
  const [editTeamCity, setEditTeamCity] = useState('');
  const [editTeamState, setEditTeamState] = useState('');
  const [updatingTeam, setUpdatingTeam] = useState(false);

  // City/State Modal State
  const [showCityStateModal, setShowCityStateModal] = useState(false);
  const [newCity, setNewCity] = useState('');
  const [newState, setNewState] = useState('');
  const [cityStateTeam, setCityStateTeam] = useState('');

  // Assign Details State
  const [assignStates, setAssignStates] = useState<string[]>([]);
  const [assignCities, setAssignCities] = useState<string[]>([]);
  const [assignRole, setAssignRole] = useState<UserRole>(UserRole.AGENT);
  const [assignCategories, setAssignCategories] = useState<string[]>([]);
  const [assignCategoryOpen, setAssignCategoryOpen] = useState(false);
  const [assignCategoryPlacement, setAssignCategoryPlacement] = useState<'down' | 'up'>('down');
  const [assignCategoryMaxHeight, setAssignCategoryMaxHeight] = useState<number>(240);
  const [assignTeamIds, setAssignTeamIds] = useState<string[]>([]);
  const [assignError, setAssignError] = useState('');
  const [locations, setLocations] = useState<any[]>([]);
  const [locLoading, setLocLoading] = useState(false);
  const [assignSaving, setAssignSaving] = useState(false);

  const assignCategoryWrapRef = useRef<HTMLDivElement | null>(null);
  const assignCategoryButtonRef = useRef<HTMLButtonElement | null>(null);

  const [addingCityState, setAddingCityState] = useState(false);

  const authToken = localStorage.getItem('auth_token') || '';

  const toast = (message: string, type: 'success' | 'error' | 'info' = 'info') => {
    window.dispatchEvent(new CustomEvent('app-toast', { detail: { message, type } }));
  };

  const loadTeams = async () => {
    if (!authToken) return;
    try {
      setLoading(true);
      const res = await apiFetch('/api/admin/teams', {
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return;
      const t = Array.isArray(data.teams) ? data.teams : [];
      setTeams(t.map((x: any) => ({
        id: String(x.id),
        name: String(x.name),
        city: String(x.city || ''),
        state: x.state ? String(x.state) : undefined,
        isActive: Boolean(x.isActive ?? true)
      })));
    } catch {
      return;
    } finally {
      setLoading(false);
    }
  };

  const loadEmployees = async () => {
    if (!authToken) return;
    try {
      setLoading(true);
      const res = await apiFetch('/api/admin/users', {
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return;
      const e = Array.isArray(data.users) ? data.users : [];
      setEmployees(e.map((u: any) => ({
        id: String(u.id),
        name: String(u.name),
        role: u.role as UserRole,
        city: String(u.city || ''),
        state: u.state ? String(u.state) : undefined,
        cities: Array.isArray(u.cities) ? u.cities.map((x: any) => String(x || '')).filter(Boolean) : undefined,
        states: Array.isArray(u.states) ? u.states.map((x: any) => String(x || '')).filter(Boolean) : undefined,
        teamIds: Array.isArray(u.teamIds) ? u.teamIds.map((x: any) => String(x || '')).filter(Boolean) : undefined,
        agentCategories: Array.isArray(u.agentCategories) ? u.agentCategories.map((x: any) => String(x || '')).filter(Boolean) : undefined,
        mobile: u.mobile ? String(u.mobile) : undefined,
        status: (u.status || 'ACTIVE') as any,
        category: u.agentCategory ? String(u.agentCategory) : undefined,
        email: String(u.email || '')
      })));
    } catch {
      return;
    } finally {
      setLoading(false);
    }
  };

  const loadAssignments = async () => {
    if (!authToken) return;
    try {
      const res = await apiFetch('/api/admin/assignments', {
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setAssignments(data.assignments || []);
      }
    } catch {
      return;
    }
  };

  const loadLocations = async () => {
    if (!authToken) return;
    try {
      setLocLoading(true);
      const res = await apiFetch('/api/admin/locations', {
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return;
      const list = Array.isArray(data.locations) ? data.locations : [];
      setLocations(list.map((l: any) => ({
        id: String(l.id),
        state: String(l.state || ''),
        city: String(l.city || ''),
        isActive: Boolean(l.isActive)
      })));
    } catch {
      return;
    } finally {
      setLocLoading(false);
    }
  };

  useEffect(() => {
    loadTeams();
    loadEmployees();
    loadLocations();
    loadAssignments();
  }, []);

  useEffect(() => {
    if (!assignCategoryOpen) return;

    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (assignCategoryWrapRef.current && !assignCategoryWrapRef.current.contains(target)) {
        setAssignCategoryOpen(false);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAssignCategoryOpen(false);
    };

    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [assignCategoryOpen]);

  const handleAssignTeam = async () => {
    setAssignError('');
    if (!authToken) return;
    if (!selectedEmployee) return;

    if (!assignStates.length || !assignCities.length) {
      setAssignError('Please select state and city.');
      return;
    }

    if (!assignRole) {
      setAssignError('Please select role.');
      return;
    }

    if (assignRole === UserRole.AGENT && !assignCategories.length) {
      setAssignError('Please select agent category.');
      return;
    }

    if (!assignTeamIds.length) {
      setAssignError('Please select at least one team.');
      return;
    }

    try {
      setAssignSaving(true);
      const res = await apiFetch('/api/admin/assignments', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`
        },
        body: JSON.stringify({
          userId: selectedEmployee.id,
          role: assignRole,
          state: assignStates[0] || '',
          city: assignCities[0] || '',
          agentCategories: assignCategories,
          teamId: assignTeamIds[0] || null
        })
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setAssignError(data?.error || 'Failed to assign team');
        return;
      }
      toast('Assignment created successfully', 'success');
      setShowAssignModal(false);
      setSelectedEmployee(null);
      loadAssignments();
    } catch {
      setAssignError('Failed to save assignment');
    } finally {
      setAssignSaving(false);
    }
  };

  const handleDeleteAssignment = async (id: string) => {
    if (!window.confirm('Delete this assignment?')) return;
    try {
      const res = await apiFetch(`/api/admin/assignments/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` }
      });
      if (res.ok) {
        toast('Assignment deleted', 'success');
        loadAssignments();
      }
    } catch {
      toast('Failed to delete', 'error');
    }
  };

  const handleAddTeam = async () => {
    const name = newTeamName.trim();
    const city = newTeamCity.trim();
    const state = newTeamState.trim();

    if (!name || !city || !state) {
      setAddTeamError('Team name, city, and state are required');
      return;
    }

    const duplicate = teams.some(t =>
      t.name.trim().toLowerCase() === name.toLowerCase() &&
      t.city.trim().toLowerCase() === city.toLowerCase()
    );
    if (duplicate) {
      setAddTeamError('A team with this name and city already exists');
      return;
    }

    try {
      setAddingTeam(true);
      setAddTeamError('');
      const res = await apiFetch('/api/admin/teams', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`
        },
        body: JSON.stringify({
          name,
          city,
          state,
          isActive: true
        })
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setAddTeamError(data?.error || 'Failed to create team');
        return;
      }

      toast('Team created successfully', 'success');
      setShowAddTeamModal(false);
      setNewTeamName('');
      setNewTeamCity('');
      setNewTeamState('');
      setAddTeamError('');
      loadTeams();
    } catch {
      setAddTeamError('Failed to create team');
    } finally {
      setAddingTeam(false);
    }
  };

  const handleUpdateTeam = async () => {
    if (!editingTeam || !editTeamName || !editTeamCity) {
      toast('Team name and city are required', 'error');
      return;
    }

    try {
      setUpdatingTeam(true);
      const res = await apiFetch(`/api/admin/teams/${editingTeam.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`
        },
        body: JSON.stringify({
          name: editTeamName,
          city: editTeamCity,
          state: editTeamState,
          isActive: editingTeam.isActive
        })
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast(data?.error || 'Failed to update team', 'error');
        return;
      }

      toast('Team updated successfully', 'success');
      setShowEditTeamModal(false);
      setEditingTeam(null);
      loadTeams();
    } catch {
      toast('Failed to update team', 'error');
    } finally {
      setUpdatingTeam(false);
    }
  };

  const handleAddCityState = async () => {
    if (!newCity || !newState || !cityStateTeam) {
      toast('City, state, and team are required', 'error');
      return;
    }

    try {
      setAddingCityState(true);
      const res = await apiFetch('/api/admin/locations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`
        },
        body: JSON.stringify({
          city: newCity,
          state: newState,
          teamName: cityStateTeam
        })
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast(data?.error || 'Failed to create city/state', 'error');
        return;
      }

      toast('City/State created successfully', 'success');
      setShowCityStateModal(false);
      setNewCity('');
      setNewState('');
      setCityStateTeam('');
      // Load city states again if needed
    } catch {
      toast('Failed to create city/state', 'error');
    } finally {
      setAddingCityState(false);
    }
  };

  const handleDeleteTeam = async (teamId: string) => {
    if (!window.confirm('Are you sure you want to delete this team?')) return;

    try {
      const res = await apiFetch(`/api/admin/teams/${teamId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` }
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast(data?.error || 'Failed to delete team', 'error');
        return;
      }

      toast('Team deleted successfully', 'success');
      loadTeams();
    } catch {
      toast('Failed to delete team', 'error');
    }
  };

  const filteredAssignments = assignments.filter(a =>
    a.userName.toLowerCase().includes(searchQuery.toLowerCase()) ||
    a.role.toLowerCase().includes(searchQuery.toLowerCase()) ||
    a.city.toLowerCase().includes(searchQuery.toLowerCase()) ||
    a.state.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const filteredTeams = teams.filter(team =>
    team.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    team.city.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (team.state && team.state.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  return (
    <div className="space-y-6">
      <div className="bg-white/70 dark:bg-slate-950/40 backdrop-blur-xl p-6 rounded-2xl border border-slate-200/70 dark:border-slate-800/60 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          {/* Left: Title */}
          <div className="flex-shrink-0">
            <h2 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight whitespace-nowrap">Team Management</h2>
          </div>

          {/* Middle: Search Bar */}
          <div className="relative flex-1 max-w-xl mx-auto w-full">
            <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search teams or employees..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-11 pr-4 py-3 bg-white/10 dark:bg-slate-900/40 border border-slate-200/50 dark:border-slate-800/50 rounded-full text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-slate-300 w-full transition-all"
            />
          </div>

          {/* Right: Sub-tab Buttons */}
          <div className="flex-shrink-0">
            <div className="inline-flex items-center gap-1 bg-slate-100/40 dark:bg-slate-900/40 border border-slate-200/50 dark:border-slate-800/50 rounded-[32px] p-1.5 shadow-inner">
              <button
                onClick={() => setActiveTab('assign')}
                className={`px-6 py-2 rounded-[28px] transition-all flex items-center gap-3 ${activeTab === 'assign'
                  ? 'bg-slate-900 dark:bg-slate-800 text-white shadow-2xl shadow-slate-900/40'
                  : 'text-slate-500 dark:text-slate-400 hover:bg-white/60 dark:hover:bg-slate-800/60'
                  }`}
              >
                <UserPlus size={18} className={activeTab === 'assign' ? 'text-white' : 'text-slate-400'} />
                <div className="flex flex-col items-start leading-none gap-0.5">
                  <span className="text-[10px] font-black uppercase tracking-widest opacity-70">Assign Team</span>
                </div>
              </button>
              <button
                onClick={() => setActiveTab('add')}
                className={`px-6 py-2 rounded-[28px] transition-all flex items-center gap-3 ${activeTab === 'add'
                  ? 'bg-slate-900 dark:bg-slate-800 text-white shadow-2xl shadow-slate-900/40'
                  : 'text-slate-500 dark:text-slate-400 hover:bg-white/60 dark:hover:bg-slate-800/60'
                  }`}
              >
                <Users size={18} className={activeTab === 'add' ? 'text-white' : 'text-slate-400'} />
                <div className="flex flex-col items-start leading-none gap-0.5">
                  <span className="text-[10px] font-black uppercase tracking-widest opacity-70">Add Team</span>

                </div>
              </button>
            </div>
          </div>
        </div>
      </div>

      {activeTab === 'assign' && (
        <div className="bg-white/70 dark:bg-slate-950/40 backdrop-blur-xl rounded-2xl border border-slate-200/70 dark:border-slate-800/60 p-6 shadow-sm">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h3 className="text-lg font-black text-slate-800 dark:text-white">Assignments</h3>
              <p className="text-slate-500 dark:text-slate-400 text-sm font-semibold">Manage employee team and regional mappings</p>
            </div>
            <button
              onClick={() => {
                setAssignError('');
                setSelectedEmployee(null);
                setAssignStates([]);
                setAssignCities([]);
                setAssignCategories([]);
                setAssignTeamIds([]);
                setShowAssignModal(true);
              }}
              className="px-5 py-2.5 bg-slate-900 dark:bg-slate-800 text-white text-xs font-black rounded-full hover:bg-slate-800 dark:hover:bg-slate-700 transition-all shadow-xl shadow-slate-900/20 flex items-center gap-2"
            >
              <Plus size={16} strokeWidth={3} />
              Assign Team now
            </button>
          </div>

          <div className="overflow-auto custom-scrollbar max-h-[70vh]" style={{ scrollbarGutter: 'stable', scrollbarWidth: 'thin', scrollbarColor: 'rgba(148,163,184,0.60) transparent' }}>
            <table className="w-full">
              <thead className="sticky top-0 z-10 bg-white/95 dark:bg-slate-900/85 backdrop-blur">
                <tr className="border-b border-slate-200/70 dark:border-slate-700/60">
                  <th className="text-left py-3 px-4 text-xs font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">Employee</th>
                  <th className="text-left py-3 px-4 text-xs font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">State</th>
                  <th className="text-left py-3 px-4 text-xs font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">City</th>
                  <th className="text-left py-3 px-4 text-xs font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">Role</th>
                  <th className="text-left py-3 px-4 text-xs font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">Agent Category</th>
                  <th className="text-left py-3 px-4 text-xs font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">Teams</th>
                  <th className="text-right py-3 px-4 text-xs font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredAssignments.map((a) => (
                  <tr key={a.id} className="border-b border-slate-100/70 dark:border-slate-800/60 hover:bg-white/30 dark:hover:bg-slate-900/30">
                    <td className="py-4 px-4 font-bold text-sm text-slate-800 dark:text-white">
                      {a.userName}
                    </td>
                    <td className="py-4 px-4 text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest">
                      {a.state}
                    </td>
                    <td className="py-4 px-4 text-xs font-bold text-slate-600 dark:text-slate-400">
                      {a.city}
                    </td>
                    <td className="py-4 px-4">
                      <span className="px-2.5 py-1 text-[10px] font-black rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 uppercase tracking-wide">
                        {a.role}
                      </span>
                    </td>
                    <td className="py-4 px-4">
                      <div className="flex flex-wrap gap-1">
                        {(a.agentCategories || []).map((cat, i) => (
                          <span key={i} className="px-2 py-0.5 text-[10px] font-black rounded-md bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 border border-amber-200/50">
                            {cat}
                          </span>
                        ))}
                        {(!a.agentCategories || a.agentCategories.length === 0) && <span className="text-slate-400 text-xs">—</span>}
                      </div>
                    </td>
                    <td className="py-4 px-4">
                      <span className="px-2 py-0.5 text-[10px] font-black rounded-md bg-primary/10 text-primary border border-primary/20">
                        {a.teamName || '—'}
                      </span>
                    </td>
                    <td className="py-4 px-4">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => handleDeleteAssignment(a.id)}
                          className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/10 rounded-xl transition-all"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {filteredAssignments.length === 0 && (
              <div className="text-center py-20">
                <div className="w-16 h-16 bg-slate-100 dark:bg-slate-900 rounded-full flex items-center justify-center mx-auto mb-4">
                  <UserPlus size={32} className="text-slate-400" />
                </div>
                <h3 className="text-lg font-black text-slate-900 dark:text-white">No employees found</h3>
                <p className="text-slate-500 dark:text-slate-400">Try adjusting your search criteria</p>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'add' && (
        <div className="bg-white/70 dark:bg-slate-950/40 backdrop-blur-xl rounded-2xl border border-slate-200/70 dark:border-slate-800/60 p-6 shadow-sm">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h3 className="text-lg font-black text-slate-900 dark:text-white">Teams</h3>
              <p className="text-slate-500 dark:text-slate-400 text-sm font-semibold">Manage your teams</p>
            </div>
            <button
              onClick={() => {
                setShowAddTeamModal(true);
                setAddTeamError('');
              }}
              className="px-5 py-2.5 bg-slate-900 dark:bg-slate-800 text-white text-xs font-black rounded-full hover:bg-slate-800 dark:hover:bg-slate-700 transition-all shadow-xl shadow-slate-900/20 flex items-center gap-2"
            >
              <Plus size={16} strokeWidth={3} />
              Add Team
            </button>
          </div>

          <div className="overflow-auto custom-scrollbar max-h-[70vh]" style={{ scrollbarGutter: 'stable', scrollbarWidth: 'thin', scrollbarColor: 'rgba(148,163,184,0.60) transparent' }}>
            <table className="w-full">
              <thead className="sticky top-0 z-10 bg-white/95 dark:bg-slate-900/85 backdrop-blur">
                <tr className="border-b border-slate-200/70 dark:border-slate-700/60">
                  <th className="text-left py-3 px-4 text-xs font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">Team Name</th>
                  <th className="text-left py-3 px-4 text-xs font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">City</th>
                  <th className="text-left py-3 px-4 text-xs font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">State</th>
                  <th className="text-left py-3 px-4 text-xs font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">Status</th>
                  <th className="text-left py-3 px-4 text-xs font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredTeams.map((team) => (
                  <tr key={team.id} className="border-b border-slate-100/70 dark:border-slate-800/60 hover:bg-white/30 dark:hover:bg-slate-900/30">
                    <td className="py-3 px-4">
                      <span className="text-sm font-bold text-slate-800 dark:text-white uppercase tracking-tight">{team.name}</span>
                    </td>
                    <td className="py-3 px-4 text-sm text-slate-600 dark:text-slate-300">{team.city}</td>
                    <td className="py-3 px-4 text-sm text-slate-600 dark:text-slate-300">{team.state || '—'}</td>
                    <td className="py-3 px-4">
                      <span className={`px-2 py-1 text-xs font-black rounded-lg ${team.isActive
                        ? 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}>
                        {team.isActive ? 'ACTIVE' : 'INACTIVE'}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => {
                            setEditingTeam(team);
                            setEditTeamName(team.name);
                            setEditTeamCity(team.city);
                            setEditTeamState(team.state || '');
                            setShowEditTeamModal(true);
                          }}
                          className="p-1.5 text-slate-400 hover:text-primary hover:bg-primary/5 rounded-lg transition-colors border border-slate-200 dark:border-slate-800"
                        >
                          <Edit size={14} />
                        </button>
                        <button
                          onClick={() => handleDeleteTeam(team.id)}
                          className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-500/5 rounded-lg transition-colors"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {filteredTeams.length === 0 && (
              <div className="text-center py-12">
                <div className="w-16 h-16 bg-slate-900/5 dark:bg-slate-900/40 rounded-full flex items-center justify-center mx-auto mb-4 border border-slate-200/70 dark:border-slate-800/60">
                  <Users size={32} className="text-slate-400" />
                </div>
                <h3 className="text-lg font-black text-slate-900 dark:text-white">No teams found</h3>
                <p className="text-slate-500 dark:text-slate-400">Create your first team to get started</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Assign Team Modal */}
      {showAssignModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-md z-[100] flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/70 dark:border-slate-800/60 w-full max-w-4xl shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="p-6 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-xl font-black text-slate-900 dark:text-white">Assign Details</h3>
                <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">{selectedEmployee?.name || 'Select an employee to begin'}</p>
              </div>
              <button
                onClick={() => {
                  setShowAssignModal(false);
                  setSelectedEmployee(null);
                  setAssignError('');
                }}
                className="w-10 h-10 flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-xl transition-colors"
              >
                <X size={20} />
              </button>
            </div>

            <div className="p-8 space-y-6">
              {assignError && (
                <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800/60 text-red-700 dark:text-red-400 px-4 py-3 rounded-2xl text-sm font-black flex items-center gap-2">
                  <AlertCircle size={18} />
                  {assignError}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div>
                  <label className="block text-xs font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest mb-2">Employee</label>
                  <select
                    value={selectedEmployee?.id || ''}
                    onChange={(e) => {
                      const emp = employees.find(x => x.id === e.target.value);
                      if (emp) {
                        setSelectedEmployee(emp);
                        setAssignRole(emp.role);
                        setAssignStates(emp.states && emp.states.length ? emp.states : (emp.state ? [emp.state] : []));
                        setAssignCities(emp.cities && emp.cities.length ? emp.cities : (emp.city ? [emp.city] : []));
                        setAssignCategories(emp.agentCategories && emp.agentCategories.length ? emp.agentCategories : (emp.agentCategory ? [emp.agentCategory] : []));
                        setAssignTeamIds(emp.teamIds || []);
                      } else {
                        setSelectedEmployee(null);
                      }
                    }}
                    className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/70 rounded-2xl text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all hover:bg-white dark:hover:bg-slate-800"
                  >
                    <option value="">Choose an employee...</option>
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>{emp.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest mb-2">State</label>
                  <select
                    value={assignStates[0] || ''}
                    onChange={(e) => {
                      const s = e.target.value;
                      setAssignStates(s ? [s] : []);
                      setAssignCities([]);
                      setAssignTeamIds([]);
                    }}
                    className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/70 rounded-2xl text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all"
                  >
                    <option value="">Select State</option>
                    {Array.from(new Set(locations.filter(l => l.isActive).map(l => l.state))).sort().map(s => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest mb-2">City</label>
                  <select
                    value={assignCities[0] || ''}
                    onChange={(e) => {
                      const c = e.target.value;
                      setAssignCities(c ? [c] : []);
                      setAssignTeamIds([]);
                    }}
                    disabled={!assignStates.length}
                    className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/70 rounded-2xl text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all disabled:opacity-50"
                  >
                    <option value="">Select City</option>
                    {Array.from(new Set(locations.filter(l => l.isActive && assignStates.includes(l.state)).map(l => l.city))).sort().map(c => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest mb-2">Role</label>
                  <select
                    value={assignRole}
                    onChange={(e) => setAssignRole(e.target.value as UserRole)}
                    className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/70 rounded-2xl text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary/40"
                  >
                    {Object.values(UserRole).map(r => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest mb-2">Agent Category</label>
                  <div ref={assignCategoryWrapRef} className="relative">
                    <button
                      type="button"
                      ref={assignCategoryButtonRef}
                      onClick={() => {
                        if (assignRole !== UserRole.AGENT) return;

                        const nextOpen = !assignCategoryOpen;
                        if (nextOpen) {
                          const rect = assignCategoryButtonRef.current?.getBoundingClientRect();
                          if (rect) {
                            const padding = 16;
                            const spaceBelow = Math.max(0, window.innerHeight - rect.bottom - padding);
                            const spaceAbove = Math.max(0, rect.top - padding);
                            const openUp = spaceBelow < 220 && spaceAbove > spaceBelow;
                            const available = openUp ? spaceAbove : spaceBelow;

                            setAssignCategoryPlacement(openUp ? 'up' : 'down');
                            setAssignCategoryMaxHeight(Math.max(140, Math.min(260, Math.floor(available))));
                          } else {
                            setAssignCategoryPlacement('down');
                            setAssignCategoryMaxHeight(240);
                          }
                        }

                        setAssignCategoryOpen(nextOpen);
                      }}
                      disabled={assignRole !== UserRole.AGENT}
                      className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/70 rounded-2xl text-sm font-semibold text-slate-900 dark:text-white flex items-center justify-between disabled:opacity-50 transition-all hover:bg-white dark:hover:bg-slate-800"
                    >
                      <span className="truncate">
                        {assignCategories.length
                          ? `${assignCategories.length} selected`
                          : 'Select Category'}
                      </span>
                      <ChevronDown size={18} className={`transition-transform duration-200 ${assignCategoryOpen ? 'rotate-180' : ''}`} />
                    </button>
                    {assignCategoryOpen && assignRole === UserRole.AGENT && (
                      <div
                        className={`absolute left-0 z-[110] w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-2 animate-in fade-in ${assignCategoryPlacement === 'up' ? 'bottom-full mb-2' : 'top-full mt-2'}`}
                      >
                        <div className="overflow-y-auto custom-scrollbar" style={{ maxHeight: assignCategoryMaxHeight }}>
                          {['Agent-1', 'Agent-2', 'Agent-3', 'Agent-4', 'Agent-5', 'Agent-6'].map(cat => {
                            const checked = assignCategories.includes(cat);
                            return (
                              <label key={cat} className="flex items-center gap-3 px-3 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-xl cursor-pointer transition-colors">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => {
                                    setAssignCategories(prev => {
                                      if (prev.includes(cat)) return prev.filter(x => x !== cat);
                                      return [...prev, cat];
                                    });
                                  }}
                                  className="w-4 h-4 border-slate-300 text-primary focus:ring-primary"
                                />
                                <span className="text-sm font-semibold text-slate-700 dark:text-slate-300">{cat}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest mb-2">Teams</label>
                  <select
                    value={assignTeamIds[0] || ''}
                    onChange={(e) => {
                      const id = e.target.value;
                      setAssignTeamIds(id ? [id] : []);
                    }}
                    disabled={!assignCities.length}
                    className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/70 rounded-2xl text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all disabled:opacity-50"
                  >
                    <option value="">Select Team</option>
                    {teams.filter(t => t.city === assignCities[0]).map(t => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex gap-4 pt-4">
                <button
                  onClick={() => {
                    setShowAssignModal(false);
                    setSelectedEmployee(null);
                    setAssignError('');
                  }}
                  className="flex-1 px-6 py-4 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-sm font-black rounded-2xl hover:bg-slate-200 dark:hover:bg-slate-700 transition-all"
                >
                  Cancel
                </button>
                <button
                  onClick={handleAssignTeam}
                  disabled={assignSaving || !selectedEmployee}
                  className="flex-1 px-6 py-4 bg-primary text-white text-sm font-black rounded-2xl hover:bg-primary/90 transition-all shadow-xl shadow-primary/25 disabled:opacity-50 flex items-center justify-center gap-3"
                >
                  {assignSaving ? (
                    <div className="w-5 h-5 border-3 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    'Save Assignment'
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Team Modal */}
      {showEditTeamModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/70 dark:border-slate-800/60 p-6 w-full max-w-md">
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-lg font-black text-slate-900 dark:text-white">Edit Team</h3>
              <button
                onClick={() => setShowEditTeamModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 rounded-lg transition-colors"
              >
                <X size={20} />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-black text-slate-700 dark:text-slate-300 mb-2">Team Name</label>
                <input
                  type="text"
                  value={editTeamName}
                  onChange={(e) => setEditTeamName(e.target.value)}
                  placeholder="Enter team name"
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700/70 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>

              <div>
                <label className="block text-sm font-black text-slate-700 dark:text-slate-300 mb-2">City</label>
                <input
                  type="text"
                  value={editTeamCity}
                  onChange={(e) => setEditTeamCity(e.target.value)}
                  placeholder="Enter city"
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700/70 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>

              <div>
                <label className="block text-sm font-black text-slate-700 dark:text-slate-300 mb-2">State</label>
                <input
                  type="text"
                  value={editTeamState}
                  onChange={(e) => setEditTeamState(e.target.value)}
                  placeholder="Enter state"
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700/70 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>

              <div className="flex gap-3 pt-4">
                <button
                  onClick={() => setShowEditTeamModal(false)}
                  className="flex-1 px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-sm font-black rounded-xl hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleUpdateTeam}
                  disabled={updatingTeam || !editTeamName || !editTeamCity}
                  className="flex-1 px-4 py-2 bg-primary text-white text-sm font-black rounded-xl hover:bg-primary/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  {updatingTeam ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                      Updating...
                    </>
                  ) : (
                    'Update Team'
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add Team Modal */}
      {showAddTeamModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/70 dark:border-slate-800/60 p-6 w-full max-w-md">
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-lg font-black text-slate-900 dark:text-white">Add New Team</h3>
              <button
                onClick={() => setShowAddTeamModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 rounded-lg transition-colors"
              >
                <X size={20} />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-black text-slate-700 dark:text-slate-300 mb-2">Team Name</label>
                <input
                  type="text"
                  value={newTeamName}
                  onChange={(e) => setNewTeamName(e.target.value)}
                  placeholder="Enter team name"
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700/70 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>

              <div>
                <label className="block text-sm font-black text-slate-700 dark:text-slate-300 mb-2">City</label>
                <input
                  type="text"
                  value={newTeamCity}
                  onChange={(e) => setNewTeamCity(e.target.value)}
                  placeholder="Enter city"
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700/70 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>

              <div>
                <label className="block text-sm font-black text-slate-700 dark:text-slate-300 mb-2">State</label>
                <input
                  type="text"
                  value={newTeamState}
                  onChange={(e) => setNewTeamState(e.target.value)}
                  placeholder="Enter state"
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700/70 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>

              {addTeamError && (
                <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800/60 text-red-700 dark:text-red-400 px-4 py-3 rounded-2xl text-sm font-black flex items-center gap-2">
                  <AlertCircle size={18} />
                  {addTeamError}
                </div>
              )}

              <div className="flex gap-3 pt-4">
                <button
                  onClick={() => setShowAddTeamModal(false)}
                  className="flex-1 px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-sm font-black rounded-xl hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleAddTeam}
                  disabled={addingTeam || !newTeamName || !newTeamCity || !newTeamState}
                  className="flex-1 px-4 py-2 bg-primary text-white text-sm font-black rounded-xl hover:bg-primary/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  {addingTeam ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                      Adding...
                    </>
                  ) : (
                    'Add Team'
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* City/State Modal */}
      {showCityStateModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/70 dark:border-slate-800/60 p-6 w-full max-w-md">
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-lg font-black text-slate-900 dark:text-white">Add City/State</h3>
              <button
                onClick={() => setShowCityStateModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 rounded-lg transition-colors"
              >
                <X size={20} />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-black text-slate-700 dark:text-slate-300 mb-2">City</label>
                <input
                  type="text"
                  value={newCity}
                  onChange={(e) => setNewCity(e.target.value)}
                  placeholder="Enter city"
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700/70 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>

              <div>
                <label className="block text-sm font-black text-slate-700 dark:text-slate-300 mb-2">State</label>
                <input
                  type="text"
                  value={newState}
                  onChange={(e) => setNewState(e.target.value)}
                  placeholder="Enter state"
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700/70 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>

              <div>
                <label className="block text-sm font-black text-slate-700 dark:text-slate-300 mb-2">Team</label>
                <select
                  value={cityStateTeam}
                  onChange={(e) => setCityStateTeam(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700/70 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary/40"
                >
                  <option value="">Select a team</option>
                  {teams.map((team) => (
                    <option key={team.id} value={team.name}>
                      {team.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex gap-3 pt-4">
                <button
                  onClick={() => setShowCityStateModal(false)}
                  className="flex-1 px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-sm font-black rounded-xl hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleAddCityState}
                  disabled={addingCityState || !newCity || !newState || !cityStateTeam}
                  className="flex-1 px-4 py-2 bg-primary text-white text-sm font-black rounded-xl hover:bg-primary/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  {addingCityState ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                      Adding...
                    </>
                  ) : (
                    'Add City/State'
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
