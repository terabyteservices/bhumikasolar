import { BlockingType, Project, ProjectStep, StepStatus, WorkflowStep } from '../types';

export function isStepDone(project: Project, stepCode: string): boolean {
  const step = project.steps.find(s => s.stepCode === stepCode);
  if (!step) return false;
  const status = normalizeStepStatus(step.status);
  return [StepStatus.YES, StepStatus.SUBMITTED, StepStatus.REDEEM].includes(status);
}

export type WorkflowId = 'NON_LOAN' | 'LOAN' | 'CASH';

export interface EngineWorkflowStep {
  step_code: string;
  step_name: string;
  responsible_role: string;
  allowed_statuses: StepStatus[];
  blocking_type: BlockingType;
  dependency_steps: string[];
  required_documents: string[];
  audit_required: boolean;
}

export function normalizeStepStatus(value: any): StepStatus {
  const raw = String(value ?? '').trim();
  const u = raw.toUpperCase();
  if (u === StepStatus.YES) return StepStatus.YES;
  if (u === StepStatus.NO) return StepStatus.NO;
  if (u === StepStatus.LATER) return StepStatus.LATER;
  if (u === StepStatus.ISSUE) return StepStatus.ISSUE;
  if (u === StepStatus.REMARKS) return StepStatus.REMARKS;
  if (u === StepStatus.SUBMITTED) return StepStatus.SUBMITTED;
  if (u === StepStatus.NOT_SUBMITTED) return StepStatus.NOT_SUBMITTED;
  if (u === StepStatus.REDEEM) return StepStatus.REDEEM;
  if (u === StepStatus.NOT_REDEEM) return StepStatus.NOT_REDEEM;
  if (u === StepStatus.PENDING) return StepStatus.PENDING;

  // Backend sometimes returns Title Case values.
  if (raw === 'Yes') return StepStatus.YES;
  if (raw === 'No') return StepStatus.NO;
  if (raw === 'Later') return StepStatus.LATER;
  if (raw === 'Issue') return StepStatus.ISSUE;
  if (raw === 'Remarks') return StepStatus.REMARKS;
  if (raw === 'Submitted') return StepStatus.SUBMITTED;
  if (raw === 'Not Submitted') return StepStatus.NOT_SUBMITTED;
  if (raw === 'Redeem' || raw === 'Redeemed') return StepStatus.REDEEM;
  if (raw === 'Not Redeem') return StepStatus.NOT_REDEEM;

  return StepStatus.PENDING;
}

const COMMON_INITIAL_STEPS: EngineWorkflowStep[] = [
  {
    step_code: 'lead_gen',
    step_name: 'Lead Generated & Qualified',
    responsible_role: 'Agent-1',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: [],
    required_documents: [],
    audit_required: false
  },
  {
    step_code: 'site_survey',
    step_name: 'Site Survey & Form filling',
    responsible_role: 'Sales-Person',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: ['lead_gen'],
    required_documents: ['KYC', 'Property Papers'],
    audit_required: true
  }
];

function toUiStep(s: EngineWorkflowStep): WorkflowStep {
  return {
    code: s.step_code,
    name: s.step_name,
    responsibleRole: s.responsible_role,
    allowedStatuses: s.allowed_statuses,
    blockingType: s.blocking_type,
    dependencies: s.dependency_steps,
    requiredDocuments: s.required_documents,
    isAuditRequired: s.audit_required
  };
}

