
import React, { useEffect, useMemo, useState } from 'react';
import { Project, QuotationLineItem } from '../../types';
import { MASTER_MATERIALS, MASTER_MATERIAL_OPTIONS, STRUCTURE_ADJUSTMENTS, SUBSIDY_DATA } from '../../constants';
import { calculateLineTotal, calculateQuotationTotals, getActiveQuotationLineItems } from '../../services/quotationCalc';
import { Plus, Trash2, Lock, Unlock, Download } from 'lucide-react';
import { apiFetch } from '../../services/apiClient';

let cachedQuotationValidDays: number | null = null;
async function getQuotationValidDays(token: string) {
  if (cachedQuotationValidDays != null) return cachedQuotationValidDays;
  const fallback = Number((import.meta as any).env?.VITE_QUOTATION_VALID_DAYS || 15);
  if (!token) {
    cachedQuotationValidDays = Number.isFinite(fallback) && fallback > 0 ? fallback : 15;
    return cachedQuotationValidDays;
  }
  try {
    const res = await apiFetch('/api/settings/quotation-validity', {
      cache: 'no-store',
      headers: { Authorization: `Bearer ${token}` }
    });
    const data = await res.json().catch(() => ({}));
    const n = Number((data as any)?.validDays);
    cachedQuotationValidDays = (res.ok && Number.isFinite(n) && n > 0) ? n : (Number.isFinite(fallback) && fallback > 0 ? fallback : 15);
    return cachedQuotationValidDays;
  } catch {
    cachedQuotationValidDays = Number.isFinite(fallback) && fallback > 0 ? fallback : 15;
    return cachedQuotationValidDays;
  }
}

interface QuotationModuleProps {
  project: Project;
  onUpdate: (updated: Project['quotation']) => void;
  isLocked: boolean;
  canEdit: boolean;
  canEditGst?: boolean;
  canUnlock: boolean;
  canApprove: boolean;
  generatedByName?: string;
  materials?: { id: string; name: string; category: string; price: number; gstPercent: number }[];
  options?: { id: string; materialId: string; name: string; price?: number | null; ratePerWatt?: number | null }[];
}

