import { Project, QuotationLineItem } from '../types';
import { STRUCTURE_ADJUSTMENTS, SUBSIDY_DATA } from '../constants';

function round2(n: number): number {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export function calculateLineTotal(item: Pick<QuotationLineItem, 'price' | 'quantity' | 'gstPercent'>): number {
  const base = round2(item.price * item.quantity);
  const total = round2(base * (1 + item.gstPercent / 100));
  return total;
}

export function calculateLineBase(item: Pick<QuotationLineItem, 'price' | 'quantity'>): number {
  return round2(item.price * item.quantity);
}

export function calculateLineGstAmount(item: Pick<QuotationLineItem, 'price' | 'quantity' | 'gstPercent'>): number {
  const base = calculateLineBase(item);
  return round2(base * (item.gstPercent / 100));
}

export function getActiveQuotationLineItems(project: Project): QuotationLineItem[] {
  const st = project.quotation.systemType;
  const by = project.quotation.lineItemsBySystem || {};
  if (st && Array.isArray((by as any)[st])) {
    return (by as any)[st] as QuotationLineItem[];
  }
  return project.quotation.lineItems || [];
}

export function calculateQuotationTotals(project: Project) {
  const activeItems = getActiveQuotationLineItems(project);

  const lineItemsBaseTotal = round2(activeItems.reduce((acc, item) => acc + calculateLineBase(item), 0));
  const lineItemsGstTotal = round2(activeItems.reduce((acc, item) => acc + calculateLineGstAmount(item), 0));
  const lineItemsTotal = round2(activeItems.reduce((acc, item) => acc + round2(item.total), 0));

  const structureAdjustment = STRUCTURE_ADJUSTMENTS[project.quotation.structureCharge];
  const lumpSumCharge = project.quotation.lumpSumCharge;

  const finalDealAmount = round2(lineItemsTotal + structureAdjustment + lumpSumCharge);

  const plantType = project.surveyData?.plantType || project.surveyData?.plant_type || 'On-Grid';
  const applicationType = project.surveyData?.applicationType || project.surveyData?.application_type || 'Residential';
  const isEligible = (plantType === 'On-Grid' || plantType === 'Hybrid') && applicationType === 'Residential';

  const subsidy = SUBSIDY_DATA[project.state];
  const totalSubsidy = isEligible 
    ? round2(Number(subsidy?.central || 0) + Number(subsidy?.state || 0))
    : 0;

  const netPayable = round2(finalDealAmount - totalSubsidy);

  const initial10 = Math.round(finalDealAmount * 0.1);
  const second80 = Math.round(finalDealAmount * 0.8);
  const final10 = Math.max(0, Math.round(finalDealAmount - initial10 - second80));

  return {
    lineItemsTotal,
    lineItemsBaseTotal,
    lineItemsGstTotal,
    structureAdjustment,
    lumpSumCharge,
    finalDealAmount,
    subsidy,
    totalSubsidy,
    netPayable,
    milestones: {
      initial10,
      second80,
      final10
    }
  };
}
