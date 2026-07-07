
import { Project, UserRole, StepStatus, AuditLog } from '../types';
import { ensureProjectSteps } from './workflowEngine';
import { ensureClientFolder } from './documentService';

export const initialProjects: Project[] = [
  ensureClientFolder({
    id: 'PRJ-2024-001',
    customerName: 'Aditya Sharma',
    city: 'Dehradun',
    state: 'Uttarakhand',
    capacityKW: 5,
    currentStepCode: 'REG',
    workflowType: 'NON_LOAN',
    steps: ensureProjectSteps({
      id: 'PRJ-2024-001',
      customerName: 'Aditya Sharma',
      city: 'Dehradun',
      state: 'Uttarakhand',
      capacityKW: 5,
      currentStepCode: 'REG',
      workflowType: 'NON_LOAN',
      steps: [],
      quotation: {
        lineItems: [
          { id: 'li1', materialId: 'm1', optionId: 'opt_m1_std', quantity: 10, price: 18000, gstPercent: 12, total: 201600 },
          { id: 'li2', materialId: 'm2', optionId: 'opt_m2_std', quantity: 1, price: 65000, gstPercent: 18, total: 76700 }
        ],
        structureCharge: 'NORMAL',
        lumpSumCharge: 0,
        discountPercent: 0,
        isLocked: false
      },
      payments: {
        totalPaid: 25000,
        milestones: {
          initial10: true,
          second80: false,
          final10: false
        },
        bypassApproved: false
      },
      pendingRequests: []
    }).map(s => ({
      ...s,
      status: s.stepCode === 'REG' ? StepStatus.YES : StepStatus.PENDING,
      updatedBy: 'System',
      updatedAt: new Date(Date.now() - 72 * 60 * 60 * 1000).toISOString(),
      documents: s.stepCode === 'REG' ? ['KYC_Aadhar.pdf', 'Prop_Paper.jpg'] : []
    })),
    quotation: {
      lineItems: [
        { id: 'li1', materialId: 'm1', optionId: 'opt_m1_std', quantity: 10, price: 18000, gstPercent: 12, total: 201600 },
        { id: 'li2', materialId: 'm2', optionId: 'opt_m2_std', quantity: 1, price: 65000, gstPercent: 18, total: 76700 }
      ],
      structureCharge: 'NORMAL',
      lumpSumCharge: 0,
      discountPercent: 0,
      isLocked: false
    },
    payments: {
      totalPaid: 25000,
      milestones: {
        initial10: true,
        second80: false,
        final10: false
      },
      bypassApproved: false
    },
    pendingRequests: [
      {
        id: 'req1',
        type: 'PAYMENT_BYPASS',
        requestedBy: 'Amit (Agent-4)',
        requestedAt: new Date().toISOString(),
        details: 'Customer is a VIP referral, requesting material dispatch before 10% payment verification.',
        status: 'PENDING'
      }
    ]
  }),
  ensureClientFolder({
    id: 'PRJ-2024-002',
    customerName: 'Meera Rajput',
    city: 'Lucknow',
    state: 'Uttar Pradesh',
    capacityKW: 10,
    currentStepCode: 'NOTARY',
    workflowType: 'LOAN',
    steps: ensureProjectSteps({
      id: 'PRJ-2024-002',
      customerName: 'Meera Rajput',
      city: 'Lucknow',
      state: 'Uttar Pradesh',
      capacityKW: 10,
      currentStepCode: 'NOTARY',
      workflowType: 'LOAN',
      steps: [],
      quotation: {
        lineItems: [],
        structureCharge: 'HIGH',
        lumpSumCharge: 5000,
        discountPercent: 5,
        isLocked: true
      },
      payments: {
        totalPaid: 0,
        milestones: {
          initial10: false,
          second80: false,
          final10: false
        },
        bypassApproved: false
      },
      pendingRequests: []
    }).map(s => {
      const isPast = ['REG', 'UPCL_PPA'].includes(s.stepCode);
      return {
        ...s,
        status: isPast ? StepStatus.YES : StepStatus.PENDING,
        updatedBy: 'Agent 2',
        updatedAt: new Date().toISOString(),
        documents: []
      };
    }),
    quotation: {
      lineItems: [],
      structureCharge: 'HIGH',
      lumpSumCharge: 5000,
      discountPercent: 5,
      isLocked: true
    },
    payments: {
      totalPaid: 0,
      milestones: {
        initial10: false,
        second80: false,
        final10: false
      },
      bypassApproved: false
    },
    pendingRequests: [
      {
        id: 'req2',
        type: 'DISCOUNT_5_10',
        requestedBy: 'Suresh (Sales)',
        requestedAt: new Date().toISOString(),
        details: 'Bulk order discount requested for multiple sites. Needs 8% final discount.',
        status: 'PENDING'
      }
    ]
  }),
  ensureClientFolder({
    id: 'PRJ-2024-003',
    customerName: 'Ravi Singh',
    city: 'Dehradun',
    state: 'Uttarakhand',
    capacityKW: 3,
    currentStepCode: 'REG_DONE',
    workflowType: 'CASH',
    steps: ensureProjectSteps({
      id: 'PRJ-2024-003',
      customerName: 'Ravi Singh',
      city: 'Dehradun',
      state: 'Uttarakhand',
      capacityKW: 3,
      currentStepCode: 'REG_DONE',
      workflowType: 'CASH',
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
        milestones: {
          initial10: false,
          second80: false,
          final10: false
        },
        bypassApproved: false
      },
      pendingRequests: []
    }).map(s => {
      const done = ['LEAD', 'CUSTOMER_INFO', 'SITE_SURVEY'].includes(s.stepCode);
      return {
        ...s,
        status: done ? StepStatus.YES : StepStatus.PENDING,
        updatedBy: done ? 'Sales' : 'System',
        updatedAt: new Date().toISOString(),
        documents: []
      };
    }),
    quotation: {
      lineItems: [],
      structureCharge: 'NORMAL',
      lumpSumCharge: 0,
      discountPercent: 0,
      isLocked: false
    },
    payments: {
      totalPaid: 0,
      milestones: {
        initial10: false,
        second80: false,
        final10: false
      },
      bypassApproved: false
    },
    pendingRequests: [],
    stepAssignments: {
      REG_DONE: 'Agent-1',
      PPA_VA_PREP: 'Agent-2',
      PAY_10: 'Accounts'
    }
  })
];

export const mockAuditLogs: AuditLog[] = [
  {
    id: 'log1',
    projectId: 'PRJ-2024-001',
    userId: 'u1',
    userName: 'John Agent',
    action: 'Document Uploaded',
    timestamp: new Date().toISOString(),
    details: 'Uploaded KYC_Aadhar.pdf for Registration step'
  }
];
