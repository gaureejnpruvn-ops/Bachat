import React, { useEffect, useMemo, useState } from 'react';
import { Calculator, Check, FileDown, RotateCcw, Send, X } from 'lucide-react';
import { useBachat } from '../context/BachatContext';
import { usePreferences } from '../context/PreferencesContext';
import { allocateLoanRepayment, calculateLoanSchedule } from '../engine/loanCalculator';
import {
  InterestMethod,
  Loan,
  LoanApplication,
  LoanRepayment,
  PaymentMode,
  RepaymentFrequency,
  RepaymentType,
} from '../types/bachat';
import {
  formatDateDDMMYYYY,
  formatINR,
  formatINRStrict,
  getDueStatusLabels,
  getFrequencyLabels,
  getInterestMethodLabels,
  getLoanAppStatusLabels,
  getLoanStatusLabels,
  getPaymentModeLabels,
  getRepaymentTypeLabels,
  paiseToRupees,
  rupeesToPaise,
  todayISO,
} from '../utils/formatters';
import { exportReceiptPDF } from '../utils/exportUtils';

const inputCls =
  'w-full px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-lg text-sm';

/* ==================== 1. LOAN APPLICATIONS ==================== */
export const LoanApplicationsView: React.FC = () => {
  const { settings, members, loanApps, can, submitLoanApplication, reviewLoanApplication } = useBachat();
  const { lang, t } = usePreferences();
  const appStatusLabels = getLoanAppStatusLabels(lang);
  const methodLabels = getInterestMethodLabels(lang);

  const [showNew, setShowNew] = useState(false);
  const [memberId, setMemberId] = useState('');
  const [amountRupees, setAmountRupees] = useState('100000');
  const [tenureMonths, setTenureMonths] = useState('12');
  const [prefRate, setPrefRate] = useState(String(settings?.defaultInterestRate ?? 12));
  const [method, setMethod] = useState<InterestMethod>(settings?.defaultInterestMethod || 'reducing');
  const [purpose, setPurpose] = useState('');
  const [remarks, setRemarks] = useState('');

  const [reviewApp, setReviewApp] = useState<LoanApplication | null>(null);
  const [revAmt, setRevAmt] = useState('');
  const [revRate, setRevRate] = useState('');
  const [revTenure, setRevTenure] = useState('');
  const [revMethod, setRevMethod] = useState<InterestMethod>('reducing');
  const [revRemarks, setRevRemarks] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const m = members.find((x) => x.id === memberId);
    if (!m) return;
    setBusy(true);
    try {
      await submitLoanApplication({
        member: m,
        requestedPaise: rupeesToPaise(amountRupees),
        purpose,
        requestedTenureMonths: parseInt(tenureMonths, 10) || 12,
        preferredInterestRate: parseFloat(prefRate) || 12,
        interestMethod: method,
        remarks,
      });
      setMsg(t('कर्ज अर्ज यशस्वीरित्या सादर झाला.', 'Loan application submitted successfully.'));
      setShowNew(false);
      setPurpose('');
      setRemarks('');
    } finally {
      setBusy(false);
    }
  };

  const openReview = (app: LoanApplication) => {
    setReviewApp(app);
    setRevAmt(String(paiseToRupees(app.approvedPaise ?? app.requestedPaise)));
    setRevRate(String(app.approvedRate ?? app.preferredInterestRate));
    setRevTenure(String(app.approvedTenureMonths ?? app.requestedTenureMonths));
    setRevMethod(app.interestMethod);
    setRevRemarks(app.reviewRemarks || '');
  };

  const handleDecision = async (status: 'under_review' | 'approved' | 'rejected') => {
    if (!reviewApp) return;
    setBusy(true);
    try {
      await reviewLoanApplication({
        app: reviewApp,
        status,
        approvedPaise: rupeesToPaise(revAmt),
        approvedRate: parseFloat(revRate) || 0,
        approvedTenureMonths: parseInt(revTenure, 10) || 12,
        interestMethod: revMethod,
        reviewRemarks: revRemarks,
      });
      setMsg(
        t(
          `${reviewApp.applicationNo} ची स्थिती "${appStatusLabels[status]}" केली गेली.`,
          `${reviewApp.applicationNo} marked as "${appStatusLabels[status]}".`
        )
      );
      setReviewApp(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {t('कर्ज अर्ज व्यवस्थापन', 'Loan Application Management')}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t(
              'सदस्यांचे कर्ज अर्ज तपासा, अटी सुधारित करा आणि मंजूर किंवा नामंजूर करा.',
              'Review member loan requests, modify terms, and approve or reject.'
            )}
          </p>
        </div>
        {can('super_admin_only') && (
          <button
            onClick={() => setShowNew(!showNew)}
            className="px-4 py-2 bg-emerald-700 text-white text-sm font-semibold rounded-lg hover:bg-emerald-600"
          >
            {t('सदस्यासाठी अर्ज नोंदवा', 'Submit Application for Member')}
          </button>
        )}
      </div>

      {msg && (
        <div className="p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-sm flex justify-between">
          <span>{msg}</span>
          <button onClick={() => setMsg(null)} className="text-xs underline">{t('बंद करा', 'Dismiss')}</button>
        </div>
      )}

      {showNew && (
        <form onSubmit={handleCreate} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('सदस्य *', 'Member *')}</label>
              <select required value={memberId} onChange={(e) => setMemberId(e.target.value)} className={inputCls}>
                <option value="">{t('-- निवडा --', '-- Select --')}</option>
                {members.filter((m) => m.status === 'active').map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.memberCode} - {m.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {t('मागितलेली रक्कम (₹) *', 'Requested Amount (₹) *')}
              </label>
              <input type="number" min="100" required value={amountRupees} onChange={(e) => setAmountRupees(e.target.value)} className={`${inputCls} tabular-nums`} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {t('कालावधी (महिने) *', 'Tenure (Months) *')}
              </label>
              <input type="number" min="1" max="360" required value={tenureMonths} onChange={(e) => setTenureMonths(e.target.value)} className={`${inputCls} tabular-nums`} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {t('व्याजदर (% वार्षिक) *', 'Annual Interest (%) *')}
              </label>
              <input type="number" step="0.1" min="0" required value={prefRate} onChange={(e) => setPrefRate(e.target.value)} className={`${inputCls} tabular-nums`} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('व्याज पद्धत', 'Interest Method')}</label>
              <select value={method} onChange={(e) => setMethod(e.target.value as InterestMethod)} className={inputCls}>
                <option value="flat">{methodLabels.flat}</option>
                <option value="reducing">{methodLabels.reducing}</option>
                <option value="custom">{methodLabels.custom}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('कर्जाचे कारण *', 'Purpose *')}</label>
              <input required value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder={t('उदा. व्यवसाय / शेती / शिक्षण', 'e.g. Business / Farming')} className={inputCls} />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowNew(false)} className="px-4 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm">
              {t('रद्द करा', 'Cancel')}
            </button>
            <button type="submit" disabled={busy} className="px-5 py-2 bg-emerald-700 text-white text-sm font-semibold rounded-lg hover:bg-emerald-600">
              {t('अर्ज सादर करा', 'Submit Application')}
            </button>
          </div>
        </form>
      )}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <th className="py-3 px-4">{t('अर्ज क्र.', 'App No.')}</th>
                <th className="py-3 px-4">{t('दिनांक', 'Date')}</th>
                <th className="py-3 px-4">{t('सदस्य', 'Member')}</th>
                <th className="py-3 px-4">{t('कारण', 'Purpose')}</th>
                <th className="py-3 px-4 text-right">{t('मागितलेली / मंजूर रक्कम', 'Requested / Approved')}</th>
                <th className="py-3 px-4">{t('दर व कालावधी', 'Rate & Tenure')}</th>
                <th className="py-3 px-4">{t('स्थिती', 'Status')}</th>
                <th className="py-3 px-4 text-right">{t('कृती', 'Action')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {loanApps.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    {t('कोणतेही कर्ज अर्ज उपलब्ध नाहीत.', 'No loan applications available.')}
                  </td>
                </tr>
              ) : (
                loanApps.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">{a.applicationNo}</td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-400">{formatDateDDMMYYYY(a.applicationDate)}</td>
                    <td className="py-3 px-4">
                      <span className="font-semibold">{a.memberName}</span>
                      <span className="text-xs text-slate-400 ml-1 font-mono">({a.memberCode})</span>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300">{a.purpose}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      <div>{formatINR(a.requestedPaise)}</div>
                      {a.approvedPaise && a.approvedPaise !== a.requestedPaise && (
                        <div className="text-xs text-emerald-700 dark:text-emerald-400">
                          {t('मंजूर', 'Approved')}: {formatINR(a.approvedPaise)}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400">
                      {a.approvedRate ?? a.preferredInterestRate}% · {a.approvedTenureMonths ?? a.requestedTenureMonths} {t('महिने', 'mo')} ·{' '}
                      {methodLabels[a.interestMethod]}
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold">
                      <span
                        className={
                          a.status === 'approved' || a.status === 'disbursed'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : a.status === 'rejected'
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }
                      >
                        {appStatusLabels[a.status]}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      {(can('canApproveLoans') || can('super_admin_only')) &&
                      (a.status === 'submitted' || a.status === 'under_review') ? (
                        <button
                          onClick={() => openReview(a)}
                          className="px-3 py-1.5 bg-emerald-700 text-white text-xs font-semibold rounded-md hover:bg-emerald-600"
                        >
                          {t('तपासणी / मंजुरी', 'Review / Approve')}
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">{a.reviewRemarks || '-'}</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Review Modal */}
      {reviewApp && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-lg w-full p-6 shadow-lg">
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {t('कर्ज अर्ज तपासणी', 'Review Application')} — {reviewApp.applicationNo}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {t('सदस्य', 'Member')}: {reviewApp.memberName} ({reviewApp.memberCode}) · {t('कारण', 'Purpose')}: {reviewApp.purpose}
            </p>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('मंजूर रक्कम (₹)', 'Approved Amount (₹)')}</label>
                <input type="number" value={revAmt} onChange={(e) => setRevAmt(e.target.value)} className={`${inputCls} tabular-nums`} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('वार्षिक व्याजदर (%)', 'Annual Rate (%)')}</label>
                <input type="number" step="0.1" value={revRate} onChange={(e) => setRevRate(e.target.value)} className={`${inputCls} tabular-nums`} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('कालावधी (महिने)', 'Tenure (Months)')}</label>
                <input type="number" value={revTenure} onChange={(e) => setRevTenure(e.target.value)} className={`${inputCls} tabular-nums`} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('व्याज गणना पद्धत', 'Interest Method')}</label>
                <select value={revMethod} onChange={(e) => setRevMethod(e.target.value as InterestMethod)} className={inputCls}>
                  <option value="flat">{methodLabels.flat}</option>
                  <option value="reducing">{methodLabels.reducing}</option>
                  <option value="custom">{methodLabels.custom}</option>
                </select>
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('शेरा / अभिप्राय', 'Remarks')}</label>
                <input value={revRemarks} onChange={(e) => setRevRemarks(e.target.value)} placeholder={t('मंजुरी किंवा नामंजुरीचे कारण', 'Approval or rejection note')} className={inputCls} />
              </div>
            </div>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => setReviewApp(null)} className="px-3.5 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-medium">
                {t('रद्द करा', 'Cancel')}
              </button>
              <button type="button" disabled={busy} onClick={() => handleDecision('rejected')} className="inline-flex items-center gap-1 px-3.5 py-2 bg-red-600 text-white text-xs font-semibold rounded-lg hover:bg-red-700">
                <X className="w-3.5 h-3.5" />
                {t('नामंजूर करा', 'Reject')}
              </button>
              <button type="button" disabled={busy} onClick={() => handleDecision('under_review')} className="px-3.5 py-2 bg-amber-600 text-white text-xs font-semibold rounded-lg hover:bg-amber-700">
                {t('तपासणीत ठेवा', 'Mark Under Review')}
              </button>
              <button type="button" disabled={busy} onClick={() => handleDecision('approved')} className="inline-flex items-center gap-1 px-4 py-2 bg-emerald-700 text-white text-xs font-semibold rounded-lg hover:bg-emerald-600">
                <Check className="w-3.5 h-3.5" />
                {t('मंजूर करा', 'Approve')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* ==================== 2. LOAN MANAGEMENT & CALCULATOR ==================== */
export const LoanManagementView: React.FC = () => {
  const { loans, schedules } = useBachat();
  const { lang, t } = usePreferences();
  const methodLabels = getInterestMethodLabels(lang);
  const loanStatusLabels = getLoanStatusLabels(lang);
  const dueStatusLabels = getDueStatusLabels(lang);
  const freqLabels = getFrequencyLabels(lang);

  const [selectedLoanId, setSelectedLoanId] = useState<string>('');

  const [calcAmt, setCalcAmt] = useState('100000');
  const [calcRate, setCalcRate] = useState('12');
  const [calcMonthlyRate, setCalcMonthlyRate] = useState('');
  const [calcTenure, setCalcTenure] = useState('12');
  const [calcMethod, setCalcMethod] = useState<InterestMethod>('flat');
  const [calcFreq, setCalcFreq] = useState<RepaymentFrequency>('monthly');
  const [calcCustomEmi, setCalcCustomEmi] = useState('');
  const [calcFirstDate, setCalcFirstDate] = useState(todayISO());

  const previewCalc = useMemo(() => {
    return calculateLoanSchedule({
      principalPaise: rupeesToPaise(calcAmt),
      annualInterestRate: parseFloat(calcRate) || 0,
      monthlyInterestRate: calcMonthlyRate ? parseFloat(calcMonthlyRate) : undefined,
      tenureCount: parseInt(calcTenure, 10) || 12,
      interestMethod: calcMethod,
      repaymentFrequency: calcFreq,
      firstRepaymentDate: calcFirstDate,
      customEmiPaise: calcCustomEmi ? rupeesToPaise(calcCustomEmi) : undefined,
    });
  }, [calcAmt, calcRate, calcMonthlyRate, calcTenure, calcMethod, calcFreq, calcCustomEmi, calcFirstDate]);

  const selectedLoan = loans.find((l) => l.id === selectedLoanId) || loans[0] || null;
  const loanSchedules = useMemo(
    () =>
      selectedLoan
        ? schedules.filter((s) => s.loanId === selectedLoan.id).sort((a, b) => a.installmentNo - b.installmentNo)
        : [],
    [selectedLoan, schedules]
  );

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {t('वितरित कर्जांची यादी', 'Disbursed Loans List')} ({loans.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <th className="py-3 px-4">{t('कर्ज क्र.', 'Loan No.')}</th>
                <th className="py-3 px-4">{t('सदस्य', 'Member')}</th>
                <th className="py-3 px-4">{t('पद्धत / दर', 'Method / Rate')}</th>
                <th className="py-3 px-4 text-right">{t('मुद्दल', 'Principal')}</th>
                <th className="py-3 px-4 text-right">{t('वसूल मुद्दल', 'Recovered')}</th>
                <th className="py-3 px-4 text-right">{t('येणे मुद्दल', 'Out. Principal')}</th>
                <th className="py-3 px-4 text-right">{t('येणे व्याज', 'Out. Interest')}</th>
                <th className="py-3 px-4">{t('स्थिती', 'Status')}</th>
                <th className="py-3 px-4 text-right">{t('वेळापत्रक', 'Schedule')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {loans.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-400">
                    {t('अद्याप कोणतेही कर्ज वितरित केलेले नाही.', 'No loans disbursed yet.')}
                  </td>
                </tr>
              ) : (
                loans.map((l) => (
                  <tr
                    key={l.id}
                    className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 ${selectedLoan?.id === l.id ? 'bg-emerald-50/40 dark:bg-emerald-950/30' : ''}`}
                  >
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-emerald-800 dark:text-emerald-400">{l.loanNo}</td>
                    <td className="py-3 px-4">
                      <span className="font-semibold">{l.memberName}</span>
                      <span className="text-xs text-slate-400 ml-1 font-mono">({l.memberCode})</span>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400">
                      {methodLabels[l.interestMethod]} · {l.annualInterestRate}% · {l.tenureMonths} {t('हप्ते', 'inst.')}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{formatINR(l.principalPaise)}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatINR(l.principalPaidPaise)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-amber-700 dark:text-amber-400">
                      {formatINR(l.outstandingPrincipalPaise)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {formatINR(l.outstandingInterestPaise)}
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold">{loanStatusLabels[l.status]}</td>
                    <td className="py-3 px-4 text-right">
                      <button
                        onClick={() => setSelectedLoanId(l.id)}
                        className="px-2.5 py-1 border border-slate-200 dark:border-slate-700 rounded text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        {t('वेळापत्रक पहा', 'View Schedule')}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selectedLoan && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {t('कर्ज हप्ता वेळापत्रक', 'Repayment Schedule')} — {selectedLoan.loanNo} ({selectedLoan.memberName})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('वितरण', 'Disbursed')}: {formatDateDDMMYYYY(selectedLoan.disbursementDate)} · {t('हप्ता', 'Instalment')}:{' '}
                {formatINRStrict(selectedLoan.emiPaise)} · {t('एकूण व्याज', 'Total Interest')}: {formatINRStrict(selectedLoan.totalInterestPaise)}
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-2.5 px-4">{t('हप्ता क्र.', 'Inst. #')}</th>
                  <th className="py-2.5 px-4">{t('देय दिनांक', 'Due Date')}</th>
                  <th className="py-2.5 px-4 text-right">{t('आरंभी मुद्दल', 'Opening Prin.')}</th>
                  <th className="py-2.5 px-4 text-right">{t('देय मुद्दल', 'Prin. Due')}</th>
                  <th className="py-2.5 px-4 text-right">{t('देय व्याज', 'Int. Due')}</th>
                  <th className="py-2.5 px-4 text-right">{t('एकूण हप्ता', 'Total Due')}</th>
                  <th className="py-2.5 px-4 text-right">{t('जमा मुद्दल', 'Prin. Paid')}</th>
                  <th className="py-2.5 px-4 text-right">{t('जमा व्याज', 'Int. Paid')}</th>
                  <th className="py-2.5 px-4">{t('स्थिती', 'Status')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {loanSchedules.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 font-mono font-semibold">#{row.installmentNo}</td>
                    <td className="py-2.5 px-4 font-mono">{formatDateDDMMYYYY(row.dueDate)}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatINRStrict(row.openingPrincipalPaise)}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatINRStrict(row.principalDuePaise)}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatINRStrict(row.interestDuePaise)}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">{formatINRStrict(row.totalDuePaise)}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{formatINRStrict(row.principalPaidPaise)}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{formatINRStrict(row.interestPaidPaise)}</td>
                    <td className="py-2.5 px-4 font-semibold">{dueStatusLabels[row.status]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Interactive Loan Interest Calculation Engine Simulator */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Calculator className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {t('कर्ज व्याज गणना यंत्र (Loan Calculator)', 'Loan Interest Calculation Engine')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t(
                'सपाट (Flat), घटती शिल्लक (Reducing Balance) व सानुकूल (Custom) व्याज गणित तपासा.',
                'Simulate Flat, Reducing Balance, and Custom interest schedules.'
              )}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('कर्ज रक्कम (₹)', 'Principal (₹)')}</label>
            <input type="number" value={calcAmt} onChange={(e) => setCalcAmt(e.target.value)} className={`${inputCls} tabular-nums`} />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('वार्षिक व्याजदर (%)', 'Annual Rate (%)')}</label>
            <input type="number" step="0.1" value={calcRate} onChange={(e) => setCalcRate(e.target.value)} className={`${inputCls} tabular-nums`} />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('मासिक दर (% ऐच्छिक)', 'Monthly Rate (% opt.)')}</label>
            <input type="number" step="0.01" placeholder={t('आपोआप', 'Auto')} value={calcMonthlyRate} onChange={(e) => setCalcMonthlyRate(e.target.value)} className={`${inputCls} tabular-nums`} />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('हप्ते संख्या (Tenure)', 'Instalments (Tenure)')}</label>
            <input type="number" min="1" value={calcTenure} onChange={(e) => setCalcTenure(e.target.value)} className={`${inputCls} tabular-nums`} />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('व्याज पद्धत', 'Interest Method')}</label>
            <select value={calcMethod} onChange={(e) => setCalcMethod(e.target.value as InterestMethod)} className={inputCls}>
              <option value="flat">{methodLabels.flat}</option>
              <option value="reducing">{methodLabels.reducing}</option>
              <option value="custom">{methodLabels.custom}</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('परतफेड वारंवारता', 'Frequency')}</label>
            <select value={calcFreq} onChange={(e) => setCalcFreq(e.target.value as RepaymentFrequency)} className={inputCls}>
              <option value="monthly">{freqLabels.monthly}</option>
              <option value="biweekly">{freqLabels.biweekly}</option>
              <option value="weekly">{freqLabels.weekly}</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('सानुकूल हप्ता ₹ (Custom)', 'Custom Instalment ₹')}</label>
            <input type="number" placeholder={t('ऐच्छिक', 'Optional')} value={calcCustomEmi} onChange={(e) => setCalcCustomEmi(e.target.value)} className={`${inputCls} tabular-nums`} />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('पहिला हप्ता दिनांक', 'First Repayment Date')}</label>
            <input type="date" value={calcFirstDate} onChange={(e) => setCalcFirstDate(e.target.value)} className={inputCls} />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-lg p-4">
          <div>
            <p className="text-xs text-emerald-800 dark:text-emerald-300">{t('मुद्दल (Principal)', 'Principal')}</p>
            <p className="text-base font-bold font-mono tabular-nums text-emerald-950 dark:text-emerald-100">{formatINRStrict(rupeesToPaise(calcAmt))}</p>
          </div>
          <div>
            <p className="text-xs text-emerald-800 dark:text-emerald-300">{t('एकूण व्याज (Total Interest)', 'Total Interest')}</p>
            <p className="text-base font-bold font-mono tabular-nums text-emerald-950 dark:text-emerald-100">{formatINRStrict(previewCalc.totalInterestPaise)}</p>
          </div>
          <div>
            <p className="text-xs text-emerald-800 dark:text-emerald-300">{t('एकूण परतफेड (Total)', 'Total Repayment')}</p>
            <p className="text-base font-bold font-mono tabular-nums text-emerald-950 dark:text-emerald-100">{formatINRStrict(previewCalc.totalPayablePaise)}</p>
          </div>
          <div>
            <p className="text-xs text-emerald-800 dark:text-emerald-300">{t('हप्ता रक्कम (Instalment)', 'Instalment')}</p>
            <p className="text-base font-bold font-mono tabular-nums text-emerald-950 dark:text-emerald-100">{formatINRStrict(previewCalc.emiPaise)}</p>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ==================== 3. LOAN DISBURSEMENT ==================== */
export const LoanDisbursementView: React.FC = () => {
  const { settings, summary, loanApps, can, disburseLoan } = useBachat();
  const { lang, t } = usePreferences();
  const methodLabels = getInterestMethodLabels(lang);
  const freqLabels = getFrequencyLabels(lang);

  const approvedApps = useMemo(() => loanApps.filter((a) => a.status === 'approved'), [loanApps]);

  const [selectedAppId, setSelectedAppId] = useState('');
  const selectedApp = approvedApps.find((a) => a.id === selectedAppId) || approvedApps[0] || null;

  const [principalRupees, setPrincipalRupees] = useState('');
  const [annualRate, setAnnualRate] = useState('');
  const [tenure, setTenure] = useState('');
  const [method, setMethod] = useState<InterestMethod>('reducing');
  const [frequency, setFrequency] = useState<RepaymentFrequency>(settings?.repaymentFrequency || 'monthly');
  const [disbDate, setDisbDate] = useState(todayISO());
  const [firstRepDate, setFirstRepDate] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() + 1);
    return d.toISOString().slice(0, 10);
  });
  const [mode, setMode] = useState<PaymentMode>('bank_transfer');
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!selectedApp) return;
    setPrincipalRupees(String(paiseToRupees(selectedApp.approvedPaise ?? selectedApp.requestedPaise)));
    setAnnualRate(String(selectedApp.approvedRate ?? selectedApp.preferredInterestRate));
    setTenure(String(selectedApp.approvedTenureMonths ?? selectedApp.requestedTenureMonths));
    setMethod(selectedApp.interestMethod);
  }, [selectedApp?.id]);

  const effectivePrincipal = principalRupees
    ? rupeesToPaise(principalRupees)
    : (selectedApp?.approvedPaise ?? selectedApp?.requestedPaise ?? 0);
  const effectiveRate = annualRate
    ? parseFloat(annualRate)
    : (selectedApp?.approvedRate ?? selectedApp?.preferredInterestRate ?? 12);
  const effectiveTenure = tenure
    ? parseInt(tenure, 10)
    : (selectedApp?.approvedTenureMonths ?? selectedApp?.requestedTenureMonths ?? 12);

  const preview = useMemo(() => {
    if (!effectivePrincipal) return null;
    return calculateLoanSchedule({
      principalPaise: effectivePrincipal,
      annualInterestRate: effectiveRate,
      tenureCount: effectiveTenure,
      interestMethod: method,
      repaymentFrequency: frequency,
      firstRepaymentDate: firstRepDate,
    });
  }, [effectivePrincipal, effectiveRate, effectiveTenure, method, frequency, firstRepDate]);

  const handleDisburse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedApp) return;
    setBusy(true);
    setMsg(null);
    try {
      const loanNo = await disburseLoan({
        app: selectedApp,
        principalPaise: effectivePrincipal,
        annualInterestRate: effectiveRate,
        tenureMonths: effectiveTenure,
        interestMethod: method,
        repaymentFrequency: frequency,
        disbursementDate: disbDate,
        firstRepaymentDate: firstRepDate,
        disbursementMode: mode,
      });
      setMsg({
        type: 'ok',
        text: t(`कर्ज वितरण पूर्ण झाले! कर्ज क्रमांक: ${loanNo}`, `Loan disbursed successfully! Loan No.: ${loanNo}`),
      });
      setPrincipalRupees('');
      setAnnualRate('');
      setTenure('');
    } catch (err: unknown) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : t('कर्ज वितरण अयशस्वी झाले.', 'Loan disbursement failed.') });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">{t('उपलब्ध रोख शिल्लक', 'Available Cash Balance')}</p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{formatINR(summary.availableCashPaise)}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">{t('उपलब्ध बँक शिल्लक', 'Available Bank Balance')}</p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{formatINR(summary.availableBankPaise)}</p>
        </div>
        <div className="bg-emerald-900 dark:bg-emerald-950 border border-emerald-800 text-white rounded-xl p-4">
          <p className="text-xs text-emerald-200">{t('एकूण उपलब्ध गट निधी (वितरण मर्यादा)', 'Total Available Group Funds')}</p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums">{formatINR(summary.totalGroupFundsPaise)}</p>
        </div>
      </div>

      {msg && (
        <div
          className={`p-3.5 rounded-lg border text-sm ${
            msg.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
              : 'bg-red-50 dark:bg-red-950/60 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
          }`}
        >
          {msg.text}
        </div>
      )}

      {approvedApps.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-sm text-slate-500 dark:text-slate-400">
          {t(
            'वितरणासाठी कोणतेही मंजूर (Approved) कर्ज अर्ज शिल्लक नाहीत. प्रथम "कर्ज अर्ज" मधून अर्ज मंजूर करा.',
            'No approved loan applications pending disbursement. Approve an application under Loan Applications first.'
          )}
        </div>
      ) : (
        <form onSubmit={handleDisburse} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">{t('मंजूर कर्ज वितरित करा', 'Disburse Approved Loan')}</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('मंजूर कर्ज अर्ज निवडा *', 'Select Approved Application *')}</label>
              <select
                value={selectedApp?.id || ''}
                onChange={(e) => setSelectedAppId(e.target.value)}
                className={inputCls}
              >
                {approvedApps.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.applicationNo} — {a.memberName} ({a.memberCode}) · {formatINR(a.approvedPaise ?? a.requestedPaise)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('वितरण माध्यम *', 'Disbursement Mode *')}</label>
              <select value={mode} onChange={(e) => setMode(e.target.value as PaymentMode)} className={inputCls}>
                <option value="bank_transfer">{t('बँक ट्रान्सफर', 'Bank Transfer')}</option>
                <option value="upi">UPI</option>
                <option value="cash">{t('रोख (Cash)', 'Cash')}</option>
                <option value="other">{t('इतर', 'Other')}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('वितरण रक्कम (₹)', 'Disbursement Amount (₹)')}</label>
              <input type="number" required value={principalRupees || paiseToRupees(effectivePrincipal)} onChange={(e) => setPrincipalRupees(e.target.value)} className={`${inputCls} tabular-nums`} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('वार्षिक व्याजदर (%)', 'Annual Interest (%)')}</label>
              <input type="number" step="0.1" required value={annualRate || effectiveRate} onChange={(e) => setAnnualRate(e.target.value)} className={`${inputCls} tabular-nums`} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('कालावधी (हप्ते)', 'Tenure (Instalments)')}</label>
              <input type="number" min="1" required value={tenure || effectiveTenure} onChange={(e) => setTenure(e.target.value)} className={`${inputCls} tabular-nums`} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('व्याज गणना पद्धत', 'Interest Method')}</label>
              <select value={method} onChange={(e) => setMethod(e.target.value as InterestMethod)} className={inputCls}>
                <option value="flat">{methodLabels.flat}</option>
                <option value="reducing">{methodLabels.reducing}</option>
                <option value="custom">{methodLabels.custom}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('परतफेड वारंवारता', 'Repayment Frequency')}</label>
              <select value={frequency} onChange={(e) => setFrequency(e.target.value as RepaymentFrequency)} className={inputCls}>
                <option value="monthly">{freqLabels.monthly}</option>
                <option value="biweekly">{freqLabels.biweekly}</option>
                <option value="weekly">{freqLabels.weekly}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('वितरण दिनांक', 'Disbursement Date')}</label>
              <input type="date" required value={disbDate} onChange={(e) => setDisbDate(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('पहिला हप्ता दिनांक', 'First Repayment Date')}</label>
              <input type="date" required value={firstRepDate} onChange={(e) => setFirstRepDate(e.target.value)} className={inputCls} />
            </div>
          </div>

          {preview && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg p-4 text-sm">
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400">{t('हप्ता रक्कम (EMI)', 'Instalment (EMI)')}</span>
                <p className="font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">{formatINRStrict(preview.emiPaise)}</p>
              </div>
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400">{t('एकूण व्याज', 'Total Interest')}</span>
                <p className="font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">{formatINRStrict(preview.totalInterestPaise)}</p>
              </div>
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400">{t('एकूण परतफेड रक्कम', 'Total Payable')}</span>
                <p className="font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{formatINRStrict(preview.totalPayablePaise)}</p>
              </div>
            </div>
          )}

          {(can('canDisburseLoans') || can('super_admin_only')) && (
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-700 text-white text-sm font-semibold rounded-lg hover:bg-emerald-600 disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
                {busy ? t('वितरण सुरू आहे...', 'Disbursing...') : t('कर्ज वितरित करा व वेळापत्रक तयार करा', 'Disburse Loan & Generate Schedule')}
              </button>
            </div>
          )}
        </form>
      )}
    </div>
  );
};

/* ==================== 4. LOAN REPAYMENT ==================== */
export const LoanRepaymentView: React.FC = () => {
  const { settings, loans, schedules, repayments, can, recordLoanRepayment, reverseLoanRepayment } = useBachat();
  const { lang, t } = usePreferences();
  const repayTypeLabels = getRepaymentTypeLabels(lang);
  const loanStatusLabels = getLoanStatusLabels(lang);
  const modeLabels = getPaymentModeLabels(lang);

  const activeLoans = useMemo(() => loans.filter((l) => l.status !== 'closed'), [loans]);
  const [selectedLoanId, setSelectedLoanId] = useState('');
  const selectedLoan = activeLoans.find((l) => l.id === selectedLoanId) || activeLoans[0] || null;

  const [repayType, setRepayType] = useState<RepaymentType>('regular');
  const [amountRupees, setAmountRupees] = useState('');
  const [mode, setMode] = useState<PaymentMode>('upi');
  const [refNo, setRefNo] = useState('');
  const [payDate, setPayDate] = useState(todayISO());
  const [remarks, setRemarks] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [revTarget, setRevTarget] = useState<LoanRepayment | null>(null);
  const [revReason, setRevReason] = useState('');

  const suggestedRupees = useMemo(() => {
    if (!selectedLoan) return '';
    if (repayType === 'early_closure') {
      return String(paiseToRupees(selectedLoan.outstandingPrincipalPaise + selectedLoan.outstandingInterestPaise));
    }
    return String(paiseToRupees(selectedLoan.emiPaise));
  }, [selectedLoan, repayType]);

  const effectivePaise = rupeesToPaise(amountRupees || suggestedRupees || '0');

  const liveAllocation = useMemo(() => {
    if (!selectedLoan || effectivePaise <= 0) return null;
    const loanSch = schedules.filter((s) => s.loanId === selectedLoan.id);
    return allocateLoanRepayment(selectedLoan, loanSch, effectivePaise, payDate, repayType);
  }, [selectedLoan, schedules, effectivePaise, payDate, repayType]);

  const handleRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLoan) return;
    setBusy(true);
    setMsg(null);
    try {
      const receipt = await recordLoanRepayment({
        loan: selectedLoan,
        amountPaise: effectivePaise,
        paymentMode: mode,
        referenceNo: refNo,
        paymentDate: payDate,
        repaymentType: repayType,
        remarks: remarks || repayTypeLabels[repayType],
      });
      setMsg(t(`कर्ज परतफेड नोंदवली गेली! पावती क्र.: ${receipt}`, `Loan repayment recorded! Receipt No.: ${receipt}`));
      setAmountRupees('');
      setRefNo('');
      setRemarks('');
    } catch (err: unknown) {
      setMsg(err instanceof Error ? err.message : t('परतफेड नोंद करता आली नाही.', 'Could not record repayment.'));
    } finally {
      setBusy(false);
    }
  };

  const handleReverse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revTarget) return;
    setBusy(true);
    try {
      await reverseLoanRepayment(revTarget, revReason);
      setMsg(t(`परतफेड पावती ${revTarget.receiptNo} उलट नोंदवली गेली.`, `Reversal recorded for repayment ${revTarget.receiptNo}.`));
      setRevTarget(null);
      setRevReason('');
    } finally {
      setBusy(false);
    }
  };

  const downloadReceipt = (r: LoanRepayment) => {
    exportReceiptPDF({
      groupName: settings?.groupName || t('बचत (BACHAT)', 'BACHAT'),
      groupAddress: settings?.groupAddress || '',
      receiptNo: r.receiptNo,
      receiptTitle:
        r.repaymentType === 'reversal'
          ? t('कर्ज परतफेड उलट नोंद', 'Repayment Reversal Receipt')
          : t('कर्ज परतफेड पावती', 'Loan Repayment Receipt'),
      date: r.paymentDate,
      memberCode: r.memberCode,
      memberName: r.memberName,
      amountFormatted: formatINRStrict(r.amountPaise),
      paymentMode: modeLabels[r.paymentMode],
      referenceNo: r.referenceNo,
      lang,
      details: [
        { label: t('कर्ज क्रमांक', 'Loan No.'), value: r.loanNo },
        { label: t('परतफेड प्रकार', 'Repayment Type'), value: repayTypeLabels[r.repaymentType] },
        { label: t('जमा मुद्दल (Principal)', 'Principal Paid'), value: formatINRStrict(r.principalAllocatedPaise) },
        { label: t('जमा व्याज (Interest)', 'Interest Paid'), value: formatINRStrict(r.interestAllocatedPaise) },
        { label: t('शेरा', 'Remarks'), value: r.remarks || '-' },
      ],
    });
  };

  return (
    <div className="space-y-6">
      {(can('canRecordRepayments') || can('super_admin_only')) && activeLoans.length > 0 && (
        <form onSubmit={handleRecord} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">{t('कर्ज परतफेड नोंदवा', 'Record Loan Repayment')}</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('सक्रिय कर्ज निवडा *', 'Select Active Loan *')}</label>
              <select
                value={selectedLoan?.id || ''}
                onChange={(e) => {
                  setSelectedLoanId(e.target.value);
                  setAmountRupees('');
                }}
                className={inputCls}
              >
                {activeLoans.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.loanNo} — {l.memberName} ({t('येणे मुद्दल', 'Out.')}: {formatINR(l.outstandingPrincipalPaise)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('परतफेड प्रकार', 'Repayment Type')}</label>
              <select
                value={repayType}
                onChange={(e) => {
                  setRepayType(e.target.value as RepaymentType);
                  setAmountRupees('');
                }}
                className={inputCls}
              >
                <option value="regular">{repayTypeLabels.regular}</option>
                <option value="partial">{repayTypeLabels.partial}</option>
                <option value="advance">{repayTypeLabels.advance}</option>
                <option value="early_closure">{repayTypeLabels.early_closure}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('प्राप्त रक्कम (₹) *', 'Amount Received (₹) *')}</label>
              <input type="number" step="0.01" min="1" required value={amountRupees || suggestedRupees} onChange={(e) => setAmountRupees(e.target.value)} className={`${inputCls} tabular-nums`} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('पेमेंट माध्यम', 'Payment Mode')}</label>
              <select value={mode} onChange={(e) => setMode(e.target.value as PaymentMode)} className={inputCls}>
                <option value="upi">UPI</option>
                <option value="bank_transfer">{t('बँक ट्रान्सफर', 'Bank Transfer')}</option>
                <option value="cash">{t('रोख (Cash)', 'Cash')}</option>
                <option value="other">{t('इतर', 'Other')}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('दिनांक', 'Payment Date')}</label>
              <input type="date" required value={payDate} onChange={(e) => setPayDate(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('संदर्भ क्र. / शेरा', 'Reference No.')}</label>
              <input value={refNo} onChange={(e) => setRefNo(e.target.value)} placeholder="UPI / UTR Ref" className={`${inputCls} font-mono`} />
            </div>
          </div>

          {liveAllocation && (
            <div className="bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-lg p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <span className="text-emerald-800 dark:text-emerald-300">{t('व्याज वाटप (Interest)', 'Interest Allocated')}</span>
                <p className="font-bold font-mono tabular-nums text-emerald-950 dark:text-emerald-100">{formatINRStrict(liveAllocation.interestAllocatedPaise)}</p>
              </div>
              <div>
                <span className="text-emerald-800 dark:text-emerald-300">{t('मुद्दल वाटप (Principal)', 'Principal Allocated')}</span>
                <p className="font-bold font-mono tabular-nums text-emerald-950 dark:text-emerald-100">{formatINRStrict(liveAllocation.principalAllocatedPaise)}</p>
              </div>
              <div>
                <span className="text-emerald-800 dark:text-emerald-300">{t('उर्वरित मुद्दल', 'Remaining Principal')}</span>
                <p className="font-bold font-mono tabular-nums text-amber-800 dark:text-amber-300">{formatINRStrict(liveAllocation.newOutstandingPrincipalPaise)}</p>
              </div>
              <div>
                <span className="text-emerald-800 dark:text-emerald-300">{t('कर्ज स्थिती', 'New Loan Status')}</span>
                <p className="font-bold text-emerald-950 dark:text-emerald-100">{loanStatusLabels[liveAllocation.newLoanStatus]}</p>
              </div>
            </div>
          )}

          <div className="flex justify-end">
            <button type="submit" disabled={busy} className="px-5 py-2.5 bg-emerald-700 text-white text-sm font-semibold rounded-lg hover:bg-emerald-600 disabled:opacity-50">
              {busy ? t('नोंद होत आहे...', 'Saving...') : t('परतफेड नोंदवा व पावती द्या', 'Record Repayment & Receipt')}
            </button>
          </div>
        </form>
      )}

      {msg && (
        <div className="p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-sm flex justify-between">
          <span>{msg}</span>
          <button onClick={() => setMsg(null)} className="text-xs underline">{t('बंद करा', 'Dismiss')}</button>
        </div>
      )}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {t('कर्ज परतफेड इतिहास', 'Loan Repayment History')} ({repayments.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <th className="py-3 px-4">{t('पावती क्र.', 'Receipt No.')}</th>
                <th className="py-3 px-4">{t('दिनांक', 'Date')}</th>
                <th className="py-3 px-4">{t('कर्ज / सदस्य', 'Loan / Member')}</th>
                <th className="py-3 px-4">{t('प्रकार', 'Type')}</th>
                <th className="py-3 px-4 text-right">{t('मुद्दल', 'Principal')}</th>
                <th className="py-3 px-4 text-right">{t('व्याज', 'Interest')}</th>
                <th className="py-3 px-4 text-right">{t('एकूण रक्कम', 'Total')}</th>
                <th className="py-3 px-4 text-right">{t('कृती', 'Actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {repayments.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    {t('अद्याप कोणतीही कर्ज परतफेड नोंदवलेली नाही.', 'No repayments recorded yet.')}
                  </td>
                </tr>
              ) : (
                repayments.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 font-mono text-xs font-semibold">{r.receiptNo}</td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-400">{formatDateDDMMYYYY(r.paymentDate)}</td>
                    <td className="py-3 px-4">
                      <span className="font-mono text-xs text-emerald-800 dark:text-emerald-400 mr-1.5">{r.loanNo}</span>
                      <span className="font-semibold text-slate-900 dark:text-slate-100">{r.memberName}</span>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400">{repayTypeLabels[r.repaymentType]}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{formatINRStrict(r.principalAllocatedPaise)}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{formatINRStrict(r.interestAllocatedPaise)}</td>
                    <td className={`py-3 px-4 text-right font-mono tabular-nums font-semibold ${r.repaymentType === 'reversal' ? 'text-red-600 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                      {formatINRStrict(r.amountPaise)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          onClick={() => downloadReceipt(r)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-200 dark:border-slate-700 rounded text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <FileDown className="w-3.5 h-3.5" />
                          {t('पावती', 'Receipt')}
                        </button>
                        {can('super_admin_only') && r.repaymentType !== 'reversal' && (
                          <button
                            onClick={() => {
                              setRevTarget(r);
                              setRevReason('');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 border border-red-200 dark:border-red-900 rounded text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/60"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            {t('उलट नोंद', 'Reverse')}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {revTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 shadow-lg">
            <h3 className="text-base font-bold text-red-700 dark:text-red-400">
              {t('कर्ज परतफेड उलट नोंद (Reversal)', 'Reverse Loan Repayment')}
            </h3>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              {t(
                `पावती ${revTarget.receiptNo} (${formatINRStrict(revTarget.amountPaise)}) साठी उलट नोंद तयार होईल.`,
                `A reversal entry will be created for receipt ${revTarget.receiptNo} (${formatINRStrict(revTarget.amountPaise)}).`
              )}
            </p>
            <form onSubmit={handleReverse} className="mt-4 space-y-3">
              <input required value={revReason} onChange={(e) => setRevReason(e.target.value)} placeholder={t('उलट नोंदीचे कारण *', 'Reason for reversal *')} className={inputCls} />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setRevTarget(null)} className="px-4 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm">
                  {t('रद्द करा', 'Cancel')}
                </button>
                <button type="submit" disabled={busy} className="px-4 py-2 bg-red-600 text-white text-sm font-semibold rounded-lg">
                  {t('उलट नोंद जतन करा', 'Confirm Reversal')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