const UNIFIED_WORKFLOW_STEPS: EngineWorkflowStep[] = [
  {
    step_code: 'lead_gen',
    step_name: 'LEAD GEN',
    responsible_role: 'Agent-1',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: [],
    required_documents: [],
    audit_required: false
  },
  {
    step_code: 'site_survey',
    step_name: 'SITE SURVEY',
    responsible_role: 'Sales-Person',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: ['lead_gen'],
    required_documents: ['KYC', 'Property Papers'],
    audit_required: true
  },
  {
    step_code: 'registration',
    step_name: 'REGISTRATION',
    responsible_role: 'Agent-1',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: ['site_survey'],
    required_documents: ['Portal_Screenshot'],
    audit_required: true
  },
  {
    step_code: 'ppa_prepare',
    step_name: 'PPA/VA',
    responsible_role: 'Agent-2',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.GREEN,
    dependency_steps: ['registration'],
    required_documents: ['PPA_Draft'],
    audit_required: true
  },
  {
    step_code: 'ppa_notary',
    step_name: 'PPA/VA',
    responsible_role: 'Agent-3',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.GREEN,
    dependency_steps: ['ppa_prepare'],
    required_documents: ['Notarized_PPA'],
    audit_required: true
  },
  {
    step_code: 'va_portal_upload',
    step_name: 'VA/PPA Portal Upload',
    responsible_role: 'Agent-1',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.GREEN,
    dependency_steps: ['ppa_notary'],
    required_documents: ['VA_Portal_Screenshot'],
    audit_required: true
  },
  {
    step_code: 'ppa_signed_upcl',
    step_name: 'PPA SIGNED UPCL',
    responsible_role: 'Agent-3',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: ['ppa_notary'],
    required_documents: ['UPCL_PPA_Signed'],
    audit_required: true
  },
  {
    step_code: 'ppa_saved_drive',
    step_name: 'PPA SAVED DRIVE',
    responsible_role: 'Agent-2',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: ['ppa_signed_upcl'],
    required_documents: ['PPA_Filed'],
    audit_required: true
  },
  {
    step_code: 'advance_10',
    step_name: 'ADVANCE 10 VERIFIED',
    responsible_role: 'Agent-4',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: ['site_survey'],
    required_documents: ['Payment_Receipt'],
    audit_required: true
  },
  {
    step_code: 'meter_paper_ready',
    step_name: 'METER PAPER READY',
    responsible_role: 'Agent-2',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.GREEN,
    dependency_steps: ['ppa_saved_drive'],
    required_documents: ['Meter_Papers'],
    audit_required: true
  },
  {
    step_code: 'material_dispatch',
    step_name: 'MATERIAL DISPATCH',
    responsible_role: 'Agent-5',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: ['ppa_saved_drive'],
    required_documents: ['Delivery_Challan'],
    audit_required: true
  },
  {
    step_code: 'accounts_material',
    step_name: 'ACCOUNTS MATERIAL',
    responsible_role: 'Agent-4',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.GREEN,
    dependency_steps: ['material_dispatch'],
    required_documents: [],
    audit_required: true
  },
  {
    step_code: 'plant_install',
    step_name: 'PLANT INSTALL',
    responsible_role: 'Agent-5',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: ['material_dispatch'],
    required_documents: ['Install_Photo'],
    audit_required: true
  },
  {
    step_code: 'plant_inspection',
    step_name: 'PLANT INSPECTION',
    responsible_role: 'Agent-5',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: ['plant_install'],
    required_documents: ['Inspection_Photos'],
    audit_required: true
  },
  {
    step_code: 'meter_receipt',
    step_name: 'METER RECEIPT',
    responsible_role: 'Agent-3',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: ['meter_paper_ready'],
    required_documents: ['Meter_Receipt'],
    audit_required: true
  },
  {
    step_code: 'meter_install',
    step_name: 'METER INSTALLED',
    responsible_role: 'Agent-3',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: ['meter_receipt'],
    required_documents: ['Meter_Install_Photo'],
    audit_required: true
  },
  {
    step_code: 'final_payment',
    step_name: 'FINAL PAYMENT',
    responsible_role: 'Agent-4',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: ['meter_install'],
    required_documents: ['Final_Payment_Proof'],
    audit_required: true
  },
  {
    step_code: 'jir_details',
    step_name: 'JIR DETAILS',
    responsible_role: 'Agent-6',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: ['meter_install'],
    required_documents: [],
    audit_required: true
  },
  {
    step_code: 'jir_submit',
    step_name: 'JIR SUBMISSION',
    responsible_role: 'Agent-6',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: ['jir_details'],
    required_documents: ['JIR_Document'],
    audit_required: true
  },
  {
    step_code: 'subsidy_redeem',
    step_name: 'SUBSIDY REDEEM',
    responsible_role: 'Agent-6',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: ['jir_submit'],
    required_documents: ['Subsidy_Proof'],
    audit_required: true
  }
];

