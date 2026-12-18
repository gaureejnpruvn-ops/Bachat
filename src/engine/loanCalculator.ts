import Decimal from 'decimal.js';
import type { InterestMethod, Loan, RepaymentFrequency, RepaymentScheduleItem, RepaymentType } from '../types/bachat.ts';

Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP });

export interface LoanScheduleInput {
  principalPaise: number;
  annualInterestRate: number; // e.g., 12 for 12% p.a.
  monthlyInterestRate?: number; // optional custom monthly rate
  tenureCount: number; // number of instalments
  interestMethod: InterestMethod;
  repaymentFrequency: RepaymentFrequency;
  firstRepaymentDate: string; // YYYY-MM-DD
  customEmiPaise?: number; // optional for custom method
}

export interface GeneratedScheduleRow {
  installmentNo: number;
  dueDate: string;
  openingPrincipalPaise: number;
  principalDuePaise: number;
  interestDuePaise: number;
  totalDuePaise: number;
  closingPrincipalPaise: number;
}

export interface LoanCalculationResult {
  emiPaise: number;
  totalInterestPaise: number;
  totalPayablePaise: number;
  effectiveMonthlyRate: number;
  schedule: GeneratedScheduleRow[];
}

export function addPeriodToISODate(isoDate: string, periodsToAdd: number, frequency: RepaymentFrequency): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (frequency === 'monthly') {
    const targetMonth = date.getUTCMonth() + periodsToAdd;
    const result = new Date(Date.UTC(date.getUTCFullYear(), targetMonth, 1));
    const lastDayOfMonth = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
    result.setUTCDate(Math.min(d, lastDayOfMonth));
    return result.toISOString().slice(0, 10);
  }
  const days = frequency === 'biweekly' ? periodsToAdd * 14 : periodsToAdd * 7;
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function getPeriodsPerYear(frequency: RepaymentFrequency): number {
  if (frequency === 'weekly') return 52;
  if (frequency === 'biweekly') return 26;
  return 12;
}

/**
 * Exact integer-paise & Decimal.js loan schedule generator.
 * Prevents rounding drift by reconciling final instalment against remaining principal/interest.
 */
