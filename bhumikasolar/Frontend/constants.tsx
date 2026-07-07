
import React from 'react';
import { WorkflowStep, BlockingType, StepStatus, Material, MaterialOption } from './types';
import { CheckCircle2, AlertCircle, Clock, FileText, ShoppingCart, Truck, Wrench, Search, ShieldCheck, PhoneCall, Users, Folder, IndianRupee } from 'lucide-react';

export const WORKFLOW_STEPS: WorkflowStep[] = [
  {
    code: 'REG',
    name: 'Registration & Portal Upload',
    responsibleRole: 'Agent-1',
    allowedStatuses: [StepStatus.YES, StepStatus.ISSUE],
    blockingType: BlockingType.RED,
    dependencies: [],
    requiredDocuments: ['KYC', 'Property Papers'],
    isAuditRequired: true
  },
  {
    code: 'PPA_PREP',
    name: 'PPA Preparation & Meter Papers',
    responsibleRole: 'Agent-2',
    allowedStatuses: [StepStatus.YES, StepStatus.LATER, StepStatus.ISSUE],
    blockingType: BlockingType.RED,
    dependencies: ['REG'],
    requiredDocuments: ['PPA_Draft'],
    isAuditRequired: true
  },
  {
    code: 'NOTARY',
    name: 'Notary & UPCL PPA',
    responsibleRole: 'Agent-3',
    allowedStatuses: [StepStatus.YES, StepStatus.ISSUE],
    blockingType: BlockingType.GREEN,
    dependencies: ['PPA_PREP'],
    requiredDocuments: ['Notarized_PPA'],
    isAuditRequired: true
  },
  {
    code: 'PAY_10',
    name: '10% Payment Verification',
    responsibleRole: 'Agent-4',
    allowedStatuses: [StepStatus.YES, StepStatus.ISSUE],
    blockingType: BlockingType.RED,
    dependencies: ['REG'],
    requiredDocuments: ['Payment_Receipt'],
    isAuditRequired: true
  },
  {
    code: 'DISPATCH',
    name: 'Material Dispatch',
    responsibleRole: 'Agent-5',
    allowedStatuses: [StepStatus.YES, StepStatus.LATER, StepStatus.ISSUE],
    blockingType: BlockingType.RED,
    dependencies: ['PAY_10'],
    requiredDocuments: ['Delivery_Challan'],
    isAuditRequired: true
  },
  {
    code: 'INSTALL',
    name: 'System Installation',
    responsibleRole: 'Agent-5',
    allowedStatuses: [StepStatus.YES, StepStatus.ISSUE],
    blockingType: BlockingType.RED,
    dependencies: ['DISPATCH'],
    requiredDocuments: ['Install_Photo'],
    isAuditRequired: true
  },
  {
    code: 'JIR',
    name: 'Inspection & JIR',
    responsibleRole: 'Agent-6',
    allowedStatuses: [StepStatus.YES, StepStatus.ISSUE],
    blockingType: BlockingType.RED,
    dependencies: ['INSTALL'],
    requiredDocuments: ['JIR_Report'],
    isAuditRequired: true
  }
];