const CASH_WORKFLOW_STEPS: EngineWorkflowStep[] = [
  {
    step_code: 'lead_gen',
    step_name: 'LEAD GEN',
    responsible_role: 'Calling-Team',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: [],
    required_documents: [],
    audit_required: false
  },
  {
    step_code: 'site_survey',
    step_name: 'SITE SURVEY',
    responsible_role: 'Sales-Person',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: ['lead_gen'],
    required_documents: ['KYC'],
    audit_required: true
  },
  {
    step_code: 'advance_10',
    step_name: 'ADVANCE 10 VERIFIED',
    responsible_role: 'Accounts',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE, StepStatus.REMARKS],
    blocking_type: BlockingType.RED,
    dependency_steps: ['site_survey'],
    required_documents: ['Payment_Receipt'],
    audit_required: true
  },
  {
    step_code: 'registration',
    step_name: 'REGISTRATION',
    responsible_role: 'Agent-1',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: ['advance_10'],
    required_documents: ['Portal_Screenshot'],
    audit_required: true
  },
  {
    step_code: 'ppa_prepare',
    step_name: 'PPA / VA Document Prepared',
    responsible_role: 'Agent-2',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.GREEN,
    dependency_steps: ['registration'],
    required_documents: ['PPA_Draft'],
    audit_required: true
  },
  {
    step_code: 'ppa_notary',
    step_name: 'PPA / VA Notary + Sign Done',
    responsible_role: 'Agent-3',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.GREEN,
    dependency_steps: ['ppa_prepare'],
    required_documents: ['Notarized_PPA'],
    audit_required: true
  },
  {
    step_code: 'va_portal_upload',
    step_name: 'VA Portal Uploaded',
    responsible_role: 'Agent-1',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.GREEN,
    dependency_steps: ['ppa_notary'],
    required_documents: ['VA_Portal_Screenshot'],
    audit_required: true
  },
  {
    step_code: 'ppa_signed_upcl',
    step_name: 'PPA SIGNED UPCL',
    responsible_role: 'Agent-3',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: ['va_portal_upload'],
    required_documents: ['UPCL_PPA_Signed'],
    audit_required: true
  },
  {
    step_code: 'ppa_saved_drive',
    step_name: 'PPA SAVED DRIVE',
    responsible_role: 'Agent-2',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: ['ppa_signed_upcl'],
    required_documents: ['PPA_Filed'],
    audit_required: true
  },
  {
    step_code: 'cash_verify_10',
    step_name: 'ADVANCE VERIFY 10',
    responsible_role: 'Accounts',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE, StepStatus.REMARKS],
    blocking_type: BlockingType.RED,
    dependency_steps: ['advance_10'],
    required_documents: ['Payment_Receipt'],
    audit_required: true
  },
  {
    step_code: 'meter_paper_ready',
    step_name: 'METER PAPER READY',
    responsible_role: 'Agent-2',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.GREEN,
    dependency_steps: ['ppa_saved_drive', 'cash_verify_10'],
    required_documents: ['Meter_Papers'],
    audit_required: true
  },
  {
    step_code: 'material_dispatch',
    step_name: 'MATERIAL DISPATCH',
    responsible_role: 'Agent-5',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: ['ppa_saved_drive', 'cash_verify_10'],
    required_documents: ['Delivery_Challan'],
    audit_required: true
  },
  {
    step_code: 'payment_80',
    step_name: 'PAYMENT 80',
    responsible_role: 'Accounts',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE, StepStatus.REMARKS],
    blocking_type: BlockingType.RED,
    dependency_steps: ['cash_verify_10'],
    required_documents: ['Payment_Receipt'],
    audit_required: true
  },
  {
    step_code: 'special_approval',
    step_name: 'SPECIAL APPROVAL',
    responsible_role: 'Manager',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.GREEN,
    dependency_steps: ['payment_80'],
    required_documents: [],
    audit_required: true
  },
  {
    step_code: 'plant_install',
    step_name: 'PLANT INSTALL',
    responsible_role: 'Agent-5',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: ['material_dispatch'],
    required_documents: ['Install_Photo'],
    audit_required: true
  },
  {
    step_code: 'plant_inspection',
    step_name: 'PLANT INSPECTION',
    responsible_role: 'Agent-5',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: ['plant_install'],
    required_documents: ['Inspection_Photos'],
    audit_required: true
  },
  {
    step_code: 'meter_receipt',
    step_name: 'METER RECEIPT',
    responsible_role: 'Agent-3',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: ['meter_paper_ready'],
    required_documents: ['Meter_Receipt'],
    audit_required: true
  },
  {
    step_code: 'meter_install',
    step_name: 'METER INSTALLED',
    responsible_role: 'Agent-3',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: ['meter_receipt'],
    required_documents: ['Meter_Install_Photo'],
    audit_required: true
  },
  {
    step_code: 'final_payment',
    step_name: 'FINAL PAYMENT',
    responsible_role: 'Accounts',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE, StepStatus.REMARKS],
    blocking_type: BlockingType.RED,
    dependency_steps: [],
    required_documents: ['Final_Payment_Proof'],
    audit_required: true
  },
  {
    step_code: 'jir_details',
    step_name: 'INC CHECK',
    responsible_role: 'Agent-6',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: ['meter_install', 'final_payment'],
    required_documents: [],
    audit_required: true
  },
  {
    step_code: 'jir_submit',
    step_name: 'JIR SUBMISSION',
    responsible_role: 'Agent-6',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: ['jir_details'],
    required_documents: ['JIR_Document'],
    audit_required: true
  },
  {
    step_code: 'subsidy_redeem',
    step_name: 'SUBSIDY REDEEM',
    responsible_role: 'Agent-6',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: ['jir_submit'],
    required_documents: ['Subsidy_Proof'],
    audit_required: true
  }
];