export function calculateLoanSchedule(input: LoanScheduleInput): LoanCalculationResult {
  const P = new Decimal(input.principalPaise);
  const n = Math.max(1, Math.floor(input.tenureCount));
  const periodsPerYear = getPeriodsPerYear(input.repaymentFrequency);

  const annualRate = new Decimal(input.annualInterestRate || 0);
  const effectiveMonthlyRate =
    input.monthlyInterestRate !== undefined && input.monthlyInterestRate > 0
      ? input.monthlyInterestRate
      : annualRate.div(12).toNumber();

  const periodRate =
    input.interestMethod === 'custom' && input.monthlyInterestRate !== undefined && input.repaymentFrequency === 'monthly'
      ? new Decimal(input.monthlyInterestRate).div(100)
      : annualRate.div(100).div(periodsPerYear);

  const schedule: GeneratedScheduleRow[] = [];

  if (input.interestMethod === 'flat') {
    // Flat interest: Total Interest = P * (annualRate/100) * (n / periodsPerYear)
    const totalInterestDec =
      input.monthlyInterestRate !== undefined && input.monthlyInterestRate > 0 && input.repaymentFrequency === 'monthly'
        ? P.mul(new Decimal(input.monthlyInterestRate).div(100)).mul(n)
        : P.mul(annualRate.div(100)).mul(new Decimal(n).div(periodsPerYear));

    const totalInterestPaise = Math.round(totalInterestDec.toNumber());
    const totalPayablePaise = input.principalPaise + totalInterestPaise;
    const baseEmi = Math.round(totalPayablePaise / n);

    const basePrincipal = Math.floor(input.principalPaise / n);
    const baseInterest = Math.floor(totalInterestPaise / n);

    let remainingPrincipal = input.principalPaise;
    let remainingInterest = totalInterestPaise;

    for (let i = 1; i <= n; i++) {
      const isLast = i === n;
      const principalDue = isLast ? remainingPrincipal : basePrincipal;
      const interestDue = isLast ? remainingInterest : baseInterest;
      const opening = remainingPrincipal;
      const closing = opening - principalDue;

      schedule.push({
        installmentNo: i,
        dueDate: addPeriodToISODate(input.firstRepaymentDate, i - 1, input.repaymentFrequency),
        openingPrincipalPaise: opening,
        principalDuePaise: principalDue,
        interestDuePaise: interestDue,
        totalDuePaise: principalDue + interestDue,
        closingPrincipalPaise: closing,
      });

      remainingPrincipal -= principalDue;
      remainingInterest -= interestDue;
    }

    return {
      emiPaise: baseEmi,
      totalInterestPaise,
      totalPayablePaise,
      effectiveMonthlyRate,
      schedule,
    };
  }

  if (input.interestMethod === 'reducing') {
    let emiDec: Decimal;
    if (periodRate.eq(0)) {
      emiDec = P.div(n);
    } else {
      const onePlusR = periodRate.plus(1);
      const factor = onePlusR.pow(n);
      emiDec = P.mul(periodRate).mul(factor).div(factor.minus(1));
    }
    const baseEmiPaise = Math.round(emiDec.toNumber());

    let remainingPrincipal = input.principalPaise;
    let totalInterestPaise = 0;

    for (let i = 1; i <= n; i++) {
      const isLast = i === n;
      const opening = remainingPrincipal;
      const interestDue = Math.round(new Decimal(opening).mul(periodRate).toNumber());
      let principalDue = isLast ? opening : Math.min(opening, Math.max(0, baseEmiPaise - interestDue));
      if (!isLast && principalDue > opening) principalDue = opening;
      const totalDue = principalDue + interestDue;
      const closing = opening - principalDue;

      schedule.push({
        installmentNo: i,
        dueDate: addPeriodToISODate(input.firstRepaymentDate, i - 1, input.repaymentFrequency),
        openingPrincipalPaise: opening,
        principalDuePaise: principalDue,
        interestDuePaise: interestDue,
        totalDuePaise: totalDue,
        closingPrincipalPaise: closing,
      });

      remainingPrincipal = closing;
      totalInterestPaise += interestDue;
    }

    return {
      emiPaise: baseEmiPaise,
      totalInterestPaise,
      totalPayablePaise: input.principalPaise + totalInterestPaise,
      effectiveMonthlyRate,
      schedule,
    };
  }

  // Custom Method: Uses customEmiPaise if provided (paying down reducing interest first, principal remainder)
  // or equal principal + period interest on reducing balance.
  const customEmi = input.customEmiPaise && input.customEmiPaise > 0 ? input.customEmiPaise : 0;
  let remainingPrincipal = input.principalPaise;
  let totalInterestPaise = 0;
  const fixedPrincipal = Math.floor(input.principalPaise / n);

  for (let i = 1; i <= n; i++) {
    if (remainingPrincipal <= 0) break;
    const isLast = i === n;
    const opening = remainingPrincipal;
    const interestDue = Math.round(new Decimal(opening).mul(periodRate).toNumber());
    let principalDue: number;
    if (customEmi > 0) {
      principalDue = isLast ? opening : Math.min(opening, Math.max(0, customEmi - interestDue));
    } else {
      principalDue = isLast ? opening : Math.min(opening, fixedPrincipal);
    }
    const closing = opening - principalDue;
    schedule.push({
      installmentNo: i,
      dueDate: addPeriodToISODate(input.firstRepaymentDate, i - 1, input.repaymentFrequency),
      openingPrincipalPaise: opening,
      principalDuePaise: principalDue,
      interestDuePaise: interestDue,
      totalDuePaise: principalDue + interestDue,
      closingPrincipalPaise: closing,
    });
    remainingPrincipal = closing;
    totalInterestPaise += interestDue;
  }

  const firstEmi = schedule[0]?.totalDuePaise ?? 0;
  return {
    emiPaise: customEmi > 0 ? customEmi : firstEmi,
    totalInterestPaise,
    totalPayablePaise: input.principalPaise + totalInterestPaise,
    effectiveMonthlyRate,
    schedule,
  };
}

