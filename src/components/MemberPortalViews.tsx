import React, { useMemo, useState } from 'react';
import { FileDown, KeyRound, MailCheck } from 'lucide-react';
import { useBachat } from '../context/BachatContext';
import { usePreferences } from '../context/PreferencesContext';
import { InterestMethod } from '../types/bachat';
import {
  formatDateDDMMYYYY,
  formatINR,
  formatINRStrict,
  formatPeriodLabel,
  getDueStatusLabels,
  getInterestMethodLabels,
  getLoanAppStatusLabels,
  getLoanStatusLabels,
  getPaymentModeLabels,
  getRepaymentTypeLabels,
  rupeesToPaise,
} from '../utils/formatters';
import { exportReceiptPDF } from '../utils/exportUtils';
import { MemberPassbookView } from './AccountingAndPassbookViews';
import { NotificationsView } from './AdminGovernanceViews';
import { MemberAvatar, MemberKycPanel } from './MemberDocumentsModal';
import { MemberPaymentHistoryView, MemberPaymentSubmitView } from './MemberPaymentViews';

export type MemberTabId =
  | 'm_dashboard'
  | 'm_payment_update'
  | 'm_payment_history'
  | 'm_savings'
  | 'm_loans'
  | 'm_loan_apply'
  | 'm_repayments'
  | 'm_passbook'
  | 'm_receipts'
  | 'm_notifications'
  | 'm_profile';