const LOAN_WORKFLOW_STEPS: EngineWorkflowStep[] = [
  {
    step_code: 'lead_gen',
    step_name: 'LEAD GEN',
    responsible_role: 'Calling-Team',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: [],
    required_documents: [],
    audit_required: false
  },
  {
    step_code: 'site_survey',
    step_name: 'SITE SURVEY',
    responsible_role: 'Sales-Person',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: ['lead_gen'],
    required_documents: ['KYC'],
    audit_required: true
  },
  {
    step_code: 'advance_10',
    step_name: 'ADVANCE 10 VERIFIED',
    responsible_role: 'Accounts',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE, StepStatus.REMARKS],
    blocking_type: BlockingType.RED,
    dependency_steps: ['site_survey'],
    required_documents: ['Payment_Receipt'],
    audit_required: true
  },
  {
    step_code: 'registration',
    step_name: 'REGISTRATION',
    responsible_role: 'Agent-1',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: ['advance_10'],
    required_documents: ['Portal_Screenshot'],
    audit_required: true
  },
  {
    step_code: 'loan_disbursement_60',
    step_name: 'LOAN DISBURSEMENT 60',
    responsible_role: 'Agent-1',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: ['registration'],
    required_documents: ['Disbursement_Proof'],
    audit_required: true
  },
  {
    step_code: 'ppa_prepare',
    step_name: 'PPA / VA Document Prepared',
    responsible_role: 'Agent-2',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.GREEN,
    dependency_steps: ['loan_disbursement_60'],
    required_documents: ['PPA_Draft'],
    audit_required: true
  },
  {
    step_code: 'ppa_notary',
    step_name: 'PPA / VA Notary + Sign Done',
    responsible_role: 'Agent-3',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.GREEN,
    dependency_steps: ['ppa_prepare'],
    required_documents: ['Notarized_PPA'],
    audit_required: true
  },
  {
    step_code: 'va_portal_upload',
    step_name: 'VA/PPA Portal Upload',
    responsible_role: 'Agent-1',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.GREEN,
    dependency_steps: ['ppa_notary'],
    required_documents: ['VA_Portal_Screenshot'],
    audit_required: true
  },
  {
    step_code: 'ppa_signed_upcl',
    step_name: 'PPA SIGNED UPCL',
    responsible_role: 'Agent-3',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: ['va_portal_upload'],
    required_documents: ['UPCL_PPA_Signed'],
    audit_required: true
  },
  {
    step_code: 'ppa_saved_drive',
    step_name: 'PPA SAVED DRIVE',
    responsible_role: 'Agent-2',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: ['ppa_signed_upcl'],
    required_documents: ['PPA_Filed'],
    audit_required: true
  },
  {
    step_code: 'meter_paper_ready',
    step_name: 'METER PAPER READY',
    responsible_role: 'Agent-2',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.GREEN,
    dependency_steps: ['ppa_saved_drive'],
    required_documents: ['Meter_Papers'],
    audit_required: true
  },
  {
    step_code: 'material_dispatch',
    step_name: 'MATERIAL DISPATCH',
    responsible_role: 'Agent-5',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: ['ppa_saved_drive'],
    required_documents: ['Delivery_Challan'],
    audit_required: true
  },
  {
    step_code: 'loan_second_installment',
    step_name: 'LOAN SECOND INSTALLMENT',
    responsible_role: 'Accounts',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE, StepStatus.REMARKS],
    blocking_type: BlockingType.RED,
    dependency_steps: ['loan_disbursement_60'],
    required_documents: ['Payment_Receipt'],
    audit_required: true
  },
  {
    step_code: 'plant_install',
    step_name: 'PLANT INSTALL',
    responsible_role: 'Agent-5',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: ['material_dispatch'],
    required_documents: ['Install_Photo'],
    audit_required: true
  },
  {
    step_code: 'plant_inspection',
    step_name: 'PLANT INSPECTION',
    responsible_role: 'Agent-5',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: ['plant_install'],
    required_documents: ['Inspection_Photos'],
    audit_required: true
  },
  {
    step_code: 'meter_receipt',
    step_name: 'METER RECEIPT',
    responsible_role: 'Agent-3',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: ['plant_inspection'],
    required_documents: ['Meter_Receipt'],
    audit_required: true
  },
  {
    step_code: 'meter_install',
    step_name: 'METER INSTALLED',
    responsible_role: 'Agent-3',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: ['meter_receipt'],
    required_documents: ['Meter_Install_Photo'],
    audit_required: true
  },
  {
    step_code: 'jir_details',
    step_name: 'INC Checked',
    responsible_role: 'Agent-6',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: ['meter_install'],
    required_documents: [],
    audit_required: true
  },
  {
    step_code: 'loan_payment_30',
    step_name: 'LOAN PAYMENT 30',
    responsible_role: 'Accounts',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE, StepStatus.REMARKS],
    blocking_type: BlockingType.RED,
    dependency_steps: ['loan_second_installment'],
    required_documents: ['Payment_Receipt'],
    audit_required: true
  },
  {
    step_code: 'jir_submit',
    step_name: 'JIR SUBMISSION',
    responsible_role: 'Agent-6',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: ['jir_details'],
    required_documents: ['JIR_Document'],
    audit_required: true
  },
  {
    step_code: 'final_payment',
    step_name: 'FINAL PAYMENT',
    responsible_role: 'Accounts',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE, StepStatus.REMARKS],
    blocking_type: BlockingType.RED,
    dependency_steps: ['loan_payment_30'],
    required_documents: ['Final_Payment_Proof'],
    audit_required: true
  },
  {
    step_code: 'subsidy_redeem',
    step_name: 'SUBSIDY REDEEM',
    responsible_role: 'Agent-6',
    allowed_statuses: [StepStatus.YES, StepStatus.NO, StepStatus.LATER, StepStatus.ISSUE],
    blocking_type: BlockingType.RED,
    dependency_steps: ['jir_submit'],
    required_documents: ['Subsidy_Proof'],
    audit_required: true
  }
];