export const MASTER_MATERIALS: Material[] = [
  { id: 'm1', name: '540W Mono PERC Panels', category: 'Panel', price: 18000, gstPercent: 12 },
  { id: 'm2', name: '5kW Hybrid Inverter', category: 'Inverter', price: 65000, gstPercent: 18 },
  { id: 'm3', name: 'Aluminium Railing (6m)', category: 'Structure', price: 4500, gstPercent: 18 },
  { id: 'm4', name: 'MC4 Connectors (Pair)', category: 'BOS', price: 150, gstPercent: 18 },

  { id: 'm_off_modules', name: 'MODULES', category: 'Off-Grid', price: 0, gstPercent: 5 },
  { id: 'm_off_inverters', name: 'INVERTERS', category: 'Off-Grid', price: 0, gstPercent: 5 },
  { id: 'm_off_battery', name: 'BATTERY', category: 'Off-Grid', price: 0, gstPercent: 5 },
  { id: 'm_off_structure', name: 'STRUCTURE', category: 'Off-Grid', price: 0, gstPercent: 18 },
  { id: 'm_off_structure_kw', name: 'SOLAR STRUCTURE IN (KW)', category: 'Off-Grid', price: 0, gstPercent: 18 },
  { id: 'm_off_dc_cable', name: 'DC CABLE', category: 'Off-Grid', price: 0, gstPercent: 18 },
  { id: 'm_off_earthing_cable', name: 'EARTHING CABLE', category: 'Off-Grid', price: 0, gstPercent: 18 },
  { id: 'm_off_dcdb', name: 'DCDB BOX', category: 'Off-Grid', price: 0, gstPercent: 18 },
  { id: 'm_off_conduit', name: 'CONDUTE', category: 'Off-Grid', price: 0, gstPercent: 18 },
  { id: 'm_off_earthing_rod', name: 'EARTHING ROD + CHEMICAL', category: 'Off-Grid', price: 0, gstPercent: 18 },
  { id: 'm_off_la', name: 'LA', category: 'Off-Grid', price: 0, gstPercent: 18 },
  { id: 'm_off_misc', name: 'MISCELLINIOUS ITEMS (CABLE TIE,GLAND,CABLE,TAG,LUGS)', category: 'Off-Grid', price: 0, gstPercent: 18 },
  { id: 'm_off_pit', name: 'PIT COVER', category: 'Off-Grid', price: 0, gstPercent: 18 },
  { id: 'm_off_inc', name: 'INC', category: 'Off-Grid', price: 0, gstPercent: 18 },
  { id: 'm_off_civil', name: 'CIVIL MATERIAL', category: 'Off-Grid', price: 0, gstPercent: 0 },
  { id: 'm_off_transport', name: 'TRANSPORT', category: 'Off-Grid', price: 0, gstPercent: 0 },
  { id: 'm_off_capacity', name: 'CAPACITY', category: 'Off-Grid', price: 0, gstPercent: 18 }
];

