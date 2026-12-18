import React, { useMemo, useState } from 'react';
import { CheckCircle2, FileDown, Printer, Plus } from 'lucide-react';
import { useBachat } from '../context/BachatContext';
import { usePreferences } from '../context/PreferencesContext';
import { CashBankCategory } from '../types/bachat';
import {
  formatDateDDMMYYYY,
  formatINR,
  formatINRStrict,
  formatPeriodLabel,
  rupeesToPaise,
  todayISO,
} from '../utils/formatters';
import { exportToPDF } from '../utils/exportUtils';
import { MemberAvatar } from './MemberDocumentsModal';

/* ==================== 1. GROUP ACCOUNTING & LEDGERS ==================== */
export const AccountingTransactionsView: React.FC = () => {
  const { settings, summary, cashBankTxs, can, recordCashBankManualEntry } = useBachat();
  const { lang, t } = usePreferences();

  const [ledgerFilter, setLedgerFilter] = useState<'all' | 'cash' | 'bank'>('all');
  const [catFilter, setCatFilter] = useState<string>('all');
  const [showAdd, setShowAdd] = useState(false);

  const [txDate, setTxDate] = useState(todayISO());
  const [accountType, setAccountType] = useState<'cash' | 'bank'>('bank');
  const [category, setCategory] = useState<CashBankCategory>('other_receipt');
  const [amountRupees, setAmountRupees] = useState('');
  const [particulars, setParticulars] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const filtered = useMemo(() => {
    return [...cashBankTxs]
      .filter((tx) => ledgerFilter === 'all' || tx.accountType === ledgerFilter)
      .filter((tx) => catFilter === 'all' || tx.category === catFilter)
      .sort((a, b) => b.txDate.localeCompare(a.txDate));
  }, [cashBankTxs, ledgerFilter, catFilter]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await recordCashBankManualEntry({
        txDate,
        accountType,
        category,
        direction: category === 'other_payment' ? 'outflow' : 'inflow',
        amountPaise: rupeesToPaise(amountRupees),
        particulars,
      });
      setMsg(t('आर्थिक नोंद यशस्वीरित्या जतन झाली.', 'Accounting entry saved successfully.'));
      setAmountRupees('');
      setParticulars('');
      setShowAdd(false);
    } finally {
      setBusy(false);
    }
  };

  const CATEGORY_LABELS: Record<string, string> = useMemo(
    () => ({
      opening_balance: t('प्रारंभिक शिल्लक', 'Opening Balance'),
      savings_collection: t('सदस्य बचत संकलन', 'Member Savings Collection'),
      loan_disbursement: t('कर्ज वितरण (मालमत्ता)', 'Loan Disbursement (Asset)'),
      principal_recovery: t('मुद्दल वसुली', 'Principal Recovery'),
      interest_collection: t('व्याज उत्पन्न', 'Interest Income'),
      other_receipt: t('इतर जमा (Other Receipt)', 'Other Receipt'),
      other_payment: t('इतर खर्च / देय (Other Payment)', 'Other Payment'),
      reversal: t('उलट नोंद (Reversal)', 'Reversal Entry'),
    }),
    [t]
  );

  return (
    <div className="space-y-6">
      {/* Accounting Formula Reconciliation Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {t('गट निधी हिशेब व स्वयंचलित समतोल', 'Group Fund Accounting & Automatic Reconciliation')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {t(
                'कर्ज वितरण हा खर्च नाही; मुद्दल वसुली हे उत्पन्न नाही; केवळ व्याज हे गटाचे उत्पन्न आहे आणि न भरलेली बचत रोख शिल्लकेत मोजली जात नाही.',
                'Loan disbursement is not an expense; principal recovery is not income; only collected interest is group income and unpaid dues are excluded from cash.'
              )}
            </p>
          </div>
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-300 text-xs font-semibold">
            <CheckCircle2 className="w-4 h-4" />
            {summary.isReconciled
              ? t('खातेवही अचूक जुळलेली आहे', 'Ledgers Reconciled')
              : `${t('फरक', 'Variance')}: ${formatINRStrict(summary.reconciliationDiffPaise)}`}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-3 text-xs">
          <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 rounded-lg">
            <span className="text-slate-500 dark:text-slate-400">{t('प्रारंभिक शिल्लक (रोख + बँक)', 'Opening Balance (Cash + Bank)')}</span>
            <p className="mt-1 font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {formatINRStrict(summary.openingCashPaise + summary.openingBankPaise)}
            </p>
          </div>
          <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 rounded-lg">
            <span className="text-slate-500 dark:text-slate-400">{t('+ प्रत्यक्ष बचत संकलन', '+ Actual Savings Collected')}</span>
            <p className="mt-1 font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
              {formatINRStrict(summary.totalSavingsCollectedPaise)}
            </p>
          </div>
          <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 rounded-lg">
            <span className="text-slate-500 dark:text-slate-400">{t('+ मुद्दल वसुली', '+ Principal Recovered')}</span>
            <p className="mt-1 font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
              {formatINRStrict(summary.totalPrincipalRecoveredPaise)}
            </p>
          </div>
          <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 rounded-lg">
            <span className="text-slate-500 dark:text-slate-400">{t('+ संकलित व्याज (उत्पन्न)', '+ Interest Collected (Income)')}</span>
            <p className="mt-1 font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
              {formatINRStrict(summary.totalInterestCollectedPaise)}
            </p>
          </div>
          <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 rounded-lg">
            <span className="text-slate-500 dark:text-slate-400">{t('- कर्ज वितरण व इतर खर्च', '- Disbursed & Other Net Outflow')}</span>
            <p className="mt-1 font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400">
              {formatINRStrict(summary.totalLoansDisbursedPaise + summary.otherPaymentsPaise - summary.otherReceiptsPaise)}
            </p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-4 gap-3 text-sm">
          <div className="p-3.5 border border-slate-200 dark:border-slate-700/80 rounded-lg bg-slate-50/40 dark:bg-slate-950/40">
            <span className="text-xs text-slate-500 dark:text-slate-400">{t('रोख पुस्तक शिल्लक (Cash Book)', 'Cash Book Balance')}</span>
            <p className="mt-1 font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">{formatINRStrict(summary.availableCashPaise)}</p>
          </div>
          <div className="p-3.5 border border-slate-200 dark:border-slate-700/80 rounded-lg bg-slate-50/40 dark:bg-slate-950/40">
            <span className="text-xs text-slate-500 dark:text-slate-400">{t('बँक पुस्तक शिल्लक (Bank Book)', 'Bank Book Balance')}</span>
            <p className="mt-1 font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">{formatINRStrict(summary.availableBankPaise)}</p>
          </div>
          <div className="p-3.5 bg-emerald-900 dark:bg-emerald-950 border border-emerald-800 text-white rounded-lg">
            <span className="text-xs text-emerald-200">{t('एकूण उपलब्ध गट निधी', 'Total Available Group Funds')}</span>
            <p className="mt-1 font-bold font-mono tabular-nums">{formatINRStrict(summary.totalGroupFundsPaise)}</p>
          </div>
          <div className="p-3.5 border border-amber-200 dark:border-amber-800/60 bg-amber-50/50 dark:bg-amber-950/30 rounded-lg">
            <span className="text-xs text-amber-800 dark:text-amber-300">{t('येणे कर्ज मुद्दल (रोखपासून वेगळे)', 'Outstanding Principal Receivable')}</span>
            <p className="mt-1 font-bold font-mono tabular-nums text-amber-900 dark:text-amber-200">{formatINRStrict(summary.outstandingLoanPrincipalPaise)}</p>
          </div>
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg text-xs font-medium">
            {(['all', 'cash', 'bank'] as const).map((lf) => (
              <button
                key={lf}
                onClick={() => setLedgerFilter(lf)}
                className={`px-3 py-1.5 rounded-md transition-colors ${
                  ledgerFilter === lf
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {lf === 'all'
                  ? t('सर्व व्यवहार', 'All Entries')
                  : lf === 'cash'
                    ? t('रोख पुस्तक (Cash)', 'Cash Book')
                    : t('बँक पुस्तक (Bank)', 'Bank Book')}
              </button>
            ))}
          </div>
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          >
            <option value="all">{t('सर्व खाते प्रकार', 'All Account Categories')}</option>
            {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>

        {can('super_admin_only') && (
          <button
            onClick={() => setShowAdd(!showAdd)}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-700 text-white text-xs font-semibold rounded-lg hover:bg-emerald-800 transition-colors"
          >
            <Plus className="w-4 h-4" />
            {t('इतर जमा / खर्च नोंदवा', 'Record Other Receipt / Payment')}
          </button>
        )}
      </div>

      {msg && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200 text-sm">
          {msg}
        </div>
      )}

      {showAdd && (
        <form onSubmit={handleSave} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('प्रकार', 'Type')}</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as CashBankCategory)}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              <option value="other_receipt">{t('इतर जमा (Other Receipt)', 'Other Receipt')}</option>
              <option value="other_payment">{t('इतर खर्च (Other Payment)', 'Other Payment')}</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('खाते', 'Account')}</label>
            <select
              value={accountType}
              onChange={(e) => setAccountType(e.target.value as 'cash' | 'bank')}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              <option value="cash">{t('रोख (Cash)', 'Cash')}</option>
              <option value="bank">{t('बँक (Bank)', 'Bank')}</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('रक्कम (₹)', 'Amount (₹)')}</label>
            <input
              type="number"
              min="1"
              step="0.01"
              required
              value={amountRupees}
              onChange={(e) => setAmountRupees(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs tabular-nums bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('दिनांक', 'Date')}</label>
            <input
              type="date"
              required
              value={txDate}
              onChange={(e) => setTxDate(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('तपशील', 'Particulars')}</label>
            <input
              required
              value={particulars}
              onChange={(e) => setParticulars(e.target.value)}
              placeholder={t('उदा. स्टेशनरी / दंड जमा', 'e.g. Stationery / Late fee')}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="sm:col-span-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="px-3 py-1.5 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 rounded-lg text-xs hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {t('रद्द करा', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-1.5 bg-emerald-700 text-white text-xs font-semibold rounded-lg hover:bg-emerald-800 disabled:opacity-60"
            >
              {t('जतन करा', 'Save')}
            </button>
          </div>
        </form>
      )}

      {/* Cash/Bank Transaction Register */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {t('रोख व बँक व्यवहार नोंदवही', 'Cash & Bank Transaction Register')} ({filtered.length})
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {t('आर्थिक वर्ष', 'Financial Year')}: {settings?.financialYear}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <th className="py-3 px-4">{t('दिनांक', 'Date')}</th>
                <th className="py-3 px-4">{t('खाते', 'Account')}</th>
                <th className="py-3 px-4">{t('प्रकार', 'Category')}</th>
                <th className="py-3 px-4">{t('तपशील', 'Particulars')}</th>
                <th className="py-3 px-4 text-right">{t('जमा (Inflow)', 'Inflow')}</th>
                <th className="py-3 px-4 text-right">{t('नावे (Outflow)', 'Outflow')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400 dark:text-slate-500">
                    {t('कोणतेही आर्थिक व्यवहार नोंदवलेले नाहीत.', 'No accounting transactions recorded.')}
                  </td>
                </tr>
              ) : (
                filtered.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600 dark:text-slate-400">{formatDateDDMMYYYY(tx.txDate)}</td>
                    <td className="py-2.5 px-4 text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {tx.accountType === 'cash' ? t('रोख', 'Cash') : t('बँक', 'Bank')}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-600 dark:text-slate-400">{CATEGORY_LABELS[tx.category] || tx.category}</td>
                    <td className="py-2.5 px-4 text-xs text-slate-900 dark:text-slate-100">{tx.particulars}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">
                      {tx.direction === 'inflow' ? formatINRStrict(tx.amountPaise) : '-'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-red-600 dark:text-red-400 font-semibold">
                      {tx.direction === 'outflow' ? formatINRStrict(tx.amountPaise) : '-'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

/* ==================== 2. DIGITAL MEMBER PASSBOOK ==================== */
export interface PassbookEntry {
  date: string;
  particulars: string;
  category: 'savings' | 'loan';
  creditPaise: number;
  debitPaise: number;
  savingsBalancePaise: number;
  loanBalancePaise: number;
}

export const MemberPassbookView: React.FC<{ initialMemberId?: string }> = ({ initialMemberId }) => {
  const { settings, members, savingsTxs, loans, repayments } = useBachat();
  const { lang, t } = usePreferences();
  const [selectedMemberId, setSelectedMemberId] = useState<string>(initialMemberId || members[0]?.id || '');

  const member = members.find((m) => m.id === selectedMemberId) || members[0] || null;

  const { entries, totalSavings, totalLoanTaken, totalLoanRepaid, loanOutstanding } = useMemo(() => {
    if (!member) {
      return { entries: [], totalSavings: 0, totalLoanTaken: 0, totalLoanRepaid: 0, loanOutstanding: 0 };
    }

    const raw: Array<{ date: string; particulars: string; category: 'savings' | 'loan'; credit: number; debit: number }> = [];

    savingsTxs
      .filter((tx) => tx.memberId === member.id)
      .forEach((tx) => {
        raw.push({
          date: tx.paymentDate,
          particulars:
            tx.entryType === 'reversal'
              ? lang === 'en'
                ? `Savings Reversal (${tx.receiptNo})`
                : `बचत उलट नोंद (${tx.receiptNo})`
              : lang === 'en'
                ? `Monthly Savings - ${formatPeriodLabel(tx.periodKey, 'en')} (${tx.receiptNo})`
                : `मासिक बचत जमा - ${formatPeriodLabel(tx.periodKey, 'mr')} (${tx.receiptNo})`,
          category: 'savings',
          credit: tx.amountPaise >= 0 ? tx.amountPaise : 0,
          debit: tx.amountPaise < 0 ? Math.abs(tx.amountPaise) : 0,
        });
      });

    loans
      .filter((l) => l.memberId === member.id)
      .forEach((l) => {
        raw.push({
          date: l.disbursementDate,
          particulars: lang === 'en' ? `Loan Disbursed (${l.loanNo})` : `कर्ज वितरण (${l.loanNo})`,
          category: 'loan',
          credit: 0,
          debit: l.principalPaise,
        });
      });

    repayments
      .filter((r) => r.memberId === member.id)
      .forEach((r) => {
        raw.push({
          date: r.paymentDate,
          particulars:
            r.repaymentType === 'reversal'
              ? lang === 'en'
                ? `Loan Repayment Reversal (${r.receiptNo})`
                : `कर्ज परतफेड उलट नोंद (${r.receiptNo})`
              : lang === 'en'
                ? `Loan Repayment (${r.loanNo}) - Prin ${formatINR(r.principalAllocatedPaise)}, Int ${formatINR(r.interestAllocatedPaise)}`
                : `कर्ज परतफेड (${r.loanNo}) - मुद्दल ${formatINR(r.principalAllocatedPaise)}, व्याज ${formatINR(r.interestAllocatedPaise)}`,
          category: 'loan',
          credit: r.principalAllocatedPaise >= 0 ? r.principalAllocatedPaise : 0,
          debit: r.principalAllocatedPaise < 0 ? Math.abs(r.principalAllocatedPaise) : 0,
        });
      });

    raw.sort((a, b) => a.date.localeCompare(b.date));

    let runningSavings = 0;
    let runningLoan = 0;

    const list: PassbookEntry[] = raw.map((item) => {
      if (item.category === 'savings') {
        runningSavings += item.credit - item.debit;
      } else {
        runningLoan += item.debit - item.credit;
      }
      return {
        date: item.date,
        particulars: item.particulars,
        category: item.category,
        creditPaise: item.credit,
        debitPaise: item.debit,
        savingsBalancePaise: runningSavings,
        loanBalancePaise: runningLoan,
      };
    });

    const mLoans = loans.filter((l) => l.memberId === member.id);
    const taken = mLoans.reduce((s, l) => s + l.principalPaise, 0);
    const repaid = mLoans.reduce((s, l) => s + l.principalPaidPaise, 0);
    const out = mLoans.reduce((s, l) => s + l.outstandingPrincipalPaise, 0);

    return {
      entries: list,
      totalSavings: runningSavings,
      totalLoanTaken: taken,
      totalLoanRepaid: repaid,
      loanOutstanding: out,
    };
  }, [member, savingsTxs, loans, repayments, lang]);

  const handleDownloadPDF = () => {
    if (!member) return;
    exportToPDF({
      filename: `Passbook_${member.memberCode}`,
      title: lang === 'en'
        ? `Member Digital Passbook — ${member.fullName} (${member.memberCode})`
        : `सदस्य डिजिटल पासबुक — ${member.fullName} (${member.memberCode})`,
      subtitle: lang === 'en'
        ? `Joining Date: ${formatDateDDMMYYYY(member.joiningDate)} | Mobile: ${member.mobile}`
        : `सामील दिनांक: ${formatDateDDMMYYYY(member.joiningDate)} | मोबाईल: ${member.mobile}`,
      groupName: settings?.groupName || t('बचत (BACHAT)', 'BACHAT'),
      lang,
      summaryLines: [
        lang === 'en'
          ? `Total Savings Balance: ${formatINRStrict(totalSavings)}   |   Total Loan Taken: ${formatINRStrict(totalLoanTaken)}`
          : `एकूण बचत शिल्लक: ${formatINRStrict(totalSavings)}   |   घेतलेले कर्ज: ${formatINRStrict(totalLoanTaken)}`,
        lang === 'en'
          ? `Principal Repaid: ${formatINRStrict(totalLoanRepaid)}   |   Outstanding Principal: ${formatINRStrict(loanOutstanding)}`
          : `फेडलेले मुद्दल: ${formatINRStrict(totalLoanRepaid)}   |   येणे कर्ज मुद्दल: ${formatINRStrict(loanOutstanding)}`,
      ],
      columns: [
        { header: t('दिनांक', 'Date'), key: 'date' },
        { header: t('तपशील', 'Particulars'), key: 'particulars' },
        { header: t('जमा (Credit)', 'Credit'), key: 'credit', align: 'right' },
        { header: t('नावे (Debit)', 'Debit'), key: 'debit', align: 'right' },
        { header: t('बचत शिल्लक', 'Savings Bal'), key: 'savBal', align: 'right' },
        { header: t('कर्ज शिल्लक', 'Loan Bal'), key: 'loanBal', align: 'right' },
      ],
      rows: entries.map((e) => ({
        date: formatDateDDMMYYYY(e.date),
        particulars: e.particulars,
        credit: e.creditPaise > 0 ? formatINRStrict(e.creditPaise) : '-',
        debit: e.debitPaise > 0 ? formatINRStrict(e.debitPaise) : '-',
        savBal: formatINRStrict(e.savingsBalancePaise),
        loanBal: formatINRStrict(e.loanBalancePaise),
      })),
    });
  };

  return (
    <div className="space-y-5">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 no-print">
        {members.length > 1 ? (
          <div className="flex items-center gap-3">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">{t('सदस्य निवडा:', 'Select Member:')}</label>
            <select
              value={member?.id || ''}
              onChange={(e) => setSelectedMemberId(e.target.value)}
              className="px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.memberCode} — {m.fullName}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t('माझे डिजिटल पासबुक', 'My Digital Passbook')} ({member?.memberCode})
          </div>
        )}

        <div className="flex items-center gap-2">
          <button
            onClick={handleDownloadPDF}
            disabled={!member}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-700 text-white text-xs font-semibold rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors"
          >
            <FileDown className="w-4 h-4" />
            {t('PDF डाउनलोड करा', 'Download PDF')}
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <Printer className="w-4 h-4" />
            {t('प्रिंट करा', 'Print')}
          </button>
        </div>
      </div>

      {member ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200 dark:border-slate-800 bg-emerald-950 text-white flex flex-wrap justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <MemberAvatar photoDocId={member.photoDocId} name={member.fullName} sizeClass="w-12 h-12" />
              <div>
                <p className="text-xs text-emerald-300">{settings?.groupName || t('बचत (BACHAT)', 'BACHAT')}</p>
                <h3 className="mt-0.5 text-xl font-bold">
                  {member.fullName} <span className="font-mono text-sm text-emerald-200">({member.memberCode})</span>
                </h3>
                <p className="text-xs text-emerald-200 mt-1">
                  {t('सामील दिनांक', 'Joined')}: {formatDateDDMMYYYY(member.joiningDate)} · {t('मोबाईल', 'Mobile')}: {member.mobile}
                  {member.aadhaarMasked ? ` · ${t('आधार', 'Aadhaar')}: ${member.aadhaarMasked}` : ''}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-6 text-right">
              <div>
                <p className="text-xs text-emerald-300">{t('एकूण बचत शिल्लक', 'Total Savings Balance')}</p>
                <p className="text-lg font-bold font-mono tabular-nums">{formatINRStrict(totalSavings)}</p>
              </div>
              <div>
                <p className="text-xs text-emerald-300">{t('येणे कर्ज मुद्दल', 'Outstanding Loan Principal')}</p>
                <p className="text-lg font-bold font-mono tabular-nums text-amber-300">{formatINRStrict(loanOutstanding)}</p>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-3 px-4">{t('दिनांक', 'Date')}</th>
                  <th className="py-3 px-4">{t('तपशील (Particulars)', 'Particulars')}</th>
                  <th className="py-3 px-4 text-right">{t('जमा (Credit)', 'Credit')}</th>
                  <th className="py-3 px-4 text-right">{t('नावे (Debit)', 'Debit')}</th>
                  <th className="py-3 px-4 text-right">{t('बचत शिल्लक', 'Savings Balance')}</th>
                  <th className="py-3 px-4 text-right">{t('कर्ज शिल्लक', 'Loan Balance')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                {entries.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-400 dark:text-slate-500">
                      {t('या सदस्याचे अद्याप कोणतेही व्यवहार नाहीत.', 'No passbook transactions recorded yet for this member.')}
                    </td>
                  </tr>
                ) : (
                  entries.map((e, i) => (
                    <tr key={i} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-600 dark:text-slate-400">{formatDateDDMMYYYY(e.date)}</td>
                      <td className="py-2.5 px-4 text-xs text-slate-900 dark:text-slate-100">{e.particulars}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">
                        {e.creditPaise > 0 ? formatINRStrict(e.creditPaise) : '-'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-red-600 dark:text-red-400 font-semibold">
                        {e.debitPaise > 0 ? formatINRStrict(e.debitPaise) : '-'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                        {formatINRStrict(e.savingsBalancePaise)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-amber-700 dark:text-amber-400">
                        {formatINRStrict(e.loanBalancePaise)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-sm text-slate-400 dark:text-slate-500">
          {t('कोणताही सदस्य उपलब्ध नाही.', 'No member available.')}
        </div>
      )}
    </div>
  );
};
