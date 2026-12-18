import { DueStatus, InterestMethod, LoanAppStatus, LoanStatus, PaymentMode, PaymentSubmissionStatus, RepaymentFrequency, RepaymentType, UserRole } from '../types/bachat';
import type { AppLanguage } from '../context/PreferencesContext';

/**
 * Formats integer paise into Indian Rupee format (e.g., ₹1,00,000 or ₹9,333.33)
 */
export function formatINR(paise: number, showDecimals = true): string {
  const isNeg = paise < 0;
  const absRupees = Math.abs(paise) / 100;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: showDecimals ? (paise % 100 === 0 ? 0 : 2) : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(absRupees);
  return `${isNeg ? '-' : ''}₹${formatted}`;
}

export function formatINRStrict(paise: number): string {
  const isNeg = paise < 0;
  const absRupees = Math.abs(paise) / 100;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(absRupees);
  return `${isNeg ? '-' : ''}₹${formatted}`;
}

export function rupeesToPaise(rupees: number | string): number {
  const num = typeof rupees === 'string' ? parseFloat(rupees) : rupees;
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

export function paiseToRupees(paise: number): number {
  return Number((paise / 100).toFixed(2));
}

/**
 * Converts YYYY-MM-DD to DD-MM-YYYY as required by specification
 */
export function formatDateDDMMYYYY(isoDate?: string): string {
  if (!isoDate) return '-';
  if (/^\d{2}-\d{2}-\d{4}$/.test(isoDate)) return isoDate;
  const parts = isoDate.slice(0, 10).split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

export function todayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function currentPeriodKey(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function getCurrentFinancialYear(dateStr?: string): string {
  const d = dateStr ? new Date(dateStr) : new Date();
  const year = d.getFullYear();
  const month = d.getMonth() + 1;
  if (month >= 4) {
    return `${year}-${String((year + 1) % 100).padStart(2, '0')}`;
  }
  return `${year - 1}-${String(year % 100).padStart(2, '0')}`;
}

export function getFinancialYearFromISO(isoDate: string): string {
  if (!isoDate || isoDate.length < 7) return getCurrentFinancialYear();
  const [yStr, mStr] = isoDate.split('-');
  const y = parseInt(yStr, 10);
  const m = parseInt(mStr, 10);
  if (isNaN(y) || isNaN(m)) return getCurrentFinancialYear();
  return m >= 4
    ? `${y}-${String((y + 1) % 100).padStart(2, '0')}`
    : `${y - 1}-${String(y % 100).padStart(2, '0')}`;
}

export function formatPeriodMarathi(periodKey: string): string {
  return formatPeriodLabel(periodKey, 'mr');
}

export function formatPeriodLabel(periodKey: string, lang: AppLanguage = 'mr'): string {
  const [year, month] = periodKey.split('-');
  const monthsMr: Record<string, string> = {
    '01': 'जानेवारी',
    '02': 'फेब्रुवारी',
    '03': 'मार्च',
    '04': 'एप्रिल',
    '05': 'मे',
    '06': 'जून',
    '07': 'जुलै',
    '08': 'ऑगस्ट',
    '09': 'सप्टेंबर',
    '10': 'ऑक्टोबर',
    '11': 'नोव्हेंबर',
    '12': 'डिसेंबर',
  };
  const monthsEn: Record<string, string> = {
    '01': 'January',
    '02': 'February',
    '03': 'March',
    '04': 'April',
    '05': 'May',
    '06': 'June',
    '07': 'July',
    '08': 'August',
    '09': 'September',
    '10': 'October',
    '11': 'November',
    '12': 'December',
  };
  const map = lang === 'en' ? monthsEn : monthsMr;
  return `${map[month] || month} ${year}`;
}

export function generateDocId(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`;
}

export function paymentModeToAccountType(mode: PaymentMode): 'cash' | 'bank' {
  return mode === 'cash' ? 'cash' : 'bank';
}

export const PAYMENT_MODE_LABELS: Record<PaymentMode, string> = {
  cash: 'रोख (Cash)',
  upi: 'यूपीआय (UPI)',
  bank_transfer: 'बँक ट्रान्सफर',
  other: 'इतर',
};

export const PAYMENT_MODE_LABELS_EN: Record<PaymentMode, string> = {
  cash: 'Cash',
  upi: 'UPI',
  bank_transfer: 'Bank Transfer',
  other: 'Other',
};

export function getPaymentModeLabels(lang: AppLanguage): Record<PaymentMode, string> {
  return lang === 'en' ? PAYMENT_MODE_LABELS_EN : PAYMENT_MODE_LABELS;
}

export const DUE_STATUS_LABELS: Record<DueStatus, string> = {
  paid: 'भरलेले (Paid)',
  partial: 'अंशतः (Partial)',
  pending: 'प्रलंबित (Pending)',
  overdue: 'थकीत (Overdue)',
};

export const DUE_STATUS_LABELS_EN: Record<DueStatus, string> = {
  paid: 'Paid',
  partial: 'Partial',
  pending: 'Pending',
  overdue: 'Overdue',
};

export function getDueStatusLabels(lang: AppLanguage): Record<DueStatus, string> {
  return lang === 'en' ? DUE_STATUS_LABELS_EN : DUE_STATUS_LABELS;
}

export const LOAN_APP_STATUS_LABELS: Record<LoanAppStatus, string> = {
  submitted: 'सादर (Submitted)',
  under_review: 'तपासणीत (Under Review)',
  approved: 'मंजूर (Approved)',
  rejected: 'नामंजूर (Rejected)',
  disbursed: 'वितरित (Disbursed)',
  closed: 'बंद (Closed)',
};

export const LOAN_APP_STATUS_LABELS_EN: Record<LoanAppStatus, string> = {
  submitted: 'Submitted',
  under_review: 'Under Review',
  approved: 'Approved',
  rejected: 'Rejected',
  disbursed: 'Disbursed',
  closed: 'Closed',
};

export function getLoanAppStatusLabels(lang: AppLanguage): Record<LoanAppStatus, string> {
  return lang === 'en' ? LOAN_APP_STATUS_LABELS_EN : LOAN_APP_STATUS_LABELS;
}

export const LOAN_STATUS_LABELS: Record<LoanStatus, string> = {
  active: 'सक्रिय (Active)',
  closed: 'पूर्ण बंद (Closed)',
  overdue: 'थकीत (Overdue)',
};

export const LOAN_STATUS_LABELS_EN: Record<LoanStatus, string> = {
  active: 'Active',
  closed: 'Closed',
  overdue: 'Overdue',
};

export function getLoanStatusLabels(lang: AppLanguage): Record<LoanStatus, string> {
  return lang === 'en' ? LOAN_STATUS_LABELS_EN : LOAN_STATUS_LABELS;
}

export const INTEREST_METHOD_LABELS: Record<InterestMethod, string> = {
  flat: 'सपाट व्याज (Flat)',
  reducing: 'कमी होणारी शिल्लक (Reducing Balance)',
  custom: 'सानुकूल पद्धत (Custom)',
};

export const INTEREST_METHOD_LABELS_EN: Record<InterestMethod, string> = {
  flat: 'Flat Interest',
  reducing: 'Reducing Balance',
  custom: 'Custom Method',
};

export function getInterestMethodLabels(lang: AppLanguage): Record<InterestMethod, string> {
  return lang === 'en' ? INTEREST_METHOD_LABELS_EN : INTEREST_METHOD_LABELS;
}

export const FREQUENCY_LABELS: Record<RepaymentFrequency, string> = {
  monthly: 'मासिक (Monthly)',
  biweekly: 'पाक्षिक (Bi-weekly)',
  weekly: 'साप्ताहिक (Weekly)',
};

export const FREQUENCY_LABELS_EN: Record<RepaymentFrequency, string> = {
  monthly: 'Monthly',
  biweekly: 'Bi-weekly',
  weekly: 'Weekly',
};

export function getFrequencyLabels(lang: AppLanguage): Record<RepaymentFrequency, string> {
  return lang === 'en' ? FREQUENCY_LABELS_EN : FREQUENCY_LABELS;
}

export const REPAYMENT_TYPE_LABELS: Record<RepaymentType, string> = {
  regular: 'नियमित हप्ता',
  partial: 'अंशतः परतफेड',
  advance: 'आगाऊ परतफेड',
  early_closure: 'मुदतपूर्व कर्ज बंद',
  reversal: 'उलट नोंद (Reversal)',
};

export const REPAYMENT_TYPE_LABELS_EN: Record<RepaymentType, string> = {
  regular: 'Regular Instalment',
  partial: 'Partial Repayment',
  advance: 'Advance Repayment',
  early_closure: 'Early Closure',
  reversal: 'Reversal Entry',
};

export function getRepaymentTypeLabels(lang: AppLanguage): Record<RepaymentType, string> {
  return lang === 'en' ? REPAYMENT_TYPE_LABELS_EN : REPAYMENT_TYPE_LABELS;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: 'सुपर ॲडमिन',
  staff: 'अधिकृत कर्मचारी',
  member: 'सदस्य',
};

export const ROLE_LABELS_EN: Record<UserRole, string> = {
  super_admin: 'Super Admin',
  staff: 'Authorized Staff',
  member: 'Member',
};

export function getRoleLabels(lang: AppLanguage): Record<UserRole, string> {
  return lang === 'en' ? ROLE_LABELS_EN : ROLE_LABELS;
}

export const PAYMENT_SUBMISSION_STATUS_LABELS: Record<PaymentSubmissionStatus, string> = {
  SUBMITTED: 'सादर केलेले (Submitted)',
  'UNDER VERIFICATION': 'पडताळणी सुरू (Under Verification)',
  APPROVED: 'मंजूर व जमा (Approved)',
  REJECTED: 'नाकारलेले (Rejected)',
  'CORRECTION REQUIRED': 'दुरुस्ती आवश्यक (Correction Required)',
};

export const PAYMENT_SUBMISSION_STATUS_LABELS_EN: Record<PaymentSubmissionStatus, string> = {
  SUBMITTED: 'Submitted',
  'UNDER VERIFICATION': 'Under Verification',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  'CORRECTION REQUIRED': 'Correction Required',
};

export function getPaymentSubmissionStatusLabels(lang: AppLanguage): Record<PaymentSubmissionStatus, string> {
  return lang === 'en' ? PAYMENT_SUBMISSION_STATUS_LABELS_EN : PAYMENT_SUBMISSION_STATUS_LABELS;
}

export function formatPaymentMonthLabel(periodKey: string, lang: AppLanguage = 'mr'): string {
  if (!periodKey || !/^\d{4}-\d{2}$/.test(periodKey)) return periodKey || '-';
  const base = formatPeriodLabel(periodKey, lang);
  return lang === 'en' ? `${base} Payment` : `${base} पेमेंट`;
}