export function getWorkflowSteps(workflowType: Project['workflowType']): WorkflowStep[] {
  if (workflowType === 'LOAN') return LOAN_WORKFLOW_STEPS.map(toUiStep);
  if (workflowType === 'CASH') return CASH_WORKFLOW_STEPS.map(toUiStep);
  return UNIFIED_WORKFLOW_STEPS.map(toUiStep);
}

export function getWorkflowStepsForProject(project: Project): WorkflowStep[] {
  const plantType = String(project?.surveyData?.plant_type || project?.surveyData?.plantType || '').trim();
  if (!plantType) {
    return COMMON_INITIAL_STEPS.map(toUiStep);
  }

  // Short Workflow for Street Light & Water Heater
  if (['street light', 'water heater'].includes(plantType.toLowerCase())) {
    return UNIFIED_WORKFLOW_STEPS.filter(s => ['lead_gen', 'site_survey'].includes(s.step_code)).map(toUiStep);
  }

  const paymentType = String(project?.surveyData?.payment_type || project?.surveyData?.paymentType || '').trim().toUpperCase();
  if (paymentType === 'LOAN') return LOAN_WORKFLOW_STEPS.map(toUiStep);
  if (paymentType === 'CASH') {
    const p80 = project.steps?.find(s => s.stepCode === 'payment_80');
    const is80Done = normalizeStepStatus(p80?.status) === StepStatus.YES;

    const spec = project.steps?.find(s => s.stepCode === 'special_approval');
    const specStatus = normalizeStepStatus(spec?.status);
    const hasApprovalDecision = specStatus !== StepStatus.PENDING;

    // If 80% is done, hide special_approval
    // Keep it visible if a Manager decision already exists (APPROVED/REJECTED/etc.), even if 80% is now YES.
    if (is80Done && !hasApprovalDecision) {
      return CASH_WORKFLOW_STEPS.filter(s => s.step_code !== 'special_approval').map(toUiStep);
    }
    return CASH_WORKFLOW_STEPS.map(toUiStep);
  }

  return getWorkflowSteps(project.workflowType);
}