export const MemberPortalViews: React.FC<{ activeTab: MemberTabId; onNavigate: (t: MemberTabId) => void }> = ({
  activeTab,
  onNavigate,
}) => {
  const {
    settings,
    authState,
    members,
    dues,
    savingsTxs,
    loanApps,
    loans,
    schedules,
    repayments,
    memberPaymentSubmissions,
    submitLoanApplication,
    changePin,
    requestEmailVerificationLink,
  } = useBachat();
  const { lang, t } = usePreferences();

  const dueStatusLabels = getDueStatusLabels(lang);
  const loanAppStatusLabels = getLoanAppStatusLabels(lang);
  const loanStatusLabels = getLoanStatusLabels(lang);
  const interestMethodLabels = getInterestMethodLabels(lang);
  const paymentModeLabels = getPaymentModeLabels(lang);
  const repaymentTypeLabels = getRepaymentTypeLabels(lang);

  const member = members[0] || null;

  const [reqAmount, setReqAmount] = useState('50000');
  const [reqTenure, setReqTenure] = useState('12');
  const [reqRate, setReqRate] = useState(String(settings?.defaultInterestRate ?? 12));
  const [reqMethod, setReqMethod] = useState<InterestMethod>(settings?.defaultInterestMethod || 'reducing');
  const [reqPurpose, setReqPurpose] = useState('');
  const [reqRemarks, setReqRemarks] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [pinForm, setPinForm] = useState({
    currentPin: '',
    email: '',
    newPin: '',
    confirmPin: '',
  });
  const [pinFeedback, setPinFeedback] = useState<{ type: 'error' | 'info'; text: string } | null>(null);
  const [verifyLink, setVerifyLink] = useState<string | null>(authState.verificationLink);

  const memberStats = useMemo(() => {
    const totalSavings = savingsTxs.reduce((s, tx) => s + tx.amountPaise, 0);
    const totalMonths = savingsTxs.filter((tx) => tx.entryType === 'collection').length;
    const totalLoansTaken = loans.reduce((s, l) => s + l.principalPaise, 0);
    const totalPrinRepaid = loans.reduce((s, l) => s + l.principalPaidPaise, 0);
    const totalIntPaid = loans.reduce((s, l) => s + l.interestPaidPaise, 0);
    const outPrin = loans.reduce((s, l) => s + l.outstandingPrincipalPaise, 0);
    const outInt = loans.reduce((s, l) => s + l.outstandingInterestPaise, 0);
    const pendingSavings = dues.reduce((s, d) => s + Math.max(0, d.expectedPaise - d.paidPaise), 0);
    const nextInst = schedules
      .filter((s) => s.status !== 'paid')
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];

    return {
      totalSavings,
      totalMonths,
      totalLoansTaken,
      totalPrinRepaid,
      totalIntPaid,
      outPrin,
      outInt,
      pendingSavings,
      nextInst,
    };
  }, [savingsTxs, loans, dues, schedules]);

  const handleApplyLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!member) return;
    setBusy(true);
    setMsg(null);
    try {
      await submitLoanApplication({
        member,
        requestedPaise: rupeesToPaise(reqAmount),
        purpose: reqPurpose,
        requestedTenureMonths: parseInt(reqTenure, 10) || 12,
        preferredInterestRate: parseFloat(reqRate) || 12,
        interestMethod: reqMethod,
        remarks: reqRemarks,
      });
      setMsg(
        t(
          'आपला कर्ज अर्ज यशस्वीरित्या सादर झाला आहे. गट प्रमुखांकडून तपासणी झाल्यानंतर आपल्याला सूचना मिळेल.',
          'Your loan application has been submitted successfully. You will be notified once reviewed by the group admins.'
        )
      );
      setReqPurpose('');
      setReqRemarks('');
    } finally {
      setBusy(false);
    }
  };

  const handleChangePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setPinFeedback(null);
    try {
      const resMsg = await changePin(pinForm);
      setPinFeedback({ type: 'info', text: resMsg });
      setPinForm({ currentPin: '', email: '', newPin: '', confirmPin: '' });
    } catch (err: unknown) {
      setPinFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : t('पिन बदलता आला नाही.', 'Failed to update PIN.'),
      });
    } finally {
      setBusy(false);
    }
  };

  if (!member) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-sm text-slate-500 dark:text-slate-400">
        {t('आपली सदस्य माहिती लोड होत आहे किंवा खात्याशी जोडलेली नाही.', 'Your member profile is loading or not linked to this account.')}
      </div>
    );
  }

  /* 1. MY DASHBOARD */
  if (activeTab === 'm_dashboard') {
    const cards = [
      { label: t('एकूण बचत (Total Savings)', 'Total Savings'), value: formatINRStrict(memberStats.totalSavings), highlight: true },
      { label: t('एकूण जमा महिने', 'Total Savings Months'), value: `${memberStats.totalMonths} ${t('महिने', 'Months')}` },
      { label: t('प्रलंबित बचत', 'Pending Savings Dues'), value: formatINRStrict(memberStats.pendingSavings) },
      { label: t('घेतलेले एकूण कर्ज', 'Total Loans Taken'), value: formatINRStrict(memberStats.totalLoansTaken) },
      { label: t('परत केलेले मुद्दल', 'Principal Repaid'), value: formatINRStrict(memberStats.totalPrinRepaid) },
      { label: t('भरलेले व्याज', 'Interest Paid'), value: formatINRStrict(memberStats.totalIntPaid) },
      { label: t('येणे बाकी मुद्दल', 'Remaining Principal'), value: formatINRStrict(memberStats.outPrin) },
      { label: t('येणे बाकी व्याज', 'Remaining Interest'), value: formatINRStrict(memberStats.outInt) },
    ];

    return (
      <div className="space-y-6">
        <div className="bg-emerald-950 border border-emerald-900 text-white rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <MemberAvatar photoDocId={member.photoDocId} name={member.fullName} sizeClass="w-14 h-14" />
            <div>
              <p className="text-xs text-emerald-300">{settings?.groupName || t('बचत (BACHAT)', 'BACHAT')} · {member.memberCode}</p>
              <h2 className="mt-1 text-2xl font-bold">
                {t(`स्वागत आहे, ${member.fullName}`, `Welcome, ${member.fullName}`)}
              </h2>
              <p className="text-xs text-emerald-200 mt-1">
                {t('मासिक बचत रक्कम:', 'Monthly Savings Contribution:')} {formatINR(member.monthlySavingsPaise)}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => onNavigate('m_payment_update')} className="px-4 py-2 bg-emerald-500 text-slate-950 text-xs font-semibold rounded-lg hover:bg-emerald-400 transition-colors">
              {t('माझे पेमेंट अपडेट करा', 'Update My Payment')}
            </button>
            <button onClick={() => onNavigate('m_loan_apply')} className="px-4 py-2 bg-emerald-700 text-white text-xs font-semibold rounded-lg hover:bg-emerald-600 transition-colors">
              {t('नवीन कर्ज अर्ज करा', 'Apply for New Loan')}
            </button>
            <button onClick={() => onNavigate('m_passbook')} className="px-4 py-2 bg-emerald-800 text-white text-xs font-semibold rounded-lg hover:bg-emerald-700 transition-colors">
              {t('माझे पासबुक पहा', 'View My Passbook')}
            </button>
          </div>
        </div>

        {/* Member Payment Verification Status Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <button
            type="button"
            onClick={() => onNavigate('m_payment_history')}
            className="text-left rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-4 hover:opacity-95 transition-opacity"
          >
            <p className="text-xs font-medium text-amber-800 dark:text-amber-300">
              {t('प्रलंबित पेमेंट (Pending)', 'Pending Payments')}
            </p>
            <p className="mt-1 text-xl font-bold font-mono tabular-nums text-amber-900 dark:text-amber-100">
              {
                memberPaymentSubmissions.filter(
                  (s) => s.status === 'SUBMITTED' || s.status === 'UNDER VERIFICATION' || s.status === 'CORRECTION REQUIRED'
                ).length
              }
            </p>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('m_payment_history')}
            className="text-left rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 p-4 hover:opacity-95 transition-opacity"
          >
            <p className="text-xs font-medium text-emerald-800 dark:text-emerald-300">
              {t('मंजूर पेमेंट (Approved)', 'Approved Payments')}
            </p>
            <p className="mt-1 text-xl font-bold font-mono tabular-nums text-emerald-900 dark:text-emerald-100">
              {memberPaymentSubmissions.filter((s) => s.status === 'APPROVED').length}
            </p>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('m_payment_history')}
            className="text-left rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-4 hover:opacity-95 transition-opacity"
          >
            <p className="text-xs font-medium text-red-800 dark:text-red-300">
              {t('नाकारलेले पेमेंट (Rejected)', 'Rejected Payments')}
            </p>
            <p className="mt-1 text-xl font-bold font-mono tabular-nums text-red-900 dark:text-red-100">
              {memberPaymentSubmissions.filter((s) => s.status === 'REJECTED').length}
            </p>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {cards.map((c) => (
            <div
              key={c.label}
              className={`rounded-xl border p-4 ${
                c.highlight
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
              }`}
            >
              <p className="text-xs text-slate-500 dark:text-slate-400">{c.label}</p>
              <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">{c.value}</p>
            </div>
          ))}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {t('पुढील देय कर्ज हप्ता (Next Instalment)', 'Next Upcoming Loan Instalment')}
          </h3>
          {memberStats.nextInst ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-4 p-4 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 rounded-lg text-sm">
              <div>
                <span className="font-mono font-semibold text-emerald-800 dark:text-emerald-400">{memberStats.nextInst.loanNo}</span>
                <span className="text-slate-500 dark:text-slate-400 ml-2">
                  {t('हप्ता', 'Instalment')} #{memberStats.nextInst.installmentNo}
                </span>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t('देय दिनांक:', 'Due Date:')} {formatDateDDMMYYYY(memberStats.nextInst.dueDate)}
                </div>
              </div>
              <div className="text-right">
                <p className="font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {formatINRStrict(memberStats.nextInst.totalDuePaise - memberStats.nextInst.principalPaidPaise - memberStats.nextInst.interestPaidPaise)}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">{dueStatusLabels[memberStats.nextInst.status]}</p>
              </div>
            </div>
          ) : (
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{t('सध्या कोणताही आगामी कर्ज हप्ता देय नाही.', 'No upcoming loan instalments due.')}</p>
          )}
        </div>
      </div>
    );
  }

  /* 1B. UPDATE MY PAYMENT (माझे पेमेंट अपडेट करा) */
  if (activeTab === 'm_payment_update') {
    return <MemberPaymentSubmitView onSubmitted={() => onNavigate('m_payment_history')} />;
  }

  /* 1C. MY PAYMENT HISTORY (माझे पेमेंट इतिहास) */
  if (activeTab === 'm_payment_history') {
    return <MemberPaymentHistoryView onGoSubmit={() => onNavigate('m_payment_update')} />;
  }

  /* 2. MY SAVINGS */
  if (activeTab === 'm_savings') {
    return (
      <div className="space-y-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{t('माझी मासिक बचत देयके', 'My Monthly Savings Dues')}</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                  <th className="py-3 px-4">{t('महिना', 'Month')}</th>
                  <th className="py-3 px-4">{t('देय दिनांक', 'Due Date')}</th>
                  <th className="py-3 px-4 text-right">{t('अपेक्षित', 'Expected')}</th>
                  <th className="py-3 px-4 text-right">{t('जमा', 'Paid')}</th>
                  <th className="py-3 px-4">{t('स्थिती', 'Status')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-slate-800 dark:text-slate-200">
                {dues.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 font-medium">{formatPeriodLabel(d.periodKey, lang)}</td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600 dark:text-slate-400">{formatDateDDMMYYYY(d.dueDate)}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatINRStrict(d.expectedPaise)}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">{formatINRStrict(d.paidPaise)}</td>
                    <td className="py-2.5 px-4 text-xs font-semibold">{dueStatusLabels[d.status]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{t('माझा बचत व्यवहार इतिहास', 'My Savings Payment History')}</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                  <th className="py-3 px-4">{t('पावती क्र.', 'Receipt No')}</th>
                  <th className="py-3 px-4">{t('दिनांक', 'Date')}</th>
                  <th className="py-3 px-4">{t('महिना', 'Month')}</th>
                  <th className="py-3 px-4">{t('माध्यम', 'Mode')}</th>
                  <th className="py-3 px-4 text-right">{t('रक्कम', 'Amount')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-slate-800 dark:text-slate-200">
                {savingsTxs.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 font-mono text-xs font-semibold">{tx.receiptNo}</td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600 dark:text-slate-400">{formatDateDDMMYYYY(tx.paymentDate)}</td>
                    <td className="py-2.5 px-4 text-xs">{formatPeriodLabel(tx.periodKey, lang)}</td>
                    <td className="py-2.5 px-4 text-xs">{paymentModeLabels[tx.paymentMode]}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">{formatINRStrict(tx.amountPaise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  /* 3. MY LOANS */
  if (activeTab === 'm_loans') {
    return (
      <div className="space-y-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{t('माझी कर्जे', 'My Loans')} ({loans.length})</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                  <th className="py-3 px-4">{t('कर्ज क्र.', 'Loan No')}</th>
                  <th className="py-3 px-4">{t('पद्धत / दर', 'Method / Rate')}</th>
                  <th className="py-3 px-4 text-right">{t('मुद्दल', 'Principal')}</th>
                  <th className="py-3 px-4 text-right">{t('फेडलेले मुद्दल', 'Principal Repaid')}</th>
                  <th className="py-3 px-4 text-right">{t('शिल्लक मुद्दल', 'Remaining Prin')}</th>
                  <th className="py-3 px-4 text-right">{t('शिल्लक व्याज', 'Remaining Int')}</th>
                  <th className="py-3 px-4">{t('स्थिती', 'Status')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-slate-800 dark:text-slate-200">
                {loans.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-400 dark:text-slate-500">{t('सध्या कोणतेही कर्ज नाही.', 'No loans found.')}</td>
                  </tr>
                ) : (
                  loans.map((l) => (
                    <tr key={l.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-mono font-semibold text-emerald-800 dark:text-emerald-400">{l.loanNo}</td>
                      <td className="py-3 px-4 text-xs">{interestMethodLabels[l.interestMethod]} · {l.annualInterestRate}%</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">{formatINRStrict(l.principalPaise)}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{formatINRStrict(l.principalPaidPaise)}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400 font-semibold">{formatINRStrict(l.outstandingPrincipalPaise)}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">{formatINRStrict(l.outstandingInterestPaise)}</td>
                      <td className="py-3 px-4 text-xs font-semibold">{loanStatusLabels[l.status]}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {schedules.length > 0 && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{t('माझे कर्ज हप्ता वेळापत्रक', 'My Loan Repayment Schedule')}</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                    <th className="py-2.5 px-4">{t('कर्ज / हप्ता', 'Loan / Inst #')}</th>
                    <th className="py-2.5 px-4">{t('देय दिनांक', 'Due Date')}</th>
                    <th className="py-2.5 px-4 text-right">{t('मुद्दल', 'Principal')}</th>
                    <th className="py-2.5 px-4 text-right">{t('व्याज', 'Interest')}</th>
                    <th className="py-2.5 px-4 text-right">{t('एकूण हप्ता', 'Total Instalment')}</th>
                    <th className="py-2.5 px-4">{t('स्थिती', 'Status')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-slate-800 dark:text-slate-200">
                  {schedules.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-4 font-mono font-semibold">{s.loanNo} #{s.installmentNo}</td>
                      <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-400">{formatDateDDMMYYYY(s.dueDate)}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatINRStrict(s.principalDuePaise)}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatINRStrict(s.interestDuePaise)}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">{formatINRStrict(s.totalDuePaise)}</td>
                      <td className="py-2.5 px-4 font-semibold">{dueStatusLabels[s.status]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    );
  }

  /* 4. APPLY FOR LOAN */
  if (activeTab === 'm_loan_apply') {
    return (
      <div className="space-y-6">
        <form onSubmit={handleApplyLoan} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">{t('नवीन कर्ज अर्ज सादर करा', 'Submit New Loan Application')}</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('मागितलेली रक्कम (₹) *', 'Requested Amount (₹) *')}</label>
              <input type="number" min="500" required value={reqAmount} onChange={(e) => setReqAmount(e.target.value)} className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm tabular-nums bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('परतफेड कालावधी (महिने) *', 'Tenure (Months) *')}</label>
              <input type="number" min="1" max="120" required value={reqTenure} onChange={(e) => setReqTenure(e.target.value)} className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm tabular-nums bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('अपेक्षित व्याजदर (% वार्षिक)', 'Preferred Interest Rate (% p.a.)')}</label>
              <input type="number" step="0.1" value={reqRate} onChange={(e) => setReqRate(e.target.value)} className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm tabular-nums bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('व्याज पद्धत', 'Interest Method')}</label>
              <select value={reqMethod} onChange={(e) => setReqMethod(e.target.value as InterestMethod)} className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
                <option value="reducing">{t('घटती शिल्लक (Reducing)', 'Reducing Balance')}</option>
                <option value="flat">{t('सपाट व्याज (Flat)', 'Flat Interest')}</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('कर्जाचे कारण *', 'Purpose of Loan *')}</label>
              <input required value={reqPurpose} onChange={(e) => setReqPurpose(e.target.value)} placeholder={t('उदा. व्यवसाय, शेती, घरगुती गरज', 'e.g. Business, Agriculture, Household need')} className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('शेरा', 'Remarks')}</label>
              <input value={reqRemarks} onChange={(e) => setReqRemarks(e.target.value)} className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100" />
            </div>
          </div>
          {msg && (
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200 text-sm">
              {msg}
            </div>
          )}
          <div className="flex justify-end">
            <button type="submit" disabled={busy} className="px-5 py-2.5 bg-emerald-700 text-white text-sm font-semibold rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors">
              {busy ? t('सादर होत आहे...', 'Submitting...') : t('कर्ज अर्ज पाठवा', 'Submit Loan Application')}
            </button>
          </div>
        </form>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{t('माझे कर्ज अर्ज', 'My Loan Applications')} ({loanApps.length})</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                  <th className="py-3 px-4">{t('अर्ज क्र.', 'App No')}</th>
                  <th className="py-3 px-4">{t('दिनांक', 'Date')}</th>
                  <th className="py-3 px-4">{t('कारण', 'Purpose')}</th>
                  <th className="py-3 px-4 text-right">{t('रक्कम', 'Amount')}</th>
                  <th className="py-3 px-4">{t('स्थिती', 'Status')}</th>
                  <th className="py-3 px-4">{t('अभिप्राय', 'Review Remarks')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-slate-800 dark:text-slate-200">
                {loanApps.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 font-mono text-xs font-semibold">{a.applicationNo}</td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600 dark:text-slate-400">{formatDateDDMMYYYY(a.applicationDate)}</td>
                    <td className="py-2.5 px-4 text-xs">{a.purpose}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatINR(a.requestedPaise)}</td>
                    <td className="py-2.5 px-4 text-xs font-semibold">{loanAppStatusLabels[a.status]}</td>
                    <td className="py-2.5 px-4 text-xs text-slate-600 dark:text-slate-400">{a.reviewRemarks || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  /* 5. MY REPAYMENTS */
  if (activeTab === 'm_repayments') {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{t('माझ्या कर्ज परतफेडी', 'My Loan Repayments')} ({repayments.length})</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                <th className="py-3 px-4">{t('पावती क्र.', 'Receipt No')}</th>
                <th className="py-3 px-4">{t('दिनांक', 'Date')}</th>
                <th className="py-3 px-4">{t('कर्ज क्र.', 'Loan No')}</th>
                <th className="py-3 px-4">{t('प्रकार', 'Type')}</th>
                <th className="py-3 px-4 text-right">{t('मुद्दल', 'Principal')}</th>
                <th className="py-3 px-4 text-right">{t('व्याज', 'Interest')}</th>
                <th className="py-3 px-4 text-right">{t('एकूण', 'Total')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-slate-800 dark:text-slate-200">
              {repayments.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 px-4 font-mono text-xs font-semibold">{r.receiptNo}</td>
                  <td className="py-2.5 px-4 font-mono text-xs text-slate-600 dark:text-slate-400">{formatDateDDMMYYYY(r.paymentDate)}</td>
                  <td className="py-2.5 px-4 font-mono text-xs">{r.loanNo}</td>
                  <td className="py-2.5 px-4 text-xs">{repaymentTypeLabels[r.repaymentType]}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatINRStrict(r.principalAllocatedPaise)}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatINRStrict(r.interestAllocatedPaise)}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">{formatINRStrict(r.amountPaise)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  /* 6. MY PASSBOOK */
  if (activeTab === 'm_passbook') {
    return <MemberPassbookView initialMemberId={member.id} />;
  }

  /* 7. MY RECEIPTS */
  if (activeTab === 'm_receipts') {
    const allReceipts = [
      ...savingsTxs.map((s) => ({
        id: s.id,
        receiptNo: s.receiptNo,
        date: s.paymentDate,
        kind: t('बचत पावती', 'Savings Receipt'),
        amount: s.amountPaise,
        mode: paymentModeLabels[s.paymentMode],
        onDownload: () =>
          exportReceiptPDF({
            groupName: settings?.groupName || t('बचत (BACHAT)', 'BACHAT'),
            groupAddress: settings?.groupAddress || '',
            receiptNo: s.receiptNo,
            receiptTitle: t('मासिक बचत पावती', 'Monthly Savings Receipt'),
            date: s.paymentDate,
            memberCode: s.memberCode,
            memberName: s.memberName,
            amountFormatted: formatINRStrict(s.amountPaise),
            paymentMode: paymentModeLabels[s.paymentMode],
            referenceNo: s.referenceNo,
            lang,
            details: [
              { label: t('महिना', 'Month'), value: formatPeriodLabel(s.periodKey, lang) },
              { label: t('शेरा', 'Remarks'), value: s.remarks || '-' },
            ],
          }),
      })),
      ...repayments.map((r) => ({
        id: r.id,
        receiptNo: r.receiptNo,
        date: r.paymentDate,
        kind: t('कर्ज परतफेड पावती', 'Loan Repayment Receipt'),
        amount: r.amountPaise,
        mode: paymentModeLabels[r.paymentMode],
        onDownload: () =>
          exportReceiptPDF({
            groupName: settings?.groupName || t('बचत (BACHAT)', 'BACHAT'),
            groupAddress: settings?.groupAddress || '',
            receiptNo: r.receiptNo,
            receiptTitle: t('कर्ज परतफेड पावती', 'Loan Repayment Receipt'),
            date: r.paymentDate,
            memberCode: r.memberCode,
            memberName: r.memberName,
            amountFormatted: formatINRStrict(r.amountPaise),
            paymentMode: paymentModeLabels[r.paymentMode],
            referenceNo: r.referenceNo,
            lang,
            details: [
              { label: t('कर्ज क्र.', 'Loan No'), value: r.loanNo },
              { label: t('मुद्दल', 'Principal'), value: formatINRStrict(r.principalAllocatedPaise) },
              { label: t('व्याज', 'Interest'), value: formatINRStrict(r.interestAllocatedPaise) },
            ],
          }),
      })),
    ].sort((a, b) => b.date.localeCompare(a.date));

    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {t('माझ्या सर्व डिजिटल पावत्या', 'My Digital Receipts')} ({allReceipts.length})
          </h3>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
          {allReceipts.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400 dark:text-slate-500">
              {t('कोणत्याही पावत्या उपलब्ध नाहीत.', 'No receipts available yet.')}
            </div>
          ) : (
            allReceipts.map((rec) => (
              <div key={rec.id} className="p-4 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                <div>
                  <div className="font-mono text-xs font-bold text-emerald-800 dark:text-emerald-400">{rec.receiptNo}</div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{rec.kind}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {formatDateDDMMYYYY(rec.date)} · {rec.mode}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">{formatINRStrict(rec.amount)}</span>
                  <button
                    onClick={rec.onDownload}
                    className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-700 text-white text-xs font-semibold rounded-lg hover:bg-emerald-800 transition-colors"
                  >
                    <FileDown className="w-3.5 h-3.5" />
                    PDF
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  /* 8. NOTIFICATIONS */
  if (activeTab === 'm_notifications') {
    return <NotificationsView />;
  }

  /* 9. MY PROFILE, KYC DOCUMENTS & CHANGE 4-DIGIT PIN */
  return (
    <div className="space-y-6 max-w-4xl">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <MemberAvatar photoDocId={member.photoDocId} name={member.fullName} sizeClass="w-16 h-16" />
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {t('माझे सदस्य प्रोफाइल', 'My Member Profile')}
              </h3>
              <p className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">{member.memberCode}</p>
            </div>
          </div>

          {!authState.userProfile?.emailVerified && (
            <div className="flex items-center gap-2">
              <button
                onClick={async () => {
                  const link = await requestEmailVerificationLink();
                  setVerifyLink(link);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-emerald-300 dark:border-emerald-700 rounded-lg text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/60"
              >
                <MailCheck className="w-3.5 h-3.5" />
                {t('ईमेल पडताळणी लिंक मिळवा', 'Verify Email via Link')}
              </button>
              {verifyLink && (
                <a
                  href={verifyLink}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs underline font-semibold text-emerald-700 dark:text-emerald-400"
                >
                  {t('लिंक उघडा', 'Open Link')}
                </a>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-sm">
          <div>
            <span className="text-xs text-slate-500 dark:text-slate-400">{t('पूर्ण नाव', 'Full Name')}</span>
            <p className="font-semibold text-slate-900 dark:text-slate-100">{member.fullName}</p>
          </div>
          <div>
            <span className="text-xs text-slate-500 dark:text-slate-400">{t('मोबाईल क्रमांक', 'Mobile Number')}</span>
            <p className="font-mono text-slate-800 dark:text-slate-200">{member.mobile}</p>
          </div>
          <div>
            <span className="text-xs text-slate-500 dark:text-slate-400">{t('ईमेल पत्ता', 'Email Address')}</span>
            <p className="font-mono text-slate-800 dark:text-slate-200">{member.email}</p>
          </div>
          <div>
            <span className="text-xs text-slate-500 dark:text-slate-400">{t('आधार क्रमांक (मास्क्ड)', 'Aadhaar (Masked)')}</span>
            <p className="font-mono text-slate-800 dark:text-slate-200">{member.aadhaarMasked || '-'}</p>
          </div>
          <div>
            <span className="text-xs text-slate-500 dark:text-slate-400">{t('सामील दिनांक', 'Joining Date')}</span>
            <p className="font-mono text-slate-800 dark:text-slate-200">{formatDateDDMMYYYY(member.joiningDate)}</p>
          </div>
          <div>
            <span className="text-xs text-slate-500 dark:text-slate-400">{t('मासिक बचत रक्कम', 'Monthly Savings Amount')}</span>
            <p className="font-mono font-semibold text-slate-900 dark:text-slate-100">{formatINRStrict(member.monthlySavingsPaise)}</p>
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <span className="text-xs text-slate-500 dark:text-slate-400">{t('पत्ता', 'Address')}</span>
            <p className="text-slate-800 dark:text-slate-200">{member.address || '-'}</p>
          </div>
        </div>
      </div>

      {/* Private Own KYC Documents */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <MemberKycPanel member={member} allowUpload={false} />
      </div>

      {/* Change 4-Digit PIN (Additional Verification: Current PIN + Registered Email) */}
      <form
        onSubmit={handleChangePin}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
      >
        <div className="flex items-center gap-2">
          <KeyRound className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
          <div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {t('४-अंकी पिन बदला (Change 4-Digit PIN)', 'Change 4-Digit PIN')}
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t(
                'पिन बदलण्यासाठी सध्याचा पिन व नोंदणीकृत ईमेल पडताळणी आवश्यक आहे.',
                'Requires current PIN and registered email verification.'
              )}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              {t('सध्याचा ४-अंकी पिन *', 'Current 4-Digit PIN *')}
            </label>
            <input
              type="password"
              required
              inputMode="numeric"
              maxLength={4}
              pattern="\d{4}"
              value={pinForm.currentPin}
              onChange={(e) => setPinForm({ ...pinForm, currentPin: e.target.value.replace(/\D/g, '').slice(0, 4) })}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              {t('नोंदणीकृत ईमेल पुष्टी *', 'Verify Registered Email *')}
            </label>
            <input
              type="email"
              required
              value={pinForm.email}
              onChange={(e) => setPinForm({ ...pinForm, email: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              {t('नवीन ४-अंकी पिन *', 'New 4-Digit PIN *')}
            </label>
            <input
              type="password"
              required
              inputMode="numeric"
              maxLength={4}
              pattern="\d{4}"
              value={pinForm.newPin}
              onChange={(e) => setPinForm({ ...pinForm, newPin: e.target.value.replace(/\D/g, '').slice(0, 4) })}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              {t('नवीन पिन पुष्टी *', 'Confirm New PIN *')}
            </label>
            <input
              type="password"
              required
              inputMode="numeric"
              maxLength={4}
              pattern="\d{4}"
              value={pinForm.confirmPin}
              onChange={(e) => setPinForm({ ...pinForm, confirmPin: e.target.value.replace(/\D/g, '').slice(0, 4) })}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        {pinFeedback && (
          <div
            className={`p-3 rounded-lg text-xs border ${
              pinFeedback.type === 'error'
                ? 'bg-red-50 dark:bg-red-950/60 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
                : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200'
            }`}
          >
            {pinFeedback.text}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 bg-emerald-700 text-white text-xs font-semibold rounded-lg hover:bg-emerald-600 disabled:opacity-50"
          >
            {busy ? t('अद्ययावत होत आहे...', 'Updating...') : t('नवीन पिन जतन करा', 'Update 4-Digit PIN')}
          </button>
        </div>
      </form>
    </div>
  );
};