export const QuotationModule: React.FC<QuotationModuleProps> = ({ project, onUpdate, isLocked, canEdit, canEditGst = false, canUnlock, canApprove, generatedByName, materials, options }) => {
  const { structureCharge, lumpSumCharge, discountPercent } = project.quotation;

  const activeSystemType = String(project.quotation.systemType || 'ON_GRID')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '_');
  const activeLineItems = getActiveQuotationLineItems(project);

  const token = (typeof window !== 'undefined') ? (localStorage.getItem('auth_token') || '') : '';

  const ALL_MATERIALS = (materials && materials.length > 0) ? materials : MASTER_MATERIALS;
  const ALL_OPTIONS = useMemo(() => {
    const base = (options && options.length > 0) ? options : MASTER_MATERIAL_OPTIONS;
    return (Array.isArray(base) ? base : []).map((o: any) => {
      const nameRaw = String(o?.name ?? '').trim();
      return {
        ...o,
        name: nameRaw ? nameRaw : 'Standard'
      };
    });
  }, [options]);

  const canonicalizeMaterialLabel = (label: any) => {
    const n = String(label || '')
      .toUpperCase()
      .replace(/&/g, 'AND')
      .replace(/\s+/g, ' ')
      .trim();
    if (!n) return '';
    if (n.includes('INVERTER')) return 'INVERTERS';
    if (n.includes('CONVERTER')) return 'CONVERTER';
    return n;
  };

  const normalizeCategory = (cat: any) => String(cat || '').trim().toUpperCase().replace(/[\s\-_]/g, '');

  const MATERIALS = useMemo(() => {
    const st = String(activeSystemType || '').toUpperCase();
    if (st === 'OFF_GRID') {
      return ALL_MATERIALS.filter((m: any) => {
        const cRaw = String(m.category || '');
        const cNorm = normalizeCategory(cRaw);
        return cRaw.startsWith('OffGrid-') || cRaw.startsWith('Off-Grid') || cNorm.startsWith('OFFGRID');
      });
    }
    if (st === 'HYBRID') {
      return ALL_MATERIALS.filter((m: any) => {
        const cRaw = String(m.category || '');
        const cNorm = normalizeCategory(cRaw);
        return cRaw.startsWith('Hybrid-') || cNorm.startsWith('HYBRID');
      });
    }
    if (st === 'ATTA_CHAKKI' || st === 'ATA_CHAKKI') {
      const atta = ALL_MATERIALS.filter((m: any) => {
        const cRaw = String(m.category || '');
        const cNorm = cRaw.trim().toUpperCase().replace(/[\s\-_]/g, '');
        return (
          cRaw.startsWith('Atta') ||
          cRaw.startsWith('Aata') ||
          cRaw.startsWith('Ata') ||
          cNorm.startsWith('ATTACHAKKI') ||
          cNorm.startsWith('AATACHAKKI') ||
          cNorm.startsWith('ATACHAKKI')
        );
      });
      if (atta.length > 0) {
        const hasConverter = atta.some((m: any) => canonicalizeMaterialLabel(m?.name) === 'CONVERTER');
        return hasConverter ? atta.filter((m: any) => canonicalizeMaterialLabel(m?.name) !== 'INVERTERS') : atta;
      }
      return ALL_MATERIALS.filter((m: any) => {
        const c = String(m.category || '');
        return !c.startsWith('Hybrid-') && !c.startsWith('OffGrid-');
      });
    }
    if (st === 'ON_GRID') {
      return ALL_MATERIALS.filter((m: any) => {
        const c = String(m.category || '');
        return !c.startsWith('Hybrid-') && !c.startsWith('OffGrid-');
      });
    }
    return ALL_MATERIALS;
  }, [ALL_MATERIALS, activeSystemType]);

  const OPTIONS = useMemo(() => {
    const allowedMaterialIds = new Set((MATERIALS || []).map((m: any) => String(m.id)));
    return (ALL_OPTIONS || []).filter((o: any) => allowedMaterialIds.has(String(o.materialId)));
  }, [ALL_OPTIONS, MATERIALS]);

  const materialById = useMemo(() => {
    const m = new Map<string, any>();
    for (const it of MATERIALS) m.set(it.id, it);
    return m;
  }, [MATERIALS]);

  const optionById = useMemo(() => {
    const m = new Map<string, any>();
    for (const it of OPTIONS) m.set(it.id, it);
    return m;
  }, [OPTIONS]);

  const resolveLinePrice = useMemo(() => {
    return (li: QuotationLineItem): number => {
      const opt = li.optionId ? optionById.get(String(li.optionId)) : null;
      if (opt && opt.price != null) return Number(opt.price);
      if (li.price != null && !Number.isNaN(Number(li.price))) return Number(li.price);
      const material = materialById.get(String(li.materialId));
      return Number(material?.price || 0);
    };
  }, [materialById, optionById]);

  const readOnly = isLocked || !canEdit;
  const gstReadOnly = isLocked || !canEditGst;

  const [plantTypes, setPlantTypes] = useState<{ code: string; name: string }[]>([]);

  useEffect(() => {
    if (!token) return;
    (async () => {
      try {
        const res = await apiFetch('/api/plant-types', {
          cache: 'no-store',
          headers: { Authorization: `Bearer ${token}` }
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) return;
        const pts = Array.isArray(data.plantTypes) ? data.plantTypes : [];
        setPlantTypes(
          pts
            .filter((p: any) => Boolean(p?.isActive))
            .map((p: any) => ({ code: String(p.code || ''), name: String(p.name || p.code || '') }))
            .filter((p: any) => Boolean(p.code))
        );
      } catch {
        return;
      }
    })();
  }, [token]);

  const [confirmState, setConfirmState] = useState<null | {
    title: string;
    message: string;
    confirmLabel: string;
    destructive?: boolean;
    onConfirm: () => void | Promise<void>;
  }>(null);

  const closeConfirm = () => setConfirmState(null);

  const normalizeItems = (items: QuotationLineItem[]): QuotationLineItem[] => {
    return (items || []).map((li) => {
      const materialId = String(li.materialId);
      const opts = OPTIONS.filter(o => o.materialId === materialId);
      if (li.optionId) return li;
      if (opts.length !== 1) return li;
      const only = opts[0];
      const next: QuotationLineItem = { ...li, optionId: only.id };
      if ((only as any).price != null) {
        next.price = Number((only as any).price);
      }
      next.total = calculateLineTotal({ price: next.price, quantity: next.quantity, gstPercent: next.gstPercent });
      return next;
    });
  };

  useEffect(() => {
    if (readOnly) return;
    if (!activeLineItems || activeLineItems.length === 0) return;

    // Keep existing quotation rows in sync with DB option pricing (common case: old rows saved with price = 0)
    const next = activeLineItems.map((li) => {
      const material = materialById.get(String(li.materialId));
      const gstPercent = material ? Number(material.gstPercent || 0) : Number(li.gstPercent || 0);

      const opt = li.optionId ? optionById.get(String(li.optionId)) : null;
      const optPrice = opt && opt.price != null ? Number(opt.price) : null;

      const shouldAdoptOptPrice = optPrice != null && optPrice > 0 && (Number(li.price || 0) <= 0);

      const price = shouldAdoptOptPrice ? optPrice : Number(li.price || 0);
      const total = calculateLineTotal({ price, quantity: Number(li.quantity || 0), gstPercent });

      return {
        ...li,
        gstPercent,
        price,
        total
      };
    });

    const changed = next.some((n, i) =>
      Number(n.price || 0) !== Number(activeLineItems[i]?.price || 0) ||
      Number(n.total || 0) !== Number(activeLineItems[i]?.total || 0) ||
      Number(n.gstPercent || 0) !== Number(activeLineItems[i]?.gstPercent || 0)
    );

    if (!changed) return;
    const by = { ...(project.quotation.lineItemsBySystem || {}) };
    by[activeSystemType] = next;
    onUpdate({
      ...project.quotation,
      systemType: activeSystemType,
      lineItemsBySystem: by,
      lineItems: next
    });
  }, [readOnly, activeLineItems, materialById, optionById, project.quotation, activeSystemType, onUpdate]);

  const generateFromTemplate = async () => {
    if (readOnly) return;
    if (!token) return;

    setConfirmState({
      title: 'Generate quotation',
      message: `Generate quotation for ${activeSystemType.replace('_', ' ')}? This will overwrite current items for this system type.`,
      confirmLabel: 'Generate',
      destructive: true,
      onConfirm: async () => {
        closeConfirm();
        try {
          const res = await apiFetch(`/api/quotation-templates/${activeSystemType}`, {
            cache: 'no-store',
            headers: { Authorization: `Bearer ${token}` }
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) return;
          const items = Array.isArray(data.items) ? data.items : [];
          const newItems: QuotationLineItem[] = items.map((r: any) => {
            const materialId = String(r.materialId);
            const optionIdFromTemplate = r.optionId ? String(r.optionId) : undefined;
            const fallbackOpt = OPTIONS.find(o => o.materialId === materialId);
            const optionId = optionIdFromTemplate || fallbackOpt?.id;
            const material = materialById.get(materialId);
            const gstPercent = material ? Number(material.gstPercent || 0) : Number(r.gstPercent || 0);
            const opt = optionId ? optionById.get(optionId) : null;
            const price = opt && opt.price != null ? Number(opt.price) : Number(r.rate || 0);
            const quantity = Number(r.quantity || 1);
            return {
              id: Math.random().toString(36).substr(2, 9),
              materialId,
              optionId,
              quantity,
              price,
              gstPercent,
              total: calculateLineTotal({ price, quantity, gstPercent })
            };
          });

          const normalizedItems = normalizeItems(newItems);

          const nextBy = { ...(project.quotation.lineItemsBySystem || {}) };
          nextBy[activeSystemType] = normalizedItems;
          onUpdate({
            ...project.quotation,
            systemType: activeSystemType,
            lineItemsBySystem: nextBy,
            lineItems: normalizedItems
          });
        } catch {
          return;
        }
      }
    });
    return;

  };

  const saveDefaultOptionsToTemplate = async () => {
    if (readOnly) return;
    if (!token) return;
    if (!canApprove) return;

    setConfirmState({
      title: 'Make default',
      message: `Save selected options as default for ${activeSystemType.replace('_', ' ')} template?`,
      confirmLabel: 'Save Default',
      onConfirm: async () => {
        closeConfirm();
        try {
          await apiFetch(`/api/quotation-templates/${activeSystemType}/set-default-options`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`
            },
            body: JSON.stringify({
              items: (activeLineItems || []).map(li => ({
                materialId: li.materialId,
                optionId: li.optionId || null
              }))
            })
          });
        } catch {
          return;
        }
      }
    });
  };

  // Auto-load template rows once, when system type selected and there are no saved items
  useEffect(() => {
    if (!token) return;
    if (readOnly) return;
    const by = project.quotation.lineItemsBySystem || {};
    const existing = Array.isArray((by as any)[activeSystemType]) ? ((by as any)[activeSystemType] as QuotationLineItem[]) : null;
    if (existing && existing.length > 0) return;
    if (activeLineItems && activeLineItems.length > 0) return;

    (async () => {
      try {
        const res = await apiFetch(`/api/quotation-templates/${activeSystemType}`, {
          cache: 'no-store',
          headers: { Authorization: `Bearer ${token}` }
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) return;
        const items = Array.isArray(data.items) ? data.items : [];
        const newItems: QuotationLineItem[] = items.map((r: any) => {
          const materialId = String(r.materialId);
          const optionIdFromTemplate = r.optionId ? String(r.optionId) : undefined;
          const fallbackOpt = OPTIONS.find(o => o.materialId === materialId);
          const optionId = optionIdFromTemplate || fallbackOpt?.id;
          const material = materialById.get(materialId);
          const gstPercent = material ? Number(material.gstPercent || 0) : Number(r.gstPercent || 0);
          const opt = optionId ? optionById.get(optionId) : null;
          const price = opt && opt.price != null ? Number(opt.price) : Number(r.rate || 0);
          const quantity = Number(r.quantity || 1);
          return {
            id: Math.random().toString(36).substr(2, 9),
            materialId,
            optionId,
            quantity,
            price,
            gstPercent,
            total: calculateLineTotal({ price, quantity, gstPercent })
          };
        });

        const normalizedItems = normalizeItems(newItems);

        const nextBy = { ...(project.quotation.lineItemsBySystem || {}) };
        nextBy[activeSystemType] = normalizedItems;
        onUpdate({
          ...project.quotation,
          systemType: activeSystemType,
          lineItemsBySystem: nextBy,
          lineItems: normalizedItems
        });
      } catch {
        return;
      }
    })();
  }, [activeSystemType, token, readOnly, project.quotation, activeLineItems, materialById, optionById, onUpdate]);

  useEffect(() => {
    if (readOnly) return;
    if (!activeLineItems || activeLineItems.length === 0) return;
    const normalized = normalizeItems(activeLineItems);
    const changed = normalized.some((n, i) => n.optionId !== activeLineItems[i]?.optionId || n.price !== activeLineItems[i]?.price);
    if (!changed) return;
    const by = { ...(project.quotation.lineItemsBySystem || {}) };
    by[activeSystemType] = normalized;
    onUpdate({
      ...project.quotation,
      systemType: activeSystemType,
      lineItemsBySystem: by,
      lineItems: normalized
    });
  }, [OPTIONS, readOnly, activeLineItems, activeSystemType, project.quotation, onUpdate]);

  const setActiveLineItems = (nextItems: QuotationLineItem[]) => {
    const by = { ...(project.quotation.lineItemsBySystem || {}) };
    by[activeSystemType] = nextItems;
    onUpdate({
      ...project.quotation,
      systemType: activeSystemType,
      lineItemsBySystem: by,
      lineItems: nextItems
    });
  };

  const addItem = () => {
    if (readOnly) return;
    const m = MATERIALS[0];
    const opt = OPTIONS.find(o => o.materialId === m.id);
    const newItem: QuotationLineItem = {
      id: Math.random().toString(36).substr(2, 9),
      materialId: m.id,
      optionId: opt?.id,
      quantity: 1,
      price: m.price,
      gstPercent: m.gstPercent,
      total: calculateLineTotal({ price: m.price, quantity: 1, gstPercent: m.gstPercent })
    };
    setActiveLineItems([...(activeLineItems || []), newItem]);
  };

  const removeItem = (id: string) => {
    if (readOnly) return;
    setActiveLineItems((activeLineItems || []).filter(i => i.id !== id));
  };

  const updateItem = (id: string, updates: Partial<QuotationLineItem>) => {
    if (readOnly) return;
    const updated = (activeLineItems || []).map(item => {
      if (item.id === id) {
        const merged = { ...item, ...updates };
        if ('materialId' in updates) {
          const m = MATERIALS.find(m => m.id === updates.materialId)!;
          merged.price = m.price;
          merged.gstPercent = m.gstPercent;
          const firstOpt = OPTIONS.find(o => o.materialId === m.id);
          merged.optionId = firstOpt?.id;
          if (firstOpt && (firstOpt as any).price != null) {
            merged.price = Number((firstOpt as any).price);
          }
        }
        if ('optionId' in updates) {
          const opt = OPTIONS.find(o => o.id === updates.optionId);
          if (opt && (opt as any).price != null) {
            merged.price = Number((opt as any).price);
          }
        }
        // If DB has option pricing, prefer it (handles options loaded after quotation items already exist)
        merged.price = resolveLinePrice(merged);
        merged.total = calculateLineTotal({ price: merged.price, quantity: merged.quantity, gstPercent: merged.gstPercent });
        return merged;
      }
      return item;
    });
    setActiveLineItems(updated);
  };

  const totals = calculateQuotationTotals(project);

  const exportCsv = () => {
    const header = ['Material', 'Option', 'Quantity', 'GST %', 'Line Total'];
    const rows = activeLineItems.map(li => {
      const material = MATERIALS.find(m => m.id === li.materialId)?.name || li.materialId;
      const option = OPTIONS.find(o => o.id === li.optionId)?.name || '';
      return [material, option, li.quantity, li.gstPercent, li.total];
    });

    const csv = [header, ...rows]
      .map(cols => cols.map(c => `"${String(c).replaceAll('"', '""')}"`).join(','))
      .join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `proposal-${project.id}-${Date.now()}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const exportPdf = async () => {
    const lines = activeLineItems
      .map(li => {
        const material = MATERIALS.find(m => m.id === li.materialId)?.name || li.materialId;
        const option = OPTIONS.find(o => o.id === li.optionId)?.name || '';
        return { ...li, material, option };
      });

    const companyName = String((import.meta as any).env?.VITE_COMPANY_NAME || 'Bhumika Solar');
    const companyTagline = String((import.meta as any).env?.VITE_COMPANY_TAGLINE || 'Solar EPC • Rooftop Solar Solutions');
    const companyPhone = String((import.meta as any).env?.VITE_COMPANY_PHONE || '');
    const companyEmail = String((import.meta as any).env?.VITE_COMPANY_EMAIL || '');
    const companyWebsite = String((import.meta as any).env?.VITE_COMPANY_WEBSITE || '');
    const companyAddress = String((import.meta as any).env?.VITE_COMPANY_ADDRESS || '');
    const logoUrl = String((import.meta as any).env?.VITE_COMPANY_LOGO_URL || '');
    const portfolioImages = String((import.meta as any).env?.VITE_PORTFOLIO_IMAGE_URLS || '')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean)
      .slice(0, 6);

    const now = new Date();
    const validDays = await getQuotationValidDays(token);
    const validUntil = new Date(now.getTime() + validDays * 24 * 60 * 60 * 1000);
    const generatedBy = String(generatedByName || project?.quotation?.['generatedBy'] || '');

    let reviews: { id: number; customerName: string; rating: number; reviewText: string; imageData?: string | null }[] = [];
    if (token) {
      try {
        const res = await apiFetch('/api/reviews?limit=3', {
          cache: 'no-store',
          headers: { Authorization: `Bearer ${token}` }
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
          const list = Array.isArray((data as any).reviews) ? (data as any).reviews : [];
          reviews = list.map((r: any) => ({
            id: Number(r.id),
            customerName: String(r.customerName || ''),
            rating: Math.max(1, Math.min(5, Number(r.rating || 5) || 5)),
            reviewText: String(r.reviewText || ''),
            imageData: r.imageData == null ? null : String(r.imageData)
          }));
        }
      } catch {
        // ignore
      }
    }

    const renderStars = (rating: number) => {
      const r = Math.max(0, Math.min(5, Number(rating || 0)));
      const filled = '★'.repeat(r);
      const empty = '★'.repeat(5 - r);
      return `<span class="stars"><span class="stars-filled">${filled}</span><span class="stars-empty">${empty}</span></span>`;
    };

    const fmt2 = (n: number) => Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    const html = `
      <html>
        <head>
          <title>Quotation - ${project.id}</title>
          <meta charset="utf-8" />
          <style>
            @page { size: A4; margin: 14mm; }
            * { box-sizing: border-box; }
            body { font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif; margin: 0; color: #0f172a; }
            .page { min-height: 297mm; position: relative; padding: 0; }
            .page-break { page-break-after: always; }

            .cover {
              height: 297mm;
              background: radial-gradient(1200px 600px at 20% 10%, rgba(99,102,241,0.18), transparent 60%),
                          radial-gradient(900px 500px at 80% 20%, rgba(16,185,129,0.12), transparent 55%),
                          linear-gradient(135deg, #0b1220, #0f172a);
              color: white;
              padding: 20mm;
              display: flex;
              flex-direction: column;
              justify-content: space-between;
              border-radius: 14px;
              overflow: hidden;
            }
            .brand { display: flex; align-items: center; gap: 12px; }
            .logo { width: 52px; height: 52px; border-radius: 12px; background: rgba(255,255,255,0.10); display:flex; align-items:center; justify-content:center; overflow:hidden; }
            .logo img { width: 100%; height: 100%; object-fit: cover; }
            .brand h1 { font-size: 32px; line-height: 1.1; margin: 0; letter-spacing: 0.2px; }
            .tagline { margin: 6px 0 0 0; color: rgba(255,255,255,0.75); font-size: 12px; }

            .cover-title { margin-top: 18mm; }
            .cover-title h2 { margin: 0; font-size: 36px; letter-spacing: 0.2px; }
            .cover-title .sub { margin-top: 8px; font-size: 13px; color: rgba(255,255,255,0.82); }

            .cover-meta { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 16mm; }
            .meta-card { border: 1px solid rgba(255,255,255,0.14); background: rgba(255,255,255,0.06); padding: 10px 12px; border-radius: 12px; }
            .meta-k { font-size: 10px; letter-spacing: 1.2px; text-transform: uppercase; color: rgba(255,255,255,0.70); }
            .meta-v { margin-top: 4px; font-size: 13px; font-weight: 700; }

            .cover-footer { display: flex; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-top: 12mm; }
            .pill { border: 1px solid rgba(255,255,255,0.14); background: rgba(255,255,255,0.06); padding: 8px 10px; border-radius: 999px; font-size: 11px; color: rgba(255,255,255,0.85); }

            .section { padding: 16mm 14mm; }
            .section-header { display:flex; justify-content: space-between; align-items: flex-start; gap: 10px; margin-bottom: 10mm; }
            .section-title { font-size: 20px; font-weight: 900; margin: 0; }
            .section-sub { margin-top: 4px; font-size: 12px; color: #64748b; }
            .contact { text-align: right; font-size: 11px; color: #475569; }
            .contact b { color: #0f172a; }

            .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
            .img-card { border: 1px solid #e2e8f0; border-radius: 14px; overflow: hidden; height: 78mm; background: #f8fafc; }
            .img-card img { width: 100%; height: 100%; object-fit: cover; }
            .info-card { border: 1px solid #e2e8f0; border-radius: 14px; padding: 14px; background: white; }
            .info-card h3 { margin: 0; font-size: 14px; }
            .info-card p { margin: 8px 0 0 0; font-size: 11px; color: #475569; line-height: 1.55; }
            .bullets { margin: 10px 0 0 0; padding: 0 0 0 14px; color: #0f172a; font-size: 11px; }
            .bullets li { margin: 6px 0; }

            table { width: 100%; border-collapse: collapse; border-radius: 14px; overflow: hidden; border: 1px solid #e2e8f0; }
            th { background: #0f172a; color: white; text-align: left; font-size: 11px; letter-spacing: 0.6px; text-transform: uppercase; padding: 10px; }
            td { border-top: 1px solid #eef2f7; padding: 10px; font-size: 11px; vertical-align: top; }
            .muted { color: #64748b; }
            .money { font-weight: 800; text-align: right; white-space: nowrap; }
            .totals { margin-top: 10mm; display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
            .tot-card { border: 1px solid #e2e8f0; border-radius: 14px; padding: 12px 14px; background: white; }
            .row { display: flex; justify-content: space-between; gap: 8px; margin: 6px 0; font-size: 11px; }
            .grand { font-size: 13px; font-weight: 900; }

            .signature { margin-top: 10mm; display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
            .sig-box { border: 1px dashed #cbd5e1; border-radius: 14px; padding: 14px; height: 46mm; background: #ffffff; }
            .sig-k { font-size: 10px; color: #64748b; text-transform: uppercase; letter-spacing: 0.8px; }
            .sig-v { margin-top: 6px; font-size: 12px; font-weight: 800; }
            .sig-line { margin-top: 22mm; border-top: 1px solid #cbd5e1; }
            .footer-note { position: absolute; left: 14mm; right: 14mm; bottom: 10mm; font-size: 10px; color: #64748b; display:flex; justify-content: space-between; }

            .review-card { border: 1px solid #e2e8f0; border-radius: 16px; background: white; overflow: hidden; display: grid; grid-template-columns: 86px 1fr; gap: 12px; padding: 12px; }
            .review-img { width: 110px; height: 90px; border-radius: 12px; background: #f1f5f9; overflow: hidden; border: 1px solid #e2e8f0; }
            .review-img img { width: 100%; height: 100%; object-fit: cover; }
            .review-name { font-size: 12px; font-weight: 900; margin: 0; }
            .review-text { margin-top: 6px; font-size: 11px; color: #334155; line-height: 1.55; display: -webkit-box; -webkit-line-clamp: 5; -webkit-box-orient: vertical; overflow: hidden; }
            .stars { display: inline-flex; align-items: center; gap: 0; font-size: 14px; letter-spacing: 1px; }
            .stars-filled { color: #f59e0b; }
            .stars-empty { color: #cbd5e1; }
          </style>
        </head>
        <body>
          <div class="page cover page-break">
            <div class="cover">
              <div>
                <div class="brand">
                  <div class="logo">${logoUrl ? `<img src="${logoUrl}" />` : ''}</div>
                  <div>
                    <h1>${companyName}</h1>
                    <div class="tagline">${companyTagline}</div>
                  </div>
                </div>

                <div class="cover-title">
                  <h2>Solar Quotation</h2>
                  <div class="sub">Professional proposal for rooftop solar installation</div>
                </div>

                <div class="cover-meta">
                  <div class="meta-card">
                    <div class="meta-k">Customer</div>
                    <div class="meta-v">${project.customerName}</div>
                  </div>
                  <div class="meta-card">
                    <div class="meta-k">Project</div>
                    <div class="meta-v">${project.id} • ${project.capacityKW} kW • ${activeSystemType.replace('_', ' ')}</div>
                  </div>
                  <div class="meta-card">
                    <div class="meta-k">Location</div>
                    <div class="meta-v">${project.city}, ${project.state}</div>
                  </div>
                  <div class="meta-card">
                    <div class="meta-k">Quotation Validity</div>
                    <div class="meta-v">Valid for ${validDays} days • Until ${validUntil.toLocaleDateString()}</div>
                  </div>
                </div>
              </div>

              <div class="cover-footer">
                ${companyPhone ? `<div class="pill">Phone: ${companyPhone}</div>` : ''}
                ${companyEmail ? `<div class="pill">Email: ${companyEmail}</div>` : ''}
                ${companyWebsite ? `<div class="pill">Web: ${companyWebsite}</div>` : ''}
              </div>
            </div>
          </div>

          <div class="page page-break">
            <div class="section">
              <div class="section-header">
                <div>
                  <div class="section-title">Company Portfolio</div>
                  <div class="section-sub">A quick look at our work quality, safety and execution standards.</div>
                </div>
                <div class="contact">
                  ${companyAddress ? `<div><b>Address:</b> ${companyAddress}</div>` : ''}
                  ${companyPhone ? `<div><b>Phone:</b> ${companyPhone}</div>` : ''}
                  ${companyEmail ? `<div><b>Email:</b> ${companyEmail}</div>` : ''}
                </div>
              </div>

              <div class="grid">
                <div class="info-card">
                  <h3>Why choose ${companyName}?</h3>
                  <p>
                    We provide end-to-end rooftop solar solutions: site survey, engineering, material selection, installation,
                    commissioning, and documentation support. Our quotations are transparent, GST-inclusive, and based on
                    verified material options.
                  </p>
                  <ul class="bullets">
                    <li>High quality modules & inverters with verified rates</li>
                    <li>Clean wiring, earthing, and safety-first installation</li>
                    <li>Documentation support and milestone-based payment clarity</li>
                    <li>After-sales support and maintenance guidance</li>
                  </ul>
                </div>

                <div class="info-card">
                  <h3>Scope of Work</h3>
                  <p>
                    Supply, installation and commissioning of solar PV system with all required BOS including cables,
                    protection devices, earthing and mounting structure as per site conditions.
                  </p>
                  <ul class="bullets">
                    <li>System Type: ${activeSystemType.replace('_', ' ')}</li>
                    <li>Capacity: ${project.capacityKW} kW</li>
                    <li>Location: ${project.city}, ${project.state}</li>
                    <li>Finance Type: ${project.workflowType}</li>
                  </ul>
                </div>
              </div>

              ${portfolioImages.length > 0 ? `
                <div style="height: 10mm"></div>
                <div class="grid">
                  ${portfolioImages.slice(0, 4).map((u) => `
                    <div class="img-card"><img src="${u}" /></div>
                  `).join('')}
                </div>
              ` : ''}
            </div>
            <div class="footer-note">
              <div>${companyName}</div>
              <div>Portfolio</div>
            </div>
          </div>

          <div class="page page-break">
            <div class="section">
              <div class="section-header">
                <div>
                  <div class="section-title">Quotation Summary</div>
                  <div class="section-sub">All amounts are GST-inclusive at the line item level.</div>
                </div>
                <div class="contact">
                  <div><b>Generated:</b> ${now.toLocaleString()}</div>
                  ${generatedBy ? `<div><b>Generated by:</b> ${generatedBy}</div>` : ''}
                  <div><b>Valid until:</b> ${validUntil.toLocaleDateString()}</div>
                </div>
              </div>

              <table>
                <thead>
                  <tr>
                    <th style="width: 32%">Material</th>
                    <th style="width: 28%">Option</th>
                    <th style="width: 10%">Qty</th>
                    <th style="width: 10%">GST</th>
                    <th style="width: 20%; text-align:right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  ${lines.map(li => `
                    <tr>
                      <td><div style="font-weight:800">${li.material}</div><div class="muted">${activeSystemType.replace('_', ' ')}</div></td>
                      <td>${li.option || '<span class="muted">—</span>'}</td>
                      <td>${li.quantity}</td>
                      <td>${li.gstPercent}%</td>
                      <td class="money">₹${Number(li.total).toLocaleString()}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>

              <div class="totals">
                <div class="tot-card">
                  <div class="row"><span class="muted">Amount (Without GST)</span><span class="money">₹${fmt2((totals as any).lineItemsBaseTotal ?? totals.lineItemsTotal)}</span></div>
                  <div class="row"><span class="muted">GST Total</span><span class="money">₹${fmt2((totals as any).lineItemsGstTotal ?? 0)}</span></div>
                  <div class="row"><span class="muted">Total Amount (With GST)</span><span class="money">₹${fmt2(totals.lineItemsTotal)}</span></div>
                  <div class="row"><span class="muted">Structure Adjustment (${project.quotation.structureCharge})</span><span class="money">₹${totals.structureAdjustment.toLocaleString()}</span></div>
                  <div class="row"><span class="muted">Additional Charges (Lump Sum)</span><span class="money">₹${totals.lumpSumCharge.toLocaleString()}</span></div>
                  <div class="row grand"><span>Final Deal Amount</span><span class="money">₹${fmt2(totals.finalDealAmount)}</span></div>
                </div>
                <div class="tot-card">
                  <div class="row"><span class="muted">Central Subsidy</span><span class="money">₹${fmt2(Number((totals.subsidy as any)?.central || 0))}</span></div>
                  <div class="row"><span class="muted">State Subsidy</span><span class="money">₹${fmt2(Number((totals.subsidy as any)?.state || 0))}</span></div>
                  <div class="row"><span class="muted">Total Subsidy</span><span class="money">₹${fmt2(Number((totals as any).totalSubsidy || 0))}</span></div>
                  <div style="height: 6px"></div>
                  <div class="row grand"><span>Net Payable</span><span class="money">₹${fmt2(totals.netPayable)}</span></div>
                  <div style="height: 6px"></div>
                  <div class="row"><span class="muted">Milestones: 10% Initial</span><span class="money">₹${totals.milestones.initial10.toLocaleString()}</span></div>
                  <div class="row"><span class="muted">Milestones: 80% Second</span><span class="money">₹${totals.milestones.second80.toLocaleString()}</span></div>
                  <div class="row"><span class="muted">Milestones: 10% Final</span><span class="money">₹${totals.milestones.final10.toLocaleString()}</span></div>
                </div>
              </div>
            </div>
            <div class="footer-note">
              <div>${companyName}</div>
              <div>Quotation</div>
            </div>
          </div>

          ${reviews.length > 0 ? `
          <div class="page page-break">
            <div class="section">
              <div class="section-header">
                <div>
                  <div class="section-title">Customer Reviews</div>
                  <div class="section-sub">Feedback from our customers.</div>
                </div>
              </div>

              <div class="grid" style="grid-template-columns: 1fr; gap: 12px;">
                ${reviews.map(r => `
                  <div class="review-card">
                    <div class="review-img">${r.imageData ? `<img src="${r.imageData}" />` : ''}</div>
                    <div>
                      <div class="review-name">${String(r.customerName || '').replaceAll('<', '&lt;').replaceAll('>', '&gt;')}</div>
                      <div>${renderStars(r.rating)}</div>
                      <div class="review-text">${String(r.reviewText || '').replaceAll('<', '&lt;').replaceAll('>', '&gt;')}</div>
                    </div>
                  </div>
                `).join('')}
              </div>
            </div>
            <div class="footer-note">
              <div>${companyName}</div>
              <div>Reviews</div>
            </div>
          </div>
          ` : ''}

          <div class="page">
            <div class="section">
              <div class="section-header">
                <div>
                  <div class="section-title">Terms & Sign-off</div>
                  <div class="section-sub">This quotation is valid until ${validUntil.toLocaleDateString()}.</div>
                </div>
              </div>

              <div class="grid">
                <div class="info-card">
                  <h3>Notes</h3>
                  <ul class="bullets">
                    <li>Rates are based on selected options and quantities, GST included.</li>
                    <li>Site conditions may impact structure and cabling requirements.</li>
                    <li>Any additional civil work (if required) will be discussed before execution.</li>
                    <li>Delivery and installation timelines depend on material availability and approvals.</li>
                  </ul>
                </div>
                <div class="info-card">
                  <h3>Validity & Acceptance</h3>
                  <ul class="bullets">
                    <li>Generated on: ${now.toLocaleString()}</li>
                    <li>Valid until: ${validUntil.toLocaleDateString()}</li>
                    ${generatedBy ? `<li>Generated by: ${generatedBy}</li>` : ''}
                  </ul>
                </div>
              </div>

              <div class="signature">
                <div class="sig-box">
                  <div class="sig-k">For ${companyName}</div>
                  <div class="sig-v">Authorized Signatory</div>
                  <div class="sig-line"></div>
                </div>
                <div class="sig-box">
                  <div class="sig-k">Customer</div>
                  <div class="sig-v">${project.customerName}</div>
                  <div class="sig-line"></div>
                </div>
              </div>
            </div>
            <div class="footer-note">
              <div>${companyName}</div>
              <div>Generated by ${generatedBy || '—'}</div>
            </div>
          </div>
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

  return (
    <div className="space-y-8">
      {confirmState && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/50" onClick={closeConfirm} />
          <div className="relative w-full max-w-md rounded-2xl bg-white shadow-xl border border-slate-200 overflow-hidden">
            <div className="p-5">
              <div className="text-lg font-bold text-slate-900">{confirmState.title}</div>
              <div className="mt-2 text-sm text-slate-600 leading-relaxed">{confirmState.message}</div>
              <div className="mt-5 flex items-center justify-end gap-2">
                <button
                  onClick={closeConfirm}
                  className="px-3 py-2 rounded-lg border border-slate-200 text-slate-700 text-sm font-semibold hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  onClick={() => confirmState.onConfirm()}
                  className={`px-3 py-2 rounded-lg text-sm font-semibold text-white ${confirmState.destructive ? 'bg-rose-600 hover:bg-rose-700' : 'bg-primary hover:bg-primary/90'}`}
                >
                  {confirmState.confirmLabel}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      <div className="flex items-center justify-between">
        <h3 className="text-xl font-bold text-slate-800">Bill of Materials</h3>
        <div className="flex gap-2">
          <button onClick={exportPdf} className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 text-sm font-medium hover:bg-slate-50">
            <Download size={16} /> Proposal PDF
          </button>
          <button onClick={exportCsv} className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 text-sm font-medium hover:bg-slate-50">
            <Download size={16} /> Export Excel
          </button>
          {!isLocked && canApprove && (
            <button
              onClick={() => onUpdate({ ...project.quotation, isLocked: true })}
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700"
            >
              <Lock size={16} /> Approve & Lock
            </button>
          )}
          {isLocked && canUnlock && (
            <button
              onClick={() => onUpdate({ ...project.quotation, isLocked: false })}
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
            >
              <Unlock size={16} /> Unlock
            </button>
          )}
          {!readOnly ? (
            <button onClick={addItem} className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-primary text-white text-sm font-semibold hover:bg-primary/90">
              <Plus size={16} /> Add Item
            </button>
          ) : (
            <span className="flex items-center gap-2 px-3 py-1.5 text-slate-400 text-sm font-medium">
              <Lock size={16} /> Values Locked
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-3 flex-wrap">
        <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">System Type</div>
        <select
          value={activeSystemType}
          onChange={(e) => {
            const next = e.target.value as any;
            const by = { ...(project.quotation.lineItemsBySystem || {}) };
            const nextItems = Array.isArray(by[next]) ? by[next] : [];
            onUpdate({
              ...project.quotation,
              systemType: next,
              lineItemsBySystem: by,
              lineItems: nextItems
            });
          }}
          disabled={readOnly}
          className="px-3 py-2 border border-slate-200 rounded-lg text-sm disabled:opacity-50"
        >
          {(plantTypes.length > 0 ? plantTypes : [
            { code: 'ON_GRID', name: 'On-Grid' },
            { code: 'OFF_GRID', name: 'Off-Grid' },
            { code: 'COMMERCIAL', name: 'Commercial' },
            { code: 'ATTA_CHAKKI', name: 'Atta Chakki' },
            { code: 'HYBRID', name: 'Hybrid' }
          ]).map(pt => (
            <option key={pt.code} value={pt.code}>{pt.name}</option>
          ))}
        </select>

        <button
          onClick={generateFromTemplate}
          disabled={readOnly || !token}
          className="px-3 py-2 rounded-lg bg-primary text-white text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed hover:bg-primary/90"
        >
          Generate Quotation
        </button>

        <button
          onClick={saveDefaultOptionsToTemplate}
          disabled={readOnly || !token || !canApprove}
          className="px-3 py-2 rounded-lg border border-slate-200 text-slate-700 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          Make Default
        </button>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-slate-200">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="sticky top-0 bg-white border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider">
              <th className="pb-3 pr-4">Material Name</th>
              <th className="pb-3 px-4">Option</th>
              <th className="pb-3 px-4">Qty</th>
              <th className="pb-3 px-4">GST %</th>
              <th className="pb-3 px-4 text-right">Line Total</th>
              <th className="pb-3 pl-4"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {activeLineItems.map((item, idx) => (
              <tr key={item.id} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/60'}>
                <td className="py-4 pr-4">
                  <select
                    disabled={readOnly}
                    value={item.materialId}
                    onChange={(e) => updateItem(item.id, { materialId: e.target.value })}
                    className="w-full bg-white border border-slate-200 rounded-lg px-2 py-2 focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-50"
                  >
                    {MATERIALS.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </select>
                </td>
                <td className="py-4 px-4">
                  <select
                    disabled={readOnly}
                    value={item.optionId || ''}
                    onChange={(e) => updateItem(item.id, { optionId: e.target.value || undefined })}
                    className="w-full bg-white border border-slate-200 rounded-lg px-2 py-2 focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-50"
                  >
                    {OPTIONS.filter(o => o.materialId === item.materialId).map(o => (
                      <option key={o.id} value={o.id}>{o.name}</option>
                    ))}
                  </select>
                </td>
                <td className="py-4 px-4 w-20">
                  <input
                    type="number"
                    disabled={readOnly}
                    value={item.quantity}
                    onChange={(e) => updateItem(item.id, { quantity: Number(e.target.value) })}
                    className="w-full bg-white border border-slate-200 rounded-lg px-2 py-2 disabled:opacity-50"
                  />
                </td>
                <td className="py-4 px-4">
                  {gstReadOnly ? (
                    <span className="text-slate-500">{item.gstPercent}%</span>
                  ) : (
                    <input
                      type="number"
                      value={item.gstPercent}
                      onChange={(e) => updateItem(item.id, { gstPercent: Number(e.target.value) })}
                      className="w-20 bg-white border border-slate-200 rounded-lg px-2 py-2 disabled:opacity-50"
                    />
                  )}
                </td>
                <td className="py-4 px-4 text-right font-bold text-slate-900">₹{item.total.toLocaleString()}</td>
                <td className="py-4 pl-4">
                  {!readOnly && (
                    <button onClick={() => removeItem(item.id)} className="text-slate-300 hover:text-red-500 transition-colors">
                      <Trash2 size={18} />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 pt-6 border-t border-slate-100">
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-bold text-slate-700 mb-2">Structure Charges</label>
            <div className="grid grid-cols-3 gap-2">
              {(['NORMAL', 'HIGH', 'CUSTOM'] as const).map(type => (
                <button
                  key={type}
                  disabled={readOnly}
                  onClick={() => onUpdate({ ...project.quotation, structureCharge: type })}
                  className={`py-2 text-xs font-bold rounded-lg border transition-all ${structureCharge === type ? 'bg-primary text-white border-primary' : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'}`}
                >
                  {type} (+₹{STRUCTURE_ADJUSTMENTS[type]})
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="block text-sm font-bold text-slate-700 mb-2">Optional Lump Sum (Charges)</label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">₹</span>
              <input
                type="number"
                disabled={readOnly}
                value={lumpSumCharge}
                onChange={(e) => onUpdate({ ...project.quotation, lumpSumCharge: Number(e.target.value) })}
                className="w-full pl-8 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm disabled:opacity-50"
                placeholder="0.00"
              />
            </div>
          </div>
        </div>

        <div className="bg-slate-900 rounded-2xl p-6 text-white space-y-4">
          <div className="space-y-2 text-sm">
            <div className="flex justify-between opacity-70">
              <span>Amount (Without GST)</span>
              <span>₹{Number((totals as any).lineItemsBaseTotal ?? totals.lineItemsTotal).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
            </div>
            <div className="flex justify-between opacity-70">
              <span>GST Total</span>
              <span>₹{Number((totals as any).lineItemsGstTotal ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
            </div>
            <div className="flex justify-between opacity-70">
              <span>Total Amount (With GST)</span>
              <span>₹{Number(totals.lineItemsTotal).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
            </div>
            <div className="flex justify-between opacity-70">
              <span>Structure + Lump Sum</span>
              <span>₹{Number(totals.structureAdjustment + totals.lumpSumCharge).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
            </div>
          </div>
          <div className="pt-3 border-t border-slate-800 flex justify-between text-sm opacity-60">
            <span>Final Deal Amount</span>
            <span>₹{Number(totals.finalDealAmount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
          </div>
          <div className="pt-3 border-t border-slate-800 space-y-2 text-sm opacity-70">
            <div className="flex justify-between">
              <span>Central Subsidy</span>
              <span>₹{Number((totals as any).subsidy?.central || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
            </div>
            <div className="flex justify-between">
              <span>State Subsidy</span>
              <span>₹{Number((totals as any).subsidy?.state || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
            </div>
            <div className="flex justify-between">
              <span>Total Subsidy</span>
              <span>₹{Number((totals as any).totalSubsidy || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
            </div>
          </div>
          <div className="pt-4 border-t border-slate-800 flex justify-between items-center">
            <span className="text-lg font-bold">Net Customer Payable</span>
            <span className="text-2xl font-bold text-primary">₹{Number(totals.netPayable).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
          </div>
          <div className="pt-3 border-t border-slate-800 space-y-2 text-sm opacity-70">
            <div className="flex justify-between"><span>Advance (70%)</span><span>₹{Number(totals.milestones.initial10).toLocaleString()}</span></div>
            <div className="flex justify-between"><span>Final (30%)</span><span>₹{Number(totals.milestones.final10).toLocaleString()}</span></div>
          </div>
        </div>
      </div>
    </div>
  );
};