export function ensureProjectSteps(project: Project): ProjectStep[] {
  const defs = getWorkflowStepsForProject(project);
  const now = new Date().toISOString();

  return defs.map(def => {
    const existing = project.steps.find(s => s.stepCode === def.code);
    if (existing) return existing;
    return {
      stepCode: def.code,
      status: StepStatus.PENDING,
      updatedBy: 'System',
      updatedAt: now,
      documents: []
    };
  });
}

export function isStepLocked(project: Project, stepCode: string): boolean {
  const defs = getWorkflowStepsForProject(project);
  const def = defs.find(s => s.code === stepCode);
  if (!def) return false;

  const idx = defs.findIndex(s => s.code === stepCode);

  const paymentType = String(project?.surveyData?.payment_type || project?.surveyData?.paymentType || '').trim().toUpperCase();

  // Special Logic for Agent 5 Installation branch (Cash)
  if (stepCode === 'plant_install' && paymentType === 'CASH') {
    const p80 = project.steps?.find(s => s.stepCode === 'payment_80');
    const spec = project.steps?.find(s => s.stepCode === 'special_approval');
    const is80Done = normalizeStepStatus(p80?.status) === StepStatus.YES;
    const isApproved = normalizeStepStatus(spec?.status) === StepStatus.YES;

    if (is80Done || isApproved) {
      // Must also have material dispatched
      const mat = project.steps?.find(s => s.stepCode === 'material_dispatch');
      if (!mat || normalizeStepStatus(mat.status) !== StepStatus.YES) return true;

      return false; // Unlocked
    }
    return true; // Locked if neither 80% nor Special Approval is done
  }

  if (paymentType === 'CASH') {
    const p80 = project.steps?.find(s => s.stepCode === 'payment_80');
    const p80Status = normalizeStepStatus(p80?.status);
    const is80Done = p80Status === StepStatus.YES;
    const is80Negative = [StepStatus.NO, StepStatus.ISSUE, StepStatus.LATER].includes(p80Status);

    if (stepCode === 'special_approval') {
      // Manager Approval is ONLY required if 80% is NO, ISSUE, or LATER
      // If 80% is YES, it's locked/hidden.
      if (is80Done) return true; 
      return !is80Negative; // Locked if not negative (e.g. Pending)
    }

    if (stepCode === 'final_payment') {
      // Final Payment condition:
      // 1. If 80% is YES -> Opens directly
      // 2. If 80% was NO/ISSUE/LATER -> Requires Special Approval AND 80% re-updated to RECEIVED
      
      const isReceived = p80?.remarks?.toUpperCase() === 'RECEIVED';
      const isApproved = isStepDone(project, 'special_approval');

      // DEBUG LOGGING
      console.log('[isStepLocked] final_payment DEBUG:', {
        projectId: project.id,
        paymentType,
        p80Status: p80?.status,
        p80Remarks: p80?.remarks,
        is80Done,
        is80Negative,
        isReceived,
        isApproved,
        willLock: is80Done ? false : (is80Negative || isReceived) ? !(isApproved && isReceived) : true
      });

      if (is80Done) return false; // Unlocked if 80% YES
      
      // If 80% was not YES initially, it needs BOTH approval AND re-update to RECEIVED
      if (is80Negative || isReceived) {
        return !(isApproved && isReceived);
      }
      
      return true; // Locked otherwise
    }
  }

  // Default: check if dependencies are done
  return def.code !== 'lead_gen' && def.dependencies.some(depCode => {
    const step = project.steps.find(s => s.stepCode === depCode);
    return !step || normalizeStepStatus(step.status) !== StepStatus.YES;
  });
}

export const normalizeRole = (r: string) => String(r || '').trim().toUpperCase().replace(/-/g, '_');

export function canEditStep(project: Project, stepCode: string, actorRole: string): boolean {
  const defs = getWorkflowStepsForProject(project);
  const stepDef = defs.find(s => s.code === stepCode);
  if (!stepDef) return false;

  if (isStepLocked(project, stepCode)) return false;

  // Use dash-style matching for consistency
  const assigned = project.stepAssignments?.[stepCode];
  const role = assigned || stepDef.responsibleRole;

  return normalizeRole(role) === normalizeRole(actorRole);
}
