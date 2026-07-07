import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { UserRole, Employee, Project, StepStatus, Lead } from '../types';
import {
  Search, Plus, PhoneCall, ArrowRight, FileSpreadsheet, Pencil, Trash2, Briefcase,
  MapPin, Mail, User, Shield, CheckCircle, XCircle, BarChart3, TrendingUp, Users,
  AlertCircle, Settings2, ShieldCheck, Filter, Download, ChevronRight,
  IndianRupee, PieChart, Calendar, Box, Eye, EyeOff, Star, Info, ChevronDown, RefreshCw,
} from 'lucide-react';
import { apiFetch, apiUrl } from '../services/apiClient';
import { isStepLocked, ensureProjectSteps, getWorkflowSteps, getWorkflowStepsForProject, normalizeStepStatus } from '../services/workflowEngine';
import { ensureClientFolder } from '../services/documentService';
import { calculateQuotationTotals } from '../services/quotationCalc';

interface AdminDashboardProps {
  projects: Project[];
  onSelectProject: (id: string) => void;
  view: AdminView;
  onUpdateProject?: (p: Project) => void;
}

type AdminView = 'overview' | 'projects' | 'leads' | 'employees' | 'materials' | 'street_lights' | 'reviews' | 'plant_types' | 'workflow' | 'mapping' | 'finance' | 'reports' | 'analytics' | 'audit' | 'documents';

type ReviewRow = { id: number; customerName: string; rating: number; reviewText: string; imageData?: string | null; isActive: boolean; createdAt?: string };

type AdminStructuresResponse = { tableName?: string; columns?: string[]; rows?: Record<string, any>[] };