export interface RepaymentAllocationResult {
  principalAllocatedPaise: number;
  interestAllocatedPaise: number;
  updatedSchedulePatches: Array<{
    id: string;
    principalPaidPaise: number;
    interestPaidPaise: number;
    status: 'paid' | 'partial' | 'pending' | 'overdue';
    paidDate: string;
  }>;
  newLoanPrincipalPaidPaise: number;
  newLoanInterestPaidPaise: number;
  newOutstandingPrincipalPaise: number;
  newOutstandingInterestPaise: number;
  newLoanStatus: 'active' | 'closed' | 'overdue';
}

/**
 * Allocates a loan repayment safely between accrued/scheduled interest and principal,
 * preventing duplicate interest calculations and supporting partial, advance, and early closure payments.
 */
export function allocateLoanRepayment(
  loan: Loan,
  schedules: RepaymentScheduleItem[],
  paymentPaise: number,
  paymentDate: string,
  repaymentType: RepaymentType
): RepaymentAllocationResult {
  const sorted = [...schedules].sort((a, b) => a.installmentNo - b.installmentNo);
  let remaining = Math.max(0, Math.round(paymentPaise));
  let totalInterestAlloc = 0;
  let totalPrincipalAlloc = 0;

  const patches: RepaymentAllocationResult['updatedSchedulePatches'] = [];

  if (repaymentType === 'early_closure') {
    // Early closure: allocate to due/accrued unpaid interest up to current date (or outstanding interest if flat)
    // and pay off full remaining principal.
    let accruedInterestDue = 0;
    for (const row of sorted) {
      if (row.status === 'paid') continue;
      if (loan.interestMethod === 'flat' || row.dueDate <= paymentDate) {
        accruedInterestDue += Math.max(0, row.interestDuePaise - row.interestPaidPaise);
      }
    }
    const maxPayableInterest = Math.min(loan.outstandingInterestPaise, accruedInterestDue);
    const interestAlloc = Math.min(remaining, maxPayableInterest);
    remaining -= interestAlloc;
    const principalAlloc = Math.min(remaining, loan.outstandingPrincipalPaise);
    totalInterestAlloc = interestAlloc;
    totalPrincipalAlloc = principalAlloc;

    // Mark remaining open schedules settled if principal is fully cleared
    let pPool = principalAlloc;
    let iPool = interestAlloc;
    for (const row of sorted) {
      if (row.status === 'paid') continue;
      const remInt = Math.max(0, row.interestDuePaise - row.interestPaidPaise);
      const remPrin = Math.max(0, row.principalDuePaise - row.principalPaidPaise);
      const addInt = Math.min(iPool, remInt);
      iPool -= addInt;
      const addPrin = Math.min(pPool, remPrin);
      pPool -= addPrin;

      const fullyClearedEarly = loan.outstandingPrincipalPaise - principalAlloc === 0;
      const newIntPaid = row.interestPaidPaise + addInt;
      const newPrinPaid = row.principalPaidPaise + addPrin;

      patches.push({
        id: row.id,
        interestPaidPaise: newIntPaid,
        principalPaidPaise: newPrinPaid,
        status: fullyClearedEarly || (newIntPaid >= row.interestDuePaise && newPrinPaid >= row.principalDuePaise)
          ? 'paid'
          : (newIntPaid > 0 || newPrinPaid > 0 ? 'partial' : row.status),
        paidDate: paymentDate,
      });
    }

    const newPrinPaid = loan.principalPaidPaise + totalPrincipalAlloc;
    const newIntPaid = loan.interestPaidPaise + totalInterestAlloc;
    const newOutPrin = Math.max(0, loan.principalPaise - newPrinPaid);
    const newOutInt = newOutPrin === 0 ? 0 : Math.max(0, loan.outstandingInterestPaise - totalInterestAlloc);

    return {
      principalAllocatedPaise: totalPrincipalAlloc,
      interestAllocatedPaise: totalInterestAlloc,
      updatedSchedulePatches: patches,
      newLoanPrincipalPaidPaise: newPrinPaid,
      newLoanInterestPaidPaise: newIntPaid,
      newOutstandingPrincipalPaise: newOutPrin,
      newOutstandingInterestPaise: newOutInt,
      newLoanStatus: newOutPrin === 0 && newOutInt === 0 ? 'closed' : loan.status,
    };
  }

  // Standard / Partial / Advance allocation: walk schedules chronologically,
  // allocating interest first then principal on each instalment without double-counting interest.
  for (const row of sorted) {
    if (remaining <= 0) break;
    if (row.status === 'paid') continue;

    const remInterest = Math.max(0, row.interestDuePaise - row.interestPaidPaise);
    const remPrincipal = Math.max(0, row.principalDuePaise - row.principalPaidPaise);

    // For advance payments, if the user pays more than current instalments, still allocate cleanly
    const intPay = Math.min(remaining, remInterest);
    remaining -= intPay;
    totalInterestAlloc += intPay;

    const prinPay = Math.min(remaining, remPrincipal);
    remaining -= prinPay;
    totalPrincipalAlloc += prinPay;

    const newIntPaid = row.interestPaidPaise + intPay;
    const newPrinPaid = row.principalPaidPaise + prinPay;
    const isRowPaid = newIntPaid >= row.interestDuePaise && newPrinPaid >= row.principalDuePaise;

    patches.push({
      id: row.id,
      interestPaidPaise: newIntPaid,
      principalPaidPaise: newPrinPaid,
      status: isRowPaid ? 'paid' : (newIntPaid > 0 || newPrinPaid > 0 ? 'partial' : row.status),
      paidDate: isRowPaid ? paymentDate : (row.paidDate || ''),
    });
  }

  // If extra advance amount remains beyond scheduled principal/interest sums, apply directly to outstanding principal
  if (remaining > 0) {
    const extraPrincipal = Math.min(remaining, Math.max(0, loan.outstandingPrincipalPaise - totalPrincipalAlloc));
    totalPrincipalAlloc += extraPrincipal;
    remaining -= extraPrincipal;
  }

  const newPrinPaid = loan.principalPaidPaise + totalPrincipalAlloc;
  const newIntPaid = loan.interestPaidPaise + totalInterestAlloc;
  const newOutPrin = Math.max(0, loan.principalPaise - newPrinPaid);
  const newOutInt = Math.max(0, loan.totalInterestPaise - newIntPaid);

  const hasOverdue = sorted.some((s) => {
    const patched = patches.find((p) => p.id === s.id);
    const st = patched ? patched.status : s.status;
    return st !== 'paid' && s.dueDate < paymentDate;
  });

  return {
    principalAllocatedPaise: totalPrincipalAlloc,
    interestAllocatedPaise: totalInterestAlloc,
    updatedSchedulePatches: patches,
    newLoanPrincipalPaidPaise: newPrinPaid,
    newLoanInterestPaidPaise: newIntPaid,
    newOutstandingPrincipalPaise: newOutPrin,
    newOutstandingInterestPaise: newOutPrin === 0 && newOutInt === 0 ? 0 : newOutInt,
    newLoanStatus: newOutPrin === 0 && newOutInt === 0 ? 'closed' : hasOverdue ? 'overdue' : 'active',
  };
}
