import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  FileDown,
  FileUp,
  Lock,
  Send,
  X,
  XCircle,
} from 'lucide-react';
import { useBachat } from '../context/BachatContext';
import { usePreferences } from '../context/PreferencesContext';
import { MemberPaymentSubmission, PaymentMode, PaymentSubmissionStatus } from '../types/bachat';
import {
  currentPeriodKey,
  formatDateDDMMYYYY,
  formatINRStrict,
  formatPaymentMonthLabel,
  getPaymentModeLabels,
  getPaymentSubmissionStatusLabels,
  paiseToRupees,
  rupeesToPaise,
  todayISO,
} from '../utils/formatters';
import { exportVerifiedPaymentReceiptPDF } from '../utils/exportUtils';

const PAYMENT_STATUS_BADGE: Record<PaymentSubmissionStatus, string> = {
  SUBMITTED: 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800',
  'UNDER VERIFICATION': 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800',
  APPROVED: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
  REJECTED: 'bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 border-red-200 dark:border-red-900',
  'CORRECTION REQUIRED': 'bg-orange-50 dark:bg-orange-950/60 text-orange-800 dark:text-orange-300 border-orange-200 dark:border-orange-800',
};

export const MemberPaymentSubmitView: React.FC<{ onSubmitted?: () => void }> = ({ onSubmitted }) => {
  const { members, dues, loans, schedules, submitMemberPayment } = useBachat();
  const { lang, t } = usePreferences();
  const paymentModeLabels = getPaymentModeLabels(lang);

  const member = members[0] || null;
  const activeMemberLoans = useMemo(
    () => loans.filter((l) => l.status !== 'closed'),
    [loans]
  );

  const [paymentMonth, setPaymentMonth] = useState(currentPeriodKey());
  const [paymentDate, setPaymentDate] = useState(todayISO());
  const [selectedLoanId, setSelectedLoanId] = useState<string>(activeMemberLoans[0]?.id || '');
  const [savingsRupees, setSavingsRupees] = useState(
    member ? String(paiseToRupees(member.monthlySavingsPaise)) : '0'
  );
  const [principalRupees, setPrincipalRupees] = useState('0');
  const [interestRupees, setInterestRupees] = useState('0');
  const [otherChargesRupees, setOtherChargesRupees] = useState('0');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('upi');
  const [transactionId, setTransactionId] = useState('');
  const [remarks, setRemarks] = useState('');
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);

  const [reviewStep, setReviewStep] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successSub, setSuccessSub] = useState<MemberPaymentSubmission | null>(null);

  useEffect(() => {
    if (activeMemberLoans.length > 0 && !selectedLoanId) {
      setSelectedLoanId(activeMemberLoans[0].id);
    }
  }, [activeMemberLoans, selectedLoanId]);

  const monthDue = useMemo(
    () => dues.find((d) => d.periodKey === paymentMonth),
    [dues, paymentMonth]
  );
  const nextLoanInst = useMemo(() => {
    if (!selectedLoanId) return null;
    return (
      schedules
        .filter((s) => s.loanId === selectedLoanId && s.status !== 'paid')
        .sort((a, b) => a.installmentNo - b.installmentNo)[0] || null
    );
  }, [schedules, selectedLoanId]);

  const savingsPaise = Math.max(0, rupeesToPaise(savingsRupees || '0'));
  const principalPaise = Math.max(0, rupeesToPaise(principalRupees || '0'));
  const interestPaise = Math.max(0, rupeesToPaise(interestRupees || '0'));
  const otherChargesPaise = Math.max(0, rupeesToPaise(otherChargesRupees || '0'));
  const totalPaise = savingsPaise + principalPaise + interestPaise + otherChargesPaise;

  if (!member) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-sm text-slate-500">
        {t('सदस्य माहिती लोड होत आहे.', 'Loading member profile.')}
      </div>
    );
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    if (!file) {
      setAttachmentFile(null);
      return;
    }
    const allowed = ['application/pdf', 'image/jpeg', 'image/png'];
    if (!allowed.includes(file.type)) {
      setError(t('फक्त PDF, JPG, JPEG किंवा PNG फाइल अपलोड करा.', 'Only PDF, JPG, JPEG, or PNG files are allowed.'));
      e.target.value = '';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError(t('फाइल आकार ५ MB पेक्षा कमी असावा.', 'File size must be under 5 MB.'));
      e.target.value = '';
      return;
    }
    setError(null);
    setAttachmentFile(file);
  };

  const handleOpenReview = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!/^\d{4}-\d{2}$/.test(paymentMonth)) {
      setError(t('कृपया पेमेंट महिना निवडा.', 'Please select payment month.'));
      return;
    }
    if (totalPaise <= 0) {
      setError(t('एकूण पेमेंट रक्कम ₹० पेक्षा जास्त असणे आवश्यक आहे.', 'Total payment must be greater than ₹0.'));
      return;
    }
    if ((paymentMode === 'upi' || paymentMode === 'bank_transfer') && transactionId.trim().length < 3) {
      setError(
        t(
          'UPI किंवा बँक ट्रान्सफरसाठी वैध ट्रान्झॅक्शन आयडी / UTR क्रमांक प्रविष्ट करा.',
          'Please enter a valid Transaction ID / UTR Number for UPI or Bank Transfer.'
        )
      );
      return;
    }
    setReviewStep(true);
  };

  const handleConfirmSubmit = async () => {
    setBusy(true);
    setError(null);
    try {
      const sub = await submitMemberPayment({
        member_id: member.id,
        payment_month: paymentMonth,
        payment_date: paymentDate,
        savings_amount: savingsPaise,
        principal_amount: principalPaise,
        interest_amount: interestPaise,
        other_charges: otherChargesPaise,
        loan_id: principalPaise + interestPaise > 0 ? selectedLoanId || undefined : undefined,
        payment_mode: paymentMode,
        transaction_id: transactionId.trim(),
        remarks: remarks.trim(),
        attachmentFile,
      });
      setSuccessSub(sub);
      setReviewStep(false);
      setTransactionId('');
      setRemarks('');
      setAttachmentFile(null);
      setPrincipalRupees('0');
      setInterestRupees('0');
      setOtherChargesRupees('0');
    } catch (err: unknown) {
      setReviewStep(false);
      setError(err instanceof Error ? err.message : t('पेमेंट सादर करताना त्रुटी आली.', 'Failed to submit payment.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {successSub && (
        <div className="bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="text-sm">
              <p className="font-bold text-emerald-900 dark:text-emerald-200">
                {t('पेमेंट तपशील पडताळणीसाठी यशस्वीरित्या सादर झाले!', 'Payment details submitted for admin verification!')}
              </p>
              <p className="text-xs text-emerald-800 dark:text-emerald-300 mt-1">
                {t('संदर्भ क्र.:', 'Reference No:')} <span className="font-mono font-bold">{successSub.payment_reference_no}</span> ·{' '}
                {formatPaymentMonthLabel(successSub.payment_month, lang)} · {formatINRStrict(successSub.total_amount)}
              </p>
              <p className="text-xs text-emerald-700 dark:text-emerald-400 mt-0.5">
                {t(
                  'प्रशासक पडताळणी पूर्ण झाल्यानंतरच रक्कम अधिकृत खात्यात जमा होईल आणि डिजिटल पावती उपलब्ध होईल.',
                  'Balances update and official PDF receipt unlocks once admin approves this payment.'
                )}
              </p>
            </div>
          </div>
          {onSubmitted && (
            <button
              type="button"
              onClick={onSubmitted}
              className="px-4 py-2 bg-emerald-700 text-white text-xs font-semibold rounded-lg hover:bg-emerald-800 shrink-0"
            >
              {t('माझे पेमेंट इतिहास पहा', 'View Payment History')}
            </button>
          )}
        </div>
      )}

      {/* Helpful Dues & EMI Hint Strip */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t('निवडलेल्या महिन्याची बचत देय रक्कम', 'Monthly Savings Due')} ({formatPaymentMonthLabel(paymentMonth, lang)})
            </p>
            <p className="text-base font-bold font-mono text-slate-900 dark:text-slate-100 mt-0.5">
              {formatINRStrict(monthDue ? Math.max(0, monthDue.expectedPaise - monthDue.paidPaise) : member.monthlySavingsPaise)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              const rem = monthDue ? Math.max(0, monthDue.expectedPaise - monthDue.paidPaise) : member.monthlySavingsPaise;
              setSavingsRupees(String(paiseToRupees(rem)));
            }}
            className="px-3 py-1.5 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-semibold rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
          >
            {t('बचत भरा', 'Auto-fill Savings')}
          </button>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t('सक्रिय कर्ज पुढील हप्ता', 'Active Loan Next Instalment')}
            </p>
            {nextLoanInst ? (
              <p className="text-sm font-bold font-mono text-slate-900 dark:text-slate-100 mt-0.5">
                {nextLoanInst.loanNo} #{nextLoanInst.installmentNo} · {formatINRStrict(Math.max(0, nextLoanInst.principalDuePaise - nextLoanInst.principalPaidPaise))} + {formatINRStrict(Math.max(0, nextLoanInst.interestDuePaise - nextLoanInst.interestPaidPaise))}
              </p>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {t('सध्या कोणताही प्रलंबित कर्ज हप्ता नाही.', 'No pending loan instalment.')}
              </p>
            )}
          </div>
          {nextLoanInst && (
            <button
              type="button"
              onClick={() => {
                setPrincipalRupees(String(paiseToRupees(Math.max(0, nextLoanInst.principalDuePaise - nextLoanInst.principalPaidPaise))));
                setInterestRupees(String(paiseToRupees(Math.max(0, nextLoanInst.interestDuePaise - nextLoanInst.interestPaidPaise))));
              }}
              className="px-3 py-1.5 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-semibold rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-900/50 shrink-0"
            >
              {t('हप्ता भरा', 'Auto-fill EMI')}
            </button>
          )}
        </div>
      </div>

      {/* Main Submission Form */}
      <form
        onSubmit={handleOpenReview}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5"
      >
        <div className="border-b border-slate-200 dark:border-slate-800 pb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {t('माझे पेमेंट अपडेट करा (Member Payment Submission)', 'Update My Payment')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {t(
                'बचत, कर्ज मुद्दल, व्याज आणि इतर शुल्क रक्कम स्वतंत्र भरा. एकूण रक्कम आपोआप मोजली जाईल.',
                'Enter Savings, Principal, Interest, and Other Charges separately. Total calculates automatically.'
              )}
            </p>
          </div>
          <span className="text-xs font-semibold px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
            {formatPaymentMonthLabel(paymentMonth, lang)}
          </span>
        </div>

        {/* 1-4: Member Info, Month, Date */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              {t('१. सदस्य आयडी (Member ID)', '1. Member ID')}
            </label>
            <input
              readOnly
              value={member.memberCode}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-mono font-bold bg-slate-100 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              {t('२. सदस्याचे नाव (Member Name)', '2. Member Name')}
            </label>
            <input
              readOnly
              value={member.fullName}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-semibold bg-slate-100 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              {t('३. पेमेंट महिना (Payment Month) *', '3. Payment Month *')}
            </label>
            <input
              type="month"
              required
              value={paymentMonth}
              onChange={(e) => setPaymentMonth(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              {t('४. पेमेंट दिनांक (Payment Date) *', '4. Payment Date *')}
            </label>
            <input
              type="date"
              required
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        {/* Active Loan Selector (if member has loans) */}
        {activeMemberLoans.length > 0 && (
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              {t('कर्ज खाते निवडा (मुद्दल/व्याज भरत असल्यास)', 'Select Loan Account (if paying Loan Principal / Interest)')}
            </label>
            <select
              value={selectedLoanId}
              onChange={(e) => setSelectedLoanId(e.target.value)}
              className="w-full sm:max-w-md px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              {activeMemberLoans.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.loanNo} — {t('शिल्लक मुद्दल', 'Out. Prin')}: {formatINRStrict(l.outstandingPrincipalPaise)} | {t('शिल्लक व्याज', 'Out. Int')}: {formatINRStrict(l.outstandingInterestPaise)}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* 5-9: Breakdown Amounts + Auto-Calculated Total */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              {t('५. मासिक बचत (₹)', '5. Monthly Savings (₹)')}
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={savingsRupees}
              onChange={(e) => setSavingsRupees(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm font-mono tabular-nums bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              {t('६. कर्ज मुद्दल परतफेड (₹)', '6. Loan Principal (₹)')}
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={principalRupees}
              onChange={(e) => setPrincipalRupees(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm font-mono tabular-nums bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              {t('७. कर्ज व्याज (₹)', '7. Loan Interest (₹)')}
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={interestRupees}
              onChange={(e) => setInterestRupees(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm font-mono tabular-nums bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              {t('८. इतर शुल्क (₹)', '8. Other Charges (₹)')}
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={otherChargesRupees}
              onChange={(e) => setOtherChargesRupees(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm font-mono tabular-nums bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-lg p-2.5">
            <span className="block text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
              {t('९. एकूण पेमेंट (Total)', '9. Total Payment')}
            </span>
            <span className="block text-lg font-bold font-mono tabular-nums text-emerald-900 dark:text-emerald-100">
              {formatINRStrict(totalPaise)}
            </span>
          </div>
        </div>

        {/* 10-13: Payment Mode, UTR, Screenshot, Remarks */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              {t('१०. पेमेंट माध्यम (Payment Mode) *', '10. Payment Mode *')}
            </label>
            <select
              value={paymentMode}
              onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              <option value="upi">{paymentModeLabels.upi}</option>
              <option value="bank_transfer">{paymentModeLabels.bank_transfer}</option>
              <option value="cash">{paymentModeLabels.cash}</option>
              <option value="other">{paymentModeLabels.other}</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              {t('११. ट्रान्झॅक्शन आयडी / UTR क्रमांक', '11. Transaction ID / UTR Number')}{' '}
              {(paymentMode === 'upi' || paymentMode === 'bank_transfer') && '*'}
            </label>
            <input
              value={transactionId}
              onChange={(e) => setTransactionId(e.target.value)}
              required={paymentMode === 'upi' || paymentMode === 'bank_transfer'}
              placeholder={paymentMode === 'cash' ? t('ऐच्छिक (उदा. रोख संदर्भ)', 'Optional (e.g. Cash slip no)') : t('उदा. UTR4129901827', 'e.g. UTR4129901827')}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              {t('१२. पेमेंट स्क्रीनशॉट / पावती (PDF/JPG/PNG)', '12. Payment Screenshot / Receipt')}
            </label>
            <label className="flex items-center gap-2 px-3 py-2 border border-dashed border-slate-300 dark:border-slate-700 rounded-lg text-xs cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 text-slate-700 dark:text-slate-300">
              <FileUp className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <span className="truncate">
                {attachmentFile ? attachmentFile.name : t('फाइल निवडा (कमाल ५ MB)', 'Choose File (Max 5 MB)')}
              </span>
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              {t('१३. शेरा (Remarks)', '13. Remarks')}
            </label>
            <input
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder={t('पेमेंटबद्दल अतिरिक्त माहिती असल्यास येथे लिहा...', 'Optional notes about this payment...')}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={busy || totalPaise <= 0}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-700 text-white text-sm font-semibold rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors"
          >
            <Send className="w-4 h-4" />
            {t('पेमेंट सारांश तपासा व सादर करा', 'Review & Submit Payment')}
          </button>
        </div>
      </form>

      {/* Pre-Submission Summary Confirmation Modal */}
      {reviewStep && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h4 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {t('पेमेंट सारांश खात्री (Payment Summary)', 'Confirm Payment Summary')}
              </h4>
              <button onClick={() => setReviewStep(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2 text-sm">
              <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400">{t('सदस्य', 'Member')}</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">{member.fullName} ({member.memberCode})</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400">{t('पेमेंट महिना', 'Payment Month')}</span>
                <span className="font-semibold text-emerald-700 dark:text-emerald-400">{formatPaymentMonthLabel(paymentMonth, lang)}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400">{t('पेमेंट दिनांक', 'Payment Date')}</span>
                <span className="font-mono">{formatDateDDMMYYYY(paymentDate)}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400">{t('मासिक बचत', 'Monthly Savings')}</span>
                <span className="font-mono">{formatINRStrict(savingsPaise)}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400">{t('कर्ज मुद्दल परतफेड', 'Principal Repayment')}</span>
                <span className="font-mono">{formatINRStrict(principalPaise)}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400">{t('कर्ज व्याज', 'Loan Interest')}</span>
                <span className="font-mono">{formatINRStrict(interestPaise)}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400">{t('इतर शुल्क', 'Other Charges')}</span>
                <span className="font-mono">{formatINRStrict(otherChargesPaise)}</span>
              </div>
              <div className="flex justify-between py-2 bg-emerald-50 dark:bg-emerald-950/60 px-3 rounded-lg">
                <span className="font-bold text-emerald-900 dark:text-emerald-200">{t('एकूण पेमेंट', 'Total Payment')}</span>
                <span className="font-bold font-mono text-lg text-emerald-800 dark:text-emerald-300">{formatINRStrict(totalPaise)}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400">{t('माध्यम / ट्रान्झॅक्शन आयडी', 'Mode / Transaction ID')}</span>
                <span className="font-mono text-xs">{paymentModeLabels[paymentMode]} · {transactionId || '-'}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-500 dark:text-slate-400">{t('अपलोड पावती', 'Receipt File')}</span>
                <span className="text-xs">{attachmentFile ? attachmentFile.name : t('अपलोड नाही', 'None')}</span>
              </div>
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setReviewStep(false)}
                className="px-4 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                {t('दुरुस्ती करा (Edit)', 'Edit Details')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmSubmit}
                className="px-5 py-2 bg-emerald-700 text-white rounded-lg text-xs font-semibold hover:bg-emerald-800 disabled:opacity-60"
              >
                {busy ? t('सादर होत आहे...', 'Submitting...') : t('निश्चित सादर करा', 'Confirm & Submit')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const MemberPaymentHistoryView: React.FC<{ onGoSubmit?: () => void }> = ({ onGoSubmit }) => {
  const {
    settings,
    memberPaymentSubmissions,
    updateMemberPayment,
    fetchPaymentAttachmentUrl,
  } = useBachat();
  const { lang, t } = usePreferences();
  const statusLabels = getPaymentSubmissionStatusLabels(lang);
  const modeLabels = getPaymentModeLabels(lang);

  const [statusFilter, setStatusFilter] = useState<'ALL' | PaymentSubmissionStatus>('ALL');
  const [monthFilter, setMonthFilter] = useState('');
  const [search, setSearch] = useState('');

  // Attachment preview state
  const [previewDoc, setPreviewDoc] = useState<{ title: string; url: string; mimeType: string } | null>(null);
  const [previewErr, setPreviewErr] = useState<string | null>(null);

  // Edit pending/correction submission state
  const [editingSub, setEditingSub] = useState<MemberPaymentSubmission | null>(null);
  const [editForm, setEditForm] = useState({
    payment_month: '',
    payment_date: '',
    savings: '0',
    principal: '0',
    interest: '0',
    otherCharges: '0',
    payment_mode: 'upi' as PaymentMode,
    transaction_id: '',
    remarks: '',
  });
  const [editFile, setEditFile] = useState<File | null>(null);
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const counts = useMemo(() => {
    const pending = memberPaymentSubmissions.filter(
      (s) => s.status === 'SUBMITTED' || s.status === 'UNDER VERIFICATION' || s.status === 'CORRECTION REQUIRED'
    ).length;
    const approved = memberPaymentSubmissions.filter((s) => s.status === 'APPROVED').length;
    const rejected = memberPaymentSubmissions.filter((s) => s.status === 'REJECTED').length;
    return { pending, approved, rejected };
  }, [memberPaymentSubmissions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return memberPaymentSubmissions
      .filter((s) => {
        if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
        if (monthFilter && s.payment_month !== monthFilter) return false;
        if (
          q &&
          !s.payment_reference_no.toLowerCase().includes(q) &&
          !s.transaction_id.toLowerCase().includes(q) &&
          !(s.official_receipt_no || '').toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.submitted_at.localeCompare(a.submitted_at));
  }, [memberPaymentSubmissions, statusFilter, monthFilter, search]);

  const handleOpenPreview = async (sub: MemberPaymentSubmission) => {
    setPreviewErr(null);
    try {
      const res = await fetchPaymentAttachmentUrl(sub.id, false);
      setPreviewDoc({
        title: `${sub.payment_reference_no} — ${sub.attachment_file_name || 'Receipt'}`,
        url: res.url,
        mimeType: res.mimeType,
      });
    } catch (err: unknown) {
      setPreviewErr(err instanceof Error ? err.message : t('पावती लोड करता आली नाही.', 'Failed to load attachment.'));
    }
  };

  const startEdit = (sub: MemberPaymentSubmission) => {
    setEditingSub(sub);
    setEditForm({
      payment_month: sub.payment_month,
      payment_date: sub.payment_date,
      savings: String(paiseToRupees(sub.savings_amount)),
      principal: String(paiseToRupees(sub.principal_amount)),
      interest: String(paiseToRupees(sub.interest_amount)),
      otherCharges: String(paiseToRupees(sub.other_charges)),
      payment_mode: sub.payment_mode,
      transaction_id: sub.transaction_id,
      remarks: sub.remarks,
    });
    setEditFile(null);
    setEditError(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSub) return;
    setEditBusy(true);
    setEditError(null);
    try {
      await updateMemberPayment(editingSub.id, {
        payment_month: editForm.payment_month,
        payment_date: editForm.payment_date,
        savings_amount: Math.max(0, rupeesToPaise(editForm.savings)),
        principal_amount: Math.max(0, rupeesToPaise(editForm.principal)),
        interest_amount: Math.max(0, rupeesToPaise(editForm.interest)),
        other_charges: Math.max(0, rupeesToPaise(editForm.otherCharges)),
        loan_id: editingSub.loan_id,
        payment_mode: editForm.payment_mode,
        transaction_id: editForm.transaction_id,
        remarks: editForm.remarks,
        attachmentFile: editFile,
      });
      setEditingSub(null);
    } catch (err: unknown) {
      setEditError(err instanceof Error ? err.message : t('दुरुस्ती जतन करता आली नाही.', 'Failed to save changes.'));
    } finally {
      setEditBusy(false);
    }
  };

  const handleDownloadOfficialReceipt = (sub: MemberPaymentSubmission) => {
    if (sub.status !== 'APPROVED' || !sub.accounting_posted || !sub.official_receipt_no) return;
    exportVerifiedPaymentReceiptPDF({
      groupName: settings?.groupName || t('बचत (BACHAT)', 'BACHAT'),
      groupAddress: settings?.groupAddress || '',
      receiptNo: sub.official_receipt_no,
      memberCode: sub.member_code,
      memberName: sub.member_name,
      paymentMonthLabel: formatPaymentMonthLabel(sub.payment_month, lang),
      paymentDate: sub.payment_date,
      savingsFormatted: formatINRStrict(sub.savings_amount),
      principalFormatted: formatINRStrict(sub.principal_amount),
      interestFormatted: formatINRStrict(sub.interest_amount),
      otherChargesFormatted: formatINRStrict(sub.other_charges),
      totalFormatted: formatINRStrict(sub.total_amount),
      transactionId: sub.transaction_id || sub.payment_reference_no,
      paymentMode: modeLabels[sub.payment_mode],
      verifiedBy: sub.verified_by_name || t('प्रशासक', 'Administrator'),
      approvalDate: (sub.verified_at || sub.submitted_at).slice(0, 10),
      paymentRefNo: sub.payment_reference_no,
      lang,
    });
  };

  return (
    <div className="space-y-6">
      {/* Status Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-amber-800 dark:text-amber-300">{t('प्रलंबित पेमेंट', 'Pending Payments')}</p>
            <p className="text-2xl font-bold font-mono text-amber-900 dark:text-amber-100 mt-1">{counts.pending}</p>
          </div>
          <Clock className="w-6 h-6 text-amber-600 dark:text-amber-400" />
        </div>
        <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-emerald-800 dark:text-emerald-300">{t('मंजूर पेमेंट', 'Approved Payments')}</p>
            <p className="text-2xl font-bold font-mono text-emerald-900 dark:text-emerald-100 mt-1">{counts.approved}</p>
          </div>
          <CheckCircle2 className="w-6 h-6 text-emerald-700 dark:text-emerald-400" />
        </div>
        <div className="bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-xl p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-red-800 dark:text-red-300">{t('नाकारलेले पेमेंट', 'Rejected Payments')}</p>
            <p className="text-2xl font-bold font-mono text-red-900 dark:text-red-100 mt-1">{counts.rejected}</p>
          </div>
          <XCircle className="w-6 h-6 text-red-600 dark:text-red-400" />
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              {t('स्थिती फिल्टर', 'Status')}
            </label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | PaymentSubmissionStatus)}
              className="px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              <option value="ALL">{t('सर्व स्थिती', 'All Statuses')}</option>
              <option value="SUBMITTED">{statusLabels.SUBMITTED}</option>
              <option value="UNDER VERIFICATION">{statusLabels['UNDER VERIFICATION']}</option>
              <option value="APPROVED">{statusLabels.APPROVED}</option>
              <option value="CORRECTION REQUIRED">{statusLabels['CORRECTION REQUIRED']}</option>
              <option value="REJECTED">{statusLabels.REJECTED}</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              {t('महिना', 'Month')}
            </label>
            <input
              type="month"
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              {t('शोध (संदर्भ / UTR)', 'Search (Ref / UTR)')}
            </label>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('PAYREF / UTR...', 'PAYREF / UTR...')}
              className="px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
          {(statusFilter !== 'ALL' || monthFilter || search) && (
            <button
              type="button"
              onClick={() => {
                setStatusFilter('ALL');
                setMonthFilter('');
                setSearch('');
              }}
              className="px-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg text-slate-600 dark:text-slate-300"
            >
              {t('साफ करा', 'Clear')}
            </button>
          )}
        </div>

        {onGoSubmit && (
          <button
            type="button"
            onClick={onGoSubmit}
            className="px-4 py-2 bg-emerald-700 text-white text-xs font-semibold rounded-lg hover:bg-emerald-800"
          >
            {t('+ नवीन पेमेंट अपडेट करा', '+ Submit New Payment')}
          </button>
        )}
      </div>

      {previewErr && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {previewErr}
        </div>
      )}

      {/* History Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {t('माझे पेमेंट इतिहास (My Payment Submissions)', 'My Payment History')} ({filtered.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                <th className="py-3 px-3">{t('संदर्भ / महिना', 'Ref / Month')}</th>
                <th className="py-3 px-3">{t('पेमेंट दिनांक', 'Payment Date')}</th>
                <th className="py-3 px-3 text-right">{t('बचत', 'Savings')}</th>
                <th className="py-3 px-3 text-right">{t('मुद्दल', 'Principal')}</th>
                <th className="py-3 px-3 text-right">{t('व्याज', 'Interest')}</th>
                <th className="py-3 px-3 text-right">{t('इतर', 'Other')}</th>
                <th className="py-3 px-3 text-right">{t('एकूण', 'Total')}</th>
                <th className="py-3 px-3">{t('माध्यम / UTR', 'Mode / UTR')}</th>
                <th className="py-3 px-3">{t('स्थिती', 'Status')}</th>
                <th className="py-3 px-3 text-right">{t('कृती', 'Actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-slate-800 dark:text-slate-200">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-10 text-center text-slate-400 dark:text-slate-500">
                    {t('कोणत्याही पेमेंट नोंदी आढळल्या नाहीत.', 'No payment submissions found.')}
                  </td>
                </tr>
              ) : (
                filtered.map((s) => {
                  const canEdit = !s.accounting_posted && (s.status === 'SUBMITTED' || s.status === 'CORRECTION REQUIRED');
                  const canDownloadReceipt = s.status === 'APPROVED' && s.accounting_posted && Boolean(s.official_receipt_no);
                  return (
                    <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 align-top">
                      <td className="py-3 px-3">
                        <div className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">{s.payment_reference_no}</div>
                        <div className="font-medium text-slate-800 dark:text-slate-200 mt-0.5">{formatPaymentMonthLabel(s.payment_month, lang)}</div>
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-600 dark:text-slate-400">{formatDateDDMMYYYY(s.payment_date)}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">{formatINRStrict(s.savings_amount)}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">{formatINRStrict(s.principal_amount)}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">{formatINRStrict(s.interest_amount)}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">{formatINRStrict(s.other_charges)}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">{formatINRStrict(s.total_amount)}</td>
                      <td className="py-3 px-3">
                        <div>{modeLabels[s.payment_mode]}</div>
                        <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">{s.transaction_id || '-'}</div>
                      </td>
                      <td className="py-3 px-3 max-w-[200px]">
                        <span className={`inline-block px-2 py-0.5 rounded border text-[11px] font-semibold ${PAYMENT_STATUS_BADGE[s.status]}`}>
                          {statusLabels[s.status]}
                        </span>
                        {s.rejection_reason && (
                          <p className="mt-1 text-[11px] text-red-600 dark:text-red-400">{s.rejection_reason}</p>
                        )}
                        {s.official_receipt_no && (
                          <p className="mt-1 text-[11px] font-mono text-emerald-700 dark:text-emerald-400">
                            {t('पावती:', 'Receipt:')} {s.official_receipt_no}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          {s.attachment_path && (
                            <button
                              type="button"
                              onClick={() => handleOpenPreview(s)}
                              className="inline-flex items-center gap-1 px-2 py-1 border border-slate-200 dark:border-slate-700 rounded text-[11px] hover:bg-slate-100 dark:hover:bg-slate-800"
                              title={t('पावती / स्क्रीनशॉट पहा', 'View Screenshot')}
                            >
                              <Eye className="w-3 h-3" />
                              {t('पावती', 'Proof')}
                            </button>
                          )}
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => startEdit(s)}
                              className="inline-flex items-center gap-1 px-2 py-1 border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 rounded text-[11px] hover:bg-amber-50 dark:hover:bg-amber-950/50"
                            >
                              <Edit3 className="w-3 h-3" />
                              {t('संपादन', 'Edit')}
                            </button>
                          )}
                          {s.status === 'APPROVED' && (
                            <span className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-slate-400" title={t('मंजूर व्यवहार लॉक आहेत', 'Approved transactions are locked')}>
                              <Lock className="w-3 h-3" />
                            </span>
                          )}
                          {canDownloadReceipt && (
                            <button
                              type="button"
                              onClick={() => handleDownloadOfficialReceipt(s)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-700 text-white rounded text-[11px] font-semibold hover:bg-emerald-800"
                            >
                              <FileDown className="w-3 h-3" />
                              {t('अधिकृत पावती PDF', 'Official Receipt PDF')}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Screenshot / Attachment Preview Modal */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-2xl w-full p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2.5">
              <span className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">{previewDoc.title}</span>
              <button
                onClick={() => {
                  URL.revokeObjectURL(previewDoc.url);
                  setPreviewDoc(null);
                }}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="max-h-[70vh] overflow-auto flex justify-center bg-slate-50 dark:bg-slate-950 rounded-lg p-2">
              {previewDoc.mimeType === 'application/pdf' ? (
                <iframe src={previewDoc.url} title={previewDoc.title} className="w-full h-[65vh] rounded" />
              ) : (
                <img src={previewDoc.url} alt={previewDoc.title} className="max-h-[65vh] object-contain rounded" />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Edit Pending / Correction Required Submission Modal */}
      {editingSub && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEdit}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-xl w-full p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h4 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {t('पेमेंट तपशील दुरुस्त करा', 'Edit Payment Submission')}
                </h4>
                <p className="text-xs font-mono text-emerald-700 dark:text-emerald-400">{editingSub.payment_reference_no}</p>
              </div>
              <button type="button" onClick={() => setEditingSub(null)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            {editingSub.rejection_reason && (
              <div className="p-2.5 rounded-lg bg-orange-50 dark:bg-orange-950/40 border border-orange-200 dark:border-orange-800 text-xs text-orange-800 dark:text-orange-200">
                <strong>{t('प्रशासक सूचना:', 'Admin Note:')}</strong> {editingSub.rejection_reason}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">{t('पेमेंट महिना', 'Payment Month')}</label>
                <input
                  type="month"
                  required
                  value={editForm.payment_month}
                  onChange={(e) => setEditForm({ ...editForm, payment_month: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">{t('पेमेंट दिनांक', 'Payment Date')}</label>
                <input
                  type="date"
                  required
                  value={editForm.payment_date}
                  onChange={(e) => setEditForm({ ...editForm, payment_date: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">{t('मासिक बचत (₹)', 'Savings (₹)')}</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={editForm.savings}
                  onChange={(e) => setEditForm({ ...editForm, savings: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg font-mono bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">{t('कर्ज मुद्दल (₹)', 'Principal (₹)')}</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={editForm.principal}
                  onChange={(e) => setEditForm({ ...editForm, principal: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg font-mono bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">{t('कर्ज व्याज (₹)', 'Interest (₹)')}</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={editForm.interest}
                  onChange={(e) => setEditForm({ ...editForm, interest: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg font-mono bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">{t('इतर शुल्क (₹)', 'Other Charges (₹)')}</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={editForm.otherCharges}
                  onChange={(e) => setEditForm({ ...editForm, otherCharges: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg font-mono bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">{t('पेमेंट माध्यम', 'Payment Mode')}</label>
                <select
                  value={editForm.payment_mode}
                  onChange={(e) => setEditForm({ ...editForm, payment_mode: e.target.value as PaymentMode })}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                >
                  <option value="upi">{modeLabels.upi}</option>
                  <option value="bank_transfer">{modeLabels.bank_transfer}</option>
                  <option value="cash">{modeLabels.cash}</option>
                  <option value="other">{modeLabels.other}</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">{t('ट्रान्झॅक्शन आयडी / UTR', 'Transaction ID / UTR')}</label>
                <input
                  value={editForm.transaction_id}
                  onChange={(e) => setEditForm({ ...editForm, transaction_id: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg font-mono bg-white dark:bg-slate-950"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">{t('नवीन स्क्रीनशॉट / पावती (ऐच्छिक)', 'Replace Proof File (Optional)')}</label>
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png"
                  onChange={(e) => setEditFile(e.target.files?.[0] || null)}
                  className="w-full text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">{t('शेरा', 'Remarks')}</label>
                <input
                  value={editForm.remarks}
                  onChange={(e) => setEditForm({ ...editForm, remarks: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              </div>
            </div>

            {editError && <p className="text-xs text-red-600 dark:text-red-400">{editError}</p>}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingSub(null)}
                className="px-4 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-semibold"
              >
                {t('रद्द करा', 'Cancel')}
              </button>
              <button
                type="submit"
                disabled={editBusy}
                className="px-4 py-2 bg-emerald-700 text-white rounded-lg text-xs font-semibold hover:bg-emerald-800 disabled:opacity-60"
              >
                {editBusy ? t('जतन होत आहे...', 'Saving...') : t('बदल जतन करा व पुन्हा सादर करा', 'Save & Resubmit')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
