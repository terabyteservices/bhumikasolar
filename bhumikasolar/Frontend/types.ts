
export enum UserRole {
  ADMIN = 'ADMIN',
  MANAGER = 'MANAGER',
  CALLING_TEAM = 'CALLING_TEAM',
  SALES_PERSON = 'SALES_PERSON',
  ACCOUNTS = 'ACCOUNTS',
  AGENT = 'AGENT',
  INSTALLER = 'INSTALLER'
}

export type StateLocation = 'Uttarakhand' | 'Uttar Pradesh';

export enum StepStatus {
  YES = 'YES',
  NO = 'NO',
  LATER = 'LATER',
  ISSUE = 'ISSUE',
  REMARKS = 'REMARKS',
  SUBMITTED = 'SUBMITTED',
  NOT_SUBMITTED = 'NOT_SUBMITTED',
  REDEEM = 'REDEEM',
  NOT_REDEEM = 'NOT_REDEEM',
  PENDING = 'PENDING'
}

export enum BlockingType {
  RED = 'RED',
  GREEN = 'GREEN'
}

export type ApprovalType = 'PAYMENT_BYPASS' | 'WORKFLOW_OVERRIDE' | 'DISCOUNT_5_10';

export interface ApprovalRequest {
  id: string;
  type: ApprovalType;
  requestedBy: string;
  requestedAt: string;
  details: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  decidedAt?: string;
  decidedBy?: string;
}

export interface WorkflowStep {
  code: string;
  name: string;
  responsibleRole: string;
  allowedStatuses: StepStatus[];
  blockingType: BlockingType;
  dependencies: string[];
  requiredDocuments: string[];
  isAuditRequired: boolean;
}

export interface ProjectStep {
  stepCode: string;
  status: StepStatus;
  updatedBy: string;
  updatedAt: string;
  startDate?: string;
  endDate?: string;
  notes?: string;
  remarks?: string;
  technicianName?: string;
  documents: string[];
}

export interface Material {
  id: string;
  name: string;
  category: string;
  price: number;
  gstPercent: number;
}

export interface MaterialOption {
  id: string;
  materialId: string;
  name: string;
  price?: number;
  ratePerWatt?: number;
}

export interface QuotationLineItem {
  id: string;
  materialId: string;
  optionId?: string;
  quantity: number;
  price: number;
  gstPercent: number;
  total: number;
}

export type DocumentTag = 'KYC' | 'PPA' | 'VA' | 'METER' | 'JIR' | 'OTHER';

export interface ProjectClientFolder {
  localId: string;
  createdAt: string;
}

export interface ProjectDocument {
  id: string;
  stepCode: string;
  tag: DocumentTag;
  fileName: string;
  version: number;
  uploadedBy: string;
  uploadedAt: string;
  url?: string;
}

export interface ProjectExecution {
  id: number;
  project_id: string;
  site_survey_done: 'Yes' | 'No' | 'Later' | 'Issue' | 'Remarks' | null;
  quotation_generated: 'Yes' | 'No' | 'Later' | 'Issue' | 'Remarks' | null;
  registration_done: 'Yes' | 'No' | 'Later' | 'Issue' | 'Remarks' | null;
  ppa_va_prepared: 'Yes' | 'No' | 'Later' | 'Issue' | 'Remarks' | null;
  ppa_va_notary_done: 'Yes' | 'No' | 'Later' | 'Issue' | 'Remarks' | null;
  va_portal_uploaded: 'Yes' | 'No' | 'Later' | 'Issue' | 'Remarks' | null;
  ppa_signed_received: 'Yes' | 'No' | 'Later' | 'Issue' | 'Remarks' | null;
  ppa_saved_client_folder: 'Yes' | 'No' | 'Later' | 'Issue' | 'Remarks' | null;
  advance_payment_verified: 'Yes' | 'No' | 'Later' | 'Issue' | 'Remarks' | null;
  meter_paper_ready: 'Yes' | 'No' | 'Later' | 'Issue' | 'Remarks' | null;
  material_dispatch: 'Yes' | 'No' | 'Later' | 'Issue' | 'Remarks' | null;
  accounts_approval: 'Yes' | 'No' | 'Later' | 'Issue' | 'Remarks' | null;
  plant_installation_date: 'Yes' | 'No' | 'Later' | 'Issue' | 'Remarks' | null;
  plant_inspection_done: 'Yes' | 'No' | 'Later' | 'Issue' | 'Remarks' | null;
  meter_receipt_generated: 'Yes' | 'No' | 'Later' | 'Issue' | 'Remarks' | null;
  meter_installed: 'Yes' | 'No' | 'Later' | 'Issue' | 'Remarks' | null;
  final_payment_received: 'Yes' | 'No' | 'Later' | 'Issue' | 'Remarks' | null;
  inc_details_checked: 'Filled' | 'Not Filled' | 'Later' | 'Issue' | 'Remarks' | null;
  jir_submitted: 'Submitted' | 'Not Submitted' | 'Later' | 'Issue' | 'Remarks' | null;
  subsidy_redeemed: 'Redeem ' | 'Not Redeem' | 'Later' | 'Issue' | 'Remarks' | null;
  updated_at: string;
}

export interface Project {
  id: string;
  customerName: string;
  city: string;
  state: StateLocation;
  capacityKW: number;
  currentStepCode: string;
  workflowType: 'LOAN' | 'NON_LOAN' | 'CASH';
  surveyPaymentType?: string | null;
  executionStatus?: 'PENDING' | 'ONGOING' | 'COMPLETED';
  steps: ProjectStep[];
  callingTeamMemberName?: string | null;
  salesmanName?: string | null;
  surveyData?: {
    payment_type?: string | null;
    paymentType?: string | null;
    plant_type?: string | null;
    plantType?: string | null;
    [key: string]: any;
  };
  stepAssignments?: Record<string, string>;
  teamId?: string;
  roleAssignments?: Record<string, string>;
  clientFolder?: ProjectClientFolder;
  documents?: ProjectDocument[];
  execution?: ProjectExecution;
  quotation: {
    lineItems: QuotationLineItem[];
    systemType?: string;
    lineItemsBySystem?: Record<string, QuotationLineItem[]>;
    structureCharge: 'NORMAL' | 'HIGH' | 'CUSTOM';
    lumpSumCharge: number;
    discountPercent: number;
    isLocked: boolean;
  };
  payments: {
    totalPaid: number;
    milestones: {
      initial10: boolean;
      second80: boolean;
      final10: boolean;
    };
    bypassApproved: boolean;
  };
  pendingRequests: ApprovalRequest[];
}

export interface Lead {
  id: string;
  name: string;
  phone: string;
  email?: string;
  address?: string;
  city: string;
  teamId?: string;
  source: string;
  referredBy?: string | null;
  status: 'NEW' | 'CONTACTED' | 'QUALIFIED' | 'LOST';
  createdAt: string;
  salesPerson?: string;
}

export interface Employee {
  id: string;
  name: string;
  role: UserRole;
  city: string;
  state?: string;
  cities?: string[];
  states?: string[];
  mobile?: string;
  status: 'ACTIVE' | 'INACTIVE';
  category?: string;
  teamIds?: string[];
  agentCategories?: string[];
}

export interface AuditLog {
  id: string;
  projectId: string;
  userId: string;
  userName: string;
  action: string;
  timestamp: string;
  details: string;
}
