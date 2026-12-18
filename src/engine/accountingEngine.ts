import type {
  CashBankTransaction,
  GroupSettings,
  Loan,
  LoanApplication,
  LoanRepayment,
  Member,
  MonthlySavingsDue,
  RepaymentScheduleItem,
  SavingsTransaction,
} from '../types/bachat.ts';

export interface FinancialSummary {
  totalMembers: number;
  activeMembers: number;
  totalSavingsCollectedPaise: number;
  totalPendingSavingsPaise: number;
  totalLoansDisbursedPaise: number;
  totalPrincipalRecoveredPaise: number;
  totalInterestCollectedPaise: number;
  outstandingLoanPrincipalPaise: number;
  outstandingInterestPaise: number;
  otherReceiptsPaise: number;
  otherPaymentsPaise: number;
  openingCashPaise: number;
  openingBankPaise: number;
  availableCashPaise: number;
  availableBankPaise: number;
  totalGroupFundsPaise: number;
  formulaFundsPaise: number;
  reconciliationDiffPaise: number;
  isReconciled: boolean;
  pendingLoanApplicationsCount: number;
  upcomingRepaymentsCount: number;
  overdueRepaymentsCount: number;
}

/**
 * Computes complete group accounting metrics strictly from database records.
 * Accounting Rules:
 * - Only actual received amounts count as savings collected (unpaid dues excluded from cash).
 * - Loan disbursement is NOT an expense (asset outflow from cash/bank to loan receivable).
 * - Principal recovery is NOT income.
 * - Interest collection IS group income.
 * - Available Funds = Opening + Actual Savings + Principal Recovered + Interest Collected + Other Receipts - Loan Disbursements - Other Payments.
 */
export function computeFinancialSummary(params: {
  settings: GroupSettings | null;
  members: Member[];
  dues: MonthlySavingsDue[];
  savingsTxs: SavingsTransaction[];
  loanApps: LoanApplication[];
  loans: Loan[];
  schedules: RepaymentScheduleItem[];
  repayments: LoanRepayment[];
  cashBankTxs: CashBankTransaction[];
  todayISO: string;
}): FinancialSummary {
  const {
    settings,
    members,
    dues,
    savingsTxs,
    loanApps,
    loans,
    schedules,
    repayments,
    cashBankTxs,
    todayISO,
  } = params;

  const totalMembers = members.length;
  const activeMembers = members.filter((m) => m.status === 'active').length;

  // Net actual savings collected (collections positive, reversals negative)
  const totalSavingsCollectedPaise = savingsTxs.reduce((sum, tx) => sum + tx.amountPaise, 0);

  // Pending / Overdue unpaid dues (NOT included in cash!)
  const totalPendingSavingsPaise = dues.reduce((sum, d) => {
    const unpaid = Math.max(0, d.expectedPaise - d.paidPaise);
    return sum + unpaid;
  }, 0);

  const totalLoansDisbursedPaise = loans.reduce((sum, l) => sum + l.principalPaise, 0);
  const totalPrincipalRecoveredPaise = repayments.reduce((sum, r) => sum + r.principalAllocatedPaise, 0);
  const totalInterestCollectedPaise = repayments.reduce((sum, r) => sum + r.interestAllocatedPaise, 0);

  const outstandingLoanPrincipalPaise = loans.reduce((sum, l) => sum + l.outstandingPrincipalPaise, 0);
  const outstandingInterestPaise = loans.reduce((sum, l) => sum + l.outstandingInterestPaise, 0);

  const openingCashPaise = settings?.openingCashPaise ?? 0;
  const openingBankPaise = settings?.openingBankPaise ?? 0;

  let cashIn = openingCashPaise;
  let cashOut = 0;
  let bankIn = openingBankPaise;
  let bankOut = 0;
  let otherReceiptsPaise = 0;
  let otherPaymentsPaise = 0;

  for (const tx of cashBankTxs) {
    if (tx.category === 'other_receipt') {
      otherReceiptsPaise += tx.direction === 'inflow' ? tx.amountPaise : -tx.amountPaise;
    } else if (tx.category === 'other_payment') {
      otherPaymentsPaise += tx.direction === 'outflow' ? tx.amountPaise : -tx.amountPaise;
    }

    if (tx.accountType === 'cash') {
      if (tx.direction === 'inflow') cashIn += tx.amountPaise;
      else cashOut += tx.amountPaise;
    } else {
      if (tx.direction === 'inflow') bankIn += tx.amountPaise;
      else bankOut += tx.amountPaise;
    }
  }

  const availableCashPaise = cashIn - cashOut;
  const availableBankPaise = bankIn - bankOut;
  const totalGroupFundsPaise = availableCashPaise + availableBankPaise;

  const formulaFundsPaise =
    openingCashPaise +
    openingBankPaise +
    totalSavingsCollectedPaise +
    totalPrincipalRecoveredPaise +
    totalInterestCollectedPaise +
    otherReceiptsPaise -
    totalLoansDisbursedPaise -
    otherPaymentsPaise;

  const reconciliationDiffPaise = totalGroupFundsPaise - formulaFundsPaise;
  const isReconciled = reconciliationDiffPaise === 0;

  const pendingLoanApplicationsCount = loanApps.filter(
    (a) => a.status === 'submitted' || a.status === 'under_review'
  ).length;

  // Upcoming within next 14 days
  const next14Date = new Date(todayISO);
  next14Date.setDate(next14Date.getDate() + 14);
  const next14ISO = next14Date.toISOString().slice(0, 10);

  const upcomingRepaymentsCount = schedules.filter(
    (s) => s.status !== 'paid' && s.dueDate >= todayISO && s.dueDate <= next14ISO
  ).length;

  const overdueRepaymentsCount = schedules.filter(
    (s) => s.status !== 'paid' && s.dueDate < todayISO
  ).length;

  return {
    totalMembers,
    activeMembers,
    totalSavingsCollectedPaise,
    totalPendingSavingsPaise,
    totalLoansDisbursedPaise,
    totalPrincipalRecoveredPaise,
    totalInterestCollectedPaise,
    outstandingLoanPrincipalPaise,
    outstandingInterestPaise,
    otherReceiptsPaise,
    otherPaymentsPaise,
    openingCashPaise,
    openingBankPaise,
    availableCashPaise,
    availableBankPaise,
    totalGroupFundsPaise,
    formulaFundsPaise,
    reconciliationDiffPaise,
    isReconciled,
    pendingLoanApplicationsCount,
    upcomingRepaymentsCount,
    overdueRepaymentsCount,
  };
}