export const MASTER_MATERIAL_OPTIONS: MaterialOption[] = [
  { id: 'opt_m1_std', materialId: 'm1', name: 'Standard' },
  { id: 'opt_m1_premium', materialId: 'm1', name: 'Premium' },
  { id: 'opt_m2_std', materialId: 'm2', name: 'Standard' },
  { id: 'opt_m2_extended', materialId: 'm2', name: 'Extended Warranty' },
  { id: 'opt_m3_std', materialId: 'm3', name: 'Standard' },
  { id: 'opt_m4_std', materialId: 'm4', name: 'Standard' },

  { id: 'opt_off_mod_ina_550', materialId: 'm_off_modules', name: 'INA BIFACIAL (NDCR) 550W', price: 7150, ratePerWatt: 13 },
  { id: 'opt_off_mod_jakson_bif_550', materialId: 'm_off_modules', name: 'JAKSON BIFACIAL (NDCR) 550W', price: 8415, ratePerWatt: 15.3 },
  { id: 'opt_off_mod_jakson_topcon_585', materialId: 'm_off_modules', name: 'JAKSON TOPCON (NDCR) 585W', price: 9470, ratePerWatt: 16.2 },
  { id: 'opt_off_mod_utl_topcon_550', materialId: 'm_off_modules', name: 'UTL TOPCon Bi-Facial (NDCR) 550W', price: 8415, ratePerWatt: 15.3 },
  { id: 'opt_off_mod_utl_topcon_590_dg', materialId: 'm_off_modules', name: 'UTL TOPCon Bi-Facial Dual Glass (NDCR) 590W', price: 9198.1, ratePerWatt: 15.59 },

  { id: 'opt_off_inv_lum_2_eco', materialId: 'm_off_inverters', name: 'Luminious 2Kva/24v Eco', price: 16159 },
  { id: 'opt_off_inv_lum_3_eco', materialId: 'm_off_inverters', name: 'Luminious 3Kva/36v Eco', price: 23778 },
  { id: 'opt_off_inv_lum_3_5', materialId: 'm_off_inverters', name: 'Luminious 3.5Kva/48v', price: 30701 },
  { id: 'opt_off_inv_lum_5', materialId: 'm_off_inverters', name: 'Luminious 5Kva/48v', price: 40666 },
  { id: 'opt_off_inv_lum_6', materialId: 'm_off_inverters', name: 'Luminious 6Kva/96v', price: 47247 },
  { id: 'opt_off_inv_lum_7_5_eco', materialId: 'm_off_inverters', name: 'Luminious 7.5Kva/96v Eco', price: 64266 },
  { id: 'opt_off_inv_lum_10_1_eco', materialId: 'm_off_inverters', name: 'Luminious 10.1Kva/120v Eco', price: 82817 },

  { id: 'opt_off_bat_150_3y', materialId: 'm_off_battery', name: 'Luminious 150Ah/ 3Years', price: 11526 },
  { id: 'opt_off_bat_150_5y', materialId: 'm_off_battery', name: 'Luminious 150Ah/ 5Years', price: 12554 },
  { id: 'opt_off_bat_200_5y', materialId: 'm_off_battery', name: 'Luminious 200Ah/ 5Years', price: 16311 },

  { id: 'opt_off_structure_normal', materialId: 'm_off_structure', name: 'WITH NORMAL STRUCTURE', price: 0 },
  { id: 'opt_off_structure_high', materialId: 'm_off_structure', name: 'WITH HIGH STRUCTURE', price: 5000 },
  { id: 'opt_off_structure_custom', materialId: 'm_off_structure', name: 'WITH CUSTOMISED STRUCTURE', price: 10000 },

  { id: 'opt_off_structure_kw_2', materialId: 'm_off_structure_kw', name: '2 kW', price: 8000 },
  { id: 'opt_off_structure_kw_3', materialId: 'm_off_structure_kw', name: '3 kW', price: 10000 },
  { id: 'opt_off_structure_kw_4', materialId: 'm_off_structure_kw', name: '4 kW', price: 15000 },
  { id: 'opt_off_structure_kw_5', materialId: 'm_off_structure_kw', name: '5 kW', price: 15000 },
  { id: 'opt_off_structure_kw_6', materialId: 'm_off_structure_kw', name: '6 kW', price: 20000 },
  { id: 'opt_off_structure_kw_7', materialId: 'm_off_structure_kw', name: '7 kW', price: 20000 },
  { id: 'opt_off_structure_kw_8', materialId: 'm_off_structure_kw', name: '8 kW', price: 20000 },
  { id: 'opt_off_structure_kw_9', materialId: 'm_off_structure_kw', name: '9 kW', price: 20000 },
  { id: 'opt_off_structure_kw_10', materialId: 'm_off_structure_kw', name: '10 kW', price: 20000 },

  { id: 'opt_off_dc_cable_havells_4', materialId: 'm_off_dc_cable', name: 'HAVELLS 4SQMM', price: 41 },

  { id: 'opt_off_earthing_cable_plaza_16', materialId: 'm_off_earthing_cable', name: 'PLAZA 16SQMM', price: 18.8 },

  { id: 'opt_off_dcdb_single', materialId: 'm_off_dcdb', name: 'SINGLE PHASE', price: 1100 },
  { id: 'opt_off_dcdb_three', materialId: 'm_off_dcdb', name: 'THREE PHASE', price: 2500 },

  { id: 'opt_off_conduit_25mm_10ft', materialId: 'm_off_conduit', name: '25MM 10FT', price: 152.5 },

  { id: 'opt_off_earthing_rod_2m_25kg', materialId: 'm_off_earthing_rod', name: '2 MTR ROD + 25KG BAG', price: 525 },

  { id: 'opt_off_la_1set', materialId: 'm_off_la', name: '1 SET', price: 1100 },

  { id: 'opt_off_misc_1set', materialId: 'm_off_misc', name: '1 SET', price: 1000 },

  { id: 'opt_off_pit_1set', materialId: 'm_off_pit', name: '1 SET', price: 115 },

  { id: 'opt_off_inc', materialId: 'm_off_inc', name: 'Installation & Commissioning', price: 2500 },

  { id: 'opt_off_civil', materialId: 'm_off_civil', name: 'Civil Material', price: 500 },
  { id: 'opt_off_transport', materialId: 'm_off_transport', name: 'Transport', price: 1000 },

  { id: 'opt_off_capacity_2', materialId: 'm_off_capacity', name: '2', price: 8000 },
  { id: 'opt_off_capacity_3', materialId: 'm_off_capacity', name: '3', price: 10000 },
  { id: 'opt_off_capacity_4', materialId: 'm_off_capacity', name: '4', price: 15000 },
  { id: 'opt_off_capacity_5', materialId: 'm_off_capacity', name: '5', price: 15000 },
  { id: 'opt_off_capacity_6', materialId: 'm_off_capacity', name: '6', price: 20000 },
  { id: 'opt_off_capacity_7', materialId: 'm_off_capacity', name: '7', price: 20000 },
  { id: 'opt_off_capacity_8', materialId: 'm_off_capacity', name: '8', price: 20000 },
  { id: 'opt_off_capacity_9', materialId: 'm_off_capacity', name: '9', price: 20000 },
  { id: 'opt_off_capacity_10', materialId: 'm_off_capacity', name: '10', price: 20000 }
];