type ProjectReportStatus = 'PENDING' | 'ONGOING' | 'COMPLETED';

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ projects, onSelectProject, view, onUpdateProject }) => {
  const navigate = useNavigate();
  const prettyCategory = useCallback((value: any) => {
    const raw = String(value ?? '').trim();
    const u = raw
      .toUpperCase()
      .replaceAll('/', ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (u === 'ATTA CHAKKI' || u === 'ATA CHAKKI' || u === 'AATA CHAKKI' || u === 'ATTA ATA CHAKKI') return 'Atta Chakki';
    return raw;
  }, []);
  const toast = (message: string, type: 'success' | 'error' | 'info' = 'info') => {
    window.dispatchEvent(new CustomEvent('app-toast', { detail: { message, type } }));
  };

  const isDoneStatus = useCallback((status: any) => {
    const s = normalizeStepStatus(status);
    return [StepStatus.YES, StepStatus.SUBMITTED, StepStatus.REDEEM].includes(s);
  }, []);

  const [searchParams] = useSearchParams();
  const globalSearchQuery = searchParams.get('q') || '';

  const authToken = localStorage.getItem('auth_token') || '';
  const authRole = useMemo(() => {
    if (!authToken) return '';
    try {
      const parts = authToken.split('.');
      if (parts.length < 2) return '';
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
      return String(payload?.role || '').trim().toUpperCase();
    } catch {
      return '';
    }
  }, [authToken]);
  const canLoadAdminMeta = authRole === String(UserRole.ADMIN) || authRole === String(UserRole.MANAGER);
  const [leads, setLeads] = useState<Lead[]>([
    { id: 'L-101', name: 'Rohan Verma', phone: '9876543210', city: 'Dehradun', source: 'Facebook', status: 'NEW', createdAt: '2024-03-20' },
    { id: 'L-102', name: 'Sita Ram', phone: '9123456789', city: 'Haldwani', source: 'Referral', status: 'QUALIFIED', createdAt: '2024-03-19' },
  ]);
  const [adminProjectSearch, setAdminProjectSearch] = useState('');
  const [adminProjectStatusTab, setAdminProjectStatusTab] = useState<'PENDING' | 'ONGOING' | 'COMPLETED'>('PENDING');
  const [overviewTeamId, setOverviewTeamId] = useState<string>('ALL');
  const [overviewState, setOverviewState] = useState<string>('ALL');

  const [docsIndexLoading, setDocsIndexLoading] = useState(false);
  const [docsIndexError, setDocsIndexError] = useState('');
  const [docsIndexRows, setDocsIndexRows] = useState<any[]>([]);
  const [projectSearchTerm, setProjectSearchTerm] = useState<string>('');
  const [selectedCityFilter, setSelectedCityFilter] = useState<string>('ALL');

  const [docsProjectId, setDocsProjectId] = useState<string>('');
  const [selectedProjectName, setSelectedProjectName] = useState<string>('');
  const [docsLoading, setDocsLoading] = useState(false);
  const [docsError, setDocsError] = useState('');
  const [docsRows, setDocsRows] = useState<any[]>([]);
  const [documentSearchTerm, setDocumentSearchTerm] = useState<string>('');
  const [storageStats, setStorageStats] = useState<any>(null);

  const formatFileSize = useCallback((size: any) => {
    const n = Number(size);
    if (!Number.isFinite(n) || n <= 0) return '—';
    const kb = n / 1024;
    if (kb < 1024) return `${kb.toFixed(kb < 10 ? 2 : 1)} KB`;
    const mb = kb / 1024;
    return `${mb.toFixed(mb < 10 ? 2 : 1)} MB`;
  }, []);

  const loadStorageStats = useCallback(async () => {
    if (!authToken) return;
    try {
      const res = await apiFetch('/api/admin/documents/storage-stats', {
        headers: { Authorization: `Bearer ${authToken}` }
      });
      if (res.ok) {
        const data = await res.json();
        setStorageStats(data);
      }
    } catch (e) {
      console.error('Failed to load storage stats:', e);
    }
  }, [authToken]);

  const loadDocsIndex = useCallback(async () => {
    if (!authToken) return;
    try {
      setDocsIndexLoading(true);
      setDocsIndexError('');
      loadStorageStats(); // Also load storage stats when refreshing index
      const res = await apiFetch('/api/admin/documents/index', {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setDocsIndexError(data?.error ? String(data.error) : 'Failed to load documents index');
        setDocsIndexRows([]);
        return;
      }
      setDocsIndexRows(Array.isArray(data?.projects) ? data.projects : []);
    } catch (e: any) {
      setDocsIndexError(e?.message ? String(e.message) : 'Failed to load documents index');
      setDocsIndexRows([]);
    } finally {
      setDocsIndexLoading(false);
    }
  }, [authToken]);

  const loadProjectDocs = useCallback(async (projectId: string) => {
    if (!authToken) return;
    const pid = String(projectId || '').trim();
    if (!pid) return;
    try {
      setDocsLoading(true);
      setDocsError('');
      const res = await apiFetch(`/api/admin/documents/projects/${encodeURIComponent(pid)}`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setDocsError(data?.error ? String(data.error) : 'Failed to load documents');
        setDocsRows([]);
        return;
      }
      const docs = Array.isArray(data?.docs) ? data.docs : [];
      setDocsRows(docs);
    } catch (e: any) {
      setDocsError(e?.message ? String(e.message) : 'Failed to load documents');
      setDocsRows([]);
    } finally {
      setDocsLoading(false);
    }
  }, [authToken]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [empLoading, setEmpLoading] = useState(false);
  const [empError, setEmpError] = useState('');
  const [empSearch, setEmpSearch] = useState('');

  const [showCreateEmp, setShowCreateEmp] = useState(false);
  const [showViewEmp, setShowViewEmp] = useState(false);
  const [showEditEmp, setShowEditEmp] = useState(false);
  const [selectedEmp, setSelectedEmp] = useState<Employee | null>(null);
  const [editEmpName, setEditEmpName] = useState('');
  const [editEmpEmail, setEditEmpEmail] = useState('');
  const [editEmpRole, setEditEmpRole] = useState<UserRole>(UserRole.AGENT);

  const [editEmpMobile, setEditEmpMobile] = useState('');
  const [editEmpStatus, setEditEmpStatus] = useState<'ACTIVE' | 'INACTIVE'>('ACTIVE');
  const [editEmpPassword, setEditEmpPassword] = useState('');
  const [editEmpPasswordConfirm, setEditEmpPasswordConfirm] = useState('');
  const [editEmpPasswordLoading, setEditEmpPasswordLoading] = useState(false);
  const [showEditEmpPassword, setShowEditEmpPassword] = useState(false);
  const [newEmpName, setNewEmpName] = useState('');
  const [newEmpEmail, setNewEmpEmail] = useState('');
  const [newEmpPassword, setNewEmpPassword] = useState('');
  const [showNewEmpPassword, setShowNewEmpPassword] = useState(false);
  const [newEmpCategory, setNewEmpCategory] = useState('Agent-1');
  const [newEmpCategories, setNewEmpCategories] = useState<string[]>(['Agent-1']);
  const [newEmpCity, setNewEmpCity] = useState('');
  const [newEmpState, setNewEmpState] = useState('');
  const [newEmpStates, setNewEmpStates] = useState<string[]>([]);
  const [newEmpCities, setNewEmpCities] = useState<string[]>([]);
  const [newEmpMobile, setNewEmpMobile] = useState('');
  const [newEmpTeamId, setNewEmpTeamId] = useState<string>('');
  const [newEmpTeamIds, setNewEmpTeamIds] = useState<string[]>([]);

  const [newEmpStateOpen, setNewEmpStateOpen] = useState(false);
  const [newEmpCityOpen, setNewEmpCityOpen] = useState(false);
  const [newEmpTeamOpen, setNewEmpTeamOpen] = useState(false);
  const [newEmpCategoryOpen, setNewEmpCategoryOpen] = useState(false);



  const newEmpStateRef = useRef<HTMLDivElement | null>(null);
  const newEmpCityRef = useRef<HTMLDivElement | null>(null);
  const newEmpTeamRef = useRef<HTMLDivElement | null>(null);
  const newEmpCategoryRef = useRef<HTMLDivElement | null>(null);



  const normalizeMobile10 = (v: string) => String(v || '').replace(/\D/g, '').slice(0, 10);

  const toggleInList = (list: string[], value: string) => {
    const v = String(value || '').trim();
    if (!v) return list;
    return list.includes(v) ? list.filter(x => x !== v) : [...list, v];
  };

  useEffect(() => {
    if (view === 'projects') {
      if (adminProjectSearch !== globalSearchQuery) {
        setAdminProjectSearch(globalSearchQuery);
      }
    } else if (view === 'mapping') {
      if (locSearch !== globalSearchQuery) {
        setLocSearch(globalSearchQuery);
      }
    }
  }, [view, globalSearchQuery]);

  useEffect(() => {
    const onDocDown = (ev: MouseEvent) => {
      const target = ev.target as any;
      const refs = [newEmpStateRef, newEmpCityRef, newEmpTeamRef, newEmpCategoryRef];
      const inside = refs.some(r => r.current && r.current.contains(target));
      if (inside) return;
      setNewEmpStateOpen(false);
      setNewEmpCityOpen(false);
      setNewEmpTeamOpen(false);
      setNewEmpCategoryOpen(false);

    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, []);

  const [locations, setLocations] = useState<{ id: string; state: string; city: string; teamId?: string | null; teamName?: string | null; isActive: boolean }[]>([]);
  const [locLoading, setLocLoading] = useState(false);
  const [locError, setLocError] = useState('');
  const [showAddLocation, setShowAddLocation] = useState(false);
  const [locState, setLocState] = useState('');
  const [locCity, setLocCity] = useState('');
  const [locTeamName, setLocTeamName] = useState('');


  const [locSearch, setLocSearch] = useState('');

  const [showEditLocation, setShowEditLocation] = useState(false);
  const [selectedLocation, setSelectedLocation] = useState<{ id: string; state: string; city: string; teamName?: string | null; isActive: boolean } | null>(null);
  const [editLocState, setEditLocState] = useState('');
  const [editLocCity, setEditLocCity] = useState('');
  const [editLocTeamName, setEditLocTeamName] = useState('');
  const [editLocActive, setEditLocActive] = useState(true);

  const [showAssignTasks, setShowAssignTasks] = useState(false);
  const [assignProjectId, setAssignProjectId] = useState('');
  const [assignmentsDraft, setAssignmentsDraft] = useState<Record<string, string>>({});
  const [assignSaveError, setAssignSaveError] = useState('');
  const [assignSaving, setAssignSaving] = useState(false);
  const [bypassApprovedDraft, setBypassApprovedDraft] = useState(false);

  const [workflowProjectId, setWorkflowProjectId] = useState('');
  const [showProjectDetails, setShowProjectDetails] = useState(false);
  const [projectDetailsData, setProjectDetailsData] = useState<Project | null>(null);

  const [showSurveyDetails, setShowSurveyDetails] = useState(false);

  const [showUpdateStep, setShowUpdateStep] = useState(false);
  const [stepUpdateData, setStepUpdateData] = useState<{ projectId: string, stepCode: string, stepName: string, currentStatus: string, remarks: string }>({ projectId: '', stepCode: '', stepName: '', currentStatus: '', remarks: '' });
  const [stepUpdateLoading, setStepUpdateLoading] = useState(false);

  const [showProjectTeamAssign, setShowProjectTeamAssign] = useState(false);
  const [projectTeamAssignProjectId, setProjectTeamAssignProjectId] = useState('');
  const [projectTeamIdDraft, setProjectTeamIdDraft] = useState('');
  const [projectRoleDraft, setProjectRoleDraft] = useState<Record<string, string>>({});
  const [projectTeamAssignError, setProjectTeamAssignError] = useState('');
  const [projectTeamAssignSaving, setProjectTeamAssignSaving] = useState(false);

  const [teams, setTeams] = useState<{ id: string; name: string; city: string; state?: string; isActive: boolean; createdAt?: string }[]>([]);
  const [teamMembers, setTeamMembers] = useState<{ teamId: string; userId: string; name: string; role: UserRole; agentCategory?: string; city?: string; status?: string }[]>([]);
  const [teamLoading, setTeamLoading] = useState(false);
  const [teamError, setTeamError] = useState('');
  const [showCreateTeam, setShowCreateTeam] = useState(false);
  const [teamName, setTeamName] = useState('');
  const [teamCity, setTeamCity] = useState('');
  const [teamState, setTeamState] = useState('');
  const [showEditTeamMembers, setShowEditTeamMembers] = useState<{ open: boolean; teamId: string; teamName: string }>({ open: false, teamId: '', teamName: '' });
  const [teamMemberDraft, setTeamMemberDraft] = useState<Record<string, boolean>>({});

  const [materials, setMaterials] = useState<{ id: string; name: string; category: string; price: number; gstPercent: number; isActive: boolean }[]>([]);
  const [materialOptions, setMaterialOptions] = useState<{ id: string; materialId: string; name: string; price?: number | null; ratePerWatt?: number | null; isActive: boolean }[]>([]);
  const [matLoading, setMatLoading] = useState(false);
  const [matError, setMatError] = useState('');

  const [streetLightLoading, setStreetLightLoading] = useState(false);
  const [streetLightError, setStreetLightError] = useState('');

  const [streetLightsColumns, setStreetLightsColumns] = useState<string[]>([]);
  const [streetLightsRows, setStreetLightsRows] = useState<Record<string, any>[]>([]);

  const [waterHeaterLoading, setWaterHeaterLoading] = useState(false);
  const [waterHeaterError, setWaterHeaterError] = useState('');
  const [waterHeatersColumns, setWaterHeatersColumns] = useState<string[]>([]);
  const [waterHeatersRows, setWaterHeatersRows] = useState<Record<string, any>[]>([]);

  const [showEditWaterHeater, setShowEditWaterHeater] = useState(false);
  const [waterHeaterEditRow, setWaterHeaterEditRow] = useState<Record<string, any> | null>(null);
  const [waterHeaterDraft, setWaterHeaterDraft] = useState<Record<string, string>>({});

  const [showEditStreetLight, setShowEditStreetLight] = useState(false);
  const [streetLightEditRow, setStreetLightEditRow] = useState<Record<string, any> | null>(null);
  const [streetLightDraft, setStreetLightDraft] = useState<Record<string, string>>({});

  const [reviews, setReviews] = useState<ReviewRow[]>([]);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewError, setReviewError] = useState('');
  const [showCreateReview, setShowCreateReview] = useState(false);
  const [showViewReview, setShowViewReview] = useState(false);
  const [reviewMode, setReviewMode] = useState<'create' | 'edit'>('create');
  const [editReviewId, setEditReviewId] = useState<number | null>(null);
  const [selectedReview, setSelectedReview] = useState<ReviewRow | null>(null);
  const [reviewRatingFilter, setReviewRatingFilter] = useState<number | 'ALL'>('ALL');
  const [reviewCustomerName, setReviewCustomerName] = useState('');
  const [reviewRating, setReviewRating] = useState<number>(5);
  const [reviewText, setReviewText] = useState('');
  const [reviewImageData, setReviewImageData] = useState<string>('');
  const [reviewImageSize, setReviewImageSize] = useState<{ width: number; height: number } | null>(null);
  const [showReviewImageSizeAlert, setShowReviewImageSizeAlert] = useState(false);
  const [reviewImageSizeAlertText, setReviewImageSizeAlertText] = useState('');
  const [reviewActive, setReviewActive] = useState(true);

  const requiredReviewImageMinPx = 400;

  const filteredAdminReviews = useMemo(() => {
    if (reviewRatingFilter === 'ALL') return reviews;
    const minRating = Number(reviewRatingFilter || 0);
    return (reviews || []).filter(r => Number(r?.rating || 0) >= minRating);
  }, [reviews, reviewRatingFilter]);

  const [structuresColumns, setStructuresColumns] = useState<string[]>([]);
  const [structuresRows, setStructuresRows] = useState<Record<string, any>[]>([]);
  const [structuresLoading, setStructuresLoading] = useState(false);
  const [structuresError, setStructuresError] = useState('');
  const [selectedStructureId, setSelectedStructureId] = useState<string>('');
  const [structureEditRow, setStructureEditRow] = useState<Record<string, any> | null>(null);
  const [showEditStructurePrice, setShowEditStructurePrice] = useState(false);
  const [structurePriceDraft, setStructurePriceDraft] = useState<number | ''>('');
  const [structureSystemTypesDraft, setStructureSystemTypesDraft] = useState<Array<'ON_GRID' | 'OFF_GRID' | 'HYBRID' | 'ATTA_CHAKKI'>>(['ON_GRID', 'OFF_GRID', 'HYBRID', 'ATTA_CHAKKI']);



  const filteredEmployees = useMemo(() => {
    const q = String(empSearch || '').trim().toLowerCase();
    return (employees || []).filter(e => {
      if (!q) return true;
      const city = String((e as any)?.city || '');
      return (
        String((e as any)?.name || '').toLowerCase().includes(q) ||
        String((e as any)?.mobile || '').toLowerCase().includes(q) ||
        city.toLowerCase().includes(q)
      );
    });
  }, [empSearch, employees]);

  const openViewReview = useCallback((r: ReviewRow) => {
    setSelectedReview(r);
    setShowViewReview(true);
  }, []);

  const openEditReview = useCallback((r: ReviewRow) => {
    setReviewMode('edit');
    setEditReviewId(Number(r.id));
    setReviewCustomerName(String(r.customerName || ''));
    setReviewRating(Number(r.rating || 5) || 5);
    setReviewText(String(r.reviewText || ''));
    setReviewImageData(r.imageData == null ? '' : String(r.imageData));
    setReviewImageSize(null);
    setReviewActive(Boolean(r.isActive));
    setShowCreateReview(true);
  }, []);

  const loadAdminReviews = useCallback(async () => {
    if (!authToken) return;
    try {
      setReviewLoading(true);
      setReviewError('');
      const res = await apiFetch('/api/admin/reviews', {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setReviewError(data?.error ? String(data.error) : 'Failed to load reviews');
        return;
      }
      const list = Array.isArray(data.reviews) ? data.reviews : [];
      setReviews(
        list.map((r: any) => ({
          id: Number(r.id),
          customerName: String(r.customerName || ''),
          rating: Math.max(1, Math.min(5, Number(r.rating || 5) || 5)),
          reviewText: String(r.reviewText || ''),
          imageData: r.imageData == null ? null : String(r.imageData),
          isActive: Boolean(r.isActive),
          createdAt: r.createdAt ? String(r.createdAt) : undefined
        }))
      );
    } catch (e: any) {
      setReviewError(e?.message ? String(e.message) : 'Failed to load reviews');
    } finally {
      setReviewLoading(false);
    }
  }, [authToken]);

  const openEditWaterHeaterRow = useCallback((row: Record<string, any>) => {
    setWaterHeaterError('');
    setWaterHeaterEditRow(row);
    const nextDraft: Record<string, string> = {};
    waterHeatersColumns.forEach(col => {
      const v = row?.[col];
      nextDraft[col] = v == null ? '' : String(v);
    });
    setWaterHeaterDraft(nextDraft);
    setShowEditWaterHeater(true);
  }, [waterHeatersColumns]);

  const loadWaterHeaters = useCallback(async () => {
    if (!authToken) return;
    try {
      setWaterHeaterLoading(true);
      setWaterHeaterError('');
      const res = await apiFetch('/api/admin/water-heaters', {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setWaterHeaterError(data?.error ? String(data.error) : 'Failed to load water heaters');
        return;
      }
      const colsRaw = Array.isArray(data.columns) ? data.columns.map((c: any) => String(c)) : [];
      const hiddenCols = new Set([
        'id',
        'created_at',
        'createdat',
        'createdAt',
        'updated_at',
        'updatedat',
        'updatedAt'
      ].map(c => String(c).toLowerCase()));
      const cols = colsRaw.filter((c) => !hiddenCols.has(String(c).toLowerCase()));
      const rows = Array.isArray(data.rows) ? data.rows : [];
      setWaterHeatersColumns(cols);
      setWaterHeatersRows(rows);
    } catch (e: any) {
      setWaterHeaterError(e?.message ? String(e.message) : 'Failed to load water heaters');
    } finally {
      setWaterHeaterLoading(false);
    }
  }, [authToken]);

  const saveWaterHeaterRow = useCallback(async () => {
    if (!authToken) return;
    if (!waterHeaterEditRow) return;
    const id = String((waterHeaterEditRow as any)?.id ?? '').trim();
    if (!id) {
      setWaterHeaterError('Missing water heater id');
      return;
    }
    try {
      setWaterHeaterLoading(true);
      setWaterHeaterError('');
      const body: Record<string, any> = {};
      waterHeatersColumns.forEach(col => {
        body[col] = waterHeaterDraft?.[col] ?? '';
      });
      const res = await apiFetch(`/api/admin/water-heaters/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`
        },
        body: JSON.stringify(body)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setWaterHeaterError(data?.error ? String(data.error) : 'Failed to update water heater');
        return;
      }
      setShowEditWaterHeater(false);
      setWaterHeaterEditRow(null);
      setWaterHeaterDraft({});
      await loadWaterHeaters();
    } catch (e: any) {
      setWaterHeaterError(e?.message ? String(e.message) : 'Failed to update water heater');
    } finally {
      setWaterHeaterLoading(false);
    }
  }, [authToken, loadWaterHeaters, waterHeaterDraft, waterHeaterEditRow, waterHeatersColumns]);

  const deleteWaterHeaterRow = useCallback(async (row: Record<string, any>) => {
    if (!authToken) return;
    const id = String((row as any)?.id ?? '').trim();
    if (!id) {
      setWaterHeaterError('Missing water heater id');
      return;
    }
    if (!window.confirm('Delete this water heater row?')) return;
    try {
      setWaterHeaterLoading(true);
      setWaterHeaterError('');
      const res = await apiFetch(`/api/admin/water-heaters/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setWaterHeaterError(data?.error ? String(data.error) : 'Failed to delete water heater');
        return;
      }
      await loadWaterHeaters();
    } catch (e: any) {
      setWaterHeaterError(e?.message ? String(e.message) : 'Failed to delete water heater');
    } finally {
      setWaterHeaterLoading(false);
    }
  }, [authToken, loadWaterHeaters]);

  const loadStructures = useCallback(async () => {
    if (!authToken) return;
    try {
      setStructuresLoading(true);
      setStructuresError('');
      const res = await apiFetch('/api/admin/structures', {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data: AdminStructuresResponse = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStructuresError((data as any)?.error ? String((data as any).error) : 'Failed to load structures');
        return;
      }
      const cols = Array.isArray(data.columns) ? data.columns.map(c => String(c)) : [];
      const rows = Array.isArray(data.rows) ? data.rows : [];
      setStructuresColumns(cols);
      setStructuresRows(rows);
    } catch (e: any) {
      setStructuresError(e?.message ? String(e.message) : 'Failed to load structures');
    } finally {
      setStructuresLoading(false);
    }
  }, [authToken]);

  const selectedStructureRow = useMemo(() => {
    if (!selectedStructureId) return null;
    return structuresRows.find(r => String((r as any)?.id) === String(selectedStructureId)) || null;
  }, [selectedStructureId, structuresRows]);

  const structureLabel = useCallback((r: Record<string, any>) => {
    const candidates = ['type', 'name', 'title', 'structure_type', 'structure_name'];
    for (const c of candidates) {
      const key = structuresColumns.find(k => k.toLowerCase() === c);
      if (key && r?.[key] != null && String(r[key]).trim()) return String(r[key]);
    }
    const anyKey = structuresColumns.find(k => ['type', 'name', 'title'].some(s => k.toLowerCase().includes(s)));
    if (anyKey && r?.[anyKey] != null && String(r[anyKey]).trim()) return String(r[anyKey]);
    return String(r?.id ?? '');
  }, [structuresColumns]);

  const guessStructurePrice = useCallback((r: Record<string, any>) => {
    const preferred = ['price', 'amount', 'rate', 'cost'];
    for (const c of preferred) {
      const key = structuresColumns.find(k => k.toLowerCase() === c);
      if (key && r?.[key] != null && r?.[key] !== '') return Number(r[key]);
    }
    const anyKey = structuresColumns.find(k => ['price', 'amount', 'rate', 'cost'].some(s => k.toLowerCase().includes(s)));
    if (anyKey && r?.[anyKey] != null && r?.[anyKey] !== '') return Number(r[anyKey]);
    return null;
  }, [structuresColumns]);

  const openEditStructure = useCallback(() => {
    if (!selectedStructureRow) return;
    setStructureEditRow(selectedStructureRow);
    const currentPrice = guessStructurePrice(selectedStructureRow);
    setStructurePriceDraft(currentPrice == null || Number.isNaN(currentPrice) ? '' : Number(currentPrice));
    const raw = String((selectedStructureRow as any)?.system_type ?? (selectedStructureRow as any)?.systemType ?? 'ON_GRID,OFF_GRID,HYBRID,ATTA_CHAKKI');
    const parts = raw.split(',').map(s => String(s || '').trim().toUpperCase()).filter(Boolean);
    const allowed = new Set(['ON_GRID', 'OFF_GRID', 'HYBRID', 'ATTA_CHAKKI']);
    const picked = parts.filter(p => allowed.has(p)) as any;
    setStructureSystemTypesDraft(picked.length > 0 ? picked : (['ON_GRID', 'OFF_GRID', 'HYBRID', 'ATTA_CHAKKI'] as any));
    setShowEditStructurePrice(true);
  }, [guessStructurePrice, selectedStructureRow]);

  const saveStructurePrice = useCallback(async () => {
    if (!authToken) return;
    const row = structureEditRow || selectedStructureRow;
    if (!row) return;
    try {
      setStructuresLoading(true);
      setStructuresError('');
      const id = String((row as any)?.id || '').trim();
      if (!id) {
        setStructuresError('Missing structure id');
        return;
      }
      const price = structurePriceDraft === '' ? null : Number(structurePriceDraft);
      if (price == null || Number.isNaN(price)) {
        setStructuresError('Invalid price');
        return;
      }

      const res = await apiFetch(`/api/admin/structures/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`
        },
        body: JSON.stringify({ price, system_type: (structureSystemTypesDraft && structureSystemTypesDraft.length > 0 ? structureSystemTypesDraft.join(',') : 'ON_GRID,OFF_GRID,HYBRID,ATTA_CHAKKI') })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStructuresError(data?.error ? String(data.error) : 'Failed to update structure price');
        return;
      }

      await loadStructures();
      setShowEditStructurePrice(false);
      setStructureEditRow(null);
      toast('Structure price updated', 'success');
    } catch (e: any) {
      setStructuresError(e?.message ? String(e.message) : 'Failed to update structure price');
    } finally {
      setStructuresLoading(false);
    }
  }, [authToken, loadStructures, selectedStructureRow, structureEditRow, structurePriceDraft]);

  const createReview = useCallback(async () => {
    if (!authToken) return;
    const name = String(reviewCustomerName || '').trim();
    const text = String(reviewText || '').trim();
    if (!name || !text) {
      setReviewError('Customer Name and Review Text are required.');
      return;
    }

    const maxChars = 400;
    const maxWords = 80;
    const words = text.split(/\s+/).filter(Boolean);
    if (text.length > maxChars || words.length > maxWords) {
      setReviewError(`Review Text is too long. Max ${maxChars} characters or ${maxWords} words.`);
      return;
    }

    try {
      setReviewLoading(true);
      setReviewError('');
      const res = await apiFetch('/api/admin/reviews', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`
        },
        body: JSON.stringify({
          customerName: name,
          rating: Math.max(1, Math.min(5, Number(reviewRating || 5) || 5)),
          reviewText: text.replace(/(\r\n|\n|\r)/gm, " "),
          imageData: reviewImageData ? String(reviewImageData).replace(/(\r\n|\n|\r)/gm, "") : null,
          isActive: Boolean(reviewActive)
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setReviewError(data?.error ? String(data.error) : 'Failed to create review');
        return;
      }
      setShowCreateReview(false);
      setReviewCustomerName('');
      setReviewRating(5);
      setReviewText('');
      setReviewImageData('');
      setReviewImageSize(null);
      setReviewActive(true);
      await loadAdminReviews();
    } catch (e: any) {
      setReviewError(e?.message ? String(e.message) : 'Failed to create review');
    } finally {
      setReviewLoading(false);
    }
  }, [authToken, loadAdminReviews, reviewActive, reviewCustomerName, reviewImageData, reviewRating, reviewText]);

  const updateReview = useCallback(async () => {
    if (!authToken) return;
    if (editReviewId == null) return;
    const name = String(reviewCustomerName || '').trim();
    const text = String(reviewText || '').trim();
    if (!name || !text) {
      setReviewError('Customer Name and Review Text are required.');
      return;
    }

    const maxChars = 400;
    const maxWords = 80;
    const words = text.split(/\s+/).filter(Boolean);
    if (text.length > maxChars || words.length > maxWords) {
      setReviewError(`Review Text is too long. Max ${maxChars} characters or ${maxWords} words.`);
      return;
    }

    try {
      setReviewLoading(true);
      setReviewError('');
      const res = await apiFetch(`/api/admin/reviews/${encodeURIComponent(String(editReviewId))}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`
        },
        body: JSON.stringify({
          customerName: name,
          rating: Math.max(1, Math.min(5, Number(reviewRating || 5) || 5)),
          reviewText: text.replace(/(\r\n|\n|\r)/gm, " "),
          imageData: reviewImageData ? String(reviewImageData).replace(/(\r\n|\n|\r)/gm, "") : null,
          isActive: Boolean(reviewActive)
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setReviewError(data?.error ? String(data.error) : 'Failed to update review');
        return;
      }
      setShowCreateReview(false);
      setReviewMode('create');
      setEditReviewId(null);
      setReviewCustomerName('');
      setReviewRating(5);
      setReviewText('');
      setReviewImageData('');
      setReviewImageSize(null);
      setReviewActive(true);
      await loadAdminReviews();
    } catch (e: any) {
      setReviewError(e?.message ? String(e.message) : 'Failed to update review');
    } finally {
      setReviewLoading(false);
    }
  }, [authToken, editReviewId, loadAdminReviews, reviewActive, reviewCustomerName, reviewImageData, reviewRating, reviewText]);

  const deleteReview = useCallback(async (id: number) => {
    if (!authToken) return;
    if (!window.confirm('Delete this review permanently?')) return;
    try {
      setReviewLoading(true);
      setReviewError('');
      const res = await apiFetch(`/api/admin/reviews/${encodeURIComponent(String(id))}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setReviewError(data?.error ? String(data.error) : 'Failed to delete review');
        return;
      }
      await loadAdminReviews();
    } catch (e: any) {
      setReviewError(e?.message ? String(e.message) : 'Failed to delete review');
    } finally {
      setReviewLoading(false);
    }
  }, [authToken, loadAdminReviews]);

  const loadStreetLights = useCallback(async () => {
    if (!authToken) return;
    try {
      setStreetLightLoading(true);
      setStreetLightError('');
      const res = await apiFetch('/api/admin/street-lights', {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStreetLightError(data?.error ? String(data.error) : 'Failed to load street lights');
        return;
      }
      const colsRaw = Array.isArray(data.columns) ? data.columns.map((c: any) => String(c)) : [];
      const hiddenCols = new Set([
        'id',
        'created_at',
        'createdat',
        'createdAt',
        'updated_at',
        'updatedat',
        'updatedAt'
      ].map(c => String(c).toLowerCase()));
      const cols = colsRaw.filter((c) => !hiddenCols.has(String(c).toLowerCase()));
      const rows = Array.isArray(data.rows) ? data.rows : [];
      setStreetLightsColumns(cols);
      setStreetLightsRows(rows);
    } catch (e: any) {
      setStreetLightError(e?.message ? String(e.message) : 'Failed to load street lights');
    } finally {
      setStreetLightLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    if (view !== 'street_lights') return;
    loadStreetLights();
  }, [view, loadStreetLights]);

  const openEditStreetLightRow = useCallback((row: Record<string, any>) => {
    setStreetLightError('');
    setStreetLightEditRow(row);
    const nextDraft: Record<string, string> = {};
    streetLightsColumns.forEach(col => {
      const v = row?.[col];
      nextDraft[col] = v == null ? '' : String(v);
    });
    if (!('small_qty_extra_charge' in nextDraft) || String(nextDraft.small_qty_extra_charge || '').trim() === '') {
      nextDraft.small_qty_extra_charge = '1200';
    }
    setStreetLightDraft(nextDraft);
    setShowEditStreetLight(true);
  }, [streetLightsColumns]);

  const saveStreetLightRow = useCallback(async () => {
    if (!authToken) return;
    if (!streetLightEditRow) return;
    const id = String((streetLightEditRow as any)?.id ?? '').trim();
    if (!id) {
      setStreetLightError('Missing street light id');
      return;
    }
    try {
      setStreetLightLoading(true);
      setStreetLightError('');
      const body: Record<string, any> = {};
      streetLightsColumns.forEach(col => {
        body[col] = streetLightDraft?.[col] ?? '';
      });
      body.small_qty_extra_charge = streetLightDraft?.small_qty_extra_charge ?? '1200';
      const res = await apiFetch(`/api/admin/street-lights/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`
        },
        body: JSON.stringify(body)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStreetLightError(data?.error ? String(data.error) : 'Failed to update street light');
        return;
      }
      setShowEditStreetLight(false);
      setStreetLightEditRow(null);
      setStreetLightDraft({});
      await loadStreetLights();
    } catch (e: any) {
      setStreetLightError(e?.message ? String(e.message) : 'Failed to update street light');
    } finally {
      setStreetLightLoading(false);
    }
  }, [authToken, loadStreetLights, streetLightDraft, streetLightEditRow, streetLightsColumns]);

  const deleteStreetLightRow = useCallback(async (row: Record<string, any>) => {
    if (!authToken) return;
    const id = String((row as any)?.id ?? '').trim();
    if (!id) {
      setStreetLightError('Missing street light id');
      return;
    }
    if (!window.confirm('Delete this street light row?')) return;
    try {
      setStreetLightLoading(true);
      setStreetLightError('');
      const res = await apiFetch(`/api/admin/street-lights/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStreetLightError(data?.error ? String(data.error) : 'Failed to delete street light');
        return;
      }
      await loadStreetLights();
    } catch (e: any) {
      setStreetLightError(e?.message ? String(e.message) : 'Failed to delete street light');
    } finally {
      setStreetLightLoading(false);
    }
  }, [authToken, loadStreetLights]);

  useEffect(() => {
    if (view !== 'reviews') return;
    loadAdminReviews();
  }, [view, loadAdminReviews]);

  const [matSearch, setMatSearch] = useState('');
  const [matSystemFilter, setMatSystemFilter] = useState<string>('');
  const [matCategoryFilter, setMatCategoryFilter] = useState<string>('ALL');
  const [templateMaterialIds, setTemplateMaterialIds] = useState<string[]>([]);
  const [templateLoading, setTemplateLoading] = useState(false);
  const [templateError, setTemplateError] = useState('');
  const [templateMaterialIdsBySystem, setTemplateMaterialIdsBySystem] = useState<Record<string, string[]>>({});

  const [materialsSubView, setMaterialsSubView] = useState<'materials' | 'pricing' | 'structures' | 'street_lights' | 'water_heaters' | 'misc_charges' | 'pdf_validity' | 'additional_security'>('materials');
  useEffect(() => {
    if (materialsSubView === 'misc_charges') {
      setMaterialsSubView('materials');
    }
  }, [materialsSubView]);
  const [pricingMaterialName, setPricingMaterialName] = useState<string>('ALL');
  const [pricingSearch, setPricingSearch] = useState<string>('');
  const [pricingMaterialDropdownOpen, setPricingMaterialDropdownOpen] = useState(false);
  const pricingMaterialDropdownRef = useRef<HTMLDivElement | null>(null);

  const [pdfValidityDays, setPdfValidityDays] = useState<number>(15);
  const [pdfValidityLoading, setPdfValidityLoading] = useState(false);
  const [pdfValidityError, setPdfValidityError] = useState('');

  const [capacityRows, setCapacityRows] = useState<Record<string, any>[]>([]);
  const [capacityLoading, setCapacityLoading] = useState(false);
  const [capacityError, setCapacityError] = useState('');
  const [showEditCapacity, setShowEditCapacity] = useState(false);
  const [showAddCapacity, setShowAddCapacity] = useState(false);
  const [capacityEditRow, setCapacityEditRow] = useState<Record<string, any> | null>(null);
  const [capacityDraft, setCapacityDraft] = useState<number | ''>('');
  const [capacityEndDraft, setCapacityEndDraft] = useState<number | ''>('');
  const [capacityPriceDraft, setCapacityPriceDraft] = useState<number | ''>('');
  const [capacityPerKwDraft, setCapacityPerKwDraft] = useState<number | ''>('');
  const [capacityLumpsumDraft, setCapacityLumpsumDraft] = useState<number | ''>('');
  const [capacityRuleTypeDraft, setCapacityRuleTypeDraft] = useState<string>('additional_security');
  const [capacityIsActiveDraft, setCapacityIsActiveDraft] = useState<'1' | '0'>('1');

  const loadCapacityRows = useCallback(async () => {
    if (!authToken) return;
    try {
      setCapacityLoading(true);
      setCapacityError('');
      const res = await apiFetch('/api/capacities', {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCapacityError((data as any)?.error ? String((data as any).error) : 'Failed to load capacity table');
        return;
      }
      setCapacityRows(Array.isArray((data as any)?.capacities) ? (data as any).capacities : []);
    } catch (e: any) {
      setCapacityError(e?.message ? String(e.message) : 'Failed to load capacity table');
    } finally {
      setCapacityLoading(false);
    }
  }, [authToken]);

  const openEditCapacityRow = useCallback((row: Record<string, any>) => {
    setCapacityError('');
    setCapacityEditRow(row);

    const cap = Number((row as any)?.capacity ?? 0);
    setCapacityDraft(Number.isFinite(cap) ? cap : '');

    const endRaw = (row as any)?.end_capacity ?? (row as any)?.endCapacity;
    const endNum = endRaw == null || endRaw === '' ? null : Number(endRaw);
    setCapacityEndDraft(endNum == null || Number.isNaN(endNum) ? '' : endNum);

    const p = Number((row as any)?.price ?? 0);
    setCapacityPriceDraft(Number.isFinite(p) ? p : '');

    const perKwRaw = (row as any)?.per_kw_price ?? (row as any)?.perKwPrice;
    const perKwNum = perKwRaw == null || perKwRaw === '' ? null : Number(perKwRaw);
    setCapacityPerKwDraft(perKwNum == null || Number.isNaN(perKwNum) ? '' : perKwNum);

    const lumpRaw = (row as any)?.lumpsum_discount ?? (row as any)?.lumpsumDiscount;
    const lumpNum = lumpRaw == null || lumpRaw === '' ? null : Number(lumpRaw);
    setCapacityLumpsumDraft(lumpNum == null || Number.isNaN(lumpNum) ? '' : lumpNum);

    const rt = String((row as any)?.rule_type ?? (row as any)?.ruleType ?? 'additional_security').trim() || 'additional_security';
    setCapacityRuleTypeDraft(rt);

    const activeRaw = (row as any)?.is_active ?? (row as any)?.isActive;
    const active = Number(activeRaw) === 0 ? '0' : '1';
    setCapacityIsActiveDraft(active);

    setShowEditCapacity(true);
  }, []);

  const openAddCapacityRow = useCallback(() => {
    setCapacityError('');
    setCapacityEditRow(null);
    setCapacityDraft('');
    setCapacityEndDraft('');
    setCapacityPriceDraft('');
    setCapacityPerKwDraft('');
    setCapacityLumpsumDraft('');
    setCapacityRuleTypeDraft('additional_security');
    setCapacityIsActiveDraft('1');
    setShowAddCapacity(true);
  }, []);

  const createCapacityRow = useCallback(async () => {
    if (!authToken) return;
    try {
      setCapacityLoading(true);
      setCapacityError('');

      const cap = capacityDraft === '' ? null : Number(capacityDraft);
      if (cap == null || Number.isNaN(cap) || cap <= 0) {
        setCapacityError('Invalid capacity');
        return;
      }

      const price = capacityPriceDraft === '' ? null : Number(capacityPriceDraft);
      if (price == null || Number.isNaN(price) || price < 0) {
        setCapacityError('Invalid price');
        return;
      }

      const endCapacity = capacityEndDraft === '' ? null : Number(capacityEndDraft);
      if (endCapacity != null && (Number.isNaN(endCapacity) || endCapacity < 0)) {
        setCapacityError('Invalid end kW');
        return;
      }

      const perKwPrice = capacityPerKwDraft === '' ? null : Number(capacityPerKwDraft);
      if (perKwPrice != null && (Number.isNaN(perKwPrice) || perKwPrice < 0)) {
        setCapacityError('Invalid per kW price');
        return;
      }

      const lumpsumDiscount = capacityLumpsumDraft === '' ? null : Number(capacityLumpsumDraft);
      if (lumpsumDiscount != null && (Number.isNaN(lumpsumDiscount) || lumpsumDiscount < 0)) {
        setCapacityError('Invalid lumpsum discount');
        return;
      }

      const res = await apiFetch('/api/admin/capacities', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`
        },
        body: JSON.stringify({
          capacity: cap,
          end_capacity: endCapacity,
          price,
          per_kw_price: perKwPrice,
          lumpsum_discount: lumpsumDiscount,
          rule_type: capacityRuleTypeDraft,
          is_active: capacityIsActiveDraft
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCapacityError((data as any)?.error ? String((data as any).error) : 'Failed to create rule');
        return;
      }

      await loadCapacityRows();
      setShowAddCapacity(false);
      toast('Rule created', 'success');
    } catch (e: any) {
      setCapacityError(e?.message ? String(e.message) : 'Failed to create rule');
    } finally {
      setCapacityLoading(false);
    }
  }, [authToken, capacityDraft, capacityEndDraft, capacityIsActiveDraft, capacityLumpsumDraft, capacityPerKwDraft, capacityPriceDraft, capacityRuleTypeDraft, loadCapacityRows]);

  const deleteCapacityRow = useCallback(async (row: Record<string, any>) => {
    if (!authToken) return;
    const id = String((row as any)?.id ?? '').trim();
    if (!id) {
      setCapacityError('Missing id');
      return;
    }
    if (!window.confirm('Delete this rule row?')) return;
    try {
      setCapacityLoading(true);
      setCapacityError('');
      const res = await apiFetch(`/api/admin/capacities/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCapacityError((data as any)?.error ? String((data as any).error) : 'Failed to delete rule');
        return;
      }
      await loadCapacityRows();
      setShowEditCapacity(false);
      setCapacityEditRow(null);
      toast('Rule deleted', 'success');
    } catch (e: any) {
      setCapacityError(e?.message ? String(e.message) : 'Failed to delete rule');
    } finally {
      setCapacityLoading(false);
    }
  }, [authToken, loadCapacityRows]);

  const saveCapacityRow = useCallback(async () => {
    if (!authToken) return;
    const row = capacityEditRow;
    if (!row) return;
    try {
      setCapacityLoading(true);
      setCapacityError('');
      const id = String((row as any)?.id ?? '').trim();
      if (!id) {
        setCapacityError('Missing id');
        return;
      }
      const price = capacityPriceDraft === '' ? null : Number(capacityPriceDraft);
      if (price == null || Number.isNaN(price) || price < 0) {
        setCapacityError('Invalid price');
        return;
      }

      const endCapacity = capacityEndDraft === '' ? null : Number(capacityEndDraft);
      if (endCapacity != null && (Number.isNaN(endCapacity) || endCapacity < 0)) {
        setCapacityError('Invalid end kW');
        return;
      }

      const perKwPrice = capacityPerKwDraft === '' ? null : Number(capacityPerKwDraft);
      if (perKwPrice != null && (Number.isNaN(perKwPrice) || perKwPrice < 0)) {
        setCapacityError('Invalid per kW price');
        return;
      }

      const lumpsumDiscount = capacityLumpsumDraft === '' ? null : Number(capacityLumpsumDraft);
      if (lumpsumDiscount != null && (Number.isNaN(lumpsumDiscount) || lumpsumDiscount < 0)) {
        setCapacityError('Invalid lumpsum discount');
        return;
      }

      const cap = capacityDraft === '' ? null : Number(capacityDraft);
      if (cap == null || Number.isNaN(cap) || cap <= 0) {
        setCapacityError('Invalid capacity');
        return;
      }

      const res = await apiFetch(`/api/admin/capacities/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`
        },
        body: JSON.stringify({
          capacity: cap,
          price,
          end_capacity: endCapacity,
          per_kw_price: perKwPrice,
          lumpsum_discount: lumpsumDiscount,
          rule_type: capacityRuleTypeDraft,
          is_active: capacityIsActiveDraft
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCapacityError((data as any)?.error ? String((data as any).error) : 'Failed to update capacity price');
        return;
      }

      await loadCapacityRows();
      setShowEditCapacity(false);
      setCapacityEditRow(null);
      toast('Additional security updated', 'success');
    } catch (e: any) {
      setCapacityError(e?.message ? String(e.message) : 'Failed to update capacity price');
    } finally {
      setCapacityLoading(false);
    }
  }, [authToken, capacityEditRow, capacityEndDraft, capacityIsActiveDraft, capacityLumpsumDraft, capacityPerKwDraft, capacityPriceDraft, capacityRuleTypeDraft, loadCapacityRows]);

  useEffect(() => {
    if (view !== 'materials') return;
    if (materialsSubView !== 'pricing' && materialsSubView !== 'structures') return;
    if (structuresRows.length > 0) return;
    loadStructures();
  }, [view, materialsSubView, loadStructures, structuresRows.length]);

  useEffect(() => {
    if (view !== 'materials') return;
    if (materialsSubView !== 'street_lights') return;
    if (streetLightsRows.length > 0) return;
    loadStreetLights();
  }, [view, materialsSubView, loadStreetLights, streetLightsRows.length]);

  useEffect(() => {
    if (view !== 'materials') return;
    if (materialsSubView !== 'water_heaters') return;
    if (waterHeatersRows.length > 0) return;
    loadWaterHeaters();
  }, [view, materialsSubView, loadWaterHeaters, waterHeatersRows.length]);

  const [miscChargesRows, setMiscChargesRows] = useState<Record<string, any>[]>([]);
  const [miscChargesLoading, setMiscChargesLoading] = useState(false);
  const [miscChargesError, setMiscChargesError] = useState('');
  const [showEditMiscCharge, setShowEditMiscCharge] = useState(false);
  const [showAddMiscCharge, setShowAddMiscCharge] = useState(false);
  const [miscChargeEditRow, setMiscChargeEditRow] = useState<Record<string, any> | null>(null);
  const [miscChargeMinKwDraft, setMiscChargeMinKwDraft] = useState<number | ''>('');
  const [miscChargeMaxKwDraft, setMiscChargeMaxKwDraft] = useState<number | ''>('');
  const [miscChargePriceDraft, setMiscChargePriceDraft] = useState<number | ''>('');
  const [miscChargeSystemTypesDraft, setMiscChargeSystemTypesDraft] = useState<Array<'ON_GRID' | 'OFF_GRID' | 'HYBRID' | 'ATTA_CHAKKI'>>(['ON_GRID', 'OFF_GRID', 'HYBRID', 'ATTA_CHAKKI']);

  const loadMiscCharges = useCallback(async () => {
    if (!authToken) return;
    try {
      setMiscChargesLoading(true);
      setMiscChargesError('');
      const res = await apiFetch('/api/admin/misc-charges', {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMiscChargesError(data?.error ? String(data.error) : 'Failed to load miscellaneous charges');
        return;
      }
      const rows = Array.isArray(data?.rows) ? data.rows : [];
      setMiscChargesRows(rows);
    } catch (e: any) {
      setMiscChargesError(e?.message ? String(e.message) : 'Failed to load miscellaneous charges');
    } finally {
      setMiscChargesLoading(false);
    }
  }, [authToken]);

  const openAddMiscChargeRow = useCallback(() => {
    setMiscChargesError('');
    setMiscChargeEditRow(null);
    setMiscChargeMinKwDraft('');
    setMiscChargeMaxKwDraft('');
    setMiscChargePriceDraft('');
    setMiscChargeSystemTypesDraft(['ON_GRID', 'OFF_GRID', 'HYBRID', 'ATTA_CHAKKI']);
    setShowAddMiscCharge(true);
  }, []);

  const createMiscCharge = useCallback(async () => {
    if (!authToken) return;
    try {
      setMiscChargesLoading(true);
      setMiscChargesError('');

      const minKw = miscChargeMinKwDraft === '' ? null : Number(miscChargeMinKwDraft);
      const maxKw = miscChargeMaxKwDraft === '' ? null : Number(miscChargeMaxKwDraft);
      if (minKw == null || Number.isNaN(minKw) || minKw < 0) {
        setMiscChargesError('Invalid start kW');
        return;
      }
      if (maxKw == null || Number.isNaN(maxKw) || maxKw < minKw) {
        setMiscChargesError('Invalid end kW');
        return;
      }

      const price = miscChargePriceDraft === '' ? null : Number(miscChargePriceDraft);
      if (price == null || Number.isNaN(price)) {
        setMiscChargesError('Invalid price');
        return;
      }

      const res = await apiFetch('/api/admin/misc-charges', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`
        },
        body: JSON.stringify({
          min_kw: minKw,
          max_kw: maxKw,
          price,
          system_type: (miscChargeSystemTypesDraft && miscChargeSystemTypesDraft.length > 0 ? miscChargeSystemTypesDraft.join(',') : 'ON_GRID,OFF_GRID,HYBRID,ATTA_CHAKKI')
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMiscChargesError((data as any)?.error ? String((data as any).error) : 'Failed to create miscellaneous charge');
        return;
      }

      await loadMiscCharges();
      setShowAddMiscCharge(false);
      toast('Miscellaneous charge created', 'success');
    } catch (e: any) {
      setMiscChargesError(e?.message ? String(e.message) : 'Failed to create miscellaneous charge');
    } finally {
      setMiscChargesLoading(false);
    }
  }, [authToken, loadMiscCharges, miscChargeMaxKwDraft, miscChargeMinKwDraft, miscChargePriceDraft, miscChargeSystemTypesDraft]);

  useEffect(() => {
    if (view !== 'materials') return;
    if (materialsSubView !== 'misc_charges') return;
    loadMiscCharges();
  }, [view, materialsSubView, loadMiscCharges]);

  useEffect(() => {
    if (view === 'documents') {
      loadDocsIndex();
    }
  }, [view, loadDocsIndex]);

  const openEditMiscChargeRow = useCallback((row: Record<string, any>) => {
    setMiscChargesError('');
    setMiscChargeEditRow(row);
    const minKwRaw = (row as any)?.min_kw;
    const maxKwRaw = (row as any)?.max_kw;
    const minKw = minKwRaw == null || minKwRaw === '' ? null : Number(minKwRaw);
    const maxKw = maxKwRaw == null || maxKwRaw === '' ? null : Number(maxKwRaw);
    setMiscChargeMinKwDraft(minKw == null || Number.isNaN(minKw) ? '' : minKw);
    setMiscChargeMaxKwDraft(maxKw == null || Number.isNaN(maxKw) ? '' : maxKw);
    const currentPrice = (row as any)?.price;
    const p = currentPrice == null || currentPrice === '' ? null : Number(currentPrice);
    setMiscChargePriceDraft(p == null || Number.isNaN(p) ? '' : p);
    const raw = String((row as any)?.system_type ?? (row as any)?.systemType ?? 'ON_GRID,OFF_GRID,HYBRID,ATTA_CHAKKI');
    const parts = raw.split(',').map(s => String(s || '').trim().toUpperCase()).filter(Boolean);
    const allowed = new Set(['ON_GRID', 'OFF_GRID', 'HYBRID', 'ATTA_CHAKKI']);
    const picked = parts.filter(p2 => allowed.has(p2)) as any;
    setMiscChargeSystemTypesDraft(picked.length > 0 ? picked : (['ON_GRID', 'OFF_GRID', 'HYBRID', 'ATTA_CHAKKI'] as any));
    setShowEditMiscCharge(true);
  }, []);

  const saveMiscCharge = useCallback(async () => {
    if (!authToken) return;
    const row = miscChargeEditRow;
    if (!row) return;
    try {
      setMiscChargesLoading(true);
      setMiscChargesError('');
      const id = String((row as any)?.id || '').trim();
      if (!id) {
        setMiscChargesError('Missing id');
        return;
      }
      const price = miscChargePriceDraft === '' ? null : Number(miscChargePriceDraft);
      if (price == null || Number.isNaN(price)) {
        setMiscChargesError('Invalid price');
        return;
      }

      const minKw = miscChargeMinKwDraft === '' ? null : Number(miscChargeMinKwDraft);
      const maxKw = miscChargeMaxKwDraft === '' ? null : Number(miscChargeMaxKwDraft);
      if (minKw == null || Number.isNaN(minKw) || minKw < 0) {
        setMiscChargesError('Invalid start kW');
        return;
      }
      if (maxKw == null || Number.isNaN(maxKw) || maxKw < minKw) {
        setMiscChargesError('Invalid end kW');
        return;
      }

      const res = await apiFetch(`/api/admin/misc-charges/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`
        },
        body: JSON.stringify({
          price,
          min_kw: minKw,
          max_kw: maxKw,
          system_type: (miscChargeSystemTypesDraft && miscChargeSystemTypesDraft.length > 0 ? miscChargeSystemTypesDraft.join(',') : 'ON_GRID,OFF_GRID,HYBRID,ATTA_CHAKKI')
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMiscChargesError(data?.error ? String(data.error) : 'Failed to update miscellaneous charge');
        return;
      }

      await loadMiscCharges();
      setShowEditMiscCharge(false);
      setMiscChargeEditRow(null);
      toast('Miscellaneous charge updated', 'success');
    } catch (e: any) {
      setMiscChargesError(e?.message ? String(e.message) : 'Failed to update miscellaneous charge');
    } finally {
      setMiscChargesLoading(false);
    }
  }, [authToken, loadMiscCharges, miscChargeEditRow, miscChargeMaxKwDraft, miscChargeMinKwDraft, miscChargePriceDraft, miscChargeSystemTypesDraft]);

  const loadPdfValidity = useCallback(async () => {
    if (!authToken) return;
    try {
      setPdfValidityLoading(true);
      setPdfValidityError('');
      const res = await apiFetch('/api/settings/quotation-validity', {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPdfValidityError((data as any)?.error ? String((data as any).error) : 'Failed to load PDF validity');
        return;
      }
      const n = Number((data as any)?.validDays);
      if (Number.isFinite(n) && n > 0) setPdfValidityDays(n);
    } catch (e: any) {
      setPdfValidityError(e?.message ? String(e.message) : 'Failed to load PDF validity');
    } finally {
      setPdfValidityLoading(false);
    }
  }, [authToken]);

  const savePdfValidity = useCallback(async () => {
    if (!authToken) return;
    try {
      setPdfValidityLoading(true);
      setPdfValidityError('');
      const res = await apiFetch('/api/admin/settings/quotation-validity', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`
        },
        body: JSON.stringify({ validDays: pdfValidityDays })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPdfValidityError((data as any)?.error ? String((data as any).error) : 'Failed to save PDF validity');
        return;
      }
      const n = Number((data as any)?.validDays);
      if (Number.isFinite(n) && n > 0) setPdfValidityDays(n);
    } catch (e: any) {
      setPdfValidityError(e?.message ? String(e.message) : 'Failed to save PDF validity');
    } finally {
      setPdfValidityLoading(false);
    }
  }, [authToken, pdfValidityDays]);

  useEffect(() => {
    if (view !== 'materials') return;
    if (materialsSubView !== 'pdf_validity') return;
    loadPdfValidity();
  }, [view, materialsSubView, loadPdfValidity]);

  useEffect(() => {
    if (view !== 'materials') return;
    if (materialsSubView !== 'additional_security') return;
    loadCapacityRows();
  }, [view, materialsSubView, loadCapacityRows]);

  const openEditStructureRow = useCallback((row: Record<string, any>) => {
    const id = String((row as any)?.id ?? '').trim();
    if (!id) return;
    setSelectedStructureId(id);
    setStructureEditRow(row);
    const currentPrice = guessStructurePrice(row);
    setStructurePriceDraft(currentPrice == null || Number.isNaN(currentPrice) ? '' : Number(currentPrice));
    const raw = String((row as any)?.system_type ?? (row as any)?.systemType ?? 'ON_GRID,OFF_GRID,HYBRID,ATTA_CHAKKI');
    const parts = raw.split(',').map(s => String(s || '').trim().toUpperCase()).filter(Boolean);
    const allowed = new Set(['ON_GRID', 'OFF_GRID', 'HYBRID', 'ATTA_CHAKKI']);
    const picked = parts.filter(p => allowed.has(p)) as any;
    setStructureSystemTypesDraft(picked.length > 0 ? picked : (['ON_GRID', 'OFF_GRID', 'HYBRID', 'ATTA_CHAKKI'] as any));
    setShowEditStructurePrice(true);
  }, [guessStructurePrice]);

  const deleteStructureRow = useCallback(async (row: Record<string, any>) => {
    if (!authToken) return;
    const id = String((row as any)?.id ?? '').trim();
    if (!id) return;
    if (!window.confirm('Delete this structure type?')) return;
    try {
      setStructuresLoading(true);
      setStructuresError('');
      const res = await apiFetch(`/api/admin/structures/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStructuresError(data?.error ? String(data.error) : 'Failed to delete structure type');
        return;
      }
      await loadStructures();
    } catch (e: any) {
      setStructuresError(e?.message ? String(e.message) : 'Failed to delete structure type');
    } finally {
      setStructuresLoading(false);
    }
  }, [authToken, loadStructures]);

  const [showEditPricing, setShowEditPricing] = useState(false);
  const [pricingEditGroupKey, setPricingEditGroupKey] = useState<string>('');
  const [pricingEditMaterialName, setPricingEditMaterialName] = useState<string>('');
  const [pricingEditOptionName, setPricingEditOptionName] = useState<string>('');
  const [pricingEditOptionNameDraft, setPricingEditOptionNameDraft] = useState<string>('');
  const [pricingEditOptionIds, setPricingEditOptionIds] = useState<string[]>([]);
  const [pricingEditPriceDraft, setPricingEditPriceDraft] = useState<number | ''>('');
  const [pricingEditRateDraft, setPricingEditRateDraft] = useState<number | ''>('');
  const [pricingEditOriginalPrice, setPricingEditOriginalPrice] = useState<number | null>(null);
  const [pricingEditOriginalRate, setPricingEditOriginalRate] = useState<number | null>(null);

  const [showViewMat, setShowViewMat] = useState(false);
  const [showEditMat, setShowEditMat] = useState(false);
  const [selectedMat, setSelectedMat] = useState<{ id: string; name: string; category: string; price: number; gstPercent: number; isActive: boolean } | null>(null);
  const [editMatName, setEditMatName] = useState('');
  const [editMatCategory, setEditMatCategory] = useState('');
  const [editMatPrice, setEditMatPrice] = useState<number>(0);
  const [editMatGst, setEditMatGst] = useState<number>(0);
  const [editMatActive, setEditMatActive] = useState(true);

  const [plantTypes, setPlantTypes] = useState<{ id: string; code: string; name: string; isActive: boolean }[]>([]);
  const [plantLoading, setPlantLoading] = useState(false);
  const [plantError, setPlantError] = useState('');
  const [showCreatePlant, setShowCreatePlant] = useState(false);
  const [showEditPlant, setShowEditPlant] = useState(false);
  const [editPlantId, setEditPlantId] = useState('');
  const [plantCode, setPlantCode] = useState('');
  const [plantName, setPlantName] = useState('');
  const [plantActive, setPlantActive] = useState(true);

  const allowedSystemCodes = useMemo(() => ['ON_GRID', 'OFF_GRID', 'HYBRID', 'ATTA_CHAKKI'] as const, []);

  const effectivePlantTypes = useMemo(
    () => {
      const base = (plantTypes.length > 0
        ? plantTypes
        : [
          { id: 'ON_GRID', code: 'ON_GRID', name: 'On-Grid', isActive: true },
          { id: 'OFF_GRID', code: 'OFF_GRID', name: 'Off-Grid', isActive: true },
          { id: 'HYBRID', code: 'HYBRID', name: 'Hybrid', isActive: true },
          { id: 'ATTA_CHAKKI', code: 'ATTA_CHAKKI', name: 'Atta Chakki', isActive: true }
        ]).filter(p => p.isActive);

      const allowed = new Set(allowedSystemCodes);
      return base.filter(p => allowed.has(String(p.code || '').trim().toUpperCase() as any));
    },
    [plantTypes, allowedSystemCodes]
  );

  const materialSystemLabel = (category: string): string => {
    const raw = String(category || '').trim();
    if (!raw) return '';
    const norm = raw.toUpperCase().replace(/\s+/g, '').replace(/-/g, '').replace(/_/g, '');
    if (norm.startsWith('HYBRID')) return 'HYBRID';
    if (norm.startsWith('OFFGRID')) return 'OFF-GRID';
    if (norm.startsWith('ONGRID')) return 'ON-GRID';
    if (norm.includes('ATTACHAKKI') || norm.includes('AATACHAKKI') || norm.includes('ATACHAKKI')) return 'ATTA CHAKKI';
    return raw;
  };

  const loadMaterials = async () => {
    setMatError('');
    if (!authToken) return;
    try {
      setMatLoading(true);
      const res = await apiFetch('/api/materials', {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMatError(data?.error ? String(data.error) : 'Failed to load materials');
        return;
      }
      setMaterials((Array.isArray(data.materials) ? data.materials : []).map((m: any) => ({
        id: String(m.id),
        name: String(m.name),
        category: String(m.category),
        price: Number(m.price || 0),
        gstPercent: Number(m.gstPercent ?? m.gst ?? 0),
        isActive: Boolean(m.isActive)
      })));
      setMaterialOptions((Array.isArray(data.options) ? data.options : []).map((o: any) => ({
        id: String(o.id),
        materialId: String(o.materialId),
        name: String(o.name),
        price: o.price == null ? null : Number(o.price),
        ratePerWatt: o.ratePerWatt == null ? null : Number(o.ratePerWatt),
        isActive: Boolean(o.isActive)
      })));
    } catch {
      setMatError('Failed to load materials.');
    } finally {
      setMatLoading(false);
    }
  };

  const saveMaterialEdits = async () => {
    setMatError('');
    if (!authToken) return;
    if (!selectedMat?.id) return;

    try {
      setMatLoading(true);
      const res = await apiFetch(`/api/materials/${encodeURIComponent(selectedMat.id)}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`
        },
        body: JSON.stringify({
          name: selectedMat.name,
          category: selectedMat.category,
          gstPercent: Number(editMatGst || 0),
          isActive: Boolean(editMatActive)
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMatError(data?.error ? String(data.error) : 'Failed to update material.');
        return;
      }

      setShowEditMat(false);
      setShowViewMat(false);
      setSelectedMat(null);
      await loadMaterials();
    } catch {
      setMatError('Failed to update material.');
    } finally {
      setMatLoading(false);
    }
  };


  const loadPlantTypes = async () => {
    setPlantError('');
    if (!authToken) return;
    try {
      setPlantLoading(true);
      const res = await apiFetch('/api/plant-types', {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPlantError(data?.error ? String(data.error) : 'Failed to load plant types');
        return;
      }
      const pts = Array.isArray(data.plantTypes) ? data.plantTypes : [];
      setPlantTypes(pts.map((p: any) => ({
        id: String(p.id || p.code || ''),
        code: String(p.code || ''),
        name: String(p.name || p.code || ''),
        isActive: p.isActive !== undefined ? Boolean(p.isActive) : true
      })).filter((p: any) => Boolean(p.code)));
    } catch {
      setPlantError('Failed to load plant types.');
    } finally {
      setPlantLoading(false);
    }
  };

  const openEditPlantType = (pt: { id: string; code: string; name: string; isActive: boolean }) => {
    setEditPlantId(String(pt.id || ''));
    setPlantCode(String((pt as any)?.code || ''));
    setPlantName(String((pt as any)?.name || ''));
    setPlantActive(Boolean((pt as any)?.isActive));
    setShowEditPlant(true);
  };

  const createPlantType = async () => {
    setPlantError('');
    if (!authToken) return;
    try {
      setPlantLoading(true);
      const res = await apiFetch('/api/admin/plant-types', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`
        },
        body: JSON.stringify({ code: plantCode, name: plantName })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPlantError(data?.error ? String(data.error) : 'Failed to create plant type');
        return;
      }
      setShowCreatePlant(false);
      setPlantCode('');
      setPlantName('');
      await loadPlantTypes();
    } catch {
      setPlantError('Failed to create plant type.');
    } finally {
      setPlantLoading(false);
    }
  };

  const savePlantType = async () => {
    setPlantError('');
    if (!authToken || !editPlantId) return;
    try {
      setPlantLoading(true);
      const res = await apiFetch(`/api/admin/plant-types/${encodeURIComponent(editPlantId)}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`
        },
        body: JSON.stringify({ code: plantCode, name: plantName, isActive: plantActive })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPlantError(data?.error ? String(data.error) : 'Failed to update plant type');
        return;
      }
      setShowEditPlant(false);
      setEditPlantId('');
      await loadPlantTypes();
    } catch {
      setPlantError('Failed to update plant type.');
    } finally {
      setPlantLoading(false);
    }
  };

  const openViewEmployee = (emp: Employee) => {
    setSelectedEmp(emp);
    setShowViewEmp(true);
  };

  const openEditEmployee = (emp: Employee) => {
    setSelectedEmp(emp);
    setEditEmpName(String((emp as any)?.name || ''));
    setEditEmpEmail('');
    setEditEmpRole(((emp as any)?.role ?? UserRole.AGENT) as UserRole);

    setEditEmpMobile(emp.mobile || '');
    setEditEmpStatus(((emp as any)?.status ?? 'ACTIVE') as 'ACTIVE' | 'INACTIVE');
    setEditEmpPassword('');
    setEditEmpPasswordConfirm('');
    setShowEditEmpPassword(false);
    setShowEditEmp(true);
  };

  const resetEmployeePassword = async () => {
    setEmpError('');
    if (!authToken) return;
    if (!selectedEmp) return;

    const password = String(editEmpPassword || '');
    const confirm = String(editEmpPasswordConfirm || '');

    if (!password) {
      setEmpError('Please enter a new password.');
      return;
    }
    if (password.length < 6) {
      setEmpError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirm) {
      setEmpError('Password and confirm password do not match.');
      return;
    }

    try {
      setEditEmpPasswordLoading(true);
      const res = await apiFetch(`/api/admin/users/${selectedEmp.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`
        },
        body: JSON.stringify({ password })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEmpError(data?.error ? String(data.error) : 'Failed to reset password');
        return;
      }
      toast('Password reset successfully', 'success');
      setEditEmpPassword('');
      setEditEmpPasswordConfirm('');
      setShowEditEmpPassword(false);
      await loadEmployees();
    } catch {
      setEmpError('Failed to reset password.');
    } finally {
      setEditEmpPasswordLoading(false);
    }
  };

  const saveEmployeeEdits = async () => {
    setEmpError('');
    if (!authToken) return;
    if (!selectedEmp) return;
    const name = String(editEmpName || '').trim();
    if (!name) {
      setEmpError('Please enter a name.');
      return;
    }

    const email = String(editEmpEmail || '').trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setEmpError('Please enter a valid email address.');
      return;
    }

    const mobile10 = normalizeMobile10(editEmpMobile);
    if (mobile10.length !== 10) {
      setEmpError('Please enter a valid 10 digit mobile number.');
      return;
    }

    if ((employees || []).some(e => e.id !== selectedEmp.id && normalizeMobile10(String((e as any)?.mobile || '')) === mobile10)) {
      setEmpError('A user with this mobile number already exists.');
      return;
    }
    try {
      setEmpLoading(true);
      const res = await apiFetch(`/api/admin/users/${selectedEmp.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`
        },
        body: JSON.stringify({
          name,
          email: email || undefined,
          mobile: mobile10,
          status: editEmpStatus,
          password: editEmpPassword || undefined
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEmpError(data?.error ? String(data.error) : 'Failed to update user');
        return;
      }
      toast('Employee updated successfully.', 'success');
      setShowEditEmp(false);
      setSelectedEmp(null);
      await loadEmployees();
      await loadTeams();
    } catch {
      setEmpError('Failed to update user.');
    } finally {
      setEmpLoading(false);
    }
  };

  useEffect(() => {
    if (view === 'materials') {
      loadMaterials();
      loadPlantTypes();
    }
    if ((view === 'reports' || view === 'analytics') && canLoadAdminMeta) {
      loadTeams();
      loadEmployees();
    }
    if (view === 'documents') {
      loadDocsIndex();
    }
    if (view === 'plant_types') {
      loadPlantTypes();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, canLoadAdminMeta]);

  useEffect(() => {
    if (view !== 'workflow') return;
    if (workflowProjectId) return;
    const first = projects[0]?.id || '';
    if (first) setWorkflowProjectId(first);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projects, view]);

  useEffect(() => {
    const run = async () => {
      setTemplateError('');
      if (view !== 'materials') return;
      if (!authToken) return;

      const code = String(matSystemFilter || '').trim().toUpperCase();
      if (!code || code === 'ALL') {
        setTemplateMaterialIds([]);
        setTemplateError('');
        return;
      }

      try {
        setTemplateLoading(true);
        const res = await apiFetch(`/api/quotation-templates/${encodeURIComponent(code)}`, {
          cache: 'no-store',
          headers: { Authorization: `Bearer ${authToken}` }
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          const errorMsg = data?.error ? String(data.error) : 'Failed to load template.';
          setTemplateError(errorMsg);
          setTemplateMaterialIds([]);
          return;
        }
        const items = Array.isArray(data?.items) ? data.items : [];
        setTemplateMaterialIds(items.map((x: any) => String(x.materialId)).filter(Boolean));
      } catch {
        setTemplateError('Failed to load template.');
        setTemplateMaterialIds([]);
      } finally {
        setTemplateLoading(false);
      }
    };

    run();
  }, [authToken, matSystemFilter, view]);

  useEffect(() => {
    const run = async () => {
      if (view !== 'materials') return;
      if (!authToken) return;
      const types = effectivePlantTypes;

      const codes = types.map(t => String(t.code || '').trim().toUpperCase()).filter(Boolean);
      if (codes.length === 0) return;

      const next: Record<string, string[]> = {};
      await Promise.all(
        codes.map(async (code) => {
          try {
            const res = await apiFetch(`/api/quotation-templates/${encodeURIComponent(code)}`, {
              cache: 'no-store',
              headers: { Authorization: `Bearer ${authToken}` }
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
              next[code] = [];
              return;
            }
            const items = Array.isArray(data?.items) ? data.items : [];
            next[code] = items.map((x: any) => String(x.materialId)).filter(Boolean);
          } catch {
            next[code] = [];
          }
        })
      );

      setTemplateMaterialIdsBySystem(next);
    };

    run();
  }, [authToken, effectivePlantTypes, view]);

  const openViewMaterial = (m: { id: string; name: string; category: string; price: number; gstPercent: number; isActive: boolean }) => {
    setSelectedMat(m);
    setShowViewMat(true);
  };

  const openEditMaterial = (m: { id: string; name: string; category: string; price: number; gstPercent: number; isActive: boolean }) => {
    setSelectedMat(m);
    setEditMatName(m.name);
    setEditMatCategory(m.category);
    setEditMatPrice(Number(m.price || 0));
    setEditMatGst(Number(m.gstPercent || 0));
    setEditMatActive(Boolean(m.isActive));
    setShowEditMat(true);
  };

  const loadEmployees = async () => {
    setEmpError('');
    if (!authToken) return;
    try {
      setEmpLoading(true);
      const res = await apiFetch('/api/admin/users', {
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEmpError(data?.error ? String(data.error) : 'Failed to load users');
        return;
      }
      const users = Array.isArray(data.users) ? data.users : [];
      setEmployees(users.map((u: any) => ({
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
        category: u.agentCategory ? String(u.agentCategory) : undefined
      })));
    } catch {
      setEmpError('Failed to load users.');
    } finally {
      setEmpLoading(false);
    }
  };

  const loadLocations = async () => {
    setLocError('');
    if (!authToken) return;
    try {
      setLocLoading(true);
      const res = await apiFetch('/api/admin/locations', {
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLocError(data?.error ? String(data.error) : 'Failed to load locations');
        return;
      }
      const list = Array.isArray(data.locations) ? data.locations : [];
      setLocations(list.map((l: any) => ({
        id: String(l.id),
        state: String(l.state || ''),
        city: String(l.city || ''),
        teamId: l.teamId == null ? null : String(l.teamId),
        teamName: l.teamName == null ? null : String(l.teamName),
        isActive: Boolean(l.isActive)
      })));
    } catch {
      setLocError('Failed to load locations.');
    } finally {
      setLocLoading(false);
    }
  };

  const createLocation = async () => {
    setLocError('');
    if (!authToken) return;
    if (!locState || !locCity) {
      setLocError('State and City are required.');
      return;
    }
    try {
      setLocLoading(true);
      const res = await apiFetch('/api/admin/locations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`
        },
        body: JSON.stringify({ state: locState, city: locCity, teamName: locTeamName || undefined })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLocError(data?.error ? String(data.error) : 'Failed to create location');
        return;
      }
      setShowAddLocation(false);
      setLocState('');
      setLocCity('');
      setLocTeamName('');
      await loadLocations();
    } catch {
      setLocError('Failed to create location.');
    } finally {
      setLocLoading(false);
    }
  };

  const disableLocation = async (id: string) => {
    setLocError('');
    if (!authToken) return;
    try {
      setLocLoading(true);
      const res = await apiFetch(`/api/admin/locations/${id}/disable`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLocError(data?.error ? String(data.error) : 'Failed to disable location');
        return;
      }
      await loadLocations();
    } catch {
      setLocError('Failed to disable location.');
    } finally {
      setLocLoading(false);
    }
  };

  const deleteLocation = async (id: string) => {
    setLocError('');
    if (!authToken) return;
    if (!window.confirm('Delete this city/state permanently? This cannot be undone.')) return;
    try {
      setLocLoading(true);
      const res = await apiFetch(`/api/admin/locations/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLocError(data?.error ? String(data.error) : 'Failed to delete location');
        return;
      }
      await loadLocations();
    } catch {
      setLocError('Failed to delete location.');
    } finally {
      setLocLoading(false);
    }
  };

  useEffect(() => {
    if (view === 'employees') {
      loadEmployees();
      loadTeams();
      loadLocations();
    }
  }, [view]);

  useEffect(() => {
    if (view === 'workflow') {
      loadEmployees();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  const loadTeams = async () => {
    setTeamError('');
    if (!authToken) return;
    try {
      setTeamLoading(true);
      const res = await apiFetch('/api/admin/teams', {
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setTeamError(data?.error ? String(data.error) : 'Failed to load teams');
        return;
      }
      const t = Array.isArray(data.teams) ? data.teams : [];
      const m = Array.isArray(data.members) ? data.members : [];
      setTeams(t.map((x: any) => ({
        id: String(x.id),
        name: String(x.name),
        city: String(x.city),
        state: x.state ? String(x.state) : undefined,
        isActive: Boolean(x.isActive ?? true),
        createdAt: x.createdAt ? String(x.createdAt) : undefined
      })));
      setTeamMembers(m.map((x: any) => ({
        teamId: String(x.teamId),
        userId: String(x.userId),
        name: String(x.name),
        role: x.role as UserRole,
        agentCategory: x.agentCategory ? String(x.agentCategory) : undefined,
        city: x.city ? String(x.city) : undefined,
        status: x.status ? String(x.status) : undefined
      })));
    } catch {
      setTeamError('Failed to load teams.');
    } finally {
      setTeamLoading(false);
    }
  };

  useEffect(() => {
    if (view === 'mapping') {
      loadEmployees();
      loadTeams();
      loadLocations();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  useEffect(() => {
    if (view === 'overview') {
      loadTeams();
      loadLocations();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  const activeLocations = useMemo(() => locations.filter(l => l.isActive), [locations]);
  const availableStates = useMemo(() => {
    const unique = Array.from(new Set(activeLocations.map(l => l.state).filter(Boolean)));
    return unique.sort();
  }, [activeLocations]);


  const availableCitiesForNew = useMemo(() => {
    const selectedStates = (newEmpStates.length ? newEmpStates : (newEmpState ? [newEmpState] : [])).filter(Boolean);
    if (!selectedStates.length) return [];
    const list = activeLocations.filter(l => selectedStates.includes(l.state)).map(l => l.city);
    return Array.from(new Set(list)).sort();
  }, [activeLocations, newEmpStates, newEmpState]);



  const visibleMaterials = useMemo(() => {
    return (materials || []).filter(m => (matSystemFilter === 'ALL' ? true : templateMaterialIds.includes(m.id)));
  }, [materials, matSystemFilter, templateMaterialIds]);

  const pricingAllowedMaterialIds = useMemo(() => {
    const map = templateMaterialIdsBySystem || {};
    const code = String(matSystemFilter || '').trim().toUpperCase();

    if (code && code !== 'ALL') {
      const list = map[code];
      return Array.from(new Set(Array.isArray(list) ? list : []));
    }

    const codes = Object.keys(map);
    const ids: string[] = [];
    codes.forEach(c => {
      const list = map[c];
      if (Array.isArray(list)) ids.push(...list);
    });
    return Array.from(new Set(ids));
  }, [matSystemFilter, templateMaterialIdsBySystem]);

  const systemsForMaterialId = useMemo(() => {
    const m = new Map<string, string[]>();
    Object.entries(templateMaterialIdsBySystem || {}).forEach(([code, ids]) => {
      const list = Array.isArray(ids) ? (ids as string[]) : [];
      list.forEach(id => {
        const prev = m.get(id) || [];
        if (!prev.includes(code)) m.set(id, [...prev, code]);
      });
    });
    return m;
  }, [templateMaterialIdsBySystem]);

  const pricingMaterials = useMemo(() => {
    return (materials || [])
      .filter(m => (pricingAllowedMaterialIds.length > 0 ? pricingAllowedMaterialIds.includes(m.id) : true))
      .slice()
      .sort((a, b) => `${a.category} ${a.name}`.localeCompare(`${b.category} ${b.name}`));
  }, [materials, pricingAllowedMaterialIds]);

  const pricingMaterialNames = useMemo(() => {
    const names = pricingMaterials
      .map(m => String(m.name || '').trim())
      .filter((x): x is string => Boolean(x));
    return Array.from(new Set(names)).sort((a, b) => String(a).localeCompare(String(b)));
  }, [pricingMaterials]);

  useEffect(() => {
    if (!pricingMaterialDropdownOpen) return;
    const onDocDown = (ev: MouseEvent) => {
      const el = pricingMaterialDropdownRef.current;
      if (!el) return;
      if (el.contains(ev.target as any)) return;
      setPricingMaterialDropdownOpen(false);
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, [pricingMaterialDropdownOpen]);

  const pricingOptionRows = useMemo(() => {
    const activeSystemCode = materialsSubView === 'pricing' ? '' : String(matSystemFilter || '').trim().toUpperCase();
    const formatSystems = (codes: string[]) => {
      return (codes || [])
        .slice()
        .sort((a, b) => a.localeCompare(b))
        .map(c => String(c).replaceAll('_', ' ').toLowerCase())
        .map(s => s.replace(/\b\w/g, (ch) => ch.toUpperCase()))
        .join(', ');
    };

    type MaterialRow = { id: string; name: string; category: string; price: number; gstPercent: number; isActive: boolean };
    const byMaterialId = new Map<string, MaterialRow>(
      pricingMaterials.map(m => [m.id, m] as [string, MaterialRow])
    );

    const grouped = new Map<
      string,
      {
        key: string;
        materialName: string;
        optionName: string;
        price: number | null;
        ratePerWatt: number | null;
        representativeMaterialId: string;
        representativeOptionId: string;
        optionIds: string[];
        systemTypes: string[];
      }
    >();

    (materialOptions || []).forEach(o => {
      const m = byMaterialId.get(o.materialId);
      if (!m) return;

      const matName = String(m.name || '').trim();
      if (pricingMaterialName && pricingMaterialName !== 'ALL' && matName !== pricingMaterialName) return;

      const optionName = String(o.name || '').trim();
      const price = o.price == null ? null : Number(o.price);
      const ratePerWatt = o.ratePerWatt == null ? null : Number(o.ratePerWatt);
      const codesAll = systemsForMaterialId.get(m.id) || [];
      const codes = activeSystemCode ? codesAll.filter(c => c === activeSystemCode) : codesAll;

      // Merge system types when same option + price + rate/W appears for the same material name.
      const key = `${matName}__${optionName}__${price == null ? 'null' : price}__${ratePerWatt == null ? 'null' : ratePerWatt}`;
      const existing = grouped.get(key);
      if (!existing) {
        grouped.set(key, {
          key,
          materialName: matName || m.id,
          optionName,
          price,
          ratePerWatt,
          representativeMaterialId: m.id,
          representativeOptionId: String(o.id),
          optionIds: [String(o.id)],
          systemTypes: codes.slice()
        });
      } else {
        const oid = String(o.id);
        if (!existing.optionIds.includes(oid)) existing.optionIds.push(oid);
        codes.forEach(c => {
          if (!existing.systemTypes.includes(c)) existing.systemTypes.push(c);
        });
      }
    });

    // Important: if a material has NO options, it will not appear in this list.
    // This prevents system types being shown for materials like Atta Chakki when no options exist.

    const rows = Array.from(grouped.values()).map(r => ({
      key: r.key,
      materialId: r.representativeMaterialId,
      materialName: r.materialName,
      optionId: r.representativeOptionId,
      optionName: r.optionName,
      price: r.price,
      ratePerWatt: r.ratePerWatt,
      systemText: formatSystems(r.systemTypes),
      optionIds: r.optionIds.slice()
    }));

    const parseOptionNumber = (name: string) => {
      const s = String(name || '').trim();
      if (!/^[0-9]+$/.test(s)) return null;
      const n = Number(s);
      return Number.isFinite(n) ? n : null;
    };

    const mergedRows: typeof rows = [];
    const byMaterial = new Map<string, typeof rows>();
    rows.forEach(r => {
      const k = String(r.materialName || '').trim();
      if (!byMaterial.has(k)) byMaterial.set(k, []);
      byMaterial.get(k)!.push(r);
    });

    Array.from(byMaterial.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .forEach(([, list]) => {
        const numeric = list
          .map(r => ({ r, n: parseOptionNumber(r.optionName) }))
          .filter(x => x.n != null)
          .sort((a, b) => (a.n as number) - (b.n as number));

        const nonNumeric = list.filter(r => parseOptionNumber(r.optionName) == null);

        let i = 0;
        while (i < numeric.length) {
          const first = numeric[i];
          const base = first.r;
          let start = first.n as number;
          let end = start;
          const optionIds = base.optionIds.slice();

          let j = i + 1;
          while (j < numeric.length) {
            const next = numeric[j];
            const sameGroup =
              next.r.price === base.price &&
              next.r.ratePerWatt === base.ratePerWatt &&
              String(next.r.systemText || '') === String(base.systemText || '') &&
              (next.n as number) === end + 1;

            if (!sameGroup) break;

            end = next.n as number;
            next.r.optionIds.forEach(id => {
              if (!optionIds.includes(id)) optionIds.push(id);
            });
            j++;
          }

          const optionLabel = start === end ? String(start) : `${start}-${end}`;
          mergedRows.push({
            ...base,
            key: `${base.materialName}__${optionLabel}__${base.price == null ? 'null' : base.price}__${base.ratePerWatt == null ? 'null' : base.ratePerWatt}__${base.systemText || ''}`,
            optionName: optionLabel,
            optionIds
          });

          i = j;
        }

        nonNumeric
          .slice()
          .sort((a, b) => a.optionName.localeCompare(b.optionName))
          .forEach(r => mergedRows.push(r));
      });

    return mergedRows.sort((a, b) => {
      const c = a.materialName.localeCompare(b.materialName);
      if (c !== 0) return c;

      const an = parseOptionNumber(a.optionName);
      const bn = parseOptionNumber(b.optionName);
      if (an != null && bn != null) return an - bn;
      if (an != null && bn == null) return -1;
      if (an == null && bn != null) return 1;
      return a.optionName.localeCompare(b.optionName);
    });
  }, [matSystemFilter, materialOptions, materialsSubView, pricingMaterials, pricingMaterialName, systemsForMaterialId]);

  const filteredPricingOptionRows = useMemo(() => {
    const q = String(pricingSearch || '').trim().toLowerCase();
    if (!q) return pricingOptionRows;
    return (pricingOptionRows || []).filter((r: any) => {
      const hay = `${r.materialName} ${r.optionName} ${r.systemText}`.toLowerCase();
      return hay.includes(q);
    });
  }, [pricingOptionRows, pricingSearch]);

  const openEditPricingGroup = (row: { key: string; materialName: string; optionName: string; price: number | null; ratePerWatt: number | null; optionIds: string[] }) => {
    setPricingEditGroupKey(row.key);
    setPricingEditMaterialName(row.materialName);
    setPricingEditOptionName(row.optionName);
    setPricingEditOptionNameDraft(row.optionName);
    setPricingEditOptionIds(Array.isArray(row.optionIds) ? row.optionIds.slice() : []);
    setPricingEditOriginalPrice(row.price == null ? null : Number(row.price));
    setPricingEditOriginalRate(row.ratePerWatt == null ? null : Number(row.ratePerWatt));
    setPricingEditPriceDraft(row.price == null ? '' : Number(row.price));
    setPricingEditRateDraft(row.ratePerWatt == null ? '' : Number(row.ratePerWatt));
    setShowEditPricing(true);
  };

  const savePricingEdits = async () => {
    setMatError('');
    if (!authToken) return;
    if (!pricingEditGroupKey) return;
    if (pricingEditOptionIds.length === 0) return;

    const nextPrice = pricingEditPriceDraft === '' ? null : Number(pricingEditPriceDraft);
    const nextRate = pricingEditRateDraft === '' ? null : Number(pricingEditRateDraft);

    try {
      setMatLoading(true);
      await Promise.all(
        pricingEditOptionIds.map(async (id) => {
          const existing = materialOptions.find(o => String(o.id) === String(id));
          const name = existing ? String(existing.name || '') : pricingEditOptionName;
          const isActive = existing ? Boolean(existing.isActive) : true;

          const res = await apiFetch(`/api/material-options/${encodeURIComponent(String(id))}`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${authToken}`
            },
            body: JSON.stringify({
              name: pricingEditOptionNameDraft || pricingEditOptionName,
              price: nextPrice,
              ratePerWatt: nextRate,
              isActive
            })
          });

          const data = await res.json().catch(() => ({}));
          if (!res.ok) {
            throw new Error(data?.error ? String(data.error) : 'Failed to update option.');
          }
        })
      );

      setShowEditPricing(false);
      setPricingEditGroupKey('');
      setPricingEditOptionIds([]);
      await loadMaterials();
    } catch (e: any) {
      setMatError(e?.message ? String(e.message) : 'Failed to update option.');
    } finally {
      setMatLoading(false);
    }
  };

  const availableTeamsForNew = useMemo(() => {
    // One city can have multiple teams: derive from teams table (not from locations.teamName which is single)
    const selectedCities = (newEmpCities.length ? newEmpCities : (newEmpCity ? [newEmpCity] : [])).filter(Boolean);
    const selectedStates = (newEmpStates.length ? newEmpStates : (newEmpState ? [newEmpState] : [])).filter(Boolean);
    return (teams || [])
      .filter(t => t.isActive)
      .filter(t => !selectedCities.length || selectedCities.includes(String(t.city || '')))
      .filter(t => !selectedStates.length || !t.state || selectedStates.includes(String(t.state || '')))
      .map(t => ({ id: t.id, name: t.name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [teams, newEmpCities, newEmpCity, newEmpStates, newEmpState]);



  const filteredLocations = useMemo(() => {
    const q = String(locSearch || '').trim().toLowerCase();
    if (!q) return locations;
    return locations.filter(l => {
      const teamLabel =
        (l.teamName ? String(l.teamName) : '') ||
        teams
          .filter(t => t.isActive)
          .filter(t => String(t.city || '') === String(l.city || ''))
          .filter(t => !t.state || String(t.state || '') === String(l.state || ''))
          .map(t => t.name)
          .join(', ');

      const hay = `${l.state || ''} ${l.city || ''} ${teamLabel || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [locSearch, locations, teams]);


  const openEditLocation = (l: { id: string; state: string; city: string; teamName?: string | null; isActive: boolean }) => {
    setSelectedLocation({ id: l.id, state: l.state, city: l.city, teamName: l.teamName ?? null, isActive: l.isActive });
    setEditLocState(l.state);
    setEditLocCity(l.city);
    setEditLocTeamName(l.teamName ?? '');
    setEditLocActive(l.isActive);
    setShowEditLocation(true);
  };



  const saveLocationEdits = async () => {
    setLocError('');
    if (!authToken) return;
    if (!selectedLocation?.id) return;
    if (!editLocState || !editLocCity) {
      setLocError('State and City are required.');
      return;
    }
    try {
      setLocLoading(true);
      const res = await apiFetch(`/api/admin/locations/${encodeURIComponent(selectedLocation.id)}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`
        },
        body: JSON.stringify({ state: editLocState, city: editLocCity, teamName: editLocTeamName || undefined, isActive: Boolean(editLocActive) })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLocError(data?.error ? String(data.error) : 'Failed to update location');
        return;
      }
      setShowEditLocation(false);
      setSelectedLocation(null);
      setEditLocTeamName('');
      await loadLocations();
    } catch {
      setLocError('Failed to update location.');
    } finally {
      setLocLoading(false);
    }
  };

  const createTeam = async () => {
    setTeamError('');
    if (!authToken) return;
    if (!teamName || !teamCity || !teamState) {
      setTeamError('Team name, city, and state are required.');
      return;
    }
    try {
      setTeamLoading(true);
      const res = await apiFetch('/api/admin/teams', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`
        },
        body: JSON.stringify({ name: teamName, city: teamCity, state: teamState })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setTeamError(data?.error ? String(data.error) : 'Failed to create team');
        return;
      }
      setShowCreateTeam(false);
      setTeamName('');
      setTeamCity('');
      setTeamState('');
      await loadTeams();
    } catch {
      setTeamError('Failed to create team.');
    } finally {
      setTeamLoading(false);
    }
  };

  const openEditMembers = (teamId: string, teamNameLabel: string) => {
    const current = teamMembers.filter(m => m.teamId === teamId).map(m => m.userId);
    const draft: Record<string, boolean> = {};
    employees.filter(e => e.role === UserRole.AGENT).forEach(e => {
      draft[e.id] = current.includes(e.id);
    });
    setTeamMemberDraft(draft);
    setShowEditTeamMembers({ open: true, teamId, teamName: teamNameLabel });
  };

  const saveTeamMembers = async () => {
    setTeamError('');
    if (!authToken) return;
    if (!showEditTeamMembers.teamId) return;
    try {
      setTeamLoading(true);
      const userIds = Object.entries(teamMemberDraft).filter(([, v]) => v).map(([k]) => k);
      const res = await apiFetch(`/api/admin/teams/${showEditTeamMembers.teamId}/members`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`
        },
        body: JSON.stringify({ userIds })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setTeamError(data?.error ? String(data.error) : 'Failed to save team members');
        return;
      }
      setShowEditTeamMembers({ open: false, teamId: '', teamName: '' });
      await loadTeams();
    } catch {
      setTeamError('Failed to save team members.');
    } finally {
      setTeamLoading(false);
    }
  };

  const activeAgents = useMemo(() => {
    return employees
      .filter(e => e.role === UserRole.AGENT && e.status === 'ACTIVE')
      .map(e => e.category)
      .filter(Boolean) as string[];
  }, [employees]);

  const assigneeOptions = useMemo(() => {
    const base = ['Agent-1', 'Agent-2', 'Agent-3', 'Agent-4', 'Agent-5', 'Agent-6', 'Accounts', 'Sales', 'Calling-Team'];
    return Array.from(new Set([...(activeAgents || []), ...base]));
  }, [activeAgents]);

  const openAssignModal = () => {
    setAssignSaveError('');
    const first = projects[0]?.id || '';
    const pid = assignProjectId || first;
    setAssignProjectId(pid);
    const p = projects.find(pr => pr.id === pid);
    setAssignmentsDraft({ ...(p?.stepAssignments || {}) });
    setBypassApprovedDraft(Boolean(p?.payments?.bypassApproved));
    setShowAssignTasks(true);
  };

  const openProjectTeamAssign = () => {
    setProjectTeamAssignError('');
    const first = projects[0]?.id || '';
    const pid = projectTeamAssignProjectId || first;
    setProjectTeamAssignProjectId(pid);
    const p = projects.find(pr => pr.id === pid);
    setProjectTeamIdDraft(String((p as any)?.teamId || ''));
    setProjectRoleDraft({ ...((p as any)?.roleAssignments || {}) });
    setShowProjectTeamAssign(true);
  };

  const saveProjectTeamAssign = async () => {
    setProjectTeamAssignError('');
    if (!onUpdateProject) {
      setProjectTeamAssignError('Project update handler is not available.');
      return;
    }
    const p = projects.find(pr => pr.id === projectTeamAssignProjectId);
    if (!p) {
      setProjectTeamAssignError('Please select a project.');
      return;
    }
    if (!projectTeamIdDraft) {
      setProjectTeamAssignError('Please select a team.');
      return;
    }

    try {
      setProjectTeamAssignSaving(true);
      await onUpdateProject({
        ...p,
        teamId: projectTeamIdDraft,
        roleAssignments: { ...(p.roleAssignments || {}), ...(projectRoleDraft || {}) }
      });
      setShowProjectTeamAssign(false);
      toast('Project assignment saved.', 'success');
    } catch {
      setProjectTeamAssignError('Failed to save project assignment.');
      toast('Failed to save project assignment.', 'error');
    } finally {
      setProjectTeamAssignSaving(false);
    }
  };

  const saveAssignments = async () => {
    setAssignSaveError('');
    if (!onUpdateProject) {
      setAssignSaveError('Project update handler is not available.');
      return;
    }
    const p = projects.find(pr => pr.id === assignProjectId);
    if (!p) {
      setAssignSaveError('Please select a project.');
      return;
    }
    try {
      setAssignSaving(true);
      await onUpdateProject({
        ...p,
        stepAssignments: { ...(p.stepAssignments || {}), ...(assignmentsDraft || {}) }
        ,
        payments: {
          ...(p.payments as any),
          bypassApproved: bypassApprovedDraft
        }
      });
      setShowAssignTasks(false);
      toast('Task assignments saved.', 'success');
    } catch {
      setAssignSaveError('Failed to save assignments.');
      toast('Failed to save task assignments.', 'error');
    } finally {
      setAssignSaving(false);
    }
  };

  const createEmployee = async () => {
    setEmpError('');
    if (!authToken) {
      setEmpError('Missing auth token. Please login again.');
      return;
    }
    const name = String(newEmpName || '').trim();
    if (!name) {
      setEmpError('Please enter a name.');
      return;
    }

    const password = String(newEmpPassword || '');
    if (!password) {
      setEmpError('Please enter a password.');
      return;
    }
    if (password.length < 6) {
      setEmpError('Password must be at least 6 characters long.');
      return;
    }

    const email = String(newEmpEmail || '').trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setEmpError('Please enter a valid email address.');
      return;
    }

    const mobile10 = normalizeMobile10(newEmpMobile);
    if (mobile10.length !== 10) {
      setEmpError('Please enter a valid 10 digit mobile number.');
      return;
    }

    if ((employees || []).some(e => normalizeMobile10(String((e as any)?.mobile || '')) === mobile10)) {
      setEmpError('A user with this mobile number already exists.');
      return;
    }

    try {
      setEmpLoading(true);
      const res = await apiFetch('/api/admin/users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`
        },
        body: JSON.stringify({
          name,
          email: email || null,
          password,
          role: null, // Don't set default role - admin will assign from team management
          teamIds: [],
          city: '',
          state: '',
          mobile: mobile10,
          teamId: ''
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEmpError(data?.error ? String(data.error) : 'Failed to create user');
        return;
      }
      toast('User created successfully.', 'success');
      setShowCreateEmp(false);
      setNewEmpName('');
      setNewEmpEmail('');
      setNewEmpPassword('');
      setShowNewEmpPassword(false);
      setNewEmpCategory('Agent-1');
      setNewEmpCategories(['Agent-1']);
      setNewEmpCity('');
      setNewEmpState('');
      setNewEmpCities([]);
      setNewEmpStates([]);
      setNewEmpMobile('');
      setNewEmpTeamId('');
      setNewEmpTeamIds([]);
      await loadEmployees();
    } catch {
      setEmpError('Failed to create user.');
    } finally {
      setEmpLoading(false);
    }
  };

  const disableEmployee = async (id: string) => {
    setEmpError('');
    if (!authToken) return;
    try {
      setEmpLoading(true);
      const res = await apiFetch(`/api/admin/users/${id}/disable`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEmpError(data?.error ? String(data.error) : 'Failed to disable user');
        return;
      }
      await loadEmployees();
    } catch {
      setEmpError('Failed to disable user.');
    } finally {
      setEmpLoading(false);
    }
  };

  const deleteEmployee = async (id: string) => {
    setEmpError('');
    if (!authToken) return;
    const assignedTeams = (teamMembers || []).filter(m => m.userId === id);
    if (assignedTeams.length > 0) {
      const message = 'This user is assigned to one or more teams and cannot be deleted. Please remove the user from all teams first.';
      setEmpError(message);
      toast(message, 'error');
      return;
    }
    if (!window.confirm('Delete this user permanently? This cannot be undone.')) return;
    try {
      setEmpLoading(true);
      const res = await apiFetch(`/api/admin/users/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEmpError(data?.error ? String(data.error) : 'Failed to delete user');
        return;
      }
      await loadEmployees();
      await loadTeams();
    } catch {
      setEmpError('Failed to delete user.');
    } finally {
      setEmpLoading(false);
    }
  };

  const projectStatusStats = useMemo(() => {
    const getStatus = (p: Project): ProjectReportStatus => {
      if (p.executionStatus) return p.executionStatus;
      const total = p.steps.length;
      const doneCount = p.steps.filter(s => isDoneStatus(s.status as any)).length;
      if (total > 0 && doneCount === total) return 'COMPLETED';
      if (doneCount === 0) return 'PENDING';
      return 'ONGOING';
    };

    const filtered = projects.filter(p => {
      const teamOk = overviewTeamId === 'ALL' ? true : String((p as any).teamId || '') === overviewTeamId;
      const stateOk = overviewState === 'ALL' ? true : String(p.state || '') === overviewState;
      return teamOk && stateOk;
    });

    const pending = filtered.filter(p => getStatus(p) === 'PENDING').length;
    const ongoing = filtered.filter(p => getStatus(p) === 'ONGOING').length;
    const completed = filtered.filter(p => getStatus(p) === 'COMPLETED').length;

    return { total: filtered.length, pending, ongoing, completed };
  }, [overviewState, overviewTeamId, projects]);

  const stats = [
    { label: 'Total Projects', value: String(projectStatusStats.total), icon: <BarChart3 className="text-primary" />, trend: 'Live' },
    { label: 'Pending Projects', value: String(projectStatusStats.pending), icon: <AlertCircle className="text-slate-600" />, trend: 'Live' },
    { label: 'Ongoing Projects', value: String(projectStatusStats.ongoing), icon: <TrendingUp className="text-amber-600" />, trend: 'Live' },
    { label: 'Completed Projects', value: String(projectStatusStats.completed), icon: <ShieldCheck className="text-emerald-600" />, trend: 'Live' }
  ];

  const stateStats = useMemo(() => {
    const filtered = projects.filter(p => {
      const teamOk = overviewTeamId === 'ALL' ? true : String((p as any).teamId || '') === overviewTeamId;
      const stateOk = overviewState === 'ALL' ? true : String(p.state || '') === overviewState;
      return teamOk && stateOk;
    });

    const total = filtered.length || 1;
    const uk = filtered.filter(p => p.state === 'Uttarakhand').length;
    const up = filtered.filter(p => p.state === 'Uttar Pradesh').length;
    return {
      ukPct: Math.round((uk / total) * 100),
      upPct: Math.round((up / total) * 100),
      uk,
      up
    };
  }, [overviewState, overviewTeamId, projects]);

  const overviewMonthlySeries = useMemo(() => {
    const now = new Date();
    const months: { label: string; month: number; year: number; value: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      months.push({
        label: d.toLocaleString(undefined, { month: 'short' }),
        month: d.getMonth(),
        year: d.getFullYear(),
        value: 0
      });
    }

    const startDateFor = (p: Project) => {
      const reg = p.steps.find(s => s.stepCode === 'REG');
      const dt = reg?.updatedAt || p.steps?.[0]?.updatedAt;
      return dt ? new Date(dt) : null;
    };

    const filtered = projects.filter(p => {
      const teamOk = overviewTeamId === 'ALL' ? true : String((p as any).teamId || '') === overviewTeamId;
      const stateOk = overviewState === 'ALL' ? true : String(p.state || '') === overviewState;
      return teamOk && stateOk;
    });

    filtered.forEach(p => {
      const sd = startDateFor(p);
      if (!sd) return;
      const idx = months.findIndex(m => m.year === sd.getFullYear() && m.month === sd.getMonth());
      if (idx >= 0) months[idx].value += 1;
    });

    return months;
  }, [overviewState, overviewTeamId, projects]);

  const overviewMonthlyCompletedSeries = useMemo(() => {
    const now = new Date();
    const months: { label: string; month: number; year: number; value: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      months.push({
        label: d.toLocaleString(undefined, { month: 'short' }),
        month: d.getMonth(),
        year: d.getFullYear(),
        value: 0
      });
    }

    const completedDateFor = (p: Project) => {
      if (!p.steps?.length) return null;
      const allDone = p.steps.every(s => isDoneStatus(s.status as any));
      if (!allDone) return null;
      const dates = p.steps
        .map(s => s.updatedAt)
        .filter(Boolean)
        .map(d => new Date(String(d)));
      if (dates.length === 0) return null;
      return new Date(Math.max(...dates.map(d => d.getTime())));
    };

    const filtered = projects.filter(p => {
      const teamOk = overviewTeamId === 'ALL' ? true : String((p as any).teamId || '') === overviewTeamId;
      const stateOk = overviewState === 'ALL' ? true : String(p.state || '') === overviewState;
      return teamOk && stateOk;
    });

    filtered.forEach(p => {
      const cd = completedDateFor(p);
      if (!cd) return;
      const idx = months.findIndex(m => m.year === cd.getFullYear() && m.month === cd.getMonth());
      if (idx >= 0) months[idx].value += 1;
    });

    return months;
  }, [overviewState, overviewTeamId, projects]);

  const overviewComboChart = useMemo(() => {
    const created = overviewMonthlySeries.map(m => m.value);
    const completed = overviewMonthlyCompletedSeries.map(m => m.value);

    const w = 478;
    const h = 220;
    const padL = 40;
    const padR = 40;
    const padT = 14;
    const padB = 34;

    const innerW = w - padL - padR;
    const innerH = h - padT - padB;

    const maxY = Math.max(1, ...created, ...completed);

    const n = Math.max(created.length, 1);
    const step = innerW / n;
    const barW = Math.max(6, step * 0.62);

    const yFor = (v: number) => padT + innerH * (1 - v / maxY);
    const xForIndex = (i: number) => padL + step * i + step / 2;

    const bars = created.map((v, i) => {
      const cx = xForIndex(i);
      const x = cx - barW / 2;
      const y = yFor(v);
      const height = padT + innerH - y;
      return { x, y, width: barW, height: Math.max(0, height) };
    });

    const linePoints = completed.map((v, i) => {
      const x = xForIndex(i);
      const y = yFor(v);
      return { x, y, value: v };
    });

    const lineD = linePoints
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(2)} ${p.y.toFixed(2)}`)
      .join(' ');

    const ticks = 4;
    const yTicks = Array.from({ length: ticks + 1 }).map((_, idx) => {
      const v = Math.round((maxY * idx) / ticks);
      const y = yFor(v);
      return { v, y };
    });

    return { w, h, padL, padR, padT, padB, innerW, innerH, bars, linePoints, lineD, yTicks, maxY };
  }, [overviewMonthlyCompletedSeries, overviewMonthlySeries]);

  const overviewStates = useMemo(() => {
    const unique = Array.from(new Set(projects.map(p => String(p.state || '')).filter(Boolean)));
    return unique.sort();
  }, [projects]);

  const [showCreateProject, setShowCreateProject] = useState(false);
  const [newProjCode, setNewProjCode] = useState('');
  const [newProjCustomer, setNewProjCustomer] = useState('');
  const [newProjCity, setNewProjCity] = useState('');
  const [newProjState, setNewProjState] = useState<Project['state']>('Uttarakhand');
  const [newProjKw, setNewProjKw] = useState<number>(5);
  const [newProjWorkflow, setNewProjWorkflow] = useState<Project['workflowType']>('CASH');
  const [projError, setProjError] = useState('');

  const getAdminProjectStatus = (p: Project) => {
    if (p.executionStatus) return p.executionStatus;
    const total = p.steps?.length || 0;
    if (total === 0) return 'PENDING' as const;
    const doneCount = (p.steps || []).filter(s => isDoneStatus(s.status as any)).length;
    const hasIssue = (p.steps || []).some(s => normalizeStepStatus(s.status as any) === StepStatus.ISSUE);
    if (doneCount === total) return 'COMPLETED' as const;
    if (hasIssue) return 'ISSUE' as const;
    return doneCount > 0 ? 'ONGOING' as const : 'PENDING' as const;
  };

  const prevCompletedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const completedIds = new Set(projects.filter(p => getAdminProjectStatus(p) === 'COMPLETED').map(p => p.id));
    const prev = prevCompletedRef.current;
    let hasNewCompleted = false;
    completedIds.forEach(id => {
      if (!prev.has(id)) hasNewCompleted = true;
    });
    if (hasNewCompleted && adminProjectStatusTab !== 'COMPLETED') {
      setAdminProjectStatusTab('COMPLETED');
    }
    prevCompletedRef.current = completedIds;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projects]);

  const getStartDateText = (p: Project) => {
    const reg = (p.steps || []).find(s => s.stepCode === 'REG');
    const dt = reg?.updatedAt || p.steps?.[0]?.updatedAt;
    if (!dt) return '—';
    const d = new Date(dt);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString();
  };

  const createProject = async () => {
    setProjError('');
    if (!onUpdateProject) {
      setProjError('Project update handler is not available.');
      return;
    }
    if (!newProjCode || !newProjCustomer) {
      setProjError('Project Code and Customer Name are required.');
      return;
    }

    const base: Project = {
      id: newProjCode,
      customerName: newProjCustomer,
      city: newProjCity || 'NA',
      state: newProjState,
      capacityKW: Number(newProjKw) || 0,
      currentStepCode: '',
      workflowType: newProjWorkflow,
      steps: [],
      quotation: {
        lineItems: [],
        structureCharge: 'NORMAL',
        lumpSumCharge: 0,
        discountPercent: 0,
        isLocked: false
      },
      payments: {
        totalPaid: 0,
        milestones: { initial10: false, second80: false, final10: false },
        bypassApproved: false
      },
      pendingRequests: []
    };

    const withSteps = { ...base, steps: ensureProjectSteps(base) };
    const withCurrent = { ...withSteps, currentStepCode: withSteps.steps[0]?.stepCode || '' };
    const withFolder = ensureClientFolder(withCurrent);

    await onUpdateProject(withFolder);
    setShowCreateProject(false);
    setNewProjCode('');
    setNewProjCustomer('');
    setNewProjCity('');
    setNewProjState('Uttarakhand');
    setNewProjKw(5);
    setNewProjWorkflow('NON_LOAN');
  };

  const openProjectDetails = (project: Project) => {
    setProjectDetailsData(project);
    setShowProjectDetails(true);
  };

  const openUpdateStep = (project: Project, stepCode: string, stepName: string) => {
    const step = project.steps.find(s => s.stepCode === stepCode);
    setStepUpdateData({
      projectId: project.id,
      stepCode,
      stepName,
      currentStatus: step?.status || 'PENDING',
      remarks: step?.remarks || ''
    });
    setShowUpdateStep(true);
  };

  const saveStepUpdate = async () => {
    if (!stepUpdateData.projectId || !stepUpdateData.stepCode) return;
    setStepUpdateLoading(true);
    try {
      const token = localStorage.getItem('token');
      // Map global status to internal step status if needed, or use direct values
      // Backend expects: { status: 'YES' | 'ISSUE' | 'PENDING' | 'LATER', remarks: string }

      const body: any = {
        status: stepUpdateData.currentStatus,
        endDate: stepUpdateData.endDate,
        remarks: stepUpdateData.remarks,
        technicianName: (stepUpdateData as any).technicianName
      };

      const res = await fetch(apiUrl(`/projects/${stepUpdateData.projectId}/execution/${stepUpdateData.stepCode}`), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(body)
      });

      if (!res.ok) throw new Error('Failed to update step');

      // Reload projects to update UI
      if (onUpdateProject) {
        try {
          const projRes = await apiFetch(`/api/projects?id=${stepUpdateData.projectId}`);
          const projData = await projRes.json();
          // The API returns an array or single object depending on implementation, 
          // but usually /api/projects returns an array. 
          // If we query by ID filter, it returns an array properly.
          // Let's assume it returns an array and take the first one.
          // Wait, api/projects usually returns array.
          // Let's check Projects.js to be sure but safe bet is array[0] if array.

          // Actually, let's just use what we have. API usually returns list.
          if (Array.isArray(projData) && projData.length > 0) {
            onUpdateProject(projData[0]);
          } else if (projData && !Array.isArray(projData)) {
            onUpdateProject(projData);
          }
        } catch (e) {
          console.error("Failed to reload project", e);
        }
      }

      setShowUpdateStep(false);
      toast('Step status updated successfully', 'success');
    } catch (err) {
      console.error(err);
      alert('Failed to update step status');
    } finally {
      setStepUpdateLoading(false);
    }
  };

  const handleExport = (type: string) => {
    console.log(`Exporting ${type} to CSV...`);
    alert(`${type} export started. Your download will begin shortly.`);
  };

  const teamsById = useMemo(() => {
    const m = new Map<string, { id: string; name: string }>();
    (teams || []).forEach(t => {
      const id = String((t as any)?.id ?? '').trim();
      if (!id) return;
      m.set(id, { id, name: String((t as any)?.name ?? '') });
    });
    return m;
  }, [teams]);

  const employeesById = useMemo(() => {
    const m = new Map<string, { id: string; name: string }>();
    (employees || []).forEach(e => {
      const id = String((e as any)?.id ?? '').trim();
      if (!id) return;
      m.set(id, { id, name: String((e as any)?.name ?? '') });
    });
    return m;
  }, [employees]);

  const employeesByName = useMemo(() => {
    const m = new Map<string, { id: string; name: string }>();
    (employees || []).forEach(e => {
      const name = String((e as any)?.name ?? '').trim();
      const id = String((e as any)?.id ?? '').trim();
      if (!name) return;
      m.set(name.toLowerCase(), { id, name });
    });
    return m;
  }, [employees]);

  const reportRows = useMemo(() => {
    const getProjectStartDate = (p: Project) => {
      const reg = p.steps.find(s => s.stepCode === 'REG');
      const dt = reg?.updatedAt || p.steps[0]?.updatedAt;
      return dt ? new Date(dt) : new Date(0);
    };

    const getStatus = (p: Project): ProjectReportStatus => {
      if (p.executionStatus) return p.executionStatus;
      const total = p.steps.length;
      const doneCount = p.steps.filter(s => isDoneStatus((s as any).status)).length;
      if (total > 0 && doneCount === total) return 'COMPLETED';
      if (doneCount === 0) return 'PENDING';
      return 'ONGOING';
    };

    return projects.map(p => {
      const startDate = getProjectStartDate(p);
      const status = getStatus(p);

      const siteSurveyStatus = (() => {
        const st = (p as any)?.steps?.find?.((s: any) => String(s?.stepCode || '') === 'site_survey')?.status;
        const norm = String(st || '').trim().toUpperCase();
        return norm || 'PENDING';
      })();

      const teamId = String((p as any)?.teamId ?? '').trim();
      const teamName = teamId ? (teamsById.get(teamId)?.name || teamId) : '—';

      // Note: some screens save roleAssignments.SALES_PERSON as a userName (not userId).
      // Resolve best-effort from id or from employee name.
      const salesPersonRaw = String(
        ((p as any)?.roleAssignments || {})?.SALES_PERSON ??
        (p as any)?.sales_person ??
        (p as any)?.salesPerson ??
        (p as any)?.salesPersonId ??
        ''
      ).trim();
      const salesById = salesPersonRaw ? employeesById.get(salesPersonRaw) : null;
      const salesByName = salesPersonRaw ? employeesByName.get(salesPersonRaw.toLowerCase()) : null;
      const salesPersonId = (salesById?.id || salesByName?.id || salesPersonRaw || '').trim();
      const salesPersonName = salesPersonRaw
        ? (salesById?.name || salesByName?.name || salesPersonRaw)
        : '—';

      const capacityRaw = String((p as any)?.surveyData?.system_capacity ?? (p as any)?.surveyData?.systemCapacity ?? '').trim();
      const capacityKW = capacityRaw || '—';

      const advanceStep = (p as any)?.steps?.find?.((s: any) => String(s?.stepCode || '') === 'advance_10');
      const advanceYesBySteps = String(advanceStep?.status || '').toUpperCase() === 'YES';
      const advanceYesByExec = String((p as any)?.execution?.advance_payment_verified || '').trim().toLowerCase() === 'yes';
      const paymentYesNo = (advanceYesBySteps || advanceYesByExec) ? 'YES' : 'NO';

      const endDate = (() => {
        if (status !== 'COMPLETED') return null;
        const yesSteps = (p as any)?.steps?.filter?.((s: any) => String(s?.status || '').toUpperCase() === 'YES') || [];
        const ts = yesSteps
          .map((s: any) => s?.updatedAt || s?.endDate)
          .filter(Boolean)
          .map((d: any) => {
            const dt = new Date(d);
            return Number.isNaN(dt.getTime()) ? null : dt;
          })
          .filter(Boolean) as Date[];
        if (ts.length === 0) return null;
        return ts.sort((a, b) => b.getTime() - a.getTime())[0];
      })();

      return {
        id: p.id,
        customerName: p.customerName,
        city: p.city,
        state: p.state || '—',
        teamId,
        teamName,
        salesPersonId,
        salesPersonName,
        workflowType: p.surveyPaymentType ? p.workflowType : '—',
        paymentType: paymentYesNo,
        capacityKW,
        currentStepCode: status === 'COMPLETED' ? 'COMPLETED' : p.currentStepCode,
        status,
        siteSurveyStatus,
        startDate,
        endDate
      };
    });
  }, [employeesById, employeesByName, projects, teamsById]);

  const reportStates = useMemo(() => {
    const unique = Array.from(new Set(reportRows.map(r => r.state)));
    return unique.sort();
  }, [reportRows]);

  const reportCities = useMemo(() => {
    const unique = Array.from(new Set(reportRows.map(r => String(r.city || '').trim()).filter(Boolean)));
    return unique.sort();
  }, [reportRows]);

  const [reportState, setReportState] = useState<string>('ALL');
  const [reportCity, setReportCity] = useState<string>('ALL');
  const [reportStatus, setReportStatus] = useState<ProjectReportStatus | 'ALL'>('ALL');
  const [reportCurrentStatus, setReportCurrentStatus] = useState<string>('ALL');
  const [reportStartDate, setReportStartDate] = useState<string>('');
  const [reportEndDate, setReportEndDate] = useState<string>('');
  const [reportTeamId, setReportTeamId] = useState<string>('ALL');
  const [reportSalesPersonId, setReportSalesPersonId] = useState<string>('ALL');

  const reportTeams = useMemo(() => {
    const list = (teams || []).filter(t => Boolean((t as any)?.isActive ?? true));
    return list
      .map(t => ({ id: String((t as any)?.id ?? ''), name: String((t as any)?.name ?? '') }))
      .filter(x => String(x.id || '').trim())
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [teams]);

  const reportSalesPeople = useMemo(() => {
    const uniq = new Map<string, string>();
    (reportRows || []).forEach((r: any) => {
      const id = String(r?.salesPersonId ?? '').trim();
      if (!id) return;
      const name = String(r?.salesPersonName ?? id).trim();
      if (!uniq.has(id)) uniq.set(id, name);
    });
    return Array.from(uniq.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [reportRows]);

  const reportCurrentStatuses = useMemo(() => {
    const unique = Array.from(new Set(reportRows.map(r => r.currentStepCode).filter(Boolean)));
    return unique.sort();
  }, [reportRows]);

  const filteredReportRows = useMemo(() => {
    return reportRows.filter(r => {
      const stateOk = reportState === 'ALL' ? true : r.state === reportState;
      const cityOk = reportCity === 'ALL' ? true : String(r.city || '').trim() === reportCity;
      const statusOk = reportStatus === 'ALL' ? true : r.status === reportStatus;
      const currentOk = reportCurrentStatus === 'ALL' ? true : r.currentStepCode === reportCurrentStatus;
      const startOk = !reportStartDate ? true : r.startDate >= new Date(`${reportStartDate}T00:00:00`);
      const endOk = !reportEndDate ? true : r.startDate <= new Date(`${reportEndDate}T23:59:59`);
      const teamOk = reportTeamId === 'ALL' ? true : String((r as any)?.teamId || '') === reportTeamId;
      const salesOk = reportSalesPersonId === 'ALL' ? true : String((r as any)?.salesPersonId || '') === reportSalesPersonId;
      return stateOk && cityOk && statusOk && currentOk && startOk && endOk && teamOk && salesOk;
    });
  }, [reportCity, reportCurrentStatus, reportEndDate, reportRows, reportSalesPersonId, reportStartDate, reportState, reportStatus, reportTeamId]);

  const reportStats = useMemo(() => {
    const pending = filteredReportRows.filter(r => r.status === 'PENDING').length;
    const ongoing = filteredReportRows.filter(r => r.status === 'ONGOING').length;
    const completed = filteredReportRows.filter(r => r.status === 'COMPLETED').length;
    return { pending, ongoing, completed, total: filteredReportRows.length };
  }, [filteredReportRows]);

  const analyticsByWorkflow = useMemo(() => {
    const map = new Map<string, number>();
    (filteredReportRows || []).forEach((r: any) => {
      const k = String(r?.workflowType || 'UNKNOWN').trim() || 'UNKNOWN';
      map.set(k, (map.get(k) || 0) + 1);
    });
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [filteredReportRows]);

  const analyticsByTeam = useMemo(() => {
    const map = new Map<string, number>();
    (filteredReportRows || []).forEach((r: any) => {
      const k = String((r as any)?.teamName || (r as any)?.teamId || 'UNASSIGNED').trim() || 'UNASSIGNED';
      map.set(k, (map.get(k) || 0) + 1);
    });
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [filteredReportRows]);

  const analyticsByCurrentStep = useMemo(() => {
    const map = new Map<string, number>();
    (filteredReportRows || []).forEach((r: any) => {
      const k = String(r?.currentStepCode || 'UNKNOWN').trim() || 'UNKNOWN';
      map.set(k, (map.get(k) || 0) + 1);
    });
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [filteredReportRows]);

  const renderReportFilters = () => (
    <div className="p-6 border-b border-slate-100 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-bold text-slate-800">Projects</h3>
        <span className="text-xs text-slate-400 font-bold uppercase">Total: {reportStats.total}</span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-7 gap-4">
        <div className="lg:col-span-1">
          <label className="block text-[10px] font-black uppercase tracking-widest text-slate-500 mb-2">State</label>
          <select
            value={reportState}
            onChange={(e) => setReportState(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-slate-900 text-sm font-bold outline-none focus:ring-2 focus:ring-indigo-200"
          >
            <option value="ALL">All States</option>
            {reportStates.map(s => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-1">
          <label className="block text-[10px] font-black uppercase tracking-widest text-slate-500 mb-2">City</label>
          <select
            value={reportCity}
            onChange={(e) => setReportCity(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-slate-900 text-sm font-bold outline-none focus:ring-2 focus:ring-indigo-200"
          >
            <option value="ALL">All Cities</option>
            {reportCities.map(c => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-1">
          <label className="block text-[10px] font-black uppercase tracking-widest text-slate-500 mb-2">Status</label>
          <select
            value={reportStatus}
            onChange={(e) => setReportStatus(e.target.value as any)}
            className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-slate-900 text-sm font-bold outline-none focus:ring-2 focus:ring-indigo-200"
          >
            <option value="ALL">All Status</option>
            <option value="PENDING">PENDING</option>
            <option value="ONGOING">ONGOING</option>
            <option value="COMPLETED">COMPLETED</option>
          </select>
        </div>

        <div className="lg:col-span-1">
          <label className="block text-[10px] font-black uppercase tracking-widest text-slate-500 mb-2">Current Status</label>
          <select
            value={reportCurrentStatus}
            onChange={(e) => setReportCurrentStatus(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-slate-900 text-sm font-bold outline-none focus:ring-2 focus:ring-indigo-200"
          >
            <option value="ALL">All</option>
            {reportCurrentStatuses.map(s => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-1">
          <label className="block text-[10px] font-black uppercase tracking-widest text-slate-500 mb-2">Start Date</label>
          <input
            type="date"
            value={reportStartDate}
            onChange={(e) => setReportStartDate(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-slate-900 text-sm font-bold outline-none focus:ring-2 focus:ring-indigo-200"
          />
        </div>

        <div className="lg:col-span-1">
          <label className="block text-[10px] font-black uppercase tracking-widest text-slate-500 mb-2">End Date</label>
          <input
            type="date"
            value={reportEndDate}
            onChange={(e) => setReportEndDate(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-slate-900 text-sm font-bold outline-none focus:ring-2 focus:ring-indigo-200"
          />
        </div>

        {canLoadAdminMeta && (
          <div className="lg:col-span-1">
            <label className="block text-[10px] font-black uppercase tracking-widest text-slate-500 mb-2">Team</label>
            <select
              value={reportTeamId}
              onChange={(e) => setReportTeamId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-slate-900 text-sm font-bold outline-none focus:ring-2 focus:ring-indigo-200"
            >
              <option value="ALL">All Teams</option>
              {reportTeams.map(t => (
                <option key={t.id} value={t.id}>{t.name || t.id}</option>
              ))}
            </select>
          </div>
        )}

        {canLoadAdminMeta && (
          <div className="lg:col-span-1">
            <label className="block text-[10px] font-black uppercase tracking-widest text-slate-500 mb-2">Salesperson</label>
            <select
              value={reportSalesPersonId}
              onChange={(e) => setReportSalesPersonId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-slate-900 text-sm font-bold outline-none focus:ring-2 focus:ring-indigo-200"
            >
              <option value="ALL">All Salespeople</option>
              {reportSalesPeople.map(sp => (
                <option key={sp.id} value={sp.id}>{sp.name || sp.id}</option>
              ))}
            </select>
          </div>
        )}
      </div>
    </div>
  );

  const exportCsv = () => {
    const header = ['Customer', 'City', 'State', 'Team', 'Salesperson', 'Advance Payment 10%', 'Capacity', 'Workflow', 'Site Survey Status', 'Current Status', 'Status', 'Start Date', 'End Date'];
    const rows = filteredReportRows.map(r => [
      r.customerName,
      r.city,
      r.state,
      (r as any).teamName,
      (r as any).salesPersonName,
      r.paymentType,
      r.capacityKW,
      r.workflowType,
      (r as any).siteSurveyStatus,
      r.currentStepCode,
      r.status,
      r.startDate.toISOString().slice(0, 10),
      r.endDate ? r.endDate.toISOString().slice(0, 10) : '—'
    ]);
    const csv = [header, ...rows]
      .map(cols => cols.map(c => `"${String(c).replaceAll('"', '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `admin-report-${Date.now()}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const exportPdf = () => {
    const html = `
      <html>
        <head>
          <title>Admin Reports</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 24px; }
            h1 { margin: 0 0 12px 0; }
            .meta { color: #666; margin-bottom: 16px; font-size: 12px; }
            table { width: 100%; border-collapse: collapse; margin-top: 16px; }
            th, td { border: 1px solid #ddd; padding: 8px; font-size: 12px; }
            th { background: #f5f5f5; text-align: left; }
          </style>
        </head>
        <body>
          <h1>Admin Reports</h1>
          <div class="meta">Generated: ${new Date().toLocaleString()} | State: ${reportState} | Status: ${reportStatus} | Current Status: ${reportCurrentStatus}</div>
          <div class="meta">Total: ${reportStats.total} | Pending: ${reportStats.pending} | Ongoing: ${reportStats.ongoing} | Completed: ${reportStats.completed}</div>
          <table>
            <thead>
              <tr>
                <th>Customer</th>
                <th>State</th>
                <th>City</th>
                <th>Team</th>
                <th>Salesperson</th>
                <th>Workflow</th>
                <th>Site Survey Status</th>
                <th>Current Status</th>
                <th>Status</th>
                <th>Start Date</th>
                <th>End Date</th>
              </tr>
            </thead>
            <tbody>
              ${filteredReportRows.map(r => `
                <tr>
                  <td>${r.customerName}</td>
                  <td>${r.state}</td>
                  <td>${r.city}</td>
                  <td>${(r as any).teamName || '—'}</td>
                  <td>${(r as any).salesPersonName || '—'}</td>
                  <td>${r.workflowType}</td>
                  <td>${(r as any).siteSurveyStatus || 'PENDING'}</td>
                  <td>${r.currentStepCode}</td>
                  <td>${r.status}</td>
                  <td>${r.startDate.toISOString().slice(0, 10)}</td>
                  <td>${r.endDate ? r.endDate.toISOString().slice(0, 10) : '—'}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </body>
      </html>
    `;
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.open();
    w.document.write(html);
    w.document.close();
    w.focus();
    w.print();
  };

  const exportMaterialsPdf = () => {
    setMatError('');
    const code = String(matSystemFilter || '').trim().toUpperCase();
    if (!code) {
      setMatError('Please select a system type first.');
      return;
    }

    const systemName = (effectivePlantTypes || []).find(p => String(p.code || '').toUpperCase() === code)?.name || code.replaceAll('_', ' ');
    const mats = (materials || []).filter(m => templateMaterialIds.includes(m.id));

    const rows = mats.flatMap(m => {
      const opts = (materialOptions || []).filter(o => o.materialId === m.id);
      if (opts.length === 0) {
        return [{
          materialName: String(m.name || ''),
          optionName: '—',
          price: '—',
          ratePerWatt: '—'
        }];
      }
      return opts.map(o => ({
        materialName: String(m.name || ''),
        optionName: String(o.name || ''),
        price: o.price == null ? '—' : Number(o.price).toLocaleString('en-IN'),
        ratePerWatt: o.ratePerWatt == null ? '—' : Number(o.ratePerWatt).toLocaleString('en-IN')
      }));
    });

    const html = `
      <html>
        <head>
          <title>Materials - ${systemName}</title>
          <style>
            body { font-family: Arial, Helvetica, sans-serif; padding: 24px; color: #111; }
            h1 { margin: 0 0 6px; font-size: 20px; }
            .meta { color: #555; font-size: 12px; margin-bottom: 16px; }
            table { width: 100%; border-collapse: collapse; margin-top: 8px; }
            th, td { border: 1px solid #ddd; padding: 8px; font-size: 12px; vertical-align: top; }
            th { background: #f5f5f5; text-align: left; }
          </style>
        </head>
        <body>
          <h1>Materials - ${systemName}</h1>
          <div class="meta">Generated: ${new Date().toLocaleString()}</div>
          <table>
            <thead>
              <tr>
                <th>Material Name</th>
                <th>Option</th>
                <th>Price (₹)</th>
                <th>Rate/W</th>
              </tr>
            </thead>
            <tbody>
              ${rows.map(r => `
                <tr>
                  <td>${r.materialName}</td>
                  <td>${r.optionName}</td>
                  <td>${r.price}</td>
                  <td>${r.ratePerWatt}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </body>
      </html>
    `;

    const w = window.open('', '_blank');
    if (!w) return;
    w.document.open();
    w.document.write(html);
    w.document.close();
    w.focus();
    w.print();
  };

  const renderContent = () => {
    switch (view) {
      case 'documents':
        return (
          <div className="space-y-6">
            <div className="bg-white/70 backdrop-blur-xl p-6 rounded-2xl shadow-sm border border-slate-200/70">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div>
                  <div className="text-xl font-black text-slate-900 tracking-tight">Documents Vault</div>
                  <div className="text-sm text-slate-400 font-semibold">Manage and view project documents and storage</div>
                </div>

                <div className="flex-1 max-w-md">
                  <div className="flex items-center justify-between mb-2">
                    <div className="text-xs font-black text-slate-500 uppercase tracking-wider">Storage Usage</div>
                    <div className="text-xs font-black text-slate-900">{storageStats?.usedFormatted || '0 B'} / 3 GB</div>
                  </div>
                  <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div 
                      className={`h-full transition-all duration-500 ${
                        (storageStats?.percentage || 0) > 90 ? 'bg-red-500' : (storageStats?.percentage || 0) > 70 ? 'bg-amber-500' : 'bg-blue-600'
                      }`}
                      style={{ width: `${storageStats?.percentage || 0}%` }}
                    />
                  </div>
                  <div className="mt-1 text-[10px] text-slate-400 font-semibold text-right">
                    {storageStats?.percentage || 0}% used
                  </div>
                </div>

                <button
                  type="button"
                  onClick={loadDocsIndex}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-800 text-sm font-black hover:bg-slate-50 flex items-center gap-2"
                  disabled={docsIndexLoading}
                >
                  <RefreshCw size={14} className={docsIndexLoading ? 'animate-spin' : ''} />
                  Refresh
                </button>
              </div>
            </div>

            <div className="bg-white/70 backdrop-blur-xl p-4 rounded-2xl shadow-sm border border-slate-200/70">
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex-1 min-w-[200px]">
                  <div className="relative">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Search projects by name, city or ID..."
                      value={projectSearchTerm}
                      onChange={(e) => setProjectSearchTerm(e.target.value)}
                      className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500/40"
                    />
                  </div>
                </div>
                <div className="w-48">
                  <div className="relative">
                    <select
                      value={selectedCityFilter}
                      onChange={(e) => setSelectedCityFilter(e.target.value)}
                      className="w-full appearance-none px-4 py-2 pr-10 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500/40 cursor-pointer"
                    >
                      <option value="ALL">All Cities</option>
                      {[...new Set(docsIndexRows.map(r => r?.city).filter(Boolean))].sort().map(city => (
                        <option key={city} value={city}>{city}</option>
                      ))}
                    </select>
                    <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  </div>
                </div>
                {docsProjectId && (
                  <div className="flex-1 min-w-[200px]">
                    <div className="relative">
                      <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        placeholder={`Search files in ${selectedProjectName}...`}
                        value={documentSearchTerm}
                        onChange={(e) => setDocumentSearchTerm(e.target.value)}
                        className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500/40"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {(docsIndexError || docsError) && (
              <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl text-sm font-bold">
                {docsIndexError || docsError}
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white/70 backdrop-blur-xl rounded-2xl shadow-sm border border-slate-200/70 overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200/70 bg-gradient-to-r from-slate-50 to-white">
                  <div className="text-sm font-black text-slate-900">Projects</div>
                </div>
                <div className="max-h-[70vh] overflow-auto">
                  {docsIndexLoading ? (
                    <div className="p-10 text-center text-slate-500">Loading...</div>
                  ) : (
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 border-b border-slate-200">
                        <tr>
                          <th className="px-6 py-3 text-left text-xs font-black text-slate-600 uppercase tracking-wider">Project</th>
                          <th className="px-6 py-3 text-left text-xs font-black text-slate-600 uppercase tracking-wider">City</th>
                          <th className="px-6 py-3 text-right text-xs font-black text-slate-600 uppercase tracking-wider">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {docsIndexRows
                          .filter(r => {
                            const searchLower = projectSearchTerm.toLowerCase();
                            const customerName = String(r?.customerName || '').toLowerCase();
                            const city = String(r?.city || '').toLowerCase();
                            const projectId = String(r?.projectId || '').toLowerCase();
                            const matchesSearch = customerName.includes(searchLower) || 
                                                  city.includes(searchLower) || 
                                                  projectId.includes(searchLower);
                            const matchesCity = selectedCityFilter === 'ALL' || city === selectedCityFilter.toLowerCase();
                            return matchesSearch && matchesCity;
                          })
                          .map((r, idx) => (
                          <tr key={String(r?.projectId ?? idx)} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/60'}>
                            <td className="px-6 py-4">
                              <div className="font-black text-slate-900">{String(r?.customerName || '-')}</div>
                              <div className="text-xs text-slate-500 font-semibold">ID: {String(r?.projectId || '-')}{r?.mobile ? ` • ${String(r.mobile)}` : ''}</div>
                            </td>
                            <td className="px-6 py-4 text-slate-700 font-semibold">{String(r?.city || '-')}</td>
                            <td className="px-6 py-4 text-right">
                              <div className="flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const pid = String(r?.projectId || '').trim();
                                    const projectName = String(r?.customerName || '').trim();
                                    setDocsProjectId(pid);
                                    setSelectedProjectName(projectName);
                                    loadProjectDocs(pid);
                                  }}
                                  className="p-2 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                                  title="View documents"
                                >
                                  <Eye size={14} />
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const pid = String(r?.projectId || '').trim();
                                    const token = localStorage.getItem('auth_token') || '';
                                    try {
                                      const response = await fetch(`${apiUrl('/api/admin/documents/projects')}/${encodeURIComponent(pid)}/download-zip`, {
                                        method: 'GET',
                                        headers: {
                                          'Authorization': `Bearer ${token}`,
                                        },
                                      });
                                      
                                      if (!response.ok) {
                                        const errorData = await response.json();
                                        throw new Error(errorData.error || 'Failed to download documents');
                                      }
                                      
                                      const blob = await response.blob();
                                      const url = window.URL.createObjectURL(blob);
                                      const a = document.createElement('a');
                                      a.href = url;
                                      a.download = `${pid}_documents.zip`;
                                      document.body.appendChild(a);
                                      a.click();
                                      window.URL.revokeObjectURL(url);
                                      document.body.removeChild(a);
                                      toast('Documents downloaded successfully', 'success');
                                    } catch (err) {
                                      console.error('Download error:', err);
                                      toast(String(err?.message || 'Failed to download documents'), 'error');
                                    }
                                  }}
                                  className="p-2 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                                  title="Download all documents as ZIP"
                                >
                                  <Download size={14} />
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const pid = String(r?.projectId || '').trim();
                                    const projectName = String(r?.customerName || '').trim();
                                    if (!confirm(`Delete entire project folder for "${projectName}"? This will delete all documents permanently.`)) return;
                                    
                                    try {
                                      const res = await apiFetch(`/api/admin/documents/projects/${encodeURIComponent(pid)}/delete-folder`, {
                                        method: 'DELETE',
                                        headers: { 'Authorization': `Bearer ${authToken}` }
                                      });
                                      if (res.ok) {
                                        toast('Project folder deleted successfully', 'success');
                                        loadDocsIndex();
                                        loadStorageStats();
                                        if (docsProjectId === pid) {
                                          setDocsProjectId('');
                                          setDocsRows([]);
                                        }
                                      } else {
                                        const data = await res.json().catch(() => ({}));
                                        toast(data?.error || 'Failed to delete project folder', 'error');
                                      }
                                    } catch (e) {
                                      toast('Failed to delete project folder', 'error');
                                    }
                                  }}
                                  className="p-2 rounded-lg border border-red-200 bg-white text-red-600 hover:bg-red-50"
                                  title="Delete project folder"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                        {!docsIndexLoading && docsIndexRows.length === 0 && (
                          <tr>
                            <td colSpan={3} className="px-6 py-10 text-center text-slate-500 font-semibold">No projects found.</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>

              <div className="bg-white/70 backdrop-blur-xl rounded-2xl shadow-sm border border-slate-200/70 overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200/70 bg-gradient-to-r from-slate-50 to-white">
                  <div className="text-sm font-black text-slate-900">Documents</div>
                  <div className="text-xs text-slate-500 font-semibold">
                    {docsProjectId ? (
                      <span>
                        {selectedProjectName}
                      </span>
                    ) : (
                      'No project selected'
                    )}
                  </div>
                </div>

                <div className="max-h-[70vh] overflow-auto">
                  {!docsProjectId ? (
                    <div className="p-10 text-center text-slate-500">Select a project to view documents.</div>
                  ) : docsLoading ? (
                    <div className="p-10 text-center text-slate-500">Loading documents...</div>
                  ) : (
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 border-b border-slate-200">
                        <tr>
                          <th className="px-6 py-3 text-left text-xs font-black text-slate-600 uppercase tracking-wider">File</th>
                          <th className="px-6 py-3 text-left text-xs font-black text-slate-600 uppercase tracking-wider">Size</th>
                          <th className="px-6 py-3 text-right text-xs font-black text-slate-600 uppercase tracking-wider">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {docsRows
                          .filter(d => {
                            const searchLower = documentSearchTerm.toLowerCase();
                            const fileName = String(d?.name || '').toLowerCase();
                            return fileName.includes(searchLower);
                          })
                          .map((d, idx) => {
                          const url = String(d?.url || '');
                          const fullUrl = url ? apiUrl(url) : '';
                          const downloadUrl = fullUrl
                            ? (fullUrl.includes('?') ? `${fullUrl}&download=1` : `${fullUrl}?download=1`)
                            : '';
                          return (
                            <tr key={`${String(d?.relPath || idx)}`} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/60'}>
                              <td className="px-6 py-4">
                                <div className="font-black text-slate-900">{String(d?.name || '-')}</div>
                              </td>
                              <td className="px-6 py-4 text-slate-700 font-semibold">{formatFileSize(d?.size)}</td>
                              <td className="px-6 py-4 text-right">
                                {fullUrl ? (
                                  <div className="flex items-center justify-end gap-1.5">
                                    <button
                                      onClick={() => window.open(fullUrl, '_blank', 'noopener,noreferrer')}
                                      title="View"
                                      className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900"
                                    >
                                      <Eye size={14} />
                                    </button>
                                    <button
                                      onClick={async () => {
                                        try {
                                          const response = await fetch(fullUrl);
                                          const blob = await response.blob();
                                          const blobUrl = window.URL.createObjectURL(blob);
                                          const link = document.createElement('a');
                                          link.href = blobUrl;
                                          link.download = String(d?.name || 'document');
                                          document.body.appendChild(link);
                                          link.click();
                                          document.body.removeChild(link);
                                          window.URL.revokeObjectURL(blobUrl);
                                        } catch (e) {
                                          console.error('Download failed:', e);
                                          alert('Failed to download file');
                                        }
                                      }}
                                      title="Download"
                                      className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-slate-800 text-white hover:bg-slate-700"
                                    >
                                      <Download size={14} />
                                    </button>
                                    <button
                                      onClick={async () => {
                                        if (!confirm(`Delete "${String(d?.name || 'this document')}"?`)) return;
                                        try {
                                          const res = await apiFetch('/api/documents/delete-file', {
                                            method: 'DELETE',
                                            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${authToken}` },
                                            body: JSON.stringify({ url: d?.url, projectId: docsProjectId })
                                          });
                                          if (res.ok) {
                                            loadProjectDocs(docsProjectId);
                                            loadStorageStats();
                                          } else {
                                            alert('Failed to delete document');
                                          }
                                        } catch (e) {
                                          alert('Failed to delete document');
                                        }
                                      }}
                                      title="Delete"
                                      className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                                    >
                                      <Trash2 size={14} />
                                    </button>
                                  </div>
                                ) : (
                                  <span className="text-xs text-slate-400 font-semibold">-</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                        {docsRows.length === 0 && (
                          <tr>
                            <td colSpan={3} className="px-6 py-10 text-center text-slate-500 font-semibold">No documents found.</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      case 'overview':
        return (
          <div className="space-y-8">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold hidden md:block">Dashboard Overview</h2>
              <div className="flex flex-wrap gap-3">
                <select
                  value={overviewTeamId}
                  onChange={(e) => setOverviewTeamId(e.target.value)}
                  className="bg-slate-50 dark:bg-slate-800 px-4 py-2 rounded-full text-xs font-bold border border-slate-200 dark:border-slate-700"
                >
                  <option value="ALL">All Teams</option>
                  {teams.filter(t => t.isActive).map(t => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
                <select
                  value={overviewState}
                  onChange={(e) => setOverviewState(e.target.value)}
                  className="bg-slate-50 dark:bg-slate-800 px-4 py-2 rounded-full text-xs font-bold border border-slate-200 dark:border-slate-700"
                >
                  <option value="ALL">All States</option>
                  {overviewStates.map(s => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
                {(overviewTeamId !== 'ALL' || overviewState !== 'ALL') && (
                  <button
                    className="bg-white dark:bg-slate-900 px-4 py-2 rounded-full text-xs font-bold border border-slate-200 dark:border-slate-700"
                    onClick={() => {
                      setOverviewTeamId('ALL');
                      setOverviewState('ALL');
                    }}
                  >
                    Clear Filters
                  </button>
                )}

                {showReviewImageSizeAlert && (
                  <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
                    <div className="absolute inset-0 bg-slate-950/60" onClick={() => setShowReviewImageSizeAlert(false)} />
                    <div className="relative w-full max-w-md rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden">
                      <div className="p-5 border-b border-slate-100 flex items-center justify-between">
                        <div className="text-sm font-black text-slate-900">Invalid Image Size</div>
                        <button
                          type="button"
                          onClick={() => setShowReviewImageSizeAlert(false)}
                          className="h-8 w-8 rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 font-black"
                          aria-label="Close"
                        >
                          ✕
                        </button>
                      </div>
                      <div className="p-5">
                        <div className="text-sm font-bold text-slate-700">{reviewImageSizeAlertText}</div>
                        <div className="mt-4 flex justify-end">
                          <button
                            type="button"
                            onClick={() => setShowReviewImageSizeAlert(false)}
                            className="px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-black hover:bg-slate-800"
                          >
                            OK
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
                <button
                  className="bg-slate-50 dark:bg-slate-800 px-4 py-2 rounded-full text-xs font-bold border border-slate-200 dark:border-slate-700 flex items-center gap-2"
                  onClick={() => handleExport('reports')}
                >
                  Last 7 Months <Calendar size={14} />
                </button>
                <button
                  className="bg-primary text-white text-xs font-bold px-4 py-2 rounded-full hover:shadow-lg transition-shadow flex items-center gap-2"
                  onClick={() => setShowCreateProject(true)}
                >
                  <Plus size={16} /> New Project
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              {stats.map((stat, i) => (
                <div key={stat.label} className="bg-white dark:bg-slate-900 p-6 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800">
                  <div className="flex justify-between items-start mb-4">
                    <div className="p-2 bg-primary/10 rounded-lg text-primary">{stat.icon}</div>
                    <span className="text-emerald-500 text-xs font-bold">{stat.trend}</span>
                  </div>
                  <p className="text-slate-500 text-sm font-medium">{stat.label}</p>
                  <h3 className="text-2xl font-bold">{stat.value}</h3>
                </div>
              ))}
            </div>
            {showCreateProject && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setShowCreateProject(false)} />
                <div className="relative w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 shadow-xl">
                  <div className="p-6 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <h3 className="font-bold text-slate-900 dark:text-white tracking-tight">Create Project</h3>
                    <button onClick={() => setShowCreateProject(false)} className="text-slate-500 hover:text-slate-900 dark:hover:text-white font-bold transition-colors">✕</button>
                  </div>
                  <div className="p-6 space-y-4">
                    {projError && (
                      <div className="bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 text-rose-700 dark:text-rose-200 px-4 py-3 rounded-xl text-sm font-bold">
                        {projError}
                      </div>
                    )}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Project Code</label>
                        <input value={newProjCode} onChange={(e) => setNewProjCode(e.target.value)} placeholder="PRJ-2026-001" className="w-full px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-primary/50" />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Customer Name</label>
                        <input value={newProjCustomer} onChange={(e) => setNewProjCustomer(e.target.value)} className="w-full px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-primary/50" />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">City</label>
                        <input value={newProjCity} onChange={(e) => setNewProjCity(e.target.value)} className="w-full px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-primary/50" />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">State</label>
                        <select value={newProjState} onChange={(e) => setNewProjState(e.target.value as Project['state'])} className="w-full px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-primary/50">
                          <option value="Uttarakhand">Uttarakhand</option>
                          <option value="Uttar Pradesh">Uttar Pradesh</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Capacity (kW)</label>
                        <input type="number" value={newProjKw} onChange={(e) => setNewProjKw(Number(e.target.value))} className="w-full px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-primary/50" />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Workflow Type</label>
                        <select value={newProjWorkflow} onChange={(e) => setNewProjWorkflow(e.target.value as Project['workflowType'])} className="w-full px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-primary/50">
                          <option value="NON_LOAN">NON_LOAN</option>
                          <option value="LOAN">LOAN</option>
                          <option value="CASH">CASH</option>
                        </select>
                      </div>
                    </div>
                    <div className="flex justify-end gap-3 pt-2">
                      <button onClick={() => setShowCreateProject(false)} className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">Cancel</button>
                      <button onClick={createProject} className="bg-primary text-white px-4 py-2 rounded-xl text-sm font-bold hover:shadow-lg transition-shadow">Create</button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {showEditStreetLight && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                <div className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm" onClick={() => { setShowEditStreetLight(false); setStreetLightEditRow(null); }} />
                <div className="relative w-full max-w-2xl max-h-[90vh] bg-white/90 backdrop-blur-xl rounded-3xl shadow-2xl border border-slate-200/70 overflow-hidden flex flex-col">
                  <div className="p-6 border-b border-slate-200/70 bg-gradient-to-r from-indigo-50 to-white flex items-center justify-between">
                    <div>
                      <div className="text-sm font-black text-slate-900">Edit Street Light</div>
                    </div>
                    <button onClick={() => { setShowEditStreetLight(false); setStreetLightEditRow(null); }} className="text-slate-500 hover:text-slate-800 font-black transition-colors">✕</button>
                  </div>

                  <div className="p-6 space-y-4">
                    {streetLightError && (
                      <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl text-sm font-bold">
                        {streetLightError}
                      </div>
                    )}

                    {(() => {
                      const qtyCol = streetLightsColumns.find(c => String(c).toLowerCase() === 'quantity')
                        || streetLightsColumns.find(c => String(c).toLowerCase() === 'qty')
                        || streetLightsColumns.find(c => String(c).toLowerCase().includes('quantity'));
                      const qtyVal = qtyCol ? Number(streetLightDraft?.[qtyCol] ?? '') : NaN;
                      const extra = Number(streetLightDraft?.small_qty_extra_charge ?? '1200');
                      const shouldApply = Number.isFinite(qtyVal) && qtyVal > 0 && qtyVal < 50;

                      return (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div className="sm:col-span-2">
                            <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Extra Charge if Quantity &lt; 50 (₹)</label>
                            <div className="-mt-1 mb-2 text-[11px] font-bold text-slate-500">
                              Note: If quantity is less than 50, this extra charge will be added to the total.
                            </div>
                            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                              <input
                                value={streetLightDraft?.small_qty_extra_charge ?? '1200'}
                                onChange={(e) => setStreetLightDraft(prev => ({ ...(prev || {}), small_qty_extra_charge: e.target.value }))}
                                className="w-full sm:w-64 px-4 py-2 border border-slate-200/80 rounded-xl bg-white/70 focus:outline-none focus:ring-2 focus:ring-primary/40"
                                inputMode="numeric"
                              />
                              {qtyCol && shouldApply && (
                                <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-black">
                                  Qty {qtyVal} &lt; 50 → + ₹{Number.isFinite(extra) ? extra : 1200}
                                </div>
                              )}
                              {qtyCol && Number.isFinite(qtyVal) && qtyVal >= 50 && (
                                <div className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 text-xs font-black">
                                  Qty {qtyVal} ≥ 50 → No extra charge
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {streetLightsColumns.filter(c => String(c).toLowerCase() !== 'small_qty_extra_charge').map(col => (
                        <div key={col}>
                          <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">{String(col).toLowerCase() === 'small_qty_extra_charge' ? 'Minimum quantity extra charge' : String(col).replaceAll('_', ' ').replaceAll('-', ' ')}</label>
                          {(() => {
                            const c = String(col).toLowerCase().trim();
                            const isActiveCol = c === 'active' || c === 'is_active' || c === 'isactive';
                            if (isActiveCol) {
                              const vRaw = String(streetLightDraft?.[col] ?? '').trim();
                              const v = vRaw === '1' || vRaw.toLowerCase() === 'active' ? '1' : '0';
                              return (
                                <select
                                  value={v}
                                  onChange={(e) => setStreetLightDraft(prev => ({ ...(prev || {}), [col]: e.target.value }))}
                                  className="w-full px-4 py-2 border border-slate-200/80 rounded-xl bg-white/70 focus:outline-none focus:ring-2 focus:ring-primary/40"
                                >
                                  <option value="1">Active</option>
                                  <option value="0">Inactive</option>
                                </select>
                              );
                            }

                            return (
                              <input
                                value={streetLightDraft?.[col] ?? ''}
                                onChange={(e) => setStreetLightDraft(prev => {
                                  const next = { ...(prev || {}), [col]: e.target.value } as Record<string, any>;

                                  const qtyCol = streetLightsColumns.find(c => String(c).toLowerCase() === 'quantity')
                                    || streetLightsColumns.find(c => String(c).toLowerCase() === 'qty')
                                    || streetLightsColumns.find(c => String(c).toLowerCase().includes('quantity'));

                                  const rateCol = streetLightsColumns.find(c => ['rate', 'unit_rate', 'unitrate', 'unit_price', 'unitprice', 'price', 'per_unit', 'perunit']
                                    .some(k => String(c).toLowerCase() === k || String(c).toLowerCase().includes(k)));

                                  const totalCol = streetLightsColumns.find(c => ['total', 'amount', 'final', 'net', 'grand']
                                    .some(k => String(c).toLowerCase() === k || String(c).toLowerCase().includes(k)));

                                  const qtyVal = qtyCol ? Number(next?.[qtyCol] ?? '') : NaN;
                                  const rateVal = rateCol ? Number(next?.[rateCol] ?? '') : NaN;
                                  const extra = Number(next?.small_qty_extra_charge ?? '1200');

                                  if (totalCol && Number.isFinite(qtyVal) && Number.isFinite(rateVal)) {
                                    const add = (qtyVal > 0 && qtyVal < 50) ? (Number.isFinite(extra) ? extra : 1200) : 0;
                                    next[totalCol] = String((qtyVal * rateVal) + add);
                                  }

                                  return next;
                                })}
                                className="w-full px-4 py-2 border border-slate-200/80 rounded-xl bg-white/70 focus:outline-none focus:ring-2 focus:ring-primary/40"
                              />
                            );
                          })()}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="p-6 pt-0 flex justify-end gap-3">
                    <button
                      onClick={() => { setShowEditStreetLight(false); setStreetLightEditRow(null); }}
                      className="px-4 py-2 border border-slate-200/80 rounded-xl text-sm font-black text-slate-700 hover:bg-white transition-colors"
                      disabled={streetLightLoading}
                    >
                      Cancel
                    </button>
                    <button
                      onClick={saveStreetLightRow}
                      disabled={streetLightLoading}
                      className="px-4 py-2 bg-primary text-white rounded-xl text-sm font-black shadow-sm hover:bg-primary/90 hover:shadow-md hover:-translate-y-0.5 transition-all disabled:opacity-50"
                    >
                      Save
                    </button>
                  </div>
                </div>
              </div>
            )}

          </div>
        );

      case 'reviews':
        return (
          <div className="space-y-6">
            <div className="bg-white/70 backdrop-blur-xl p-6 rounded-2xl shadow-sm border border-slate-200/70 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-black text-slate-900 tracking-tight">Reviews</h2>
                <p className="text-sm text-slate-400">Create reviews to show in quotation PDF</p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={reviewRatingFilter}
                  onChange={(e) => {
                    const v = String(e.target.value);
                    setReviewRatingFilter(v === 'ALL' ? 'ALL' : Number(v));
                  }}
                  className="px-3 py-2 rounded-xl border border-slate-200/80 bg-white/70 text-slate-900 text-xs font-black hover:bg-white transition-colors"
                >
                  <option value="ALL">All Ratings</option>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>{n}+</option>
                  ))}
                </select>
              </div>
            </div>

            {reviewError && (
              <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl text-sm font-bold">
                {reviewError}
              </div>
            )}

            <div className="bg-white/70 backdrop-blur-xl rounded-2xl shadow-sm border border-slate-200/70 overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200/70 flex items-center justify-between bg-gradient-to-r from-slate-50 to-white">
                <div className="text-sm font-black text-slate-900">All Reviews</div>
              </div>
              <div className="overflow-auto custom-scrollbar max-h-[70vh]" style={{ scrollbarGutter: 'stable', scrollbarWidth: 'thin', scrollbarColor: 'rgba(148,163,184,0.60) transparent' }}>
                <table className="w-full text-sm">
                  <thead className="bg-gradient-to-r from-slate-50 to-slate-100 border-b border-slate-200">
                    <tr>
                      <th className="px-6 py-4 text-left text-xs font-bold text-slate-700 uppercase tracking-wider">Customer</th>
                      <th className="px-6 py-4 text-left text-xs font-bold text-slate-700 uppercase tracking-wider">Rating</th>
                      <th className="px-6 py-4 text-left text-xs font-bold text-slate-700 uppercase tracking-wider">Text</th>
                      <th className="px-6 py-4 text-left text-xs font-bold text-slate-700 uppercase tracking-wider">Image</th>
                      <th className="px-6 py-4 text-left text-xs font-bold text-slate-700 uppercase tracking-wider">Status</th>
                      <th className="px-6 py-4 text-right text-xs font-bold text-slate-700 uppercase tracking-wider">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-slate-100">
                    {filteredAdminReviews.map(r => (
                      <tr key={r.id} className="hover:bg-primary/5 transition-all duration-150">
                        <td className="px-6 py-4">
                          <div className="text-sm font-semibold text-slate-900">{r.customerName || '—'}</div>
                        </td>
                        <td className="px-6 py-4">
                          <div className="inline-flex items-center gap-1">
                            {Array.from({ length: 5 }).map((_, i) => (
                              <Star
                                key={i}
                                size={14}
                                className={i < (r.rating || 0) ? 'text-amber-500 fill-amber-500' : 'text-slate-300'}
                              />
                            ))}
                          </div>
                        </td>
                        <td className="px-6 py-4 text-slate-700 font-semibold">
                          <div className="max-w-[520px] line-clamp-3">{r.reviewText || '—'}</div>
                        </td>
                        <td className="px-6 py-4">
                          {r.imageData ? (
                            <img src={r.imageData} className="h-12 w-12 rounded-lg object-cover border border-slate-200" />
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-6 py-4">
                          <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider ${r.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{r.isActive ? 'Active' : 'Inactive'}</span>
                        </td>
                        <td className="px-6 py-4 text-right">
                          <div className="inline-flex items-center justify-end gap-2 flex-nowrap">
                            <button
                              onClick={() => openViewReview(r)}
                              className="inline-flex items-center justify-center p-2 rounded-xl border border-slate-200 bg-white text-slate-800 hover:bg-slate-50"
                              disabled={reviewLoading}
                              title="View"
                              aria-label="View"
                            >
                              <Eye size={16} />
                            </button>
                            <button
                              onClick={() => openEditReview(r)}
                              className="inline-flex items-center justify-center p-2 rounded-xl border border-slate-200 bg-white text-primary hover:bg-primary/5"
                              disabled={reviewLoading}
                              title="Edit"
                              aria-label="Edit"
                            >
                              <Pencil size={16} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}

                    {!reviewLoading && filteredAdminReviews.length === 0 && (
                      <tr>
                        <td className="px-6 py-10 text-center text-slate-400" colSpan={6}>No reviews found.</td>
                      </tr>
                    )}
                    {reviewLoading && (
                      <tr>
                        <td className="px-6 py-10 text-center text-slate-400" colSpan={6}>Loading...</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {showCreateReview && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                <div className="absolute inset-0 bg-slate-900/50" onClick={() => setShowCreateReview(false)} />
                <div className="relative w-full max-w-2xl max-h-[90vh] bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col">
                  <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between shrink-0">
                    <div>
                      <h3 className="text-lg font-black text-slate-900">{reviewMode === 'edit' ? 'Edit Review' : 'Create Review'}</h3>
                      <div className="text-xs font-semibold text-slate-500">This will appear in Quotation PDF</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowCreateReview(false)}
                      className="h-9 w-9 rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 font-black"
                      aria-label="Close"
                    >
                      ✕
                    </button>
                  </div>
                  <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-4 overflow-y-auto flex-1 min-h-0">
                    <div className="md:col-span-2">
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Customer Name</label>
                      <input value={reviewCustomerName} onChange={(e) => setReviewCustomerName(e.target.value)} className="w-full px-4 py-2.5 border border-slate-200 rounded-xl bg-white focus:ring-2 focus:ring-primary/30 outline-none" />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Star Rating</label>
                      <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
                        <div className="flex items-center gap-1">
                          {Array.from({ length: 5 }).map((_, i) => {
                            const n = i + 1;
                            const active = n <= (reviewRating || 0);
                            return (
                              <button
                                key={n}
                                type="button"
                                onClick={() => setReviewRating(n)}
                                className="p-1 rounded-lg hover:bg-slate-50"
                                title={`${n} star`}
                              >
                                <Star size={18} className={active ? 'text-amber-500 fill-amber-500' : 'text-slate-300'} />
                              </button>
                            );
                          })}
                        </div>
                        <div className="ml-auto text-xs font-black text-slate-700">{reviewRating}/5</div>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Status</label>
                      <select value={reviewActive ? 'ACTIVE' : 'INACTIVE'} onChange={(e) => setReviewActive(e.target.value === 'ACTIVE')} className="w-full px-4 py-2.5 border border-slate-200 rounded-xl bg-white focus:ring-2 focus:ring-primary/30 outline-none">
                        <option value="ACTIVE">ACTIVE</option>
                        <option value="INACTIVE">INACTIVE</option>
                      </select>
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Review Text</label>
                      {(() => {
                        const maxChars = 400;
                        const maxWords = 80;
                        const words = String(reviewText || '').trim().split(/\s+/).filter(Boolean);
                        return (
                          <>
                            <textarea
                              value={reviewText}
                              onChange={(e) => setReviewText(e.target.value)}
                              rows={6}
                              maxLength={maxChars}
                              className="w-full px-4 py-3 border border-slate-200 rounded-xl bg-white focus:ring-2 focus:ring-primary/30 outline-none"
                            />
                            <div className="mt-2 flex items-center justify-between text-[11px] font-bold text-slate-500">
                              <div>Max {maxChars} chars / {maxWords} words</div>
                              <div>
                                {String(reviewText || '').length}/{maxChars} chars • {words.length}/{maxWords} words
                              </div>
                            </div>
                          </>
                        );
                      })()}
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Image</label>
                      <div className="flex flex-col md:flex-row md:items-center gap-4">
                        <div className="flex items-center gap-3">
                          <label className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-900 text-xs font-black hover:bg-slate-50 cursor-pointer">
                            Choose Image
                            <input
                              type="file"
                              accept="image/*"
                              onChange={async (e) => {
                                const f = e.target.files?.[0];
                                if (!f) return;

                                // Convert to Base64
                                const reader = new FileReader();
                                reader.onload = () => {
                                  const result = reader.result as string;
                                  setReviewImageData(result);

                                  // Load image to check dimensions
                                  const img = new Image();
                                  img.onload = () => {
                                    const w = Number(img.naturalWidth || 0);
                                    const h = Number(img.naturalHeight || 0);
                                    setReviewImageSize({ width: w, height: h });

                                    const isSquare = w > 0 && h > 0 && w === h;
                                    const meetsMin = w >= requiredReviewImageMinPx && h >= requiredReviewImageMinPx;
                                    if (!isSquare || !meetsMin) {
                                      setReviewImageSizeAlertText(
                                        `Image size should be square and minimum ${requiredReviewImageMinPx}×${requiredReviewImageMinPx}px. Selected: ${w}×${h}px.`
                                      );
                                      setShowReviewImageSizeAlert(true);
                                    }
                                  };
                                  img.src = result;
                                };
                                reader.onerror = () => {
                                  alert('Failed to read file');
                                };
                                reader.readAsDataURL(f);
                              }}
                              className="hidden"
                            />
                          </label>
                          {reviewImageData ? (
                            <button
                              type="button"
                              onClick={() => { setReviewImageData(''); setReviewImageSize(null); }}
                              className="px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-black hover:bg-slate-50"
                            >
                              Remove
                            </button>
                          ) : null}
                        </div>

                        <div className="flex items-center gap-4">
                          {reviewImageData ? (
                            <img src={reviewImageData} className="h-24 w-24 rounded-2xl object-cover border border-slate-200" />
                          ) : (
                            <div className="h-24 w-24 rounded-2xl border border-dashed border-slate-300 bg-slate-50" />
                          )}
                          <div className="text-xs text-slate-500 font-semibold">
                            <div>Recommended: square image</div>
                            <div className="mt-1">Required: {requiredReviewImageMinPx}×{requiredReviewImageMinPx}px or more (Square)</div>
                            {reviewImageSize ? (
                              <div className="mt-1">Size: {reviewImageSize.width} × {reviewImageSize.height}px</div>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-end gap-3 shrink-0 bg-white">
                    <button
                      type="button"
                      onClick={() => {
                        setShowCreateReview(false);
                        setReviewMode('create');
                        setEditReviewId(null);
                      }}
                      className="px-4 py-2.5 border border-slate-200 rounded-xl text-sm font-black text-slate-700 hover:bg-slate-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={reviewMode === 'edit' ? updateReview : createReview}
                      disabled={reviewLoading}
                      className="px-4 py-2.5 bg-slate-900 text-white rounded-xl text-sm font-black disabled:opacity-50"
                    >
                      Save
                    </button>
                  </div>
                </div>
              </div>
            )}

            {showViewReview && selectedReview && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                <div className="absolute inset-0 bg-slate-900/50" onClick={() => setShowViewReview(false)} />
                <div className="relative w-full max-w-2xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden">
                  <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between">
                    <div>
                      <h3 className="text-lg font-black text-slate-900">Review</h3>
                      <div className="text-xs font-semibold text-slate-500">Preview</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowViewReview(false)}
                      className="h-9 w-9 rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 font-black"
                      aria-label="Close"
                    >
                      ✕
                    </button>
                  </div>

                  <div className="p-6 space-y-5">
                    <div className="flex items-start gap-4">
                      {selectedReview.imageData ? (
                        <img
                          src={selectedReview.imageData}
                          className="h-24 w-24 rounded-2xl object-cover border border-slate-200"
                        />
                      ) : (
                        <div className="h-24 w-24 rounded-2xl border border-dashed border-slate-300 bg-slate-50" />
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="text-base font-black text-slate-900 truncate">{selectedReview.customerName || '—'}</div>
                        <div className="mt-2 inline-flex items-center gap-1">
                          {Array.from({ length: 5 }).map((_, i) => (
                            <Star
                              key={i}
                              size={16}
                              className={i < (selectedReview.rating || 0) ? 'text-amber-500 fill-amber-500' : 'text-slate-300'}
                            />
                          ))}
                          <span className="ml-2 text-xs font-black text-slate-700">{selectedReview.rating}/5</span>
                        </div>
                        <div className="mt-2">
                          <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider ${selectedReview.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{selectedReview.isActive ? 'Active' : 'Inactive'}</span>
                        </div>
                      </div>
                    </div>

                    <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4">
                      <div className="text-xs font-black text-slate-600 uppercase tracking-wider">Review Text</div>
                      <div className="mt-2 text-sm font-semibold text-slate-800 whitespace-pre-wrap">{selectedReview.reviewText || '—'}</div>
                    </div>
                  </div>

                  <div className="px-6 pb-6 flex items-center justify-end gap-3">
                    <button
                      type="button"
                      onClick={() => setShowViewReview(false)}
                      className="px-4 py-2.5 border border-slate-200 rounded-xl text-sm font-black text-slate-700 hover:bg-slate-50"
                    >
                      Close
                    </button>
                  </div>
                </div>
              </div>
            )}

            {showEditStructurePrice && (structureEditRow || selectedStructureRow) && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                <div className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm" onClick={() => { setShowEditStructurePrice(false); setStructureEditRow(null); }} />
                <div className="relative w-full max-w-lg bg-white/95 backdrop-blur-2xl rounded-2xl shadow-2xl border border-slate-200/80 overflow-hidden">
                  <div className="p-6 border-b border-slate-200/70 bg-gradient-to-r from-indigo-50/80 to-white/70 flex items-center justify-between">
                    <div>
                      <div className="text-sm font-black text-slate-900">Edit Structure Price</div>
                      <div className="text-xs text-slate-500 font-semibold">{structureLabel(structureEditRow || selectedStructureRow)}</div>
                    </div>
                    <button onClick={() => { setShowEditStructurePrice(false); setStructureEditRow(null); }} className="text-slate-500 hover:text-slate-800 font-black transition-colors">✕</button>
                  </div>

                  <div className="p-6 space-y-4">
                    {structuresError && (
                      <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl text-sm font-bold">
                        {structuresError}
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">System Type</label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {(['ON_GRID', 'OFF_GRID', 'HYBRID', 'ATTA_CHAKKI'] as const).map(t => (
                          <label key={t} className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200/80 bg-white/60 text-sm font-bold text-slate-700">
                            <input
                              type="checkbox"
                              checked={structureSystemTypesDraft.includes(t)}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setStructureSystemTypesDraft(prev => {
                                  const curr = Array.isArray(prev) ? prev : [];
                                  if (checked) return curr.includes(t) ? curr : [...curr, t];
                                  return curr.filter(x => x !== t);
                                });
                              }}
                            />
                            <span>{t}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Price</label>
                      <input
                        type="number"
                        value={structurePriceDraft}
                        onChange={(e) => setStructurePriceDraft(e.target.value === '' ? '' : Number(e.target.value))}
                        className="w-full px-4 py-2 border border-slate-200/80 rounded-xl bg-white/70 focus:outline-none focus:ring-2 focus:ring-primary/40"
                      />
                    </div>
                  </div>

                  <div className="p-6 pt-0 flex justify-end gap-3">
                    <button
                      onClick={() => { setShowEditStructurePrice(false); setStructureEditRow(null); }}
                      className="px-4 py-2 border border-slate-200/80 rounded-xl text-sm font-black text-slate-700 hover:bg-white transition-colors"
                      disabled={structuresLoading}
                    >
                      Cancel
                    </button>
                    <button
                      onClick={saveStructurePrice}
                      disabled={structuresLoading}
                      className="px-4 py-2 bg-primary text-white rounded-xl text-sm font-black shadow-sm hover:bg-slate-900 hover:shadow-md hover:-translate-y-0.5 transition-all disabled:opacity-50"
                    >
                      Save
                    </button>
                  </div>
                </div>
              </div>
            )}

            {showEditWaterHeater && waterHeaterEditRow && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                <div className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm" onClick={() => { setShowEditWaterHeater(false); setWaterHeaterEditRow(null); }} />
                <div className="relative w-full max-w-2xl bg-white/95 backdrop-blur-2xl rounded-2xl shadow-2xl border border-slate-200/80 overflow-hidden">
                  <div className="p-6 border-b border-slate-200/70 bg-gradient-to-r from-indigo-50/80 to-white/70 flex items-center justify-between">
                    <div>
                      <div className="text-sm font-black text-slate-900">Edit Water Heater</div>
                    </div>
                    <button onClick={() => { setShowEditWaterHeater(false); setWaterHeaterEditRow(null); }} className="text-slate-500 hover:text-slate-800 font-black transition-colors">✕</button>
                  </div>

                  <div className="p-6 space-y-4 max-h-[72vh] overflow-auto">
                    {waterHeaterError && (
                      <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl text-sm font-bold">
                        {waterHeaterError}
                      </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {waterHeatersColumns.map((col) => (
                        <div key={col}>
                          <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                            {String(col).replaceAll('_', ' ').replaceAll('-', ' ')}
                          </label>
                          {(() => {
                            const c = String(col).toLowerCase().trim();
                            const isActiveCol = c === 'active' || c === 'is_active' || c === 'isactive';
                            if (isActiveCol) {
                              const vRaw = String(waterHeaterDraft?.[col] ?? '').trim();
                              const v = vRaw === '1' || vRaw.toLowerCase() === 'active' ? '1' : '0';
                              return (
                                <select
                                  value={v}
                                  onChange={(e) => setWaterHeaterDraft(prev => ({ ...(prev || {}), [col]: e.target.value }))}
                                  className="w-full px-4 py-2 border border-slate-200/80 rounded-xl bg-white/70 focus:outline-none focus:ring-2 focus:ring-primary/40"
                                >
                                  <option value="1">Active</option>
                                  <option value="0">Inactive</option>
                                </select>
                              );
                            }
                            return (
                              <input
                                value={waterHeaterDraft?.[col] ?? ''}
                                onChange={(e) => setWaterHeaterDraft(prev => ({ ...(prev || {}), [col]: e.target.value }))}
                                className="w-full px-4 py-2 border border-slate-200/80 rounded-xl bg-white/70 focus:outline-none focus:ring-2 focus:ring-primary/40"
                              />
                            );
                          })()}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="p-6 pt-0 flex justify-end gap-3">
                    <button
                      onClick={() => { setShowEditWaterHeater(false); setWaterHeaterEditRow(null); }}
                      className="px-4 py-2 border border-slate-200/80 rounded-xl text-sm font-black text-slate-700 hover:bg-white transition-colors"
                      disabled={waterHeaterLoading}
                    >
                      Cancel
                    </button>
                    <button
                      onClick={saveWaterHeaterRow}
                      disabled={waterHeaterLoading}
                      className="px-4 py-2 bg-primary text-white rounded-xl text-sm font-black shadow-sm hover:bg-slate-900 hover:shadow-md hover:-translate-y-0.5 transition-all disabled:opacity-50"
                    >
                      Save
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        );

      case 'street_lights':
        return (
          <div className="space-y-6">
            <div className="bg-white/70 backdrop-blur-xl p-6 rounded-2xl shadow-sm border border-slate-200/70 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-black text-slate-900 tracking-tight">Street Light</h2>
                <p className="text-sm text-slate-400">Street light details</p>
              </div>
            </div>

            {streetLightError && (
              <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl text-sm font-bold">
                {streetLightError}
              </div>
            )}

            <div className="bg-white/70 backdrop-blur-xl rounded-2xl shadow-sm border border-slate-200/70 overflow-visible">
              <div className="px-6 py-4 border-b border-slate-200/70 flex items-center justify-between bg-gradient-to-r from-slate-50 to-white">
                <div className="text-sm font-black text-slate-900">Street Light (All Details)</div>
              </div>

              <div className="overflow-auto custom-scrollbar max-h-[70vh]" style={{ scrollbarGutter: 'stable', scrollbarWidth: 'thin', scrollbarColor: 'rgba(148,163,184,0.60) transparent' }}>
                <table className="w-full text-sm" style={{ borderCollapse: 'separate', borderSpacing: 0 }}>
                  <thead className="bg-gradient-to-r from-slate-50 to-slate-100 border-b border-slate-200">
                    <tr>
                      {streetLightsColumns.map(col => (
                        <th
                          key={col}
                          className="px-4 py-3 text-left text-[11px] font-black text-slate-700 uppercase tracking-wider whitespace-nowrap"
                        >
                          {String(col).toLowerCase() === 'small_qty_extra_charge' ? 'Minimum quantity extra charge' : String(col).replaceAll('_', ' ').replaceAll('-', ' ')}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-slate-100">
                    {streetLightsRows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-primary/5 transition-all duration-150">
                        {streetLightsColumns.map(col => (
                          <td key={col} className="px-4 py-3 text-slate-700 font-semibold whitespace-nowrap">
                            {row?.[col] == null || row?.[col] === '' ? '—' : String(row[col])}
                          </td>
                        ))}
                      </tr>
                    ))}

                    {!streetLightLoading && streetLightsRows.length === 0 && (
                      <tr>
                        <td
                          className="px-6 py-10 text-center text-slate-400"
                          colSpan={Math.max(1, streetLightsColumns.length)}
                        >
                          No street lights found.
                        </td>
                      </tr>
                    )}
                    {streetLightLoading && (
                      <tr>
                        <td
                          className="px-6 py-10 text-center text-slate-400"
                          colSpan={Math.max(1, streetLightsColumns.length)}
                        >
                          Loading...
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );

      case 'analytics':
        return (
          <div className="space-y-8">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold text-slate-800">Analytics</h2>
                <p className="text-sm text-slate-400">Graphs based on the same report filters</p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  onClick={exportCsv}
                  className="flex items-center gap-2 px-4 py-2 bg-slate-900 text-white rounded-xl text-sm font-bold hover:bg-slate-800"
                >
                  <Download size={16} /> Export Excel
                </button>
                <button
                  onClick={exportPdf}
                  className="flex items-center gap-2 px-4 py-2 border border-slate-200 bg-white rounded-xl text-sm font-bold text-slate-700 hover:bg-slate-50"
                >
                  <Download size={16} /> Export PDF
                </button>
              </div>
            </div>

            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
              {renderReportFilters()}
              <div className="p-6 space-y-8">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
                  <div className="bg-slate-50 p-6 rounded-3xl border border-slate-200">
                    <p className="text-sm text-slate-500 font-bold uppercase tracking-wider">Pending</p>
                    <p className="text-3xl font-black text-slate-900 mt-2">{reportStats.pending}</p>
                  </div>
                  <div className="bg-slate-50 p-6 rounded-3xl border border-slate-200">
                    <p className="text-sm text-slate-500 font-bold uppercase tracking-wider">Ongoing</p>
                    <p className="text-3xl font-black text-slate-900 mt-2">{reportStats.ongoing}</p>
                  </div>
                  <div className="bg-slate-50 p-6 rounded-3xl border border-slate-200">
                    <p className="text-sm text-slate-500 font-bold uppercase tracking-wider">Completed</p>
                    <p className="text-3xl font-black text-slate-900 mt-2">{reportStats.completed}</p>
                  </div>
                  <div className="bg-slate-50 p-6 rounded-3xl border border-slate-200">
                    <p className="text-sm text-slate-500 font-bold uppercase tracking-wider">Total</p>
                    <p className="text-3xl font-black text-slate-900 mt-2">{reportStats.total}</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="rounded-3xl border border-slate-200 bg-white p-6">
                    <div className="flex items-center justify-between mb-4">
                      <div className="font-bold text-slate-800">Workflow type</div>
                      <div className="text-xs text-slate-400 font-bold uppercase">Top</div>
                    </div>
                    <div className="space-y-3">
                      {analyticsByWorkflow.slice(0, 8).map(([k, v]) => {
                        const pct = reportStats.total > 0 ? Math.round((v / reportStats.total) * 100) : 0;
                        return (
                          <div key={k} className="space-y-1">
                            <div className="flex items-center justify-between text-sm">
                              <div className="font-bold text-slate-700">{k}</div>
                              <div className="text-slate-500 font-bold">{v} ({pct}%)</div>
                            </div>
                            <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                              <div className="h-full bg-indigo-500" style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        );
                      })}
                      {analyticsByWorkflow.length === 0 && (
                        <div className="text-sm text-slate-400">No data for current filters.</div>
                      )}
                    </div>
                  </div>

                  <div className="rounded-3xl border border-slate-200 bg-white p-6">
                    <div className="flex items-center justify-between mb-4">
                      <div className="font-bold text-slate-800">Team</div>
                      <div className="text-xs text-slate-400 font-bold uppercase">Top</div>
                    </div>
                    <div className="space-y-3">
                      {analyticsByTeam.slice(0, 8).map(([k, v]) => {
                        const pct = reportStats.total > 0 ? Math.round((v / reportStats.total) * 100) : 0;
                        return (
                          <div key={k} className="space-y-1">
                            <div className="flex items-center justify-between text-sm">
                              <div className="font-bold text-slate-700 truncate" title={k}>{k}</div>
                              <div className="text-slate-500 font-bold">{v} ({pct}%)</div>
                            </div>
                            <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                              <div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        );
                      })}
                      {analyticsByTeam.length === 0 && (
                        <div className="text-sm text-slate-400">No data for current filters.</div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="rounded-3xl border border-slate-200 bg-white p-6">
                  <div className="flex items-center justify-between mb-4">
                    <div className="font-bold text-slate-800">Current step distribution</div>
                    <div className="text-xs text-slate-400 font-bold uppercase">Top 12</div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {analyticsByCurrentStep.slice(0, 12).map(([k, v]) => {
                      const pct = reportStats.total > 0 ? Math.round((v / reportStats.total) * 100) : 0;
                      return (
                        <div key={k} className="p-4 rounded-2xl border border-slate-200 bg-slate-50">
                          <div className="flex items-center justify-between gap-3">
                            <div className="font-black text-slate-800 truncate" title={k}>{k}</div>
                            <div className="text-xs text-slate-500 font-black">{v} ({pct}%)</div>
                          </div>
                          <div className="mt-3 h-2 rounded-full bg-white overflow-hidden border border-slate-200">
                            <div className="h-full bg-sky-500" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                    {analyticsByCurrentStep.length === 0 && (
                      <div className="text-sm text-slate-400">No data for current filters.</div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        );

      case 'projects': {
        const q = adminProjectSearch.trim().toLowerCase();
        const baseRows = !q
          ? projects
          : projects.filter(p =>
            String(p.customerName || '').toLowerCase().includes(q)
          );

        const getProgress = (p: Project) => {
          const total = p.steps?.length || 0;
          const doneCount = (p.steps || []).filter(s => isDoneStatus(s.status as any)).length;
          const pct = total > 0 ? Math.round((doneCount / total) * 100) : 0;
          return { pct, yesCount: doneCount, total };
        };

        const statusCounts = { pending: 0, ongoing: 0, completed: 0 };
        baseRows.forEach(p => {
          const st = getAdminProjectStatus(p);
          if (st === 'COMPLETED') statusCounts.completed += 1;
          else if (st === 'ONGOING' || st === 'ISSUE') statusCounts.ongoing += 1;
          else statusCounts.pending += 1;
        });

        const rows = baseRows.filter(p => {
          const st = getAdminProjectStatus(p);
          if (adminProjectStatusTab === 'COMPLETED') return st === 'COMPLETED';
          if (adminProjectStatusTab === 'PENDING') return st === 'PENDING';
          return st === 'ONGOING' || st === 'ISSUE';
        });

        return (
          <div className="space-y-6">
            <div className="bg-white/70 dark:bg-slate-950/40 backdrop-blur-xl p-6 rounded-3xl border border-slate-200/70 dark:border-slate-800/60 shadow-sm">
              <div className="grid grid-cols-1 lg:grid-cols-3 lg:items-center gap-4">
                <div>
                  <div className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">Projects</div>
                  <div className="text-sm text-slate-500 dark:text-slate-400 font-semibold"></div>
                </div>
                <div className="relative w-full lg:max-w-[520px] lg:justify-self-center">
                  <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={adminProjectSearch}
                    onChange={(e) => setAdminProjectSearch(e.target.value)}
                    placeholder="Search by customer"
                    className="w-full pl-12 pr-4 py-3 bg-white/70 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-700/70 rounded-2xl text-sm font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-primary/40"
                  />
                </div>
                <div className="inline-flex items-center gap-2 bg-white/60 dark:bg-slate-900/40 border border-slate-200/70 dark:border-slate-700/60 rounded-2xl p-2 lg:justify-self-end overflow-x-auto max-w-full">
                  <button
                    onClick={() => setAdminProjectStatusTab('PENDING')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition-colors ${adminProjectStatusTab === 'PENDING' ? 'bg-slate-900 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-900/60'}`}
                  >
                    Pending ({statusCounts.pending})
                  </button>
                  <button
                    onClick={() => setAdminProjectStatusTab('ONGOING')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition-colors ${adminProjectStatusTab === 'ONGOING' ? 'bg-primary/15 text-primary border border-primary/15' : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-900/60'}`}
                  >
                    Ongoing ({statusCounts.ongoing})
                  </button>
                  <button
                    onClick={() => setAdminProjectStatusTab('COMPLETED')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition-colors ${adminProjectStatusTab === 'COMPLETED' ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-200 border border-emerald-500/15' : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-900/60'}`}
                  >
                    Completed ({statusCounts.completed})
                  </button>
                </div>
              </div>
            </div>

            <div className="space-y-5">
              {rows.map(p => {
                const status = getAdminProjectStatus(p);
                const prog = getProgress(p);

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

                      <div className="shrink-0 flex items-center gap-4">
                        <button
                          onClick={() => openProjectDetails(p)}
                          className="flex items-center gap-2 px-3 py-1.5 bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-900 rounded-lg text-xs font-bold hover:bg-indigo-50 dark:hover:bg-indigo-900/50 transition-colors shadow-sm"
                        >
                          <Info size={14} /> Details
                        </button>
                        <div className="text-right">
                          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">{prog.pct}% • {prog.yesCount}/{prog.total} steps</div>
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
                            className="relative w-max min-w-full pb-2"
                            style={{
                              scrollbarWidth: 'thin' as any,
                              scrollbarColor: 'rgba(56,189,248,0.55) rgba(148,163,184,0.15)'
                            }}
                          >
                            {(() => {
                              const steps = (p.steps || []);
                              const n = steps.length;
                              const blockingIdx = steps.findIndex(x => {
                                const st = normalizeStepStatus(x.status as any);
                                return [StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE].includes(st);
                              });
                              const effectiveCurrentCode = blockingIdx >= 0 ? steps[blockingIdx]?.stepCode : p.currentStepCode;
                              const currentIdx = Math.max(0, steps.findIndex(x => x.stepCode === effectiveCurrentCode));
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
                              const pct = Math.max(0, Math.min(100, base + partial));

                              return (
                                <div className="absolute left-4 right-4 top-4 h-[2px]">
                                  <div className="absolute inset-0 bg-sky-200/15" />
                                  <div className="absolute inset-y-0 left-0 bg-sky-400/60 transition-all duration-500" style={{ width: `${pct}%` }} />
                                </div>
                              );
                            })()}<div className="relative z-10 inline-flex items-start gap-0 px-0">
                              {(p.steps || []).map((s, idx) => {
                                const blockingIdx = (p.steps || []).findIndex(x => {
                                  const st = normalizeStepStatus(x.status as any);
                                  return [StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE].includes(st);
                                });
                                const effectiveCurrentCode = blockingIdx >= 0 ? (p.steps || [])[blockingIdx]?.stepCode : p.currentStepCode;
                                const normStatus = normalizeStepStatus(s.status as any);
                                const isCompleted = isDoneStatus(normStatus);
                                const isCurrent = !isStepLocked(p, s.stepCode) && !isCompleted;
                                const isIssue = normStatus === StepStatus.ISSUE;
                                const isLater = normStatus === StepStatus.LATER;
                                const isNo = normStatus === StepStatus.NO;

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
                                  : isLater
                                    ? `bg-amber-400 ring-amber-400/30 ${isCurrent ? 'animate-pulse' : ''}`
                                    : isNo
                                      ? `bg-slate-300 ring-slate-300/30 ${isCurrent ? 'animate-pulse' : ''}`
                                      : isCurrent
                                        ? 'bg-amber-400 ring-amber-400/30 animate-pulse'
                                        : isCompleted
                                          ? 'bg-sky-400 ring-sky-400/30'
                                          : 'bg-slate-700 ring-slate-700/20';

                                const labelClass = isIssue
                                  ? 'text-rose-200'
                                  : isLater
                                    ? (isCurrent ? 'text-amber-200 font-bold' : 'text-amber-200/70')
                                    : isNo
                                      ? (isCurrent ? 'text-slate-100 font-bold' : 'text-slate-200/70')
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

              {rows.length === 0 && (
                <div className="rounded-3xl border border-dashed border-slate-300/70 dark:border-slate-700/60 bg-white/60 dark:bg-slate-900/40 p-10 text-center text-slate-500 dark:text-slate-400">
                  No projects match your search.
                </div>
              )}
            </div>
          </div>
        );
      }

      case 'plant_types':
        return (
          <div className="space-y-6">
            <div className="bg-white/70 backdrop-blur-xl p-6 rounded-2xl shadow-sm border border-slate-200/70 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-black text-slate-900 tracking-tight">Plant Types Master</h2>
                <p className="text-sm text-slate-400">Manage plant types used for quotation templates and system selection</p>
              </div>
              <button onClick={() => { setPlantCode(''); setPlantName(''); setShowCreatePlant(true); }} className="px-4 py-2 bg-primary text-white rounded-xl text-sm font-black shadow-sm hover:bg-primary/90 hover:shadow-md hover:-translate-y-0.5 transition-all flex items-center gap-2">
                <Plus size={18} /> Add Plant Type
              </button>
            </div>

            {plantError && (
              <div className="bg-rose-50 border border-rose-200 text-rose-700 rounded-xl p-4 text-sm">{plantError}</div>
            )}

            <div className="bg-white/70 backdrop-blur-xl rounded-2xl shadow-sm border border-slate-200/70 overflow-hidden">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50/70 text-slate-500 font-black uppercase tracking-widest text-[10px]">
                  <tr>
                    <th className="px-6 py-4">Code</th>
                    <th className="px-6 py-4">Name</th>
                    <th className="px-6 py-4">Status</th>
                    <th className="px-6 py-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {plantTypes.map(pt => (
                    <tr key={pt.id} className="hover:bg-white/60 transition-colors">
                      <td className="px-6 py-4 font-bold text-slate-800">{pt.code}</td>
                      <td className="px-6 py-4 text-slate-700">{pt.name}</td>
                      <td className="px-6 py-4">
                        <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider ${pt.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{pt.isActive ? 'Active' : 'Inactive'}</span>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <button onClick={() => openEditPlantType(pt)} className="px-4 py-2 rounded-xl border border-slate-200/80 bg-white/60 text-slate-800 text-xs font-black hover:bg-white transition-colors">
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))}
                  {!plantLoading && plantTypes.length === 0 && (
                    <tr>
                      <td className="px-6 py-10 text-center text-slate-400" colSpan={4}>No plant types found.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {(showCreatePlant || showEditPlant) && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                <div className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm" onClick={() => { setShowCreatePlant(false); setShowEditPlant(false); }} />
                <div className="relative w-full max-w-lg rounded-2xl bg-white/80 backdrop-blur-2xl shadow-2xl border border-slate-200/70 overflow-hidden">
                  <div className="p-6">
                    <div className="text-lg font-black text-slate-900 tracking-tight">{showEditPlant ? 'Edit Plant Type' : 'Add Plant Type'}</div>
                    <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Code</label>
                        <input value={plantCode} onChange={(e) => setPlantCode(e.target.value)} className="w-full px-3 py-2 border border-slate-200/80 rounded-xl bg-white/70 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40" placeholder="ON_GRID" />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Name</label>
                        <input value={plantName} onChange={(e) => setPlantName(e.target.value)} className="w-full px-3 py-2 border border-slate-200/80 rounded-xl bg-white/70 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40" placeholder="On-Grid" />
                      </div>
                      {showEditPlant && (
                        <div className="md:col-span-2 flex items-center gap-2">
                          <input type="checkbox" checked={plantActive} onChange={(e) => setPlantActive(e.target.checked)} />
                          <span className="text-sm text-slate-700">Active</span>
                        </div>
                      )}
                    </div>
                    <div className="mt-6 flex items-center justify-end gap-2">
                      <button onClick={() => { setShowCreatePlant(false); setShowEditPlant(false); }} className="px-3 py-2 rounded-xl border border-slate-200/80 bg-white/60 text-slate-800 text-sm font-black hover:bg-white transition-colors">Cancel</button>
                      <button
                        onClick={() => (showEditPlant ? savePlantType() : createPlantType())}
                        disabled={plantLoading}
                        className="px-3 py-2 rounded-xl bg-primary text-white text-sm font-black shadow-sm hover:bg-primary/90 hover:shadow-md hover:-translate-y-0.5 transition-all disabled:opacity-50"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

          </div>
        );

      case 'materials':
        return (
          <div className="h-full min-h-0 flex flex-col gap-6 overflow-hidden">
            <div className="shrink-0 bg-white/70 backdrop-blur-xl p-6 rounded-2xl shadow-sm border border-slate-200/70">
              <div className="flex items-center justify-between gap-4">
                <h2 className="text-xl font-black text-slate-900 tracking-tight">Materials Master</h2>
              </div>

              <div className="mt-4 flex items-center gap-3">
                <div className="inline-flex items-center gap-2 bg-white/60 border border-slate-200/70 rounded-2xl p-2 flex-nowrap overflow-x-auto max-w-full">
                  <button
                    type="button"
                    onClick={() => setMaterialsSubView('materials')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition-colors whitespace-nowrap ${materialsSubView === 'materials' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-white/60'}`}
                  >
                    Material List
                  </button>
                  <button
                    type="button"
                    onClick={() => setMaterialsSubView('pricing')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition-colors whitespace-nowrap ${materialsSubView === 'pricing' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-white/60'}`}
                  >
                    Pricing List
                  </button>
                  <button
                    type="button"
                    onClick={() => setMaterialsSubView('structures')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition-colors whitespace-nowrap ${materialsSubView === 'structures' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-white/60'}`}
                  >
                    Structure Type
                  </button>
                  <button
                    type="button"
                    onClick={() => setMaterialsSubView('street_lights')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition-colors whitespace-nowrap ${materialsSubView === 'street_lights' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-white/60'}`}
                  >
                    Street Light
                  </button>
                  <button
                    type="button"
                    onClick={() => setMaterialsSubView('water_heaters')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition-colors whitespace-nowrap ${materialsSubView === 'water_heaters' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-white/60'}`}
                  >
                    Water Heater
                  </button>
                  <button
                    type="button"
                    onClick={() => setMaterialsSubView('pdf_validity')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition-colors whitespace-nowrap ${materialsSubView === 'pdf_validity' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-white/60'}`}
                  >
                    PDF Validity
                  </button>
                  <button
                    type="button"
                    onClick={() => setMaterialsSubView('additional_security')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition-colors whitespace-nowrap ${materialsSubView === 'additional_security' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-white/60'}`}
                  >
                    Additional Security
                  </button>
                </div>
              </div>
            </div>

            {(templateError || matError) && (
              <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl text-sm font-bold">
                {templateError || matError}
              </div>
            )}

            {materialsSubView === 'materials' && (
              <div className="shrink-0 relative z-20 bg-gradient-to-br from-white to-slate-50/80 backdrop-blur-xl p-6 rounded-2xl shadow-lg border border-slate-200/70">
                <div className="max-w-sm space-y-2">
                  <label className="flex items-center text-xs font-bold text-slate-600 uppercase tracking-wider">
                    <Filter className="h-3 w-3 mr-1.5" />
                    System Type
                  </label>
                  <select
                    value={matSystemFilter}
                    onChange={(e) => setMatSystemFilter(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-900 text-sm font-medium shadow-sm focus:ring-2 focus:ring-primary/40 focus:border-primary transition-all duration-200"
                  >
                    <option value="">Select system type</option>
                    {effectivePlantTypes.map(pt => (
                      <option key={pt.id} value={pt.code}>{pt.name}</option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {materialsSubView === 'pricing' && (
              <div className="shrink-0 relative z-20 bg-gradient-to-br from-white to-slate-50/80 backdrop-blur-xl p-6 rounded-2xl shadow-lg border border-slate-200/70">
                <div className="grid grid-cols-1 gap-4">
                  <div className="space-y-2">
                    <label className="flex items-center text-xs font-bold text-slate-600 uppercase tracking-wider">
                      <Search className="h-3 w-3 mr-1.5" />
                      Search
                    </label>
                    <input
                      value={pricingSearch}
                      onChange={(e) => setPricingSearch(e.target.value)}
                      className="w-full px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-900 text-sm font-medium shadow-sm focus:ring-2 focus:ring-primary/40 focus:border-primary transition-all duration-200"
                      placeholder="Search material/option..."
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="flex items-center text-xs font-bold text-slate-600 uppercase tracking-wider">
                      <Filter className="h-3 w-3 mr-1.5" />
                      Material
                    </label>
                    <div ref={pricingMaterialDropdownRef} className="relative">
                      <button
                        type="button"
                        onClick={() => setPricingMaterialDropdownOpen(v => !v)}
                        className="w-full px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-900 text-sm font-medium shadow-sm focus:ring-2 focus:ring-primary/40 focus:border-primary transition-all duration-200 flex items-center justify-between gap-3"
                      >
                        <span className="truncate">
                          {pricingMaterialName === 'ALL' ? 'Select material (All)' : pricingMaterialName}
                        </span>
                        <ChevronDown size={16} className={`shrink-0 text-slate-500 transition-transform ${pricingMaterialDropdownOpen ? 'rotate-180' : ''}`} />
                      </button>

                      {pricingMaterialDropdownOpen && (
                        <div className="absolute left-0 right-0 top-full mt-2 z-50 rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden">
                          <div className="max-h-72 overflow-auto">
                            <button
                              type="button"
                              onClick={() => {
                                setPricingMaterialName('ALL');
                                setPricingMaterialDropdownOpen(false);
                              }}
                              className={`w-full text-left px-4 py-2 text-sm font-semibold hover:bg-slate-50 ${pricingMaterialName === 'ALL' ? 'bg-slate-50' : ''}`}
                            >
                              Select material (All)
                            </button>
                            {pricingMaterialNames.map((name) => (
                              <button
                                key={name}
                                type="button"
                                onClick={() => {
                                  setPricingMaterialName(name);
                                  setPricingMaterialDropdownOpen(false);
                                }}
                                className={`w-full text-left px-4 py-2 text-sm font-semibold hover:bg-slate-50 ${pricingMaterialName === name ? 'bg-slate-50' : ''}`}
                              >
                                {name}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div className="relative z-0 bg-white/70 backdrop-blur-xl rounded-2xl shadow-sm border border-slate-200/70 flex-1 min-h-0 flex flex-col overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200/70 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 bg-gradient-to-r from-slate-50 to-white">
                <div className="flex items-center">
                  <div className="h-8 w-8 bg-primary/10 rounded-lg flex items-center justify-center mr-3">
                    <Box className="h-4 w-4 text-primary" />
                  </div>
                  <div className="text-sm font-black text-slate-900">{materialsSubView === 'materials' ? 'Materials List' : materialsSubView === 'pricing' ? 'Pricing List' : materialsSubView === 'structures' ? 'Structure Type' : materialsSubView === 'street_lights' ? 'Street Light' : materialsSubView === 'water_heaters' ? 'Water Heater' : materialsSubView === 'misc_charges' ? 'Miscellaneous Charges' : materialsSubView === 'pdf_validity' ? 'PDF Validity' : 'Additional Security'}</div>
                </div>
                <div className="flex items-center gap-4">
                  <div className="text-xs font-semibold text-slate-500">
                    {materialsSubView !== 'structures' && materialsSubView !== 'street_lights' && matSystemFilter ? (
                      templateLoading ? (
                        <span className="flex items-center">
                          <div className="animate-spin rounded-full h-3 w-3 border-b-2 border-primary mr-2"></div>
                          Loading template...
                        </span>
                      ) : (
                        <span className="flex items-center">
                          <div className="h-2 w-2 bg-blue-400 rounded-full mr-2"></div>
                          {templateMaterialIds.length} template items
                        </span>
                      )
                    ) : (
                      <span className="flex items-center">
                        <div className="h-2 w-2 bg-slate-300 rounded-full mr-2"></div>
                        Select a system type
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto">
                {materialsSubView === 'pdf_validity' ? (
                  <div className="p-6">
                    {pdfValidityError && (
                      <div className="mb-4 bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl text-sm font-bold">
                        {pdfValidityError}
                      </div>
                    )}
                    <div className="w-full bg-white/60 rounded-2xl border border-slate-200/70 p-6">
                      <div className="text-base font-black text-slate-900">Quotation PDF Validity</div>
                      <div className="mt-1 text-sm text-slate-500 font-semibold">Admin can control how many days the quotation PDF remains valid.</div>
                      <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                        <div>
                          <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Validity (days)</label>
                          <input
                            type="number"
                            min={1}
                            max={365}
                            value={pdfValidityDays}
                            onChange={(e) => setPdfValidityDays(Number(e.target.value))}
                            className="w-full px-4 py-2.5 border border-slate-200 rounded-xl bg-white focus:ring-2 focus:ring-primary/30 outline-none"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={savePdfValidity}
                          disabled={pdfValidityLoading}
                          className="h-11 px-5 rounded-xl bg-primary text-white text-sm font-black shadow-sm hover:bg-primary/90 hover:shadow-md hover:-translate-y-0.5 transition-all disabled:opacity-50"
                        >
                          {pdfValidityLoading ? 'Saving…' : 'Save'}
                        </button>
                      </div>
                      <div className="mt-3 text-[11px] font-bold text-slate-500">Note: This is used in the PDF as “Valid for X days”.</div>
                    </div>
                  </div>
                ) : materialsSubView === 'additional_security' ? (
                  <div className="p-6">
                    {capacityError && (
                      <div className="mb-4 bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl text-sm font-bold">
                        {capacityError}
                      </div>
                    )}
                    <div className="w-full bg-white/60 rounded-2xl border border-slate-200/70 p-6">
                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <div className="text-sm font-black text-slate-900">Additional Security (Capacity Table)</div>
                          <div className="mt-1 text-xs font-bold text-slate-500">This controls the default “Additional Security” amount by kW.</div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={openAddCapacityRow}
                            disabled={capacityLoading}
                            className="h-10 px-4 rounded-xl bg-primary text-white text-xs font-black shadow-sm hover:bg-primary/90 disabled:opacity-50"
                          >
                            Add Rule
                          </button>
                          <button
                            type="button"
                            onClick={loadCapacityRows}
                            disabled={capacityLoading}
                            className="h-10 px-4 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs font-black hover:bg-slate-50 disabled:opacity-50"
                          >
                            {capacityLoading ? 'Loading…' : 'Refresh'}
                          </button>
                        </div>
                      </div>

                      <div className="mt-5 overflow-x-auto border border-slate-200/60 rounded-none bg-white">
                        <table className="w-full min-w-[900px] table-fixed text-sm">
                          <thead className="bg-slate-50 border-b border-slate-200/70">
                            <tr>
                              <th className="w-[90px] px-4 py-3 text-left text-xs font-bold text-slate-700 uppercase tracking-wider">Start kW</th>
                              <th className="w-[90px] px-4 py-3 text-left text-xs font-bold text-slate-700 uppercase tracking-wider">End kW</th>
                              <th className="w-[170px] px-4 py-3 text-right text-xs font-bold text-slate-700 uppercase tracking-wider">Base Price (₹)</th>
                              <th className="w-[150px] px-4 py-3 text-right text-xs font-bold text-slate-700 uppercase tracking-wider">Per kW (₹)</th>
                              <th className="w-[230px] px-4 py-3 text-right text-xs font-bold text-slate-700 uppercase tracking-wider">Lumpsum Discount Difference (₹)</th>
                              <th className="w-[110px] px-4 py-3 text-left text-xs font-bold text-slate-700 uppercase tracking-wider">Active</th>
                              <th className="w-[120px] px-4 py-3 text-right text-xs font-bold text-slate-700 uppercase tracking-wider">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {capacityLoading ? (
                              <tr>
                                <td className="px-4 py-10 text-center text-slate-500" colSpan={8}>Loading...</td>
                              </tr>
                            ) : capacityRows.length === 0 ? (
                              <tr>
                                <td className="px-4 py-10 text-center text-slate-500" colSpan={8}>No rows found.</td>
                              </tr>
                            ) : (
                              capacityRows.map((r, idx) => (
                                <tr key={String((r as any)?.id ?? idx)} className="hover:bg-primary/5 transition-all duration-150">
                                  <td className="px-4 py-3 font-black text-slate-900 whitespace-nowrap tabular-nums">{Number((r as any)?.capacity || 0)}</td>
                                  <td className="px-4 py-3 font-bold text-slate-700 whitespace-nowrap tabular-nums">{(r as any)?.end_capacity == null || (r as any)?.end_capacity === '' ? '—' : Number((r as any)?.end_capacity || 0)}</td>
                                  <td className="px-4 py-3 font-bold text-slate-700 text-right whitespace-nowrap tabular-nums">₹ {Number((r as any)?.price || 0).toLocaleString('en-IN')}</td>
                                  <td className="px-4 py-3 font-bold text-slate-700 text-right whitespace-nowrap tabular-nums">{(r as any)?.per_kw_price == null || (r as any)?.per_kw_price === '' ? '—' : `₹ ${Number((r as any)?.per_kw_price || 0).toLocaleString('en-IN')}`}</td>
                                  <td className="px-4 py-3 font-bold text-slate-700 text-right whitespace-nowrap tabular-nums">{(r as any)?.lumpsum_discount == null || (r as any)?.lumpsum_discount === '' ? '—' : `₹ ${Number((r as any)?.lumpsum_discount || 0).toLocaleString('en-IN')}`}</td>
                                  <td className="px-4 py-3">
                                    <span className={`inline-flex items-center px-3 py-1.5 rounded-full text-xs font-black border ${Number((r as any)?.is_active ?? 1) === 1 ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-50 text-slate-600 border-slate-200'}`}>
                                      {Number((r as any)?.is_active ?? 1) === 1 ? 'YES' : 'NO'}
                                    </span>
                                  </td>
                                  <td className="px-4 py-3 text-right">
                                    <div className="inline-flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => openEditCapacityRow(r)}
                                        className="p-2 border border-slate-200 rounded-lg text-primary hover:bg-primary/5"
                                        title="Edit"
                                        aria-label="Edit"
                                      >
                                        <Pencil size={16} />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => deleteCapacityRow(r)}
                                        disabled={capacityLoading}
                                        className="p-2 text-red-400 hover:text-red-600 disabled:opacity-30"
                                        title="Delete"
                                        aria-label="Delete"
                                      >
                                        <Trash2 size={16} />
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {showAddCapacity && (typeof document !== 'undefined') && createPortal(
                      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                        <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setShowAddCapacity(false)} />
                        <div className="relative w-full max-w-xl rounded-3xl bg-white shadow-xl border border-slate-200 overflow-hidden">
                          <div className="p-5 border-b border-slate-200/70">
                            <div className="text-sm font-black text-slate-900">Add Rule</div>
                            <div className="mt-1 text-xs font-bold text-slate-500">Define Start/End kW, base price, per kW increment, and optional lumpsum discount.</div>
                          </div>
                          <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                              <div className="text-[10px] font-black uppercase tracking-widest text-slate-500">Start kW</div>
                              <input
                                type="number"
                                min={0}
                                value={capacityDraft}
                                onChange={(e) => setCapacityDraft(e.target.value === '' ? '' : Number(e.target.value))}
                                className="mt-2 w-full px-4 py-2.5 border border-slate-200 rounded-xl bg-white focus:ring-2 focus:ring-primary/30 outline-none"
                              />
                            </div>
                            <div>
                              <div className="text-[10px] font-black uppercase tracking-widest text-slate-500">End kW</div>
                              <input
                                type="number"
                                min={0}
                                value={capacityEndDraft}
                                onChange={(e) => setCapacityEndDraft(e.target.value === '' ? '' : Number(e.target.value))}
                                className="mt-2 w-full px-4 py-2.5 border border-slate-200 rounded-xl bg-white focus:ring-2 focus:ring-primary/30 outline-none"
                              />
                            </div>
                            <div>
                              <div className="text-[10px] font-black uppercase tracking-widest text-slate-500">Base Price (₹)</div>
                              <input
                                type="number"
                                min={0}
                                value={capacityPriceDraft}
                                onChange={(e) => setCapacityPriceDraft(e.target.value === '' ? '' : Number(e.target.value))}
                                className="mt-2 w-full px-4 py-2.5 border border-slate-200 rounded-xl bg-white focus:ring-2 focus:ring-primary/30 outline-none"
                              />
                            </div>
                            <div>
                              <div className="text-[10px] font-black uppercase tracking-widest text-slate-500">Per kW (₹)</div>
                              <input
                                type="number"
                                min={0}
                                value={capacityPerKwDraft}
                                onChange={(e) => setCapacityPerKwDraft(e.target.value === '' ? '' : Number(e.target.value))}
                                className="mt-2 w-full px-4 py-2.5 border border-slate-200 rounded-xl bg-white focus:ring-2 focus:ring-primary/30 outline-none"
                              />
                            </div>
                            <div>
                              <div className="text-[10px] font-black uppercase tracking-widest text-slate-500">Lumpsum Discount Difference (₹)</div>
                              <input
                                type="number"
                                min={0}
                                value={capacityLumpsumDraft}
                                onChange={(e) => setCapacityLumpsumDraft(e.target.value === '' ? '' : Number(e.target.value))}
                                className="mt-2 w-full px-4 py-2.5 border border-slate-200 rounded-xl bg-white focus:ring-2 focus:ring-primary/30 outline-none"
                              />
                            </div>
                            <div>
                              <div className="text-[10px] font-black uppercase tracking-widest text-slate-500">Active</div>
                              <select
                                value={capacityIsActiveDraft}
                                onChange={(e) => setCapacityIsActiveDraft(e.target.value === '0' ? '0' : '1')}
                                className="mt-2 w-full px-4 py-2.5 border border-slate-200 rounded-xl bg-white focus:ring-2 focus:ring-primary/30 outline-none"
                              >
                                <option value="1">Active</option>
                                <option value="0">Inactive</option>
                              </select>
                            </div>
                          </div>
                          <div className="p-5 pt-0 flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setShowAddCapacity(false)}
                              className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-800 text-sm font-black hover:bg-slate-50"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={createCapacityRow}
                              disabled={capacityLoading}
                              className="px-3 py-2 rounded-xl bg-primary text-white text-sm font-black shadow-sm hover:bg-primary/90 disabled:opacity-50"
                            >
                              {capacityLoading ? 'Saving…' : 'Create'}
                            </button>
                          </div>
                        </div>
                      </div>,
                      document.body
                    )}

                    {showEditCapacity && capacityEditRow && (typeof document !== 'undefined') && createPortal(
                      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                        <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => { setShowEditCapacity(false); setCapacityEditRow(null); }} />
                        <div className="relative w-full max-w-xl rounded-3xl bg-white shadow-xl border border-slate-200 overflow-hidden">
                          <div className="p-5 border-b border-slate-200/70">
                            <div className="text-sm font-black text-slate-900">Edit Additional Security</div>
                            <div className="mt-1 text-xs font-bold text-slate-500">Define Start/End kW, base price, per kW increment, and optional lumpsum discount.</div>
                          </div>
                          <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                              <div className="text-[10px] font-black uppercase tracking-widest text-slate-500">Start kW</div>
                              <input
                                type="number"
                                min={0}
                                value={capacityDraft}
                                onChange={(e) => setCapacityDraft(e.target.value === '' ? '' : Number(e.target.value))}
                                className="mt-2 w-full px-4 py-2.5 border border-slate-200 rounded-xl bg-white focus:ring-2 focus:ring-primary/30 outline-none"
                              />
                            </div>
                            <div>
                              <div className="text-[10px] font-black uppercase tracking-widest text-slate-500">End kW</div>
                              <input
                                type="number"
                                min={0}
                                value={capacityEndDraft}
                                onChange={(e) => setCapacityEndDraft(e.target.value === '' ? '' : Number(e.target.value))}
                                className="mt-2 w-full px-4 py-2.5 border border-slate-200 rounded-xl bg-white focus:ring-2 focus:ring-primary/30 outline-none"
                              />
                            </div>
                            <div>
                              <div className="text-[10px] font-black uppercase tracking-widest text-slate-500">Price (₹)</div>
                              <input
                                type="number"
                                min={0}
                                value={capacityPriceDraft}
                                onChange={(e) => setCapacityPriceDraft(e.target.value === '' ? '' : Number(e.target.value))}
                                className="mt-2 w-full px-4 py-2.5 border border-slate-200 rounded-xl bg-white focus:ring-2 focus:ring-primary/30 outline-none"
                              />
                            </div>
                            <div>
                              <div className="text-[10px] font-black uppercase tracking-widest text-slate-500">Per kW (₹)</div>
                              <input
                                type="number"
                                min={0}
                                value={capacityPerKwDraft}
                                onChange={(e) => setCapacityPerKwDraft(e.target.value === '' ? '' : Number(e.target.value))}
                                className="mt-2 w-full px-4 py-2.5 border border-slate-200 rounded-xl bg-white focus:ring-2 focus:ring-primary/30 outline-none"
                              />
                            </div>
                            <div>
                              <div className="text-[10px] font-black uppercase tracking-widest text-slate-500">Lumpsum Discount Difference (₹)</div>
                              <input
                                type="number"
                                min={0}
                                value={capacityLumpsumDraft}
                                onChange={(e) => setCapacityLumpsumDraft(e.target.value === '' ? '' : Number(e.target.value))}
                                className="mt-2 w-full px-4 py-2.5 border border-slate-200 rounded-xl bg-white focus:ring-2 focus:ring-primary/30 outline-none"
                              />
                            </div>
                            <div>
                              <div className="text-[10px] font-black uppercase tracking-widest text-slate-500">Active</div>
                              <select
                                value={capacityIsActiveDraft}
                                onChange={(e) => setCapacityIsActiveDraft(e.target.value === '0' ? '0' : '1')}
                                className="mt-2 w-full px-4 py-2.5 border border-slate-200 rounded-xl bg-white focus:ring-2 focus:ring-primary/30 outline-none"
                              >
                                <option value="1">Active</option>
                                <option value="0">Inactive</option>
                              </select>
                            </div>

                            <div className="md:col-span-2 flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => deleteCapacityRow(capacityEditRow as any)}
                                disabled={capacityLoading}
                                className="px-3 py-2 rounded-xl border border-red-200 bg-red-50 text-red-700 text-sm font-black hover:bg-red-100 disabled:opacity-50"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => { setShowEditCapacity(false); setCapacityEditRow(null); }}
                                className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-800 text-sm font-black hover:bg-slate-50"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={saveCapacityRow}
                                disabled={capacityLoading}
                                className="px-3 py-2 rounded-xl bg-primary text-white text-sm font-black shadow-sm hover:bg-primary/90 disabled:opacity-50"
                              >
                                {capacityLoading ? 'Saving…' : 'Save'}
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>,
                      document.body
                    )}
                  </div>
                ) : materialsSubView === 'misc_charges' ? (
                  <div className="p-6">
                    {miscChargesError && (
                      <div className="mb-4 bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl text-sm font-bold">
                        {miscChargesError}
                      </div>
                    )}

                    {miscChargesLoading ? (
                      <div className="p-10 text-center text-slate-500">Loading miscellaneous charges...</div>
                    ) : (
                      <div className="overflow-auto custom-scrollbar max-h-[70vh] border border-slate-200/50 rounded-none" style={{ scrollbarGutter: 'stable', scrollbarWidth: 'thin', scrollbarColor: 'rgba(148,163,184,0.60) transparent' }}>
                        <table className="w-full text-sm">
                          <thead className="bg-gradient-to-r from-slate-50 to-slate-100 border-b border-slate-200">
                            <tr>
                              <th className="px-6 py-4 text-left text-xs font-black text-slate-600 uppercase tracking-wider">KW Range</th>
                              <th className="px-6 py-4 text-left text-xs font-black text-slate-600 uppercase tracking-wider">Price</th>
                              <th className="px-6 py-4 text-left text-xs font-black text-slate-600 uppercase tracking-wider">Applies To All</th>
                              <th className="px-6 py-4 text-left text-xs font-black text-slate-600 uppercase tracking-wider">System Type</th>
                              <th className="px-6 py-4 text-right text-xs font-black text-slate-600 uppercase tracking-wider">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {miscChargesRows.map((r, idx) => {
                              const minKw = (r as any)?.min_kw;
                              const maxKw = (r as any)?.max_kw;
                              const range = `${minKw} - ${maxKw}`;
                              const systemRaw = String((r as any)?.system_type ?? 'ON_GRID,OFF_GRID,HYBRID,ATTA_CHAKKI');
                              const systemPretty = systemRaw
                                .split(',')
                                .map(s => String(s || '').trim())
                                .filter(Boolean)
                                .join(', ');
                              return (
                                <tr key={String((r as any)?.id ?? idx)} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/60'}>
                                  <td className="px-6 py-4 font-bold text-slate-800">{range}</td>
                                  <td className="px-6 py-4 font-black text-slate-900">₹ {Number((r as any)?.price || 0).toLocaleString()}</td>
                                  <td className="px-6 py-4">
                                    <span className={`inline-flex items-center px-3 py-1.5 rounded-full text-xs font-black border ${Number((r as any)?.applies_to_all || 0) === 1 ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-50 text-slate-600 border-slate-200'}`}>
                                      {Number((r as any)?.applies_to_all || 0) === 1 ? 'YES' : 'NO'}
                                    </span>
                                  </td>
                                  <td className="px-6 py-4">
                                    <div className="text-xs font-bold text-slate-700">{systemPretty || '-'}</div>
                                  </td>
                                  <td className="px-6 py-4 text-right">
                                    <button
                                      type="button"
                                      onClick={() => openEditMiscChargeRow(r)}
                                      className="p-2 border border-slate-200 rounded-lg text-primary hover:bg-primary/5"
                                      title="Edit"
                                      aria-label="Edit"
                                    >
                                      <Pencil size={16} />
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                            {miscChargesRows.length === 0 && (
                              <tr>
                                <td colSpan={5} className="px-6 py-10 text-center text-slate-500 font-semibold">No rows found.</td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                ) : materialsSubView === 'materials' && !matSystemFilter ? (
                  <div className="p-10 text-center text-slate-500">
                    Please select a system type to view materials.
                  </div>
                ) : matLoading || templateLoading ? (
                  <div className="p-10 text-center text-slate-500">Loading materials...</div>
                ) : materialsSubView === 'materials' ? (
                  <div className="overflow-x-auto border border-slate-200/50 rounded-none">
                    <table className="w-full text-sm">
                      <thead className="bg-gradient-to-r from-slate-50 to-slate-100 border-b border-slate-200">
                        <tr>
                          <th className="px-4 py-3 text-left text-xs font-bold text-slate-700 uppercase tracking-wider">Material Name</th>
                          <th className="px-4 py-3 text-left text-xs font-bold text-slate-700 uppercase tracking-wider">Category</th>
                          <th className="px-4 py-3 text-left text-xs font-bold text-slate-700 uppercase tracking-wider">GST %</th>
                          <th className="px-4 py-3 text-left text-xs font-bold text-slate-700 uppercase tracking-wider">Status</th>
                          <th className="px-4 py-3 text-right text-xs font-bold text-slate-700 uppercase tracking-wider">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="bg-white divide-y divide-slate-100">
                        {materials
                          .filter(m => templateMaterialIds.includes(m.id))
                          .map(m => (
                            <tr key={m.id} className="hover:bg-primary/5 transition-all duration-150 border-l-4 border-transparent hover:border-primary">
                              <td className="px-4 py-4">
                                <div className="flex items-center">
                                  <div className="flex-shrink-0 h-8 w-8 bg-primary/10 rounded-lg flex items-center justify-center mr-3">
                                    <Box className="h-4 w-4 text-primary" />
                                  </div>
                                  <div>
                                    <div className="text-sm font-semibold text-slate-900">{m.name}</div>
                                  </div>
                                </div>
                              </td>
                              <td className="px-4 py-4">
                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
                                  {materialSystemLabel(m.category)}
                                </span>
                              </td>
                              <td className="px-4 py-4">
                                <div className="flex items-center">
                                  <div className="text-sm font-semibold text-slate-700">{Number(m.gstPercent || 0)}%</div>
                                  <div className="ml-2 h-2 w-2 bg-green-400 rounded-full"></div>
                                </div>
                              </td>
                              <td className="px-4 py-4">
                                <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold ${m.isActive
                                  ? 'bg-green-100 text-green-800 border border-green-200'
                                  : 'bg-red-100 text-red-800 border border-red-200'
                                  }`}>
                                  {m.isActive ? (
                                    <>
                                      <CheckCircle className="h-3 w-3 mr-1" />
                                      Active
                                    </>
                                  ) : (
                                    <>
                                      <XCircle className="h-3 w-3 mr-1" />
                                      Inactive
                                    </>
                                  )}
                                </span>
                              </td>
                              <td className="px-4 py-4 text-right">
                                <div className="flex items-center justify-end gap-2">
                                  <button
                                    onClick={() => openViewMaterial(m)}
                                    className="inline-flex items-center px-3 py-1.5 border border-slate-300 shadow-sm text-xs font-medium rounded-lg text-slate-700 bg-white hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary/40 transition-all duration-150"
                                    title="View"
                                    aria-label="View"
                                  >
                                    <Eye className="h-4 w-4" />
                                  </button>
                                  <button
                                    onClick={() => openEditMaterial(m)}
                                    className="inline-flex items-center px-3 py-1.5 border border-transparent text-xs font-medium rounded-lg text-white bg-primary hover:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary/40 transition-all duration-150"
                                    title="Edit"
                                    aria-label="Edit"
                                  >
                                    <Pencil className="h-4 w-4" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}

                        {!matLoading && templateMaterialIds.length === 0 && (
                          <tr>
                            <td colSpan={5} className="px-4 py-12 text-center">
                              <div className="flex flex-col items-center">
                                <Box className="h-12 w-12 text-slate-300 mb-3" />
                                <div className="text-sm font-medium text-slate-900 mb-1">
                                  No materials configured for this system type
                                </div>
                                <div className="text-sm text-slate-500">
                                  Try selecting a different system type.
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                ) : materialsSubView === 'structures' ? (
                  <div className="overflow-x-auto border border-slate-200/50 rounded-none">
                    <table className="w-full text-sm">
                      <thead className="bg-gradient-to-r from-slate-50 to-slate-100 border-b border-slate-200">
                        <tr>
                          <th className="px-4 py-3 text-left text-xs font-bold text-slate-700 uppercase tracking-wider">Structure Type</th>
                          <th className="px-4 py-3 text-left text-xs font-bold text-slate-700 uppercase tracking-wider">System Type</th>
                          <th className="px-4 py-3 text-left text-xs font-bold text-slate-700 uppercase tracking-wider">Price</th>
                          <th className="px-4 py-3 text-right text-xs font-bold text-slate-700 uppercase tracking-wider">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="bg-white divide-y divide-slate-100">
                        {structuresLoading ? (
                          <tr>
                            <td className="px-4 py-10 text-center text-slate-500" colSpan={4}>Loading structure types...</td>
                          </tr>
                        ) : structuresRows.length === 0 ? (
                          <tr>
                            <td className="px-4 py-10 text-center text-slate-500" colSpan={4}>No structure types found.</td>
                          </tr>
                        ) : (
                          structuresRows.map(r => (
                            <tr key={String((r as any)?.id ?? '')} className="hover:bg-primary/5 transition-all duration-150 border-l-4 border-transparent hover:border-primary">
                              <td className="px-4 py-4">
                                <div className="text-sm font-semibold text-slate-900">{structureLabel(r)}</div>
                              </td>
                              <td className="px-4 py-4">
                                <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-black bg-slate-100 text-slate-700 border border-slate-200">
                                  {String((r as any)?.system_type ?? 'ON_GRID,OFF_GRID,HYBRID,ATTA_CHAKKI').split(',').map((s: any) => String(s || '').trim()).filter(Boolean).join(', ')}
                                </span>
                              </td>
                              <td className="px-4 py-4 text-slate-700 font-semibold">
                                {(() => {
                                  const v = guessStructurePrice(r);
                                  return v == null || Number.isNaN(v) ? '—' : Number(v).toLocaleString('en-IN');
                                })()}
                              </td>
                              <td className="px-4 py-4 text-right">
                                <div className="inline-flex items-center justify-end gap-2">
                                  <button
                                    onClick={() => openEditStructureRow(r)}
                                    className="inline-flex items-center justify-center p-2 rounded-xl border border-slate-200 bg-white text-primary hover:bg-primary/5"
                                    title="Edit"
                                    aria-label="Edit"
                                  >
                                    <Pencil size={16} />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                    {structuresError && (
                      <div className="p-4 text-xs font-bold text-rose-700">{structuresError}</div>
                    )}
                  </div>
                ) : materialsSubView === 'street_lights' ? (
                  <div className="overflow-x-auto border border-slate-200/50 rounded-none">
                    <table className="w-full text-xs">
                      <thead className="bg-gradient-to-r from-slate-50 to-slate-100 border-b border-slate-200">
                        <tr>
                          {streetLightsColumns.map(col => (
                            <th key={col} className="px-2 py-2 text-left text-[11px] font-bold text-slate-700 uppercase tracking-wider truncate">
                              {String(col).toLowerCase() === 'small_qty_extra_charge' ? 'Minimum quantity extra charge' : String(col).replaceAll('_', ' ').replaceAll('-', ' ')}
                            </th>
                          ))}
                          <th className="px-2 py-2 text-right text-[11px] font-bold text-slate-700 uppercase tracking-wider">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="bg-white divide-y divide-slate-100">
                        {streetLightLoading ? (
                          <tr>
                            <td className="px-4 py-10 text-center text-slate-500" colSpan={Math.max(1, streetLightsColumns.length + 1)}>Loading...</td>
                          </tr>
                        ) : streetLightsRows.length === 0 ? (
                          <tr>
                            <td className="px-4 py-10 text-center text-slate-500" colSpan={Math.max(1, streetLightsColumns.length + 1)}>No street lights found.</td>
                          </tr>
                        ) : (
                          streetLightsRows.map((row, idx) => {
                            const hasId = String((row as any)?.id ?? '').trim().length > 0;
                            return (
                              <tr key={String((row as any)?.id ?? idx)} className="hover:bg-primary/5 transition-all duration-150 border-l-4 border-transparent hover:border-primary">
                                {streetLightsColumns.map(col => (
                                  <td key={col} className="px-2 py-2 text-slate-700 font-semibold truncate">
                                    {row?.[col] == null || row?.[col] === '' ? '—' : String(row[col])}
                                  </td>
                                ))}
                                <td className="px-2 py-2 text-right">
                                  <div className="inline-flex items-center justify-end gap-2">
                                    <button
                                      onClick={() => openEditStreetLightRow(row)}
                                      disabled={!hasId || streetLightLoading}
                                      className="inline-flex items-center justify-center p-2 rounded-xl border border-slate-200 bg-white text-primary hover:bg-primary/5 disabled:opacity-30"
                                      title="Edit"
                                      aria-label="Edit"
                                    >
                                      <Pencil size={16} />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                    {streetLightError && (
                      <div className="p-4 text-xs font-bold text-rose-700">{streetLightError}</div>
                    )}
                  </div>
                ) : materialsSubView === 'water_heaters' ? (
                  <div className="overflow-x-auto border border-slate-200/50 rounded-none">
                    <table className="w-full text-xs">
                      <thead className="bg-gradient-to-r from-slate-50 to-slate-100 border-b border-slate-200">
                        <tr>
                          {waterHeatersColumns.map(col => (
                            <th key={col} className="px-2 py-2 text-left text-[11px] font-bold text-slate-700 uppercase tracking-wider truncate">
                              {String(col).replaceAll('_', ' ').replaceAll('-', ' ')}
                            </th>
                          ))}
                          <th className="px-2 py-2 text-right text-[11px] font-bold text-slate-700 uppercase tracking-wider">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="bg-white divide-y divide-slate-100">
                        {waterHeaterLoading ? (
                          <tr>
                            <td className="px-4 py-10 text-center text-slate-500" colSpan={Math.max(1, waterHeatersColumns.length + 1)}>Loading...</td>
                          </tr>
                        ) : waterHeatersRows.length === 0 ? (
                          <tr>
                            <td className="px-4 py-10 text-center text-slate-500" colSpan={Math.max(1, waterHeatersColumns.length + 1)}>No water heater records found.</td>
                          </tr>
                        ) : (
                          waterHeatersRows.map((row, idx) => {
                            const hasId = String((row as any)?.id ?? '').trim().length > 0;
                            return (
                              <tr key={String((row as any)?.id ?? idx)} className="hover:bg-primary/5 transition-all duration-150 border-l-4 border-transparent hover:border-primary">
                                {waterHeatersColumns.map(col => (
                                  <td key={col} className="px-2 py-2 text-slate-700 font-semibold truncate">
                                    {row?.[col] == null || row?.[col] === '' ? '—' : String(row[col])}
                                  </td>
                                ))}
                                <td className="px-2 py-2 text-right">
                                  <div className="inline-flex items-center justify-end gap-2">
                                    <button
                                      onClick={() => openEditWaterHeaterRow(row)}
                                      disabled={!hasId || waterHeaterLoading}
                                      className="inline-flex items-center justify-center p-2 rounded-xl border border-slate-200 bg-white text-primary hover:bg-primary/5 disabled:opacity-30"
                                      title="Edit"
                                      aria-label="Edit"
                                    >
                                      <Pencil size={16} />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                    {waterHeaterError && (
                      <div className="p-4 text-xs font-bold text-rose-700">{waterHeaterError}</div>
                    )}
                  </div>
                ) : (
                  <div className={`overflow-x-auto border border-slate-200/50 ${materialsSubView === 'pricing' ? 'rounded-none' : 'rounded-xl'}`}>
                    <table className="w-full text-sm">
                      <thead className="bg-gradient-to-r from-slate-50 to-slate-100 border-b border-slate-200">
                        <tr>
                          <th className="px-4 py-3 text-left text-xs font-bold text-slate-700 uppercase tracking-wider">Material Name</th>
                          <th className="px-4 py-3 text-left text-xs font-bold text-slate-700 uppercase tracking-wider">Option</th>
                          <th className="px-4 py-3 text-left text-xs font-bold text-slate-700 uppercase tracking-wider">Price (₹)</th>
                          <th className="px-4 py-3 text-left text-xs font-bold text-slate-700 uppercase tracking-wider">Rate/W</th>
                          <th className="px-4 py-3 text-left text-xs font-bold text-slate-700 uppercase tracking-wider">System Type</th>
                          <th className="px-4 py-3 text-right text-xs font-bold text-slate-700 uppercase tracking-wider">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="bg-white divide-y divide-slate-100">
                        {filteredPricingOptionRows.map(r => {
                          const material = pricingMaterials.find(m => m.id === r.materialId) || null;
                          return (
                            <tr key={r.key} className="hover:bg-primary/5 transition-all duration-150 border-l-4 border-transparent hover:border-primary">
                              <td className="px-4 py-4">
                                <div className="flex items-center">
                                  <div className="flex-shrink-0 h-8 w-8 bg-primary/10 rounded-lg flex items-center justify-center mr-3">
                                    <Box className="h-4 w-4 text-primary" />
                                  </div>
                                  <div>
                                    <div className="text-sm font-semibold text-slate-900">{r.materialName}</div>
                                  </div>
                                </div>
                              </td>
                              <td className="px-4 py-4">
                                <div className="text-sm font-semibold text-slate-900">{r.optionName || '—'}</div>
                              </td>
                              <td className="px-4 py-4 text-slate-700 font-semibold">{r.price == null ? '—' : Number(r.price).toLocaleString('en-IN')}</td>
                              <td className="px-4 py-4 text-slate-700 font-semibold">{r.ratePerWatt == null ? '—' : Number(r.ratePerWatt).toLocaleString('en-IN')}</td>
                              <td className="px-4 py-4">
                                <div className="text-sm font-semibold text-slate-700">{r.systemText || '—'}</div>
                              </td>
                              <td className="px-4 py-4 text-right">
                                <div className="flex items-center justify-end gap-2">
                                  <button
                                    onClick={() => openEditPricingGroup(r as any)}
                                    className="inline-flex items-center px-3 py-1.5 border border-transparent text-xs font-medium rounded-lg text-white bg-primary hover:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary/40 transition-all duration-150"
                                    disabled={matLoading}
                                    title="Edit"
                                    aria-label="Edit"
                                  >
                                    <Pencil className="h-4 w-4" />
                                  </button>
                                  <button
                                    onClick={() => {
                                      if (!material) return;
                                      openViewMaterial(material);
                                    }}
                                    className="inline-flex items-center px-3 py-1.5 border border-slate-300 shadow-sm text-xs font-medium rounded-lg text-slate-700 bg-white hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary/40 transition-all duration-150"
                                    title="View"
                                    aria-label="View"
                                  >
                                    <Eye className="h-4 w-4" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}

                        {filteredPricingOptionRows.length === 0 && (
                          <tr>
                            <td colSpan={6} className="px-4 py-12 text-center">
                              <div className="flex flex-col items-center">
                                <Box className="h-12 w-12 text-slate-300 mb-3" />
                                <div className="text-sm font-medium text-slate-900 mb-1">No options found</div>
                                <div className="text-sm text-slate-500">This material has no option pricing configured.</div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            {(showViewMat || showEditMat) && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                <div
                  className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm"
                  onClick={() => {
                    setShowViewMat(false);
                    setShowEditMat(false);
                    setSelectedMat(null);
                  }}
                />
                <div className="relative w-full max-w-3xl max-h-[90vh] bg-white/95 backdrop-blur-2xl rounded-2xl shadow-2xl border border-slate-200/80 overflow-hidden flex flex-col">
                  <div className="p-6 border-b border-slate-200/70 bg-gradient-to-r from-slate-50/80 to-white/70 flex items-center justify-between">
                    <h3 className="font-black text-slate-900 tracking-tight">{showEditMat ? 'Edit Material' : 'Material Details'}</h3>
                    <button
                      onClick={() => {
                        setShowViewMat(false);
                        setShowEditMat(false);
                        setSelectedMat(null);
                      }}
                      className="text-slate-500 hover:text-slate-800 font-black transition-colors"
                    >
                      ✕
                    </button>
                  </div>

                  <div className="flex-1 min-h-0 overflow-auto">
                    <div className="p-6 space-y-5">
                      {selectedMat && !showEditMat && (
                        <>
                          <div className="flex flex-wrap items-center justify-between gap-6">
                            <div className="min-w-[220px]">
                              <div className="text-[10px] font-black uppercase tracking-widest text-slate-500">Name</div>
                              <div className="mt-1 text-sm font-black text-slate-900">{selectedMat.name}</div>
                            </div>
                            <div className="min-w-[220px]">
                              <div className="text-[10px] font-black uppercase tracking-widest text-slate-500">Category</div>
                              <div className="mt-1 text-sm font-black text-slate-900">{prettyCategory(selectedMat.category)}</div>
                            </div>
                            <div className="min-w-[120px] text-right">
                              <div className="text-[10px] font-black uppercase tracking-widest text-slate-500">GST%</div>
                              <div className="mt-1 text-sm font-black text-slate-900">{Number(selectedMat.gstPercent || 0)}%</div>
                            </div>
                          </div>

                          <div>
                            <div className="text-[10px] font-black uppercase tracking-widest text-slate-500">Options</div>
                            <div className="mt-3 space-y-2">
                              <div className="flex items-center justify-between">
                                <div className="text-xs font-bold text-slate-600">Option pricing</div>
                              </div>

                              <div className="border border-slate-200/70 rounded-none bg-white overflow-hidden">
                                <div className="max-h-[420px] overflow-auto">
                                  <table className="w-full text-xs">
                                    <thead className="bg-slate-50 border-b border-slate-200/70 sticky top-0 z-10">
                                      <tr>
                                        <th className="px-3 py-2 text-left font-black text-slate-600">Name</th>
                                        <th className="px-3 py-2 text-left font-black text-slate-600">Price (₹)</th>
                                        <th className="px-3 py-2 text-left font-black text-slate-600">Rate/W</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                      {materialOptions.filter(o => o.materialId === selectedMat.id).length > 0 ? (
                                        materialOptions
                                          .filter(o => o.materialId === selectedMat.id)
                                          .map(o => (
                                            <tr key={o.id} className="hover:bg-primary/5">
                                              <td className="px-3 py-2 font-bold text-slate-900">{o.name}</td>
                                              <td className="px-3 py-2 text-slate-700">{o.price == null ? '—' : Number(o.price).toLocaleString('en-IN')}</td>
                                              <td className="px-3 py-2 text-slate-700">{o.ratePerWatt == null ? '—' : Number(o.ratePerWatt).toLocaleString('en-IN')}</td>
                                            </tr>
                                          ))
                                      ) : (
                                        <tr className="hover:bg-primary/5">
                                          <td className="px-3 py-2 font-bold text-slate-900">Standard</td>
                                          <td className="px-3 py-2 text-slate-700">—</td>
                                          <td className="px-3 py-2 text-slate-700">—</td>
                                        </tr>
                                      )}
                                    </tbody>
                                  </table>
                                </div>
                              </div>
                            </div>
                          </div>
                        </>
                      )}

                      {selectedMat && showEditMat && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className="md:col-span-2">
                            <div className="text-[10px] font-black uppercase tracking-widest text-slate-500">Material</div>
                            <div className="mt-1 text-sm font-black text-slate-900">{selectedMat.name} <span className="text-slate-400 font-black">•</span> {prettyCategory(selectedMat.category)}</div>
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">GST %</label>
                            <input type="number" value={editMatGst} onChange={(e) => setEditMatGst(Number(e.target.value))} className="w-full px-4 py-2 border border-slate-200/80 rounded-xl bg-white/70 focus:outline-none focus:ring-2 focus:ring-primary/40" />
                          </div>
                          <div className="flex items-end">
                            <div className="flex items-center gap-2">
                              <input type="checkbox" checked={editMatActive} onChange={(e) => setEditMatActive(e.target.checked)} />
                              <span className="text-sm text-slate-700 font-bold">Active</span>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="p-6 pt-0 flex justify-end gap-3 border-t border-slate-200/70 bg-white/70 shrink-0">
                    <button
                      onClick={() => {
                        setShowViewMat(false);
                        setShowEditMat(false);
                        setSelectedMat(null);
                      }}
                      className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-sm font-black hover:bg-slate-50"
                    >
                      Close
                    </button>
                    {showEditMat && (
                      <button
                        onClick={saveMaterialEdits}
                        disabled={matLoading}
                        className="px-4 py-2 bg-gradient-to-r from-indigo-600 to-indigo-700 text-white rounded-xl text-sm font-black shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all disabled:opacity-50"
                      >
                        Save
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {showEditPricing && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                <div className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm" onClick={() => setShowEditPricing(false)} />
                <div className="relative w-full max-w-lg bg-white/95 backdrop-blur-2xl rounded-2xl shadow-2xl border border-slate-200/80 overflow-hidden">
                  <div className="p-6 border-b border-slate-200/70 bg-gradient-to-r from-indigo-50/80 to-white/70 flex items-center justify-between">
                    <div>
                      <div className="text-sm font-black text-slate-900">Edit Pricing</div>
                      <div className="text-xs text-slate-500 font-semibold">{pricingEditMaterialName} • {pricingEditOptionName}</div>
                    </div>
                    <button onClick={() => setShowEditPricing(false)} className="text-slate-500 hover:text-slate-800 font-black transition-colors">✕</button>
                  </div>

                  <div className="p-6 space-y-4">
                    {(templateError || matError) && (
                      <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl text-sm font-bold">
                        {templateError || matError}
                      </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="md:col-span-2">
                        <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Option Name</label>
                        <input
                          type="text"
                          value={pricingEditOptionNameDraft}
                          onChange={(e) => setPricingEditOptionNameDraft(e.target.value)}
                          className="w-full px-4 py-2 border border-slate-200/80 rounded-xl bg-white/70 focus:outline-none focus:ring-2 focus:ring-primary/40"
                          placeholder="Option Name"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Price (₹)</label>
                        <input
                          type="number"
                          value={pricingEditPriceDraft}
                          onChange={(e) => setPricingEditPriceDraft(e.target.value === '' ? '' : Number(e.target.value))}
                          className="w-full px-4 py-2 border border-slate-200/80 rounded-xl bg-white/70 focus:outline-none focus:ring-2 focus:ring-primary/40"
                          placeholder="optional"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Rate/W</label>
                        <input
                          type="number"
                          value={pricingEditRateDraft}
                          onChange={(e) => setPricingEditRateDraft(e.target.value === '' ? '' : Number(e.target.value))}
                          className="w-full px-4 py-2 border border-slate-200/80 rounded-xl bg-white/70 focus:outline-none focus:ring-2 focus:ring-primary/40"
                          placeholder="optional"
                        />
                      </div>
                    </div>

                    <div className="text-xs text-slate-500 font-semibold">
                      This will update {pricingEditOptionIds.length} option record(s) that match this merged row.
                    </div>
                  </div>

                  <div className="p-6 pt-0 flex justify-end gap-3">
                    <button
                      onClick={() => setShowEditPricing(false)}
                      className="px-4 py-2 border border-slate-200/80 rounded-xl text-sm font-black text-slate-700 hover:bg-white transition-colors"
                      disabled={matLoading}
                    >
                      Cancel
                    </button>
                    <button
                      onClick={savePricingEdits}
                      disabled={matLoading}
                      className="px-4 py-2 bg-primary text-white rounded-xl text-sm font-black shadow-sm hover:bg-slate-900 hover:shadow-md hover:-translate-y-0.5 transition-all disabled:opacity-50"
                    >
                      Save
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        );

      case 'leads':
        return (
          <div className="tech-card overflow-hidden">
            <div className="p-6 border-b border-white/5 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
              <h2 className="text-xl font-bold uppercase tracking-tight">Leads & CRM Overview</h2>
              <button className="primary-btn flex items-center gap-2 px-4 py-2 text-sm font-bold">
                <Plus size={18} /> Add New Lead
              </button>
            </div>
            <div className="overflow-auto custom-scrollbar max-h-[70vh]" style={{ scrollbarGutter: 'stable', scrollbarWidth: 'thin', scrollbarColor: 'rgba(148,163,184,0.60) transparent' }}>
              <table className="w-full text-left text-sm">
                <thead className="bg-white/5 text-light-gray font-black uppercase tracking-widest text-[10px] border-b border-slate-100">
                  <tr>
                    <th className="px-6 py-4">Lead Name</th>
                    <th className="px-6 py-4">Source</th>
                    <th className="px-6 py-4">Referred By</th>
                    <th className="px-6 py-4">City</th>
                    <th className="px-6 py-4">Status</th>
                    <th className="px-6 py-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {leads.map(lead => (
                    <tr key={lead.id} className="hover:bg-white/5 transition-colors">
                      <td className="px-6 py-4">
                        <div className="font-bold text-white">{lead.name}</div>
                        <div className="text-[10px] text-light-gray font-bold uppercase tracking-widest">{lead.phone}</div>
                      </td>
                      <td className="px-6 py-4 text-white/70 font-medium">{lead.source}</td>
                      <td className="px-6 py-4 text-white/70 font-medium">{String(lead.source || '').trim() === 'Reference' ? ((lead as any).referredBy || '—') : '—'}</td>
                      <td className="px-6 py-4 text-white/70">{lead.city}</td>
                      <td className="px-6 py-4">
                        <span className={`px-2 py-1 rounded-full text-[10px] font-black uppercase tracking-widest border ${lead.status === 'NEW'
                          ? 'bg-electric-blue/15 text-white border-white/10'
                          : 'bg-emerald-500/15 text-emerald-200 border-emerald-500/20'
                          }`}>{lead.status}</span>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <button className="px-3 py-2 border border-white/10 rounded-xl text-xs font-black text-electric-blue hover:bg-white/5 transition-colors">Convert</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );

      case 'employees':
        return (
          <div className="space-y-6">
            <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
              <div className="grid grid-cols-1 lg:grid-cols-3 items-center gap-4">
                <div className="flex justify-start">
                  <h2 className="text-xl font-bold text-slate-800">Employee Management</h2>
                </div>

                <div className="flex justify-center">
                  <div className="relative w-full max-w-xl">
                    <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Search employees..."
                      value={empSearch}
                      onChange={(e) => setEmpSearch(String(e.target.value || ''))}
                      className="w-full pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-lg text-sm"
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <button onClick={() => setShowCreateEmp(true)} className="px-4 py-2 bg-primary text-white rounded-lg text-sm font-bold flex items-center gap-2 hover:bg-primary/90">
                    Create User
                  </button>
                </div>
              </div>


            </div>

            {showCreateEmp && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                <div className="absolute inset-0 bg-slate-900/50" onClick={() => setShowCreateEmp(false)} />
                <div className="relative w-full max-w-xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden max-h-[90vh]">
                  <div className="p-6 border-b border-slate-100 flex items-center justify-between">
                    <h3 className="font-bold text-slate-800">Create User</h3>
                    <button onClick={() => setShowCreateEmp(false)} className="text-slate-400 hover:text-slate-700 font-bold">✕</button>
                  </div>
                  <div className="flex flex-col max-h-[calc(90vh-80px)]">
                    <div className="p-6 overflow-y-auto">
                      <div className="space-y-4">
                        <div>
                          <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Name</label>
                          <input value={newEmpName} onChange={(e) => setNewEmpName(e.target.value)} className="w-full px-3 py-1.5 border border-slate-200 rounded-lg text-sm" />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Email (Optional)</label>
                          <input
                            value={newEmpEmail}
                            onChange={(e) => setNewEmpEmail(e.target.value)}
                            placeholder="Enter email (optional)"
                            className="w-full px-3 py-1.5 border border-slate-200 rounded-lg text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Password</label>
                          <div className="relative">
                            <input
                              type={showNewEmpPassword ? 'text' : 'password'}
                              value={newEmpPassword}
                              onChange={(e) => setNewEmpPassword(e.target.value)}
                              className="w-full px-3 py-1.5 pr-10 border border-slate-200 rounded-lg text-sm"
                            />
                            <button
                              type="button"
                              onClick={() => setShowNewEmpPassword(v => !v)}
                              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                              aria-label={showNewEmpPassword ? 'Hide password' : 'Show password'}
                            >
                              {showNewEmpPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                            </button>
                          </div>
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Mobile</label>
                          <input
                            value={newEmpMobile}
                            onChange={(e) => setNewEmpMobile(normalizeMobile10(e.target.value))}
                            className="w-full px-3 py-1.5 border border-slate-200 rounded-lg text-sm"
                            inputMode="numeric"
                            pattern="\d{10}"
                            maxLength={10}
                          />
                        </div>
                        {empError && (
                          <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-2 rounded-xl text-xs font-bold mt-2">
                            {empError}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="p-6 pt-0 flex items-center justify-end gap-3">
                      <button onClick={() => setShowCreateEmp(false)} className="px-4 py-2 border border-slate-200 rounded-lg text-sm font-bold">Cancel</button>
                      <button onClick={createEmployee} disabled={empLoading} className="px-4 py-2 bg-primary text-white rounded-lg text-sm font-bold disabled:opacity-50 hover:bg-primary/90">Create</button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="sticky top-0 bg-white border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[10px]">
                    <th className="pb-3 pr-4 pl-6 pt-4">Name</th>
                    <th className="pb-3 px-4 pt-4">Mobile</th>
                    <th className="pb-3 px-4 pt-4">Status</th>
                    <th className="pb-3 pl-4 pr-6 pt-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredEmployees.map((emp, idx) => (
                    <tr key={emp.id} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/60'}>
                      <td className="py-4 pr-4 pl-6">
                        <div className="font-bold text-slate-800">{emp.name}</div>
                      </td>
                      <td className="py-4 px-4 text-slate-600">{emp.mobile || '-'}</td>
                      <td className="py-4 px-4">
                        <span className={`inline-flex items-center px-2 py-1 rounded-full text-[10px] font-bold ${emp.status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                          {emp.status}
                        </span>
                      </td>
                      <td className="py-4 pl-4 pr-6">
                        <div className="flex items-center justify-end gap-2">
                          <button onClick={() => openEditEmployee(emp)} className="p-2 border border-slate-200 rounded-lg text-primary hover:bg-primary/5" title="Edit" aria-label="Edit">
                            <Pencil size={16} />
                          </button>
                          <button onClick={() => deleteEmployee(emp.id)} disabled={empLoading} className="p-2 text-red-300 hover:text-red-500 disabled:opacity-30" title="Delete">
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}

                  {!empLoading && filteredEmployees.length === 0 && (
                    <tr>
                      <td colSpan={3} className="px-6 py-10 text-center text-slate-400">
                        No users found in database.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {showViewEmp && selectedEmp && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => setShowViewEmp(false)} />
                <div className="relative w-full max-w-2xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden transform transition-all duration-300 scale-100">
                  {/* Header with gradient */}
                  <div className="bg-[#1A1F2E] p-8 text-white">
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-4">
                        <div className="w-16 h-16 bg-white/20 backdrop-blur-sm rounded-full flex items-center justify-center">
                          <User size={32} className="text-white" />
                        </div>
                        <div>
                          <h3 className="text-2xl font-bold">{selectedEmp.name}</h3>
                          <p className="text-indigo-100 text-sm mt-1">{selectedEmp.role}</p>
                        </div>
                      </div>
                      <button
                        onClick={() => setShowViewEmp(false)}
                        className="text-white/80 hover:text-white hover:bg-white/20 rounded-full p-2 transition-all duration-200"
                      >
                        <XCircle size={24} />
                      </button>
                    </div>
                  </div>

                  {/* Content */}
                  <div className="p-8">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {/* Contact Info */}
                      <div className="space-y-4">
                        <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider">Contact Information</h4>

                        <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-xl hover:bg-slate-100 transition-colors">
                          <Mail className="text-slate-400" size={18} />
                          <div className="flex-1">
                            <p className="text-xs text-slate-500">Email</p>
                            <p className="text-sm font-semibold text-slate-800">{selectedEmp.email || 'Not provided'}</p>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-xl hover:bg-slate-100 transition-colors">
                          <PhoneCall className="text-slate-400" size={18} />
                          <div className="flex-1">
                            <p className="text-xs text-slate-500">Mobile</p>
                            <p className="text-sm font-semibold text-slate-800">{selectedEmp.mobile || 'Not provided'}</p>
                          </div>
                        </div>
                      </div>

                      {/* Location & Role Info */}
                      <div className="space-y-4">
                        <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider">Location & Role</h4>

                        <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-xl hover:bg-slate-100 transition-colors">
                          <MapPin className="text-slate-400" size={18} />
                          <div className="flex-1">
                            <p className="text-xs text-slate-500">Location</p>
                            <p className="text-sm font-semibold text-slate-800">
                              {selectedEmp.city && selectedEmp.state
                                ? `${selectedEmp.city}, ${selectedEmp.state}`
                                : selectedEmp.city || selectedEmp.state || 'Not specified'
                              }
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-xl hover:bg-slate-100 transition-colors">
                          <Briefcase className="text-slate-400" size={18} />
                          <div className="flex-1">
                            <p className="text-xs text-slate-500">Category</p>
                            <p className="text-sm font-semibold text-slate-800">{selectedEmp.category || 'Not assigned'}</p>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Status Badge */}
                    <div className="mt-8 flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <Shield className="text-slate-400" size={18} />
                        <div>
                          <p className="text-xs text-slate-500">Account Status</p>
                          <div className="mt-1">
                            <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold ${selectedEmp.status === 'ACTIVE'
                              ? 'bg-emerald-100 text-emerald-700 border border-emerald-200'
                              : 'bg-red-100 text-red-700 border border-red-200'
                              }`}>
                              {selectedEmp.status === 'ACTIVE' ? (
                                <CheckCircle size={12} />
                              ) : (
                                <XCircle size={12} />
                              )}
                              {selectedEmp.status}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {showEditEmp && selectedEmp && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                <div className="absolute inset-0 bg-slate-900/50" onClick={() => setShowEditEmp(false)} />
                <div className="relative w-full max-w-xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col">
                  <div className="p-6 border-b border-slate-100 flex items-center justify-between">
                    <h3 className="font-bold text-slate-800">Edit Employee</h3>
                    <button onClick={() => setShowEditEmp(false)} className="text-slate-400 hover:text-slate-700 font-bold">✕</button>
                  </div>
                  <div className="p-6 overflow-y-auto flex-1 min-h-0">
                    <div className="space-y-4">
                      <div>
                        <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Name</label>
                        <input value={editEmpName} onChange={(e) => setEditEmpName(e.target.value)} className="w-full px-3 py-1.5 border border-slate-200 rounded-lg text-sm" />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Email (optional)</label>
                        <input value={editEmpEmail} onChange={(e) => setEditEmpEmail(e.target.value)} className="w-full px-3 py-1.5 border border-slate-200 rounded-lg text-sm" />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Mobile</label>
                        <input
                          value={editEmpMobile}
                          onChange={(e) => setEditEmpMobile(normalizeMobile10(e.target.value))}
                          className="w-full px-3 py-1.5 border border-slate-200 rounded-lg text-sm"
                          inputMode="numeric"
                          pattern="\d{10}"
                          maxLength={10}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Status</label>
                        <select value={editEmpStatus} onChange={(e) => setEditEmpStatus(e.target.value as any)} className="w-full px-3 py-1.5 border border-slate-200 rounded-lg text-sm">
                          <option value="ACTIVE">ACTIVE</option>
                          <option value="INACTIVE">INACTIVE</option>
                        </select>
                      </div>


                      <div>
                        <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Reset Password (optional)</label>
                        <div className="relative">
                          <input
                            type={showEditEmpPassword ? 'text' : 'password'}
                            value={editEmpPassword}
                            onChange={(e) => setEditEmpPassword(e.target.value)}
                            placeholder="New password"
                            className="w-full px-3 py-1.5 pr-10 border border-slate-200 rounded-lg text-sm"
                          />
                          <button
                            type="button"
                            onClick={() => setShowEditEmpPassword(v => !v)}
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                            title={showEditEmpPassword ? 'Hide' : 'Show'}
                            aria-label={showEditEmpPassword ? 'Hide' : 'Show'}
                          >
                            {showEditEmpPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                          </button>
                        </div>
                        <div className="mt-2 flex items-center gap-2">
                          <div className="relative flex-1">
                            <input
                              type={showEditEmpPassword ? 'text' : 'password'}
                              value={editEmpPasswordConfirm}
                              onChange={(e) => setEditEmpPasswordConfirm(e.target.value)}
                              placeholder="Confirm password"
                              className="w-full px-3 py-1.5 pr-10 border border-slate-200 rounded-lg text-sm"
                            />
                            <button
                              type="button"
                              onClick={() => setShowEditEmpPassword(v => !v)}
                              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                              title={showEditEmpPassword ? 'Hide' : 'Show'}
                              aria-label={showEditEmpPassword ? 'Hide' : 'Show'}
                            >
                              {showEditEmpPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={resetEmployeePassword}
                            disabled={editEmpPasswordLoading}
                            className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-bold disabled:opacity-50"
                          >
                            Reset
                          </button>
                        </div>
                      </div>
                    </div>
                    {empError && (
                      <div className="mt-4 bg-red-50 border border-red-200 text-red-700 px-4 py-2 rounded-xl text-xs font-bold">
                        {empError}
                      </div>
                    )}
                  </div>
                  <div className="p-6 pt-0 flex justify-end gap-3 shrink-0">
                    <button onClick={() => setShowEditEmp(false)} className="px-4 py-2 border border-slate-200 rounded-lg text-sm font-bold">Cancel</button>
                    <button onClick={saveEmployeeEdits} disabled={empLoading} className="px-4 py-2 bg-slate-900 text-white rounded-lg text-sm font-bold disabled:opacity-50">Save</button>
                  </div>
                </div>
              </div>
            )}
          </div>
        );

      case 'mapping':
        return (
          <div className="space-y-6">
            <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
              <div className="grid grid-cols-1 lg:grid-cols-3 items-center gap-4">
                <div className="flex justify-start">
                  <h2 className="text-xl font-bold text-slate-800">Team Management</h2>
                </div>

                <div className="flex justify-center">
                  <div className="relative w-full max-w-xl">
                    <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Search..."
                      value={locSearch}
                      onChange={(e) => setLocSearch(e.target.value)}
                      className="w-full pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-lg text-sm"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    onClick={() => navigate('/admin/team-management')}
                    className="px-4 py-2 border border-slate-200 bg-white text-slate-800 rounded-lg text-sm font-bold flex items-center gap-2 hover:bg-slate-50"
                  >
                    <Users size={18} /> Assign Team
                  </button>
                  <button onClick={() => setShowAddLocation(true)} className="px-4 py-2 bg-primary text-white rounded-lg text-sm font-bold flex items-center gap-2 hover:bg-primary/90">
                    <Plus size={18} /> Add City/State
                  </button>
                </div>
              </div>
            </div>

            {locError && (
              <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl text-sm font-bold">
                {locError}
              </div>
            )}

            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
              <div className="p-6 border-b border-slate-100 flex items-center justify-between">
                <div />
                <div />
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-white text-slate-500 font-bold uppercase tracking-widest text-[10px] border-b border-slate-100">
                    <tr>
                      <th className="px-6 py-4">State</th>
                      <th className="px-6 py-4">City</th>
                      <th className="px-6 py-4">Team</th>
                      <th className="px-6 py-4">Status</th>
                      <th className="px-6 py-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredLocations.map(l => (
                      <tr key={l.id} className="hover:bg-slate-50">
                        <td className="px-6 py-4 text-slate-700 font-bold">{l.state}</td>
                        <td className="px-6 py-4 text-slate-700">{l.city}</td>
                        <td className="px-6 py-4 text-slate-700">
                          {(
                            (l.teamName ? String(l.teamName) : '') ||
                            teams
                              .filter(t => t.isActive)
                              .filter(t => String(t.city || '') === String(l.city || ''))
                              .filter(t => !t.state || String(t.state || '') === String(l.state || ''))
                              .map(t => t.name)
                              .join(', ') ||
                            '—'
                          )}
                        </td>
                        <td className="px-6 py-4">
                          <span className={`px-2 py-1 rounded-full text-[10px] font-bold ${l.isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                            {l.isActive ? 'ACTIVE' : 'INACTIVE'}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-right">
                          <button onClick={() => openEditLocation(l)} disabled={locLoading} className="inline-flex items-center justify-center p-2 rounded-xl border border-slate-200 bg-white text-primary hover:bg-primary/5 disabled:opacity-30" title="Edit" aria-label="Edit">
                            <Pencil size={16} />
                          </button>
                          <button onClick={() => deleteLocation(l.id)} disabled={locLoading} className="p-2 text-red-300 hover:text-red-500 disabled:opacity-30" title="Delete">
                            <Trash2 size={16} />
                          </button>
                        </td>
                      </tr>
                    ))}

                    {!locLoading && locations.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-6 py-10 text-center text-slate-400">
                          No locations added yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>





            {showAddLocation && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                <div className="absolute inset-0 bg-slate-900/50" onClick={() => setShowAddLocation(false)} />
                <div className="relative w-full max-w-xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
                  <div className="p-6 border-b border-slate-100 flex items-center justify-between">
                    <h3 className="font-bold text-slate-800">Add City/State</h3>
                    <button onClick={() => setShowAddLocation(false)} className="text-slate-400 hover:text-slate-700 font-bold">✕</button>
                  </div>
                  <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">State</label>
                      <input value={locState} onChange={(e) => setLocState(e.target.value)} className="w-full px-4 py-2 border border-slate-200 rounded-lg" />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">City</label>
                      <input value={locCity} onChange={(e) => setLocCity(e.target.value)} className="w-full px-4 py-2 border border-slate-200 rounded-lg" />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Team Name</label>
                      <input value={locTeamName} onChange={(e) => setLocTeamName(e.target.value)} className="w-full px-4 py-2 border border-slate-200 rounded-lg" />
                    </div>
                  </div>
                  <div className="p-6 pt-0 flex justify-end gap-3">
                    <button onClick={() => setShowAddLocation(false)} className="px-4 py-2 border border-slate-200 rounded-lg text-sm font-bold">Cancel</button>
                    <button onClick={createLocation} disabled={locLoading} className="px-4 py-2 bg-primary text-white rounded-lg text-sm font-bold disabled:opacity-50 hover:bg-primary/90">Add</button>
                  </div>
                </div>
              </div>
            )
            }

            {showEditLocation && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                <div className="absolute inset-0 bg-slate-900/50" onClick={() => setShowEditLocation(false)} />
                <div className="relative w-full max-w-xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
                  <div className="p-6 border-b border-slate-100 flex items-center justify-between">
                    <h3 className="font-bold text-slate-800">Edit City/State</h3>
                    <button onClick={() => setShowEditLocation(false)} className="text-slate-400 hover:text-slate-700 font-bold">✕</button>
                  </div>
                  <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">State</label>
                      <input value={editLocState} onChange={(e) => setEditLocState(e.target.value)} className="w-full px-4 py-2 border border-slate-200 rounded-lg" />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">City</label>
                      <input value={editLocCity} onChange={(e) => setEditLocCity(e.target.value)} className="w-full px-4 py-2 border border-slate-200 rounded-lg" />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Team Name</label>
                      <input value={editLocTeamName} onChange={(e) => setEditLocTeamName(e.target.value)} className="w-full px-4 py-2 border border-slate-200 rounded-lg" />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Status</label>
                      <select value={editLocActive ? 'ACTIVE' : 'INACTIVE'} onChange={(e) => setEditLocActive(e.target.value === 'ACTIVE')} className="w-full px-4 py-2 border border-slate-200 rounded-lg">
                        <option value="ACTIVE">ACTIVE</option>
                        <option value="INACTIVE">INACTIVE</option>
                      </select>
                    </div>
                  </div>
                  <div className="p-6 pt-0 flex justify-end gap-3">
                    <button onClick={() => setShowEditLocation(false)} className="px-4 py-2 border border-slate-200 rounded-lg text-sm font-bold">Cancel</button>
                    <button onClick={saveLocationEdits} disabled={locLoading} className="px-4 py-2 bg-slate-900 text-white rounded-lg text-sm font-bold disabled:opacity-50">Save</button>
                  </div>
                </div>
              </div>
            )
            }
          </div >
        );

      case 'workflow':
        return (
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
            <div className="p-6 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-slate-800">Workflow</h2>
                <p className="text-sm text-slate-400">Assign tasks to agents per project</p>
              </div>
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2 px-3 py-2 bg-white border border-slate-200 rounded-xl">
                  <Filter size={16} className="text-slate-400" />
                  <select
                    value={workflowProjectId}
                    onChange={(e) => setWorkflowProjectId(e.target.value)}
                    className="text-sm outline-none bg-transparent"
                  >
                    <option value="" disabled={true}>Select project</option>
                    {projects.map(p => (
                      <option key={p.id} value={p.id}>{p.customerName}</option>
                    ))}
                  </select>
                </div>
                <button
                  onClick={() => {
                    const p = projects.find(pr => pr.id === workflowProjectId);
                    if (p) openProjectDetails(p);
                  }}
                  disabled={!workflowProjectId}
                  className="flex items-center gap-2 px-4 py-2 bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-lg text-sm font-bold hover:bg-indigo-100 disabled:opacity-50"
                >
                  <Info size={18} /> View Details
                </button>
                <button
                  onClick={openAssignModal}
                  className="flex items-center gap-2 px-4 py-2 bg-primary text-white rounded-lg text-sm font-bold hover:bg-primary/90"
                >
                  <Users size={18} /> Assign Tasks
                </button>
              </div>
            </div>

            <div className="p-6 space-y-4">
              {(() => {
                const p = projects.find(pr => pr.id === workflowProjectId);
                if (!p) return null;
                const steps = getWorkflowSteps(p.workflowType);
                const total = steps.length;
                const completedCount = steps.filter(s => {
                  const ps = p.steps.find(x => x.stepCode === s.code);
                  return isDoneStatus(ps?.status as any);
                }).length;

                const progressPct = total > 0 ? Math.round((completedCount / total) * 100) : 0;

                const getUiStatus = (stepCode: string) => {
                  const ps = p.steps.find(s => s.stepCode === stepCode);
                  if (ps?.status === StepStatus.ISSUE) return 'ISSUE' as const;
                  if (isDoneStatus(ps?.status as any)) return 'COMPLETED' as const;
                  if (p.currentStepCode === stepCode) return 'ONGOING' as const;
                  return 'PENDING' as const;
                };

                const dotClass = (st: 'COMPLETED' | 'ONGOING' | 'PENDING' | 'ISSUE') => {
                  if (st === 'COMPLETED') return 'bg-emerald-500 ring-emerald-500/25';
                  if (st === 'ONGOING') return 'bg-amber-500 ring-amber-500/25';
                  if (st === 'ISSUE') return 'bg-red-500 ring-red-500/25';
                  return 'bg-slate-300 ring-slate-300/25';
                };

                const labelClass = (st: 'COMPLETED' | 'ONGOING' | 'PENDING' | 'ISSUE') => {
                  if (st === 'COMPLETED') return 'text-emerald-700';
                  if (st === 'ONGOING') return 'text-amber-700';
                  if (st === 'ISSUE') return 'text-red-700';
                  return 'text-slate-500';
                };

                return (
                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5">
                    <div className="flex items-center justify-between gap-4 flex-wrap">
                      <div>
                        <div className="text-sm font-black text-slate-900">Workflow Timeline</div>
                        <div className="text-xs text-slate-500 font-semibold">{p.customerName} • {p.workflowType}</div>
                      </div>
                      <div className="flex items-center gap-4 text-[11px] font-bold">
                        <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Completed</div>
                        <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> In Progress</div>
                        <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-slate-300" /> Pending</div>
                        <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-red-500" /> Issue</div>
                      </div>
                    </div>

                    <div className="mt-4">
                      <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                        <div className="h-full bg-emerald-500" style={{ width: `${progressPct}%` }} />
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[11px] font-bold text-slate-500">
                        <span>{completedCount}/{total} steps completed</span>
                        <span>{progressPct}%</span>
                      </div>
                    </div>

                    <div className="mt-5 overflow-x-auto">
                      <div className="min-w-[900px]">
                        <div className="flex items-center justify-between gap-4">
                          {steps.map((s, idx) => {
                            const st = getUiStatus(s.code);
                            return (
                              <div key={s.code} className="flex-1">
                                <div className="flex items-center">
                                  <div className={`w-9 h-9 rounded-full ring-4 ${dotClass(st)} flex items-center justify-center text-white text-xs font-black`}>{idx + 1}</div>
                                  {idx < steps.length - 1 && (
                                    <div className="flex-1 h-1 mx-3 rounded-full bg-slate-200 overflow-hidden">
                                      <div className={`h-full ${st === 'COMPLETED' ? 'bg-emerald-500' : st === 'ONGOING' ? 'bg-amber-400' : st === 'ISSUE' ? 'bg-red-400' : 'bg-slate-200'}`} style={{ width: st === 'COMPLETED' ? '100%' : st === 'ONGOING' ? '55%' : '0%' }} />
                                    </div>
                                  )}
                                </div>
                                <div className="mt-2">
                                  <div className={`text-xs font-black ${labelClass(st)} truncate`}>{s.name}</div>
                                  <div className="text-[10px] font-bold text-slate-400 truncate">{s.code}</div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-sm text-slate-600">
                Default owners come from the workflow. Admin overrides are stored per project and used to route tasks to agents.
              </div>
              {(() => {
                const p = projects.find(pr => pr.id === workflowProjectId);
                if (!p) return null;

                return getWorkflowSteps(p.workflowType).map((step, idx) => {
                  const projectStep = p.steps.find(s => s.stepCode === step.code);
                  const status = projectStep?.status || 'PENDING';
                  const remarks = projectStep?.remarks;

                  return (
                    <div key={step.code} className="flex items-center gap-6 p-4 border border-slate-100 rounded-xl hover:bg-slate-50 transition-colors">
                      <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs ${status === 'YES' ? 'bg-emerald-100 text-emerald-700' :
                        status === 'ISSUE' ? 'bg-red-100 text-red-700' :
                          status === 'ONGOING' ? 'bg-amber-100 text-amber-700' :
                            'bg-slate-100 text-slate-400'
                        }`}>
                        {status === 'YES' ? <CheckCircle size={16} /> : idx + 1}
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <h4 className="font-bold text-slate-800 text-sm">{step.name}</h4>
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${status === 'YES' ? 'bg-emerald-50 text-emerald-700 border border-emerald-100' :
                            status === 'ISSUE' ? 'bg-red-50 text-red-700 border border-red-100' :
                              'bg-slate-100 text-slate-500 border border-slate-200'
                            }`}>{status}</span>
                        </div>
                        <p className="text-xs text-slate-400 mt-1">Owner: <span className="text-indigo-600 font-bold">{step.responsibleRole}</span></p>
                        {remarks && (
                          <div className="mt-2 text-xs text-slate-600 bg-yellow-50 border border-yellow-100 p-2 rounded-lg italic">
                            "{remarks}"
                          </div>
                        )}
                      </div>
                      <div className="flex gap-4 items-center">
                        <div className="text-right mr-4">
                          {projectStep?.date && (
                            <div className="text-[10px] font-bold text-slate-400">
                              {new Date(projectStep.date).toLocaleDateString()}
                            </div>
                          )}
                        </div>
                        <button
                          onClick={() => openUpdateStep(p, step.code, step.name)}
                          className="p-2 text-slate-400 hover:text-primary hover:bg-primary/5 rounded-lg transition-colors"
                          title="Update Status & Remarks"
                        >
                          <Settings2 size={18} />
                        </button>
                      </div>
                    </div>
                  );
                });
              })()}
            </div>

            {showAssignTasks && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                <div className="absolute inset-0 bg-slate-900/50" onClick={() => setShowAssignTasks(false)} />
                <div className="relative w-full max-w-4xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
                  <div className="p-6 border-b border-slate-100 flex items-center justify-between">
                    <h3 className="font-bold text-slate-800">Assign Tasks to Agents</h3>
                    <button onClick={() => setShowAssignTasks(false)} className="text-slate-400 hover:text-slate-700 font-bold">✕</button>
                  </div>

                  <div className="p-6 space-y-4">
                    {assignSaveError && (
                      <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl text-sm font-bold">
                        {assignSaveError}
                      </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Project</label>
                        <select
                          value={assignProjectId}
                          onChange={(e) => {
                            const pid = e.target.value;
                            setAssignProjectId(pid);
                            const p = projects.find(pr => pr.id === pid);
                            setAssignmentsDraft({ ...(p?.stepAssignments || {}) });
                            setBypassApprovedDraft(Boolean(p?.payments?.bypassApproved));
                          }}
                          className="w-full px-4 py-2 border border-slate-200 rounded-lg"
                        >
                          <option value="" disabled>Select a project</option>
                          {projects.map(p => (
                            <option key={p.id} value={p.id}>{p.customerName}</option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Available Assignees</label>
                        <div className="px-4 py-2 border border-slate-200 rounded-lg bg-slate-50 text-xs text-slate-600">
                          {assigneeOptions.join(' • ')}
                        </div>
                      </div>
                    </div>

                    {(() => {
                      const p = projects.find(pr => pr.id === assignProjectId);
                      if (!p) return null;
                      const steps = getWorkflowSteps(p.workflowType);
                      return (
                        <div className="overflow-x-auto border border-slate-200 rounded-xl">
                          {p.workflowType === 'CASH' && (
                            <div className="p-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-4">
                              <div>
                                <p className="text-xs font-bold text-slate-700">Special Approval (Accounts/Management)</p>
                                <p className="text-[11px] text-slate-400">Allows steps blocked by 80% payment to proceed</p>
                              </div>
                              <label className="flex items-center gap-2 text-sm font-bold text-slate-700">
                                <input
                                  type="checkbox"
                                  checked={bypassApprovedDraft}
                                  onChange={(e) => setBypassApprovedDraft(e.target.checked)}
                                  className="w-4 h-4"
                                />
                                Bypass 80% Gate
                              </label>
                            </div>
                          )}

                          <table className="w-full text-left text-sm">
                            <thead className="bg-slate-50 text-slate-500 font-bold uppercase tracking-widest text-[10px]">
                              <tr>
                                <th className="px-4 py-3">Step</th>
                                <th className="px-4 py-3">Gate</th>
                                <th className="px-4 py-3">Status</th>
                                <th className="px-4 py-3">Default Owner</th>
                                <th className="px-4 py-3">Assigned To</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {steps.map(ws => {
                                const current = assignmentsDraft?.[ws.code] || ws.responsibleRole;
                                const ps = p.steps.find(s => s.stepCode === ws.code);
                                return (
                                  <tr key={ws.code} className="hover:bg-slate-50">
                                    <td className="px-4 py-3">
                                      <div className="font-bold text-slate-800">{ws.name}</div>
                                      <div className="text-[10px] text-slate-400 font-bold">{ws.code}</div>
                                    </td>
                                    <td className="px-4 py-3">
                                      <span className={`px-2 py-1 rounded text-[10px] font-bold ${ws.blockingType === 'RED' ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-700'}`}>
                                        {ws.blockingType}
                                      </span>
                                    </td>
                                    <td className="px-4 py-3">
                                      <span className="px-2 py-1 rounded bg-slate-100 text-slate-700 text-[10px] font-bold uppercase">
                                        {ps?.status || 'PENDING'}
                                      </span>
                                    </td>
                                    <td className="px-4 py-3 text-slate-600 font-bold">{ws.responsibleRole}</td>
                                    <td className="px-4 py-3">
                                      <select
                                        value={current}
                                        onChange={(e) => setAssignmentsDraft(prev => ({ ...(prev || {}), [ws.code]: e.target.value }))}
                                        className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
                                      >
                                        {assigneeOptions.map(o => (
                                          <option key={o} value={o}>{o}</option>
                                        ))}
                                      </select>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      );
                    })()}

                    <div className="flex justify-end gap-3 pt-2">
                      <button onClick={() => setShowAssignTasks(false)} className="px-4 py-2 border border-slate-200 rounded-lg text-sm font-bold">Cancel</button>
                      <button onClick={saveAssignments} disabled={assignSaving} className="px-4 py-2 bg-slate-900 text-white rounded-lg text-sm font-bold disabled:opacity-50">Save</button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        );

      case 'finance':
        return (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-gradient-to-br from-indigo-600 to-indigo-800 p-8 rounded-3xl text-white">
                <p className="text-indigo-200 text-sm font-bold uppercase tracking-wider mb-2">Total Subsidy Disbursed</p>
                <h3 className="text-4xl font-bold mb-6 flex items-center gap-2">
                  <IndianRupee size={32} /> 4,52,000
                </h3>
                <div className="flex justify-between border-t border-indigo-500/50 pt-6">
                  <div>
                    <p className="text-[10px] text-indigo-300 font-bold uppercase">Central Share</p>
                    <p className="text-xl font-bold">₹3,20,000</p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] text-indigo-300 font-bold uppercase">State Share</p>
                    <p className="text-xl font-bold">₹1,32,000</p>
                  </div>
                </div>
              </div>
              <div className="bg-white p-8 rounded-3xl border border-slate-200 shadow-sm flex flex-col justify-between">
                <div>
                  <h4 className="font-bold text-slate-800 mb-1">Financial Controls</h4>
                  <p className="text-xs text-slate-400 mb-6">Master settings for pricing and discounts</p>
                </div>
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-slate-600">Max Sales Discount</span>
                    <span className="px-3 py-1 bg-slate-100 rounded-lg text-sm font-bold">5%</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-slate-600">Manager Override Limit</span>
                    <span className="px-3 py-1 bg-slate-100 rounded-lg text-sm font-bold">10%</span>
                  </div>
                  <button className="w-full py-2 bg-slate-900 text-white rounded-lg text-sm font-bold hover:bg-slate-800">Edit Global Pricing</button>
                </div>
              </div>
            </div>
          </div>
        );

      case 'audit':
        return (
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
            <div className="p-6 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-slate-800">Audit Vault</h2>
                <p className="text-sm text-slate-400">Immutable record of all project modifications</p>
              </div>
              <button onClick={() => handleExport('Audit Logs')} className="flex items-center gap-2 px-4 py-2 border border-slate-200 rounded-lg text-sm font-bold hover:bg-slate-50">
                <Download size={18} /> Export CSV
              </button>
            </div>
            <div className="p-4 bg-slate-50 border-b border-slate-100 flex gap-4">
              <div className="relative flex-1">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input type="text" placeholder="Search by Project ID, Agent or Action..." className="w-full pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-lg text-sm" />
              </div>
              <button className="p-2 border border-slate-200 rounded-lg bg-white"><Filter size={18} /></button>
            </div>
            <div className="max-h-[500px] overflow-y-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-100 sticky top-0 text-slate-500 font-bold uppercase tracking-widest text-[10px]">
                  <tr>
                    <th className="px-6 py-4">Timestamp</th>
                    <th className="px-6 py-4">User</th>
                    <th className="px-6 py-4">Action</th>
                    <th className="px-6 py-4">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {/* Mock logs */}
                  {[...Array(10)].map((_, i) => {
                    const ts = `2024-03-21 14:32:0${i}`;
                    return (
                      <tr key={ts} className="hover:bg-slate-50">
                        <td className="px-6 py-4 text-xs text-slate-400">{ts}</td>
                        <td className="px-6 py-4 font-bold text-slate-700">John Agent</td>
                        <td className="px-6 py-4 text-primary font-bold">Doc Uploaded</td>
                        <td className="px-6 py-4 text-slate-500 italic">Added Registration document for PRJ-001</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );

      case 'reports':
        return (
          <div className="space-y-8">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold text-slate-800">Reports</h2>
                <p className="text-sm text-slate-400">Overall and state-wise project reporting</p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  onClick={exportCsv}
                  className="flex items-center gap-2 px-4 py-2 bg-slate-900 text-white rounded-xl text-sm font-bold hover:bg-slate-800"
                >
                  <Download size={16} /> Export Excel
                </button>
                <button
                  onClick={exportPdf}
                  className="flex items-center gap-2 px-4 py-2 border border-slate-200 bg-white rounded-xl text-sm font-bold text-slate-700 hover:bg-slate-50"
                >
                  <Download size={16} /> Export PDF
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
              <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm">
                <p className="text-sm text-slate-500 font-bold uppercase tracking-wider">Pending</p>
                <p className="text-3xl font-black text-slate-900 mt-2">{reportStats.pending}</p>
                <p className="text-xs text-slate-400 mt-1">No steps completed yet</p>
              </div>
              <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm">
                <p className="text-sm text-slate-500 font-bold uppercase tracking-wider">Ongoing</p>
                <p className="text-3xl font-black text-slate-900 mt-2">{reportStats.ongoing}</p>
                <p className="text-xs text-slate-400 mt-1">In progress</p>
              </div>
              <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm">
                <p className="text-sm text-slate-500 font-bold uppercase tracking-wider">Total</p>
                <p className="text-3xl font-black text-slate-900 mt-2">{reportStats.total}</p>
                <p className="text-xs text-slate-400 mt-1">Projects in current report filter</p>
              </div>
              <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm">
                <p className="text-sm text-slate-500 font-bold uppercase tracking-wider">Completed</p>
                <p className="text-3xl font-black text-slate-900 mt-2">{reportStats.completed}</p>
                <p className="text-xs text-slate-400 mt-1">All workflow steps complete</p>
              </div>
            </div>

            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
              {renderReportFilters()}

              <div className="overflow-auto custom-scrollbar max-h-[70vh]" style={{ scrollbarGutter: 'stable', scrollbarWidth: 'thin', scrollbarColor: 'rgba(148,163,184,0.60) transparent' }}>
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="px-6 py-4 whitespace-nowrap">Project</th>
                      <th className="px-6 py-4 whitespace-nowrap">State</th>
                      <th className="px-6 py-4 whitespace-nowrap">City</th>
                      <th className="px-6 py-4 whitespace-nowrap">Team</th>
                      <th className="px-6 py-4 whitespace-nowrap">Salesperson</th>
                      <th className="px-6 py-4 whitespace-nowrap">Workflow</th>
                      <th className="px-6 py-4 whitespace-nowrap">Advance Payment 10%</th>
                      <th className="px-6 py-4 whitespace-nowrap">Capacity</th>
                      <th className="px-6 py-4 whitespace-nowrap">Site Survey Status</th>
                      <th className="px-6 py-4 whitespace-nowrap">Current Status</th>
                      <th className="px-6 py-4 whitespace-nowrap">Status</th>
                      <th className="px-6 py-4 whitespace-nowrap">Start Date</th>
                      <th className="px-6 py-4 whitespace-nowrap">End Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredReportRows.map(r => (
                      <tr key={r.id} className="hover:bg-slate-50/50 transition-colors">
                        <td className="px-6 py-4">
                          <div className="font-bold text-slate-900">{r.customerName}</div>
                          <div className="text-sm text-slate-400">#{r.id}</div>
                        </td>
                        <td className="px-6 py-4 text-slate-600 font-medium">{r.state}</td>
                        <td className="px-6 py-4 text-slate-600 font-medium">{r.city || '—'}</td>
                        <td className="px-6 py-4 text-slate-600 font-medium">{(r as any).teamName || '—'}</td>
                        <td className="px-6 py-4 text-slate-600 font-medium">{(r as any).salesPersonName || '—'}</td>
                        <td className="px-6 py-4">
                          <span className="text-xs bg-slate-100 text-slate-700 px-2 py-1 rounded font-bold">{r.workflowType}</span>
                        </td>
                        <td className="px-6 py-4 text-slate-600 font-medium">{r.paymentType}</td>
                        <td className="px-6 py-4 text-slate-600 font-bold">{r.capacityKW}</td>
                        <td className="px-6 py-4 text-slate-600 font-bold">{(r as any).siteSurveyStatus || 'PENDING'}</td>
                        <td className="px-6 py-4">
                          <span className="text-xs bg-indigo-50 text-indigo-700 px-2 py-1 rounded font-bold">{r.currentStepCode}</span>
                        </td>
                        <td className="px-6 py-4">
                          <span className={`px-2 py-1 rounded-full text-[10px] font-bold ${r.status === 'COMPLETED' ? 'bg-emerald-100 text-emerald-700' :
                            r.status === 'ONGOING' ? 'bg-amber-100 text-amber-700' :
                              'bg-slate-100 text-slate-600'
                            }`}>{r.status}</span>
                        </td>
                        <td className="px-6 py-4 text-xs text-slate-500">{r.startDate.toLocaleDateString()}</td>
                        <td className="px-6 py-4 text-xs text-slate-500">{r.endDate ? r.endDate.toLocaleDateString() : '—'}</td>
                      </tr>
                    ))}
                    {filteredReportRows.length === 0 && (
                      <tr>
                        <td colSpan={13} className="px-6 py-16 text-center text-slate-400">
                          No projects match the selected filters.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );

      default:
        return <div>Module Under Development</div>;
    }
  };

  return (
    <div className="animate-in fade-in duration-500">
      {renderContent()}

      {showEditStreetLight && streetLightEditRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm" onClick={() => { setShowEditStreetLight(false); setStreetLightEditRow(null); }} />
          <div className="relative w-full max-w-2xl bg-white/95 backdrop-blur-2xl rounded-2xl shadow-2xl border border-slate-200/80 overflow-hidden">
            <div className="p-6 border-b border-slate-200/70 bg-gradient-to-r from-indigo-50/80 to-white/70 flex items-center justify-between">
              <div>
                <div className="text-sm font-black text-slate-900">Edit Street Light</div>
                <div className="text-xs text-slate-500 font-semibold">ID: {String((streetLightEditRow as any)?.id ?? '—')}</div>
              </div>
              <button onClick={() => { setShowEditStreetLight(false); setStreetLightEditRow(null); }} className="text-slate-500 hover:text-slate-800 font-black transition-colors">✕</button>
            </div>

            <div className="p-6 space-y-4">
              {streetLightError && (
                <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl text-sm font-bold">
                  {streetLightError}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {streetLightsColumns.map(col => (
                  <div key={col}>
                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">{String(col).replaceAll('_', ' ').replaceAll('-', ' ')}</label>
                    <input
                      value={streetLightDraft?.[col] ?? ''}
                      onChange={(e) => setStreetLightDraft(prev => ({ ...(prev || {}), [col]: e.target.value }))}
                      className="w-full px-4 py-2 border border-slate-200/80 rounded-xl bg-white/70 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="p-6 pt-0 flex justify-end gap-3">
              <button
                onClick={() => { setShowEditStreetLight(false); setStreetLightEditRow(null); }}
                className="px-4 py-2 border border-slate-200/80 rounded-xl text-sm font-black text-slate-700 hover:bg-white transition-colors"
                disabled={streetLightLoading}
              >
                Cancel
              </button>
              <button
                onClick={saveStreetLightRow}
                disabled={streetLightLoading}
                className="px-4 py-2 bg-gradient-to-r from-indigo-600 to-indigo-700 text-white rounded-xl text-sm font-black shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all disabled:opacity-50"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {showAddMiscCharge && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm" onClick={() => setShowAddMiscCharge(false)} />
          <div className="relative w-full max-w-2xl max-h-[90vh] bg-white/95 backdrop-blur-2xl rounded-2xl shadow-2xl border border-slate-200/80 overflow-hidden flex flex-col">
            <div className="p-6 border-b border-slate-200/70 bg-gradient-to-r from-indigo-50/80 to-white/70 flex items-center justify-between">
              <div>
                <div className="text-sm font-black text-slate-900">Add Miscellaneous Charge</div>
                <div className="text-xs text-slate-500 font-semibold">Create a new kW range rule</div>
              </div>
              <button onClick={() => setShowAddMiscCharge(false)} className="text-slate-500 hover:text-slate-800 font-black transition-colors">✕</button>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto flex-1 min-h-0">
              {miscChargesError && (
                <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl text-sm font-bold">
                  {miscChargesError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Min kW</label>
                  <input
                    type="number"
                    value={miscChargeMinKwDraft}
                    onChange={(e) => setMiscChargeMinKwDraft(e.target.value === '' ? '' : Number(e.target.value))}
                    className="w-full px-4 py-2 border border-slate-200/80 rounded-xl bg-white/70 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    placeholder="Enter min kW"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Max kW</label>
                  <input
                    type="number"
                    value={miscChargeMaxKwDraft}
                    onChange={(e) => setMiscChargeMaxKwDraft(e.target.value === '' ? '' : Number(e.target.value))}
                    className="w-full px-4 py-2 border border-slate-200/80 rounded-xl bg-white/70 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    placeholder="Enter max kW"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">System Type</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(['ON_GRID', 'OFF_GRID', 'HYBRID', 'ATTA_CHAKKI'] as const).map(t => (
                    <label key={t} className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200/80 bg-white/60 text-sm font-bold text-slate-700">
                      <input
                        type="checkbox"
                        checked={miscChargeSystemTypesDraft.includes(t)}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setMiscChargeSystemTypesDraft(prev => {
                            const curr = Array.isArray(prev) ? prev : [];
                            if (checked) return curr.includes(t) ? curr : [...curr, t];
                            return curr.filter(x => x !== t);
                          });
                        }}
                      />
                      <span>{t}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Price</label>
                <input
                  type="number"
                  value={miscChargePriceDraft}
                  onChange={(e) => setMiscChargePriceDraft(e.target.value === '' ? '' : Number(e.target.value))}
                  className="w-full px-4 py-2 border border-slate-200/80 rounded-xl bg-white/70 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            <div className="p-6 pt-0 flex justify-end gap-3 shrink-0">
              <button
                onClick={() => setShowAddMiscCharge(false)}
                className="px-4 py-2 border border-slate-200/80 rounded-xl text-sm font-black text-slate-700 hover:bg-white transition-colors"
                disabled={miscChargesLoading}
              >
                Cancel
              </button>
              <button
                onClick={createMiscCharge}
                disabled={miscChargesLoading}
                className="px-4 py-2 bg-gradient-to-r from-indigo-600 to-indigo-700 text-white rounded-xl text-sm font-black shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all disabled:opacity-50"
              >
                Create
              </button>
            </div>
          </div>
        </div>
      )}

      {showEditStructurePrice && (structureEditRow || selectedStructureRow) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm" onClick={() => { setShowEditStructurePrice(false); setStructureEditRow(null); }} />
          <div className="relative w-full max-w-lg bg-white/95 backdrop-blur-2xl rounded-2xl shadow-2xl border border-slate-200/80 overflow-hidden">
            <div className="p-6 border-b border-slate-200/70 bg-gradient-to-r from-indigo-50/80 to-white/70 flex items-center justify-between">
              <div>
                <div className="text-sm font-black text-slate-900">Edit Structure Price</div>
                <div className="text-xs text-slate-500 font-semibold">{structureLabel(structureEditRow || selectedStructureRow)}</div>
              </div>
              <button onClick={() => { setShowEditStructurePrice(false); setStructureEditRow(null); }} className="text-slate-500 hover:text-slate-800 font-black transition-colors">✕</button>
            </div>

            <div className="p-6 space-y-4">
              {structuresError && (
                <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl text-sm font-bold">
                  {structuresError}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">System Type</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(['ON_GRID', 'OFF_GRID', 'HYBRID', 'ATTA_CHAKKI'] as const).map(t => (
                    <label key={t} className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200/80 bg-white/60 text-sm font-bold text-slate-700">
                      <input
                        type="checkbox"
                        checked={structureSystemTypesDraft.includes(t)}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setStructureSystemTypesDraft(prev => {
                            const curr = Array.isArray(prev) ? prev : [];
                            if (checked) return curr.includes(t) ? curr : [...curr, t];
                            return curr.filter(x => x !== t);
                          });
                        }}
                      />
                      <span>{t}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Price (₹)</label>
                <input
                  type="number"
                  value={structurePriceDraft}
                  onChange={(e) => setStructurePriceDraft(e.target.value === '' ? '' : Number(e.target.value))}
                  className="w-full px-4 py-2 border border-slate-200/80 rounded-xl bg-white/70 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="Enter price"
                />
              </div>
            </div>

            <div className="p-6 pt-0 flex justify-end gap-3">
              <button
                onClick={() => { setShowEditStructurePrice(false); setStructureEditRow(null); }}
                className="px-4 py-2 border border-slate-200/80 rounded-xl text-sm font-black text-slate-700 hover:bg-white transition-colors"
                disabled={structuresLoading}
              >
                Cancel
              </button>
              <button
                onClick={saveStructurePrice}
                disabled={structuresLoading}
                className="px-4 py-2 bg-gradient-to-r from-indigo-600 to-indigo-700 text-white rounded-xl text-sm font-black shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all disabled:opacity-50"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {showEditMiscCharge && miscChargeEditRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm" onClick={() => { setShowEditMiscCharge(false); setMiscChargeEditRow(null); }} />
          <div className="relative w-full max-w-2xl max-h-[90vh] bg-white/95 backdrop-blur-2xl rounded-2xl shadow-2xl border border-slate-200/80 overflow-hidden flex flex-col">
            <div className="p-6 border-b border-slate-200/70 bg-gradient-to-r from-indigo-50/80 to-white/70 flex items-center justify-between">
              <div>
                <div className="text-sm font-black text-slate-900">Edit Miscellaneous Charge</div>
                <div className="text-xs text-slate-500 font-semibold">KW: {String((miscChargeEditRow as any)?.min_kw ?? '')} - {String((miscChargeEditRow as any)?.max_kw ?? '')}</div>
              </div>
              <button onClick={() => { setShowEditMiscCharge(false); setMiscChargeEditRow(null); }} className="text-slate-500 hover:text-slate-800 font-black transition-colors">✕</button>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto flex-1 min-h-0">
              {miscChargesError && (
                <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl text-sm font-bold">
                  {miscChargesError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Min kW</label>
                  <input
                    type="number"
                    value={miscChargeMinKwDraft}
                    onChange={(e) => setMiscChargeMinKwDraft(e.target.value === '' ? '' : Number(e.target.value))}
                    className="w-full px-4 py-2 border border-slate-200/80 rounded-xl bg-white/70 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    placeholder="Enter min kW"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Max kW</label>
                  <input
                    type="number"
                    value={miscChargeMaxKwDraft}
                    onChange={(e) => setMiscChargeMaxKwDraft(e.target.value === '' ? '' : Number(e.target.value))}
                    className="w-full px-4 py-2 border border-slate-200/80 rounded-xl bg-white/70 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    placeholder="Enter max kW"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">System Type</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(['ON_GRID', 'OFF_GRID', 'HYBRID', 'ATTA_CHAKKI'] as const).map(t => (
                    <label key={t} className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200/80 bg-white/60 text-sm font-bold text-slate-700">
                      <input
                        type="checkbox"
                        checked={miscChargeSystemTypesDraft.includes(t)}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setMiscChargeSystemTypesDraft(prev => {
                            const curr = Array.isArray(prev) ? prev : [];
                            if (checked) return curr.includes(t) ? curr : [...curr, t];
                            return curr.filter(x => x !== t);
                          });
                        }}
                      />
                      <span>{t}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Price</label>
                <input
                  type="number"
                  value={miscChargePriceDraft}
                  onChange={(e) => setMiscChargePriceDraft(e.target.value === '' ? '' : Number(e.target.value))}
                  className="w-full px-4 py-2 border border-slate-200/80 rounded-xl bg-white/70 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            <div className="p-6 pt-0 flex justify-end gap-3 shrink-0">
              <button
                onClick={() => { setShowEditMiscCharge(false); setMiscChargeEditRow(null); }}
                className="px-4 py-2 border border-slate-200/80 rounded-xl text-sm font-black text-slate-700 hover:bg-white transition-colors"
                disabled={miscChargesLoading}
              >
                Cancel
              </button>
              <button
                onClick={saveMiscCharge}
                disabled={miscChargesLoading}
                className="px-4 py-2 bg-gradient-to-r from-indigo-600 to-indigo-700 text-white rounded-xl text-sm font-black shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all disabled:opacity-50"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {showEditWaterHeater && waterHeaterEditRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm" onClick={() => { setShowEditWaterHeater(false); setWaterHeaterEditRow(null); }} />
          <div className="relative w-full max-w-2xl bg-white/95 backdrop-blur-2xl rounded-2xl shadow-2xl border border-slate-200/80 overflow-hidden">
            <div className="p-6 border-b border-slate-200/70 bg-gradient-to-r from-indigo-50/80 to-white/70 flex items-center justify-between">
              <div>
                <div className="text-sm font-black text-slate-900">Edit Water Heater</div>
                <div className="text-xs text-slate-500 font-semibold">ID: {String((waterHeaterEditRow as any)?.id ?? '—')}</div>
              </div>
              <button onClick={() => { setShowEditWaterHeater(false); setWaterHeaterEditRow(null); }} className="text-slate-500 hover:text-slate-800 font-black transition-colors">✕</button>
            </div>

            <div className="p-6 space-y-4 max-h-[72vh] overflow-auto">
              {waterHeaterError && (
                <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl text-sm font-bold">
                  {waterHeaterError}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {waterHeatersColumns.map((col) => (
                  <div key={col}>
                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                      {String(col).replaceAll('_', ' ').replaceAll('-', ' ')}
                    </label>
                    {(() => {
                      const c = String(col).toLowerCase().trim();
                      const isActiveCol = c === 'active' || c === 'is_active' || c === 'isactive';
                      if (isActiveCol) {
                        const vRaw = String(waterHeaterDraft?.[col] ?? '').trim();
                        const v = vRaw === '1' || vRaw.toLowerCase() === 'active' ? '1' : '0';
                        return (
                          <select
                            value={v}
                            onChange={(e) => setWaterHeaterDraft(prev => ({ ...(prev || {}), [col]: e.target.value }))}
                            className="w-full px-4 py-2 border border-slate-200/80 rounded-xl bg-white/70 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          >
                            <option value="1">Active</option>
                            <option value="0">Inactive</option>
                          </select>
                        );
                      }
                      return (
                        <input
                          value={waterHeaterDraft?.[col] ?? ''}
                          onChange={(e) => setWaterHeaterDraft(prev => ({ ...(prev || {}), [col]: e.target.value }))}
                          className="w-full px-4 py-2 border border-slate-200/80 rounded-xl bg-white/70 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      );
                    })()}
                  </div>
                ))}
              </div>
            </div>

            <div className="p-6 pt-0 flex justify-end gap-3">
              <button
                onClick={() => { setShowEditWaterHeater(false); setWaterHeaterEditRow(null); }}
                className="px-4 py-2 border border-slate-200/80 rounded-xl text-sm font-black text-slate-700 hover:bg-white transition-colors"
                disabled={waterHeaterLoading}
              >
                Cancel
              </button>
              <button
                onClick={saveWaterHeaterRow}
                disabled={waterHeaterLoading}
                className="px-4 py-2 bg-gradient-to-r from-indigo-600 to-indigo-700 text-white rounded-xl text-sm font-black shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all disabled:opacity-50"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}
      {showUpdateStep && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm" onClick={() => setShowUpdateStep(false)} />
          <div className="relative w-full max-w-md bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <h3 className="font-bold text-slate-800">Update Step</h3>
              <button onClick={() => setShowUpdateStep(false)} className="text-slate-400 hover:text-slate-700">✕</button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Step</label>
                <div className="font-bold text-slate-800">{stepUpdateData.stepName}</div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Status</label>
                <select
                  value={stepUpdateData.currentStatus}
                  onChange={(e) => setStepUpdateData(prev => ({ ...prev, currentStatus: e.target.value }))}
                  className="w-full px-4 py-2 border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-primary/50"
                >
                  <option value="PENDING">PENDING</option>
                  <option value="ONGOING">ONGOING</option>
                  <option value="YES">COMPLETED</option>
                  <option value="ISSUE">ISSUE</option>
                  <option value="LATER">LATER</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Remarks</label>
                <textarea
                  value={stepUpdateData.remarks}
                  onChange={(e) => setStepUpdateData(prev => ({ ...prev, remarks: e.target.value }))}
                  rows={3}
                  className="w-full px-4 py-2 border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-primary/50"
                  placeholder="Enter remarks here..."
                />
              </div>
            </div>
            <div className="p-6 pt-0 flex justify-end gap-3">
              <button onClick={() => setShowUpdateStep(false)} className="px-4 py-2 border border-slate-200 rounded-xl text-sm font-bold text-slate-700">Cancel</button>
              <button onClick={saveStepUpdate} disabled={stepUpdateLoading} className="px-4 py-2 bg-primary text-white rounded-xl text-sm font-bold">Save</button>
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
                <h3 className="font-black text-slate-900 text-xl">Project Details</h3>
                <div className="text-sm text-slate-600 font-bold">{projectDetailsData.customerName} • {projectDetailsData.code}</div>
              </div>
              <button onClick={() => setShowProjectDetails(false)} className="text-slate-500 hover:text-slate-900 font-black">Close</button>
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
                    const technicianName = step.code === 'plant_install' ? String((ps as any)?.technicianName || (ps as any)?.technician_name || '').trim() : '';

                    return (
                      <tr key={step.code} className="hover:bg-slate-50/50">
                        <td className="px-6 py-4">
                          <div className="flex items-center justify-between gap-3">
                            <div className="font-black text-slate-900">{step.name}</div>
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
                          <div className="text-xs text-slate-500 font-bold uppercase tracking-wider">{step.code}</div>
                        </td>
                        <td className="px-6 py-4">
                          <span className={`px-2.5 py-1 rounded text-xs font-black uppercase tracking-wider ${status === 'YES' ? 'bg-emerald-100 text-emerald-800' :
                            status === 'ISSUE' ? 'bg-red-100 text-red-700' :
                              status === 'ONGOING' ? 'bg-amber-100 text-amber-700' :
                                'bg-slate-100 text-slate-500'
                            }`}>{status}</span>
                        </td>
                        <td className="px-6 py-4 text-slate-700">
                          {ps?.startDate ? new Date(ps.startDate as any).toLocaleDateString() : '—'}
                        </td>
                        <td className="px-6 py-4 text-slate-700">
                          {ps?.endDate ? new Date(ps.endDate as any).toLocaleDateString() : '—'}
                        </td>
                        <td className="px-6 py-4">
                          {(ps?.remarks || technicianName) ? (
                            <div className="text-sm text-slate-800 bg-yellow-50 px-3 py-2 rounded-lg border border-yellow-200 inline-block max-w-xs">
                              {ps?.remarks ? <div>{ps.remarks}</div> : null}
                              {technicianName ? <div className="mt-1 font-black text-slate-900">Technician: {technicianName}</div> : null}
                            </div>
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
                <h3 className="font-black text-slate-900 text-xl">Site Survey Details</h3>
                <div className="text-sm text-slate-600 font-bold">{projectDetailsData.customerName} • {projectDetailsData.code}</div>
              </div>
              <button onClick={() => setShowSurveyDetails(false)} className="text-slate-500 hover:text-slate-900 font-black">Close</button>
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

export default AdminDashboard;
