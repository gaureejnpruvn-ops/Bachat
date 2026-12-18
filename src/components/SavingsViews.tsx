import React, { useMemo, useState } from 'react';
import { CalendarPlus, FileDown, RotateCcw, IndianRupee } from 'lucide-react';
import { useBachat } from '../context/BachatContext';
import { usePreferences } from '../context/PreferencesContext';
import { MonthlySavingsDue, PaymentMode, SavingsTransaction } from '../types/bachat';
import {
  currentPeriodKey,
  formatDateDDMMYYYY,
  formatINR,
  formatPeriodLabel,
  getCurrentFinancialYear,
  getDueStatusLabels,
  getPaymentModeLabels,
  paiseToRupees,
  rupeesToPaise,
  todayISO,
} from '../utils/formatters';
import { exportReceiptPDF } from '../utils/exportUtils';

export const MonthlySavingsView: React.FC = () => {
  const { settings, members, dues, can, generateMonthlyDues, recordSavingsCollection } = useBachat();
  const { lang, t } = usePreferences();
  const dueStatusLabels = getDueStatusLabels(lang);

  const [periodKey, setPeriodKey] = useState(currentPeriodKey());
  const [financialYear, setFinancialYear] = useState(settings?.financialYear || getCurrentFinancialYear());
  const [dueDay, setDueDay] = useState(String(settings?.collectionDueDay ?? 10).padStart(2, '0'));
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'partial' | 'pending' | 'overdue'>('all');
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [collectDue, setCollectDue] = useState<MonthlySavingsDue | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMode, setPayMode] = useState<PaymentMode>('upi');
  const [refNo, setRefNo] = useState('');
  const [payDate, setPayDate] = useState(todayISO());
  const [remarks, setRemarks] = useState('');

  const dueDateISO = `${periodKey}-${dueDay.padStart(2, '0')}`;

  const periodDues = useMemo(() => {
    return dues
      .filter((d) => d.periodKey === periodKey)
      .filter((d) => statusFilter === 'all' || d.status === statusFilter)
      .sort((a, b) => a.memberCode.localeCompare(b.memberCode));
  }, [dues, periodKey, statusFilter]);

  const totals = useMemo(() => {
    const allInPeriod = dues.filter((d) => d.periodKey === periodKey);
    const expected = allInPeriod.reduce((s, d) => s + d.expectedPaise, 0);
    const paid = allInPeriod.reduce((s, d) => s + d.paidPaise, 0);
    return { expected, paid, pending: Math.max(0, expected - paid) };
  }, [dues, periodKey]);

  const handleGenerate = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const count = await generateMonthlyDues(periodKey, dueDateISO, financialYear);
      const pLabel = formatPeriodLabel(periodKey, lang);
      setMessage(
        count > 0
          ? t(
              `${pLabel} साठी ${count} सक्रिय सदस्यांची मासिक बचत मागणी तयार झाली.`,
              `Generated monthly savings dues for ${count} active members for ${pLabel}.`
            )
          : t(
              `${pLabel} साठी सर्व सक्रिय सदस्यांच्या नोंदी आधीच उपलब्ध आहेत.`,
              `Dues already exist for all active members for ${pLabel}.`
            )
      );
    } catch (err: unknown) {
      setMessage(err instanceof Error ? err.message : t('त्रुटी आली.', 'An error occurred.'));
    } finally {
      setBusy(false);
    }
  };

  const openCollect = (due: MonthlySavingsDue) => {
    const remaining = Math.max(0, due.expectedPaise - due.paidPaise);
    setCollectDue(due);
    setPayAmount(String(paiseToRupees(remaining)));
    setPayMode('upi');
    setRefNo('');
    setPayDate(todayISO());
    setRemarks(`${formatPeriodLabel(due.periodKey, lang)} ${t('मासिक बचत', 'Monthly Savings')}`);
  };

  const handleQuickCollect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!collectDue) return;
    const member = members.find((m) => m.id === collectDue.memberId);
    if (!member) return;
    setBusy(true);
    try {
      const receipt = await recordSavingsCollection({
        dueId: collectDue.id,
        member,
        periodKey: collectDue.periodKey,
        financialYear: collectDue.financialYear,
        amountPaise: rupeesToPaise(payAmount),
        paymentMode: payMode,
        referenceNo: refNo,
        paymentDate: payDate,
        remarks,
      });
      setMessage(t(`बचत रक्कम नोंदवली गेली! पावती क्रमांक: ${receipt}`, `Savings payment recorded! Receipt No.: ${receipt}`));
      setCollectDue(null);
    } catch (err: unknown) {
      setMessage(err instanceof Error ? err.message : t('त्रुटी आली.', 'An error occurred.'));
    } finally {
      setBusy(false);
    }
  };

  const inputCls =
    'w-full px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-lg text-sm';

  return (
    <div className="space-y-5">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {t('संकलन महिना', 'Collection Month')}
            </label>
            <input type="month" value={periodKey} onChange={(e) => setPeriodKey(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {t('आर्थिक वर्ष', 'Financial Year')}
            </label>
            <input value={financialYear} onChange={(e) => setFinancialYear(e.target.value)} className={`${inputCls} font-mono`} />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {t('देय दिवस (१-२८)', 'Due Day (1-28)')}
            </label>
            <input type="number" min="1" max="28" value={dueDay} onChange={(e) => setDueDay(e.target.value)} className={`${inputCls} tabular-nums`} />
          </div>
        </div>

        {(can('canRecordSavings') || can('super_admin_only')) && (
          <button
            onClick={handleGenerate}
            disabled={busy}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-emerald-700 text-white text-sm font-semibold rounded-lg hover:bg-emerald-600 whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <CalendarPlus className="w-4 h-4" />
            {t('सर्व सक्रिय सदस्यांची देय रक्कम तयार करा', 'Generate Dues for Active Members')}
          </button>
        )}
      </div>

      {/* Period Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t('अपेक्षित मासिक संकलन', 'Expected Monthly Collection')} ({formatPeriodLabel(periodKey, lang)})
          </p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">{formatINR(totals.expected)}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">{t('प्रत्यक्ष जमा बचत', 'Actual Collected')}</p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{formatINR(totals.paid)}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t('बाकी / प्रलंबित रक्कम (गट निधीत मोजलेली नाही)', 'Pending Amount (Excluded from Cash Funds)')}
          </p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400">{formatINR(totals.pending)}</p>
        </div>
      </div>

      {message && (
        <div className="p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-sm flex justify-between">
          <span>{message}</span>
          <button onClick={() => setMessage(null)} className="text-xs underline">{t('बंद करा', 'Dismiss')}</button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit text-xs font-medium">
        {(['all', 'paid', 'partial', 'pending', 'overdue'] as const).map((st) => (
          <button
            key={st}
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1.5 rounded-md transition-colors whitespace-nowrap ${
              statusFilter === st
                ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            {st === 'all' ? t('सर्व', 'All') : dueStatusLabels[st]}
          </button>
        ))}
      </div>

      {/* Dues Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <th className="py-3 px-4">{t('सदस्य कोड', 'Member ID')}</th>
                <th className="py-3 px-4">{t('सदस्याचे नाव', 'Member Name')}</th>
                <th className="py-3 px-4">{t('देय दिनांक', 'Due Date')}</th>
                <th className="py-3 px-4 text-right">{t('अपेक्षित रक्कम', 'Expected')}</th>
                <th className="py-3 px-4 text-right">{t('जमा रक्कम', 'Paid')}</th>
                <th className="py-3 px-4 text-right">{t('बाकी रक्कम', 'Pending')}</th>
                <th className="py-3 px-4">{t('स्थिती', 'Status')}</th>
                <th className="py-3 px-4 text-right">{t('कृती', 'Action')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {periodDues.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    {t(
                      'या महिन्यासाठी अद्याप देय नोंदी तयार केलेल्या नाहीत. वरील बटण दाबून नोंदी तयार करा.',
                      'No monthly dues generated for this period yet. Click the button above to generate dues.'
                    )}
                  </td>
                </tr>
              ) : (
                periodDues.map((d) => {
                  const rem = Math.max(0, d.expectedPaise - d.paidPaise);
                  return (
                    <tr key={d.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-mono font-semibold text-emerald-800 dark:text-emerald-400">{d.memberCode}</td>
                      <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">{d.memberName}</td>
                      <td className="py-3 px-4 text-xs font-mono text-slate-600 dark:text-slate-400">{formatDateDDMMYYYY(d.dueDate)}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">{formatINR(d.expectedPaise)}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">
                        {formatINR(d.paidPaise)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">{formatINR(rem)}</td>
                      <td className="py-3 px-4 text-xs font-semibold">
                        <span
                          className={
                            d.status === 'paid'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : d.status === 'overdue'
                              ? 'text-red-600 dark:text-red-400'
                              : d.status === 'partial'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-slate-600 dark:text-slate-400'
                          }
                        >
                          {dueStatusLabels[d.status]}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        {rem > 0 && (can('canRecordSavings') || can('super_admin_only')) ? (
                          <button
                            onClick={() => openCollect(d)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-700 text-white text-xs font-semibold rounded-md hover:bg-emerald-600 whitespace-nowrap"
                          >
                            <IndianRupee className="w-3.5 h-3.5" />
                            {t('रक्कम जमा करा', 'Record Payment')}
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">{rem === 0 ? t('पूर्ण', 'Settled') : '-'}</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Collect Modal */}
      {collectDue && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 shadow-lg">
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {t('बचत रक्कम नोंदवा', 'Record Savings Payment')} — {collectDue.memberName} ({collectDue.memberCode})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {t('महिना', 'Month')}: {formatPeriodLabel(collectDue.periodKey, lang)} · {t('बाकी रक्कम', 'Balance')}:{' '}
              {formatINR(Math.max(0, collectDue.expectedPaise - collectDue.paidPaise))}
            </p>
            <form onSubmit={handleQuickCollect} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {t('प्राप्त रक्कम (₹) *', 'Amount Received (₹) *')}
                </label>
                <input type="number" step="0.01" min="1" required value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className={`${inputCls} tabular-nums`} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t('पेमेंट माध्यम', 'Payment Mode')}
                  </label>
                  <select value={payMode} onChange={(e) => setPayMode(e.target.value as PaymentMode)} className={inputCls}>
                    <option value="cash">{t('रोख (Cash)', 'Cash')}</option>
                    <option value="upi">UPI</option>
                    <option value="bank_transfer">{t('बँक ट्रान्सफर', 'Bank Transfer')}</option>
                    <option value="other">{t('इतर', 'Other')}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t('दिनांक', 'Date')}
                  </label>
                  <input type="date" required value={payDate} onChange={(e) => setPayDate(e.target.value)} className={inputCls} />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {t('व्यवहार संदर्भ क्र. (UPI / UTR)', 'Transaction Reference (UPI / UTR)')}
                </label>
                <input value={refNo} onChange={(e) => setRefNo(e.target.value)} placeholder="UPI4123456" className={`${inputCls} font-mono`} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('शेरा', 'Remarks')}</label>
                <input value={remarks} onChange={(e) => setRemarks(e.target.value)} className={inputCls} />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setCollectDue(null)} className="px-4 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm text-slate-700 dark:text-slate-200">
                  {t('रद्द करा', 'Cancel')}
                </button>
                <button type="submit" disabled={busy} className="px-5 py-2 bg-emerald-700 text-white text-sm font-semibold rounded-lg hover:bg-emerald-600">
                  {t('पावती तयार करा व जतन करा', 'Save & Generate Receipt')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export const SavingsCollectionView: React.FC = () => {
  const {
    settings,
    members,
    dues,
    savingsTxs,
    can,
    recordSavingsCollection,
    reverseSavingsTransaction,
  } = useBachat();
  const { lang, t } = usePreferences();
  const modeLabels = getPaymentModeLabels(lang);

  const [selectedMemberId, setSelectedMemberId] = useState('');
  const [periodKey, setPeriodKey] = useState(currentPeriodKey());
  const [amountRupees, setAmountRupees] = useState('');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('upi');
  const [referenceNo, setReferenceNo] = useState('');
  const [paymentDate, setPaymentDate] = useState(todayISO());
  const [remarks, setRemarks] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [revTarget, setRevTarget] = useState<SavingsTransaction | null>(null);
  const [revReason, setRevReason] = useState('');

  const activeMembers = useMemo(
    () => members.filter((m) => m.status === 'active').sort((a, b) => a.memberCode.localeCompare(b.memberCode)),
    [members]
  );

  const handleMemberChange = (mId: string) => {
    setSelectedMemberId(mId);
    const m = members.find((x) => x.id === mId);
    if (m) {
      const due = dues.find((d) => d.memberId === mId && d.periodKey === periodKey);
      const suggested = due ? Math.max(0, due.expectedPaise - due.paidPaise) : m.monthlySavingsPaise;
      setAmountRupees(String(paiseToRupees(suggested)));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const m = members.find((x) => x.id === selectedMemberId);
    if (!m) return;
    setBusy(true);
    setMsg(null);
    try {
      const matchingDue = dues.find((d) => d.memberId === m.id && d.periodKey === periodKey);
      const receiptNo = await recordSavingsCollection({
        dueId: matchingDue?.id || `direct_${m.id}_${periodKey}`,
        member: m,
        periodKey,
        financialYear: settings?.financialYear || getCurrentFinancialYear(paymentDate),
        amountPaise: rupeesToPaise(amountRupees),
        paymentMode,
        referenceNo,
        paymentDate,
        remarks: remarks || `${formatPeriodLabel(periodKey, lang)} ${t('बचत जमा', 'Savings Deposit')}`,
      });
      setMsg(t(`बचत संकलन यशस्वी! पावती क्रमांक: ${receiptNo}`, `Savings collected! Receipt No.: ${receiptNo}`));
      setAmountRupees('');
      setReferenceNo('');
      setRemarks('');
    } catch (err: unknown) {
      setMsg(err instanceof Error ? err.message : t('नोंद करता आली नाही.', 'Could not save entry.'));
    } finally {
      setBusy(false);
    }
  };

  const handleReverse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revTarget) return;
    setBusy(true);
    try {
      await reverseSavingsTransaction(revTarget, revReason);
      setMsg(
        t(
          `पावती ${revTarget.receiptNo} साठी उलट नोंद (Reversal) यशस्वीरित्या तयार केली.`,
          `Reversal entry created for receipt ${revTarget.receiptNo}.`
        )
      );
      setRevTarget(null);
      setRevReason('');
    } finally {
      setBusy(false);
    }
  };

  const downloadReceipt = (tx: SavingsTransaction) => {
    exportReceiptPDF({
      groupName: settings?.groupName || t('बचत (BACHAT)', 'BACHAT'),
      groupAddress: settings?.groupAddress || '',
      receiptNo: tx.receiptNo,
      receiptTitle:
        tx.entryType === 'reversal'
          ? t('बचत उलट नोंद पावती', 'Savings Reversal Receipt')
          : t('मासिक बचत पावती', 'Monthly Savings Receipt'),
      date: tx.paymentDate,
      memberCode: tx.memberCode,
      memberName: tx.memberName,
      amountFormatted: formatINR(tx.amountPaise),
      paymentMode: modeLabels[tx.paymentMode],
      referenceNo: tx.referenceNo,
      lang,
      details: [
        { label: t('संकलन महिना', 'Collection Month'), value: formatPeriodLabel(tx.periodKey, lang) },
        { label: t('आर्थिक वर्ष', 'Financial Year'), value: tx.financialYear },
        { label: t('तपशील / शेरा', 'Remarks'), value: tx.remarks || '-' },
      ],
    });
  };

  const sortedTxs = useMemo(
    () => [...savingsTxs].sort((a, b) => b.paymentDate.localeCompare(a.paymentDate)),
    [savingsTxs]
  );

  const inputCls =
    'w-full px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-lg text-sm';

  return (
    <div className="space-y-6">
      {(can('canRecordSavings') || can('super_admin_only')) && (
        <form onSubmit={handleSubmit} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {t('नवीन बचत संकलन नोंदवा', 'Record Savings Collection')}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {t('सदस्य निवडा *', 'Select Member *')}
              </label>
              <select required value={selectedMemberId} onChange={(e) => handleMemberChange(e.target.value)} className={inputCls}>
                <option value="">{t('-- सदस्य निवडा --', '-- Select Member --')}</option>
                {activeMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.memberCode} - {m.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {t('बचत महिना *', 'Savings Month *')}
              </label>
              <input type="month" required value={periodKey} onChange={(e) => setPeriodKey(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {t('रक्कम (₹) *', 'Amount (₹) *')}
              </label>
              <input type="number" step="0.01" min="1" required value={amountRupees} onChange={(e) => setAmountRupees(e.target.value)} className={`${inputCls} tabular-nums`} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {t('पेमेंट माध्यम *', 'Payment Mode *')}
              </label>
              <select value={paymentMode} onChange={(e) => setPaymentMode(e.target.value as PaymentMode)} className={inputCls}>
                <option value="cash">{t('रोख (Cash)', 'Cash')}</option>
                <option value="upi">UPI</option>
                <option value="bank_transfer">{t('बँक ट्रान्सफर', 'Bank Transfer')}</option>
                <option value="other">{t('इतर', 'Other')}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {t('जमा दिनांक *', 'Payment Date *')}
              </label>
              <input type="date" required value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {t('संदर्भ क्रमांक', 'Reference No.')}
              </label>
              <input value={referenceNo} onChange={(e) => setReferenceNo(e.target.value)} placeholder="UPI / Cheque / Ref" className={`${inputCls} font-mono`} />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {t('शेरा', 'Remarks')}
              </label>
              <input value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder={t('उदा. मासिक बचत जमा', 'e.g. Monthly savings deposit')} className={inputCls} />
            </div>
          </div>

          <div className="flex justify-end">
            <button type="submit" disabled={busy} className="px-5 py-2.5 bg-emerald-700 text-white text-sm font-semibold rounded-lg hover:bg-emerald-600 disabled:opacity-50">
              {busy ? t('नोंद होत आहे...', 'Saving...') : t('बचत जमा नोंदवा व पावती द्या', 'Record Savings & Issue Receipt')}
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

      {/* Savings History Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {t('बचत संकलन इतिहास', 'Savings Collection History')} ({sortedTxs.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <th className="py-3 px-4">{t('पावती क्र.', 'Receipt No.')}</th>
                <th className="py-3 px-4">{t('दिनांक', 'Date')}</th>
                <th className="py-3 px-4">{t('सदस्य', 'Member')}</th>
                <th className="py-3 px-4">{t('महिना', 'Month')}</th>
                <th className="py-3 px-4">{t('माध्यम / संदर्भ', 'Mode / Ref')}</th>
                <th className="py-3 px-4 text-right">{t('रक्कम', 'Amount')}</th>
                <th className="py-3 px-4 text-right">{t('पावती / दुरुस्ती', 'Receipt / Reversal')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {sortedTxs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    {t('अद्याप कोणतेही बचत व्यवहार नोंदवलेले नाहीत.', 'No savings transactions recorded yet.')}
                  </td>
                </tr>
              ) : (
                sortedTxs.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-800 dark:text-slate-200">{tx.receiptNo}</td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-400">{formatDateDDMMYYYY(tx.paymentDate)}</td>
                    <td className="py-3 px-4">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">{tx.memberName}</span>
                      <span className="text-xs text-slate-400 ml-1.5 font-mono">({tx.memberCode})</span>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400">{formatPeriodLabel(tx.periodKey, lang)}</td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400">
                      {modeLabels[tx.paymentMode]}
                      {tx.referenceNo ? ` · ${tx.referenceNo}` : ''}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono tabular-nums font-semibold ${
                        tx.entryType === 'reversal' ? 'text-red-600 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {formatINR(tx.amountPaise)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          onClick={() => downloadReceipt(tx)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-200 dark:border-slate-700 rounded text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <FileDown className="w-3.5 h-3.5" />
                          {t('पावती', 'Receipt')}
                        </button>
                        {can('super_admin_only') && tx.entryType === 'collection' && (
                          <button
                            onClick={() => {
                              setRevTarget(tx);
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

      {/* Reversal Modal */}
      {revTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 shadow-lg">
            <h3 className="text-base font-bold text-red-700 dark:text-red-400">
              {t('बचत व्यवहार उलट नोंद (Reversal Entry)', 'Reverse Savings Entry')}
            </h3>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              {t(
                `नियमानुसार पूर्ण झालेला व्यवहार हटवला जात नाही; त्याऐवजी पावती ${revTarget.receiptNo} (${formatINR(revTarget.amountPaise)}) साठी उलट नोंद तयार होईल.`,
                `Completed transactions are never deleted; instead a reversal entry will be created for receipt ${revTarget.receiptNo} (${formatINR(revTarget.amountPaise)}).`
              )}
            </p>
            <form onSubmit={handleReverse} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {t('उलट नोंदीचे कारण *', 'Reason for Reversal *')}
                </label>
                <input required value={revReason} onChange={(e) => setRevReason(e.target.value)} placeholder={t('उदा. चुकीची रक्कम / डुप्लिकेट नोंद', 'e.g. Wrong amount / duplicate')} className={inputCls} />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setRevTarget(null)} className="px-4 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm text-slate-700 dark:text-slate-200">
                  {t('रद्द करा', 'Cancel')}
                </button>
                <button type="submit" disabled={busy} className="px-4 py-2 bg-red-600 text-white text-sm font-semibold rounded-lg hover:bg-red-700">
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