export const SUBSIDY_DATA = {
  Uttarakhand: { central: 85800, state: 0 },
  'Uttar Pradesh': { central: 78000, state: 30000 }
};

export const STRUCTURE_ADJUSTMENTS = {
  NORMAL: 0,
  HIGH: 5000,
  CUSTOM: 10000
};

export const STEP_ICONS: Record<string, React.ReactNode> = {
  REG: <FileText className="w-5 h-5" />,
  PPA_PREP: <ShieldCheck className="w-5 h-5" />,
  VA_UPLOAD: <ShieldCheck className="w-5 h-5" />,
  UPCL_PPA: <ShieldCheck className="w-5 h-5" />,
  NOTARY: <CheckCircle2 className="w-5 h-5" />,
  METER_RECEIPT: <FileText className="w-5 h-5" />,
  METER_INSTALL: <Wrench className="w-5 h-5" />,
  PAY_10: <ShoppingCart className="w-5 h-5" />,
  DISPATCH: <Truck className="w-5 h-5" />,
  INSTALL: <Wrench className="w-5 h-5" />,
  JIR: <Search className="w-5 h-5" />,
  LOAN_DOC: <FileText className="w-5 h-5" />,
  LEAD: <PhoneCall className="w-5 h-5" />,
  CUSTOMER_INFO: <Users className="w-5 h-5" />,
  SITE_SURVEY: <Search className="w-5 h-5" />,
  REG_DONE: <FileText className="w-5 h-5" />,
  PPA_VA_PREP: <ShieldCheck className="w-5 h-5" />,
  PPA_VA_NOTARY: <CheckCircle2 className="w-5 h-5" />,
  VA_PORTAL_UPLOAD: <ShieldCheck className="w-5 h-5" />,
  PPA_SIGNED_UPCL: <ShieldCheck className="w-5 h-5" />,
  PPA_SAVED: <Folder className="w-5 h-5" />,
  METER_PAPER: <FileText className="w-5 h-5" />,
  PAY_80: <ShoppingCart className="w-5 h-5" />,
  INSTALL_DATE: <Wrench className="w-5 h-5" />,
  PLANT_INSPECTION: <Search className="w-5 h-5" />,
  METER_RECEIPT_GEN: <FileText className="w-5 h-5" />,
  METER_INSTALLED: <Wrench className="w-5 h-5" />,
  PAY_FINAL: <ShoppingCart className="w-5 h-5" />,
  INC_CHECK: <ShieldCheck className="w-5 h-5" />,
  JIR_SUBMIT: <Search className="w-5 h-5" />,
  SUBSIDY_REDEEM: <IndianRupee className="w-5 h-5" />
};
