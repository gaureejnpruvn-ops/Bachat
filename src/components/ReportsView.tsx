import React, { useMemo, useState } from 'react';
import { FileDown, FileSpreadsheet, Printer } from 'lucide-react';
import { useBachat } from '../context/BachatContext';
import { usePreferences } from '../context/PreferencesContext';
import {
  formatDateDDMMYYYY,
  formatINRStrict,
  formatPeriodLabel,
  getDueStatusLabels,
  getLoanStatusLabels,
  getPaymentModeLabels,
  todayISO,
} from '../utils/formatters';
import { ExportColumn, exportToExcel, exportToPDF } from '../utils/exportUtils';

type ReportId =
  | 'member_savings'
  | 'monthly_collection'
  | 'pending_savings'
  | 'loan_disbursement'
  | 'member_loan'
  | 'outstanding_loan'
  | 'principal_recovery'
  | 'interest_collection'
  | 'monthly_repayment'
  | 'overdue_loan'
  | 'cash_book'
  | 'bank_book'
  | 'group_summary'
  | 'member_ledger'
  | 'transaction_register';

export const ReportsView: React.FC = () => {
  const {
    settings,
    summary,
    members,
    dues,
    savingsTxs,
    loans,
    schedules,
    repayments,
    cashBankTxs,
    can,
  } = useBachat();
  const { lang, t } = usePreferences();
  const dueStatusLabels = getDueStatusLabels(lang);
  const loanStatusLabels = getLoanStatusLabels(lang);
  const modeLabels = getPaymentModeLabels(lang);

  const reportTitles: Record<ReportId, string> = useMemo(
    () => ({
      member_savings: t('१. सदस्यनिहाय बचत अहवाल', '1. Member-wise Savings Report'),
      monthly_collection: t('२. मासिक बचत संकलन अहवाल', '2. Monthly Savings Collection Report'),
      pending_savings: t('३. प्रलंबित / थकीत बचत अहवाल', '3. Pending / Overdue Savings Report'),
      loan_disbursement: t('४. कर्ज वितरण अहवाल', '4. Loan Disbursement Report'),
      member_loan: t('५. सदस्यनिहाय कर्ज अहवाल', '5. Member-wise Loan Report'),
      outstanding_loan: t('६. येणे बाकी कर्ज अहवाल', '6. Outstanding Loan Report'),
      principal_recovery: t('७. मुद्दल वसुली अहवाल', '7. Principal Recovery Report'),
      interest_collection: t('८. व्याज संकलन अहवाल', '8. Interest Collection Report'),
      monthly_repayment: t('९. मासिक कर्ज परतफेड अहवाल', '9. Monthly Repayment Report'),
      overdue_loan: t('१०. थकीत कर्ज हप्ते अहवाल', '10. Overdue Loan Instalments Report'),
      cash_book: t('११. रोख पुस्तक (Cash Book)', '11. Cash Book'),
      bank_book: t('१२. बँक पुस्तक (Bank Book)', '12. Bank Book'),
      group_summary: t('१३. गट आर्थिक सारांश (Group Summary)', '13. Group Financial Summary'),
      member_ledger: t('१४. वैयक्तिक सदस्य खातेवही', '14. Individual Member Ledger'),
      transaction_register: t('१५. संपूर्ण व्यवहार नोंदवही', '15. Complete Transaction Register'),
    }),
    [t]
  );

  const [reportId, setReportId] = useState<ReportId>('member_savings');
  const [fyFilter, setFyFilter] = useState<string>('ALL');
  const [memberFilter, setMemberFilter] = useState<string>('ALL');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');

  const fyOptions = useMemo(() => {
    const s = new Set<string>();
    if (settings?.financialYear) s.add(settings.financialYear);
    savingsTxs.forEach((tTx) => s.add(tTx.financialYear));
    loans.forEach((l) => s.add(l.financialYear));
    return Array.from(s).sort();
  }, [settings, savingsTxs, loans]);

  const matchDate = (d: string) => (!fromDate || d >= fromDate) && (!toDate || d <= toDate);
  const matchMember = (mId?: string) => memberFilter === 'ALL' || mId === memberFilter;
  const matchFY = (fy?: string) => fyFilter === 'ALL' || fy === fyFilter;

  const reportData = useMemo((): { columns: ExportColumn[]; rows: Array<Record<string, string | number>> } => {
    const today = todayISO();

    switch (reportId) {
      case 'member_savings': {
        const columns: ExportColumn[] = [
          { header: t('सदस्य कोड', 'Member ID'), key: 'code' },
          { header: t('नाव', 'Name'), key: 'name' },
          { header: t('मासिक बचत', 'Monthly Savings'), key: 'monthly', align: 'right' },
          { header: t('एकूण जमा बचत', 'Total Collected'), key: 'collected', align: 'right' },
          { header: t('बाकी बचत', 'Pending'), key: 'pending', align: 'right' },
        ];
        const rows = members
          .filter((m) => matchMember(m.id))
          .map((m) => {
            const coll = savingsTxs
              .filter((tx) => tx.memberId === m.id && matchFY(tx.financialYear) && matchDate(tx.paymentDate))
              .reduce((s, tx) => s + tx.amountPaise, 0);
            const pend = dues
              .filter((d) => d.memberId === m.id && matchFY(d.financialYear) && matchDate(d.dueDate))
              .reduce((s, d) => s + Math.max(0, d.expectedPaise - d.paidPaise), 0);
            return {
              code: m.memberCode,
              name: m.fullName,
              monthly: formatINRStrict(m.monthlySavingsPaise),
              collected: formatINRStrict(coll),
              pending: formatINRStrict(pend),
            };
          });
        return { columns, rows };
      }

      case 'monthly_collection': {
        const columns: ExportColumn[] = [
          { header: t('दिनांक', 'Date'), key: 'date' },
          { header: t('पावती क्र.', 'Receipt No.'), key: 'receipt' },
          { header: t('सदस्य', 'Member'), key: 'member' },
          { header: t('महिना', 'Month'), key: 'period' },
          { header: t('माध्यम', 'Mode'), key: 'mode' },
          { header: t('रक्कम', 'Amount'), key: 'amount', align: 'right' },
        ];
        const rows = savingsTxs
          .filter((tx) => matchMember(tx.memberId) && matchFY(tx.financialYear) && matchDate(tx.paymentDate))
          .map((tx) => ({
            date: formatDateDDMMYYYY(tx.paymentDate),
            receipt: tx.receiptNo,
            member: `${tx.memberCode} - ${tx.memberName}`,
            period: formatPeriodLabel(tx.periodKey, lang),
            mode: modeLabels[tx.paymentMode],
            amount: formatINRStrict(tx.amountPaise),
          }));
        return { columns, rows };
      }

      case 'pending_savings': {
        const columns: ExportColumn[] = [
          { header: t('सदस्य', 'Member'), key: 'member' },
          { header: t('महिना', 'Month'), key: 'period' },
          { header: t('देय दिनांक', 'Due Date'), key: 'dueDate' },
          { header: t('अपेक्षित', 'Expected'), key: 'expected', align: 'right' },
          { header: t('जमा', 'Paid'), key: 'paid', align: 'right' },
          { header: t('बाकी', 'Pending'), key: 'pending', align: 'right' },
          { header: t('स्थिती', 'Status'), key: 'status' },
        ];
        const rows = dues
          .filter((d) => d.expectedPaise > d.paidPaise && matchMember(d.memberId) && matchFY(d.financialYear) && matchDate(d.dueDate))
          .map((d) => ({
            member: `${d.memberCode} - ${d.memberName}`,
            period: formatPeriodLabel(d.periodKey, lang),
            dueDate: formatDateDDMMYYYY(d.dueDate),
            expected: formatINRStrict(d.expectedPaise),
            paid: formatINRStrict(d.paidPaise),
            pending: formatINRStrict(d.expectedPaise - d.paidPaise),
            status: dueStatusLabels[d.status],
          }));
        return { columns, rows };
      }

      case 'loan_disbursement': {
        const columns: ExportColumn[] = [
          { header: t('कर्ज क्र.', 'Loan No.'), key: 'loanNo' },
          { header: t('दिनांक', 'Date'), key: 'date' },
          { header: t('सदस्य', 'Member'), key: 'member' },
          { header: t('दर %', 'Rate %'), key: 'rate', align: 'right' },
          { header: t('मुद्दल', 'Principal'), key: 'principal', align: 'right' },
          { header: t('एकूण व्याज', 'Total Interest'), key: 'interest', align: 'right' },
        ];
        const rows = loans
          .filter((l) => matchMember(l.memberId) && matchFY(l.financialYear) && matchDate(l.disbursementDate))
          .map((l) => ({
            loanNo: l.loanNo,
            date: formatDateDDMMYYYY(l.disbursementDate),
            member: `${l.memberCode} - ${l.memberName}`,
            rate: `${l.annualInterestRate}%`,
            principal: formatINRStrict(l.principalPaise),
            interest: formatINRStrict(l.totalInterestPaise),
          }));
        return { columns, rows };
      }

      case 'member_loan':
      case 'outstanding_loan': {
        const columns: ExportColumn[] = [
          { header: t('कर्ज क्र.', 'Loan No.'), key: 'loanNo' },
          { header: t('सदस्य', 'Member'), key: 'member' },
          { header: t('मुद्दल', 'Principal'), key: 'principal', align: 'right' },
          { header: t('वसूल मुद्दल', 'Prin. Paid'), key: 'prinPaid', align: 'right' },
          { header: t('येणे मुद्दल', 'Out. Prin.'), key: 'outPrin', align: 'right' },
          { header: t('येणे व्याज', 'Out. Int.'), key: 'outInt', align: 'right' },
          { header: t('स्थिती', 'Status'), key: 'status' },
        ];
        const rows = loans
          .filter((l) => (reportId === 'outstanding_loan' ? l.outstandingPrincipalPaise > 0 : true))
          .filter((l) => matchMember(l.memberId) && matchFY(l.financialYear) && matchDate(l.disbursementDate))
          .map((l) => ({
            loanNo: l.loanNo,
            member: `${l.memberCode} - ${l.memberName}`,
            principal: formatINRStrict(l.principalPaise),
            prinPaid: formatINRStrict(l.principalPaidPaise),
            outPrin: formatINRStrict(l.outstandingPrincipalPaise),
            outInt: formatINRStrict(l.outstandingInterestPaise),
            status: loanStatusLabels[l.status],
          }));
        return { columns, rows };
      }

      case 'principal_recovery':
      case 'interest_collection':
      case 'monthly_repayment': {
        const columns: ExportColumn[] = [
          { header: t('दिनांक', 'Date'), key: 'date' },
          { header: t('पावती', 'Receipt'), key: 'receipt' },
          { header: t('कर्ज / सदस्य', 'Loan / Member'), key: 'member' },
          { header: t('मुद्दल वसुली', 'Principal'), key: 'prin', align: 'right' },
          { header: t('व्याज संकलन', 'Interest'), key: 'int', align: 'right' },
          { header: t('एकूण', 'Total'), key: 'total', align: 'right' },
        ];
        const rows = repayments
          .filter((r) => matchMember(r.memberId) && matchFY(r.financialYear) && matchDate(r.paymentDate))
          .map((r) => ({
            date: formatDateDDMMYYYY(r.paymentDate),
            receipt: r.receiptNo,
            member: `${r.loanNo} · ${r.memberName}`,
            prin: formatINRStrict(r.principalAllocatedPaise),
            int: formatINRStrict(r.interestAllocatedPaise),
            total: formatINRStrict(r.amountPaise),
          }));
        return { columns, rows };
      }

      case 'overdue_loan': {
        const columns: ExportColumn[] = [
          { header: t('कर्ज क्र.', 'Loan No.'), key: 'loanNo' },
          { header: t('हप्ता क्र.', 'Inst. #'), key: 'instNo' },
          { header: t('देय दिनांक', 'Due Date'), key: 'dueDate' },
          { header: t('देय मुद्दल', 'Prin. Due'), key: 'prin', align: 'right' },
          { header: t('देय व्याज', 'Int. Due'), key: 'int', align: 'right' },
          { header: t('बाकी रक्कम', 'Balance'), key: 'bal', align: 'right' },
        ];
        const rows = schedules
          .filter((s) => s.status !== 'paid' && s.dueDate < today && matchMember(s.memberId) && matchDate(s.dueDate))
          .map((s) => ({
            loanNo: s.loanNo,
            instNo: `#${s.installmentNo}`,
            dueDate: formatDateDDMMYYYY(s.dueDate),
            prin: formatINRStrict(s.principalDuePaise),
            int: formatINRStrict(s.interestDuePaise),
            bal: formatINRStrict(Math.max(0, s.totalDuePaise - s.principalPaidPaise - s.interestPaidPaise)),
          }));
        return { columns, rows };
      }

      case 'cash_book':
      case 'bank_book':
      case 'transaction_register': {
        const acct = reportId === 'cash_book' ? 'cash' : reportId === 'bank_book' ? 'bank' : null;
        const columns: ExportColumn[] = [
          { header: t('दिनांक', 'Date'), key: 'date' },
          { header: t('खाते', 'Account'), key: 'acct' },
          { header: t('तपशील', 'Particulars'), key: 'part' },
          { header: t('जमा (Inflow)', 'Inflow'), key: 'inflow', align: 'right' },
          { header: t('नावे (Outflow)', 'Outflow'), key: 'outflow', align: 'right' },
        ];
        const rows = cashBankTxs
          .filter((c) => (!acct || c.accountType === acct) && matchMember(c.memberId) && matchFY(c.financialYear) && matchDate(c.txDate))
          .map((c) => ({
            date: formatDateDDMMYYYY(c.txDate),
            acct: c.accountType === 'cash' ? t('रोख', 'Cash') : t('बँक', 'Bank'),
            part: c.particulars,
            inflow: c.direction === 'inflow' ? formatINRStrict(c.amountPaise) : '-',
            outflow: c.direction === 'outflow' ? formatINRStrict(c.amountPaise) : '-',
          }));
        return { columns, rows };
      }

      case 'group_summary': {
        const columns: ExportColumn[] = [
          { header: t('आर्थिक निर्देशक', 'Financial Metric'), key: 'metric' },
          { header: t('रक्कम / मूल्य', 'Value'), key: 'val', align: 'right' },
        ];
        const rows = [
          { metric: t('एकूण / सक्रिय सदस्य', 'Total / Active Members'), val: `${summary.totalMembers} / ${summary.activeMembers}` },
          { metric: t('प्रारंभिक रोख + बँक शिल्लक', 'Opening Cash + Bank'), val: formatINRStrict(summary.openingCashPaise + summary.openingBankPaise) },
          { metric: t('एकूण प्रत्यक्ष बचत संकलन', 'Total Actual Savings Collected'), val: formatINRStrict(summary.totalSavingsCollectedPaise) },
          { metric: t('प्रलंबित / थकीत बचत (गैर-रोख)', 'Pending Savings (Non-cash)'), val: formatINRStrict(summary.totalPendingSavingsPaise) },
          { metric: t('एकूण कर्ज वितरण', 'Total Loans Disbursed'), val: formatINRStrict(summary.totalLoansDisbursedPaise) },
          { metric: t('एकूण मुद्दल वसुली', 'Total Principal Recovered'), val: formatINRStrict(summary.totalPrincipalRecoveredPaise) },
          { metric: t('एकूण व्याज उत्पन्न', 'Total Interest Income'), val: formatINRStrict(summary.totalInterestCollectedPaise) },
          { metric: t('उपलब्ध रोख शिल्लक', 'Available Cash Balance'), val: formatINRStrict(summary.availableCashPaise) },
          { metric: t('उपलब्ध बँक शिल्लक', 'Available Bank Balance'), val: formatINRStrict(summary.availableBankPaise) },
          { metric: t('एकूण उपलब्ध गट निधी', 'Total Available Group Funds'), val: formatINRStrict(summary.totalGroupFundsPaise) },
          { metric: t('येणे बाकी कर्ज मुद्दल', 'Outstanding Loan Principal'), val: formatINRStrict(summary.outstandingLoanPrincipalPaise) },
          { metric: t('येणे बाकी कर्ज व्याज', 'Outstanding Loan Interest'), val: formatINRStrict(summary.outstandingInterestPaise) },
        ];
        return { columns, rows };
      }

      case 'member_ledger': {
        const targetId = memberFilter === 'ALL' ? members[0]?.id : memberFilter;
        const columns: ExportColumn[] = [
          { header: t('दिनांक', 'Date'), key: 'date' },
          { header: t('व्यवहार तपशील', 'Particulars'), key: 'part' },
          { header: t('प्रकार', 'Type'), key: 'type' },
          { header: t('रक्कम', 'Amount'), key: 'amt', align: 'right' },
        ];
        const rows: Array<Record<string, string | number>> = [];
        savingsTxs
          .filter((tx) => tx.memberId === targetId && matchFY(tx.financialYear) && matchDate(tx.paymentDate))
          .forEach((tx) =>
            rows.push({
              date: formatDateDDMMYYYY(tx.paymentDate),
              part: `${tx.receiptNo} (${tx.periodKey})`,
              type: t('बचत', 'Savings'),
              amt: formatINRStrict(tx.amountPaise),
            })
          );
        repayments
          .filter((r) => r.memberId === targetId && matchFY(r.financialYear) && matchDate(r.paymentDate))
          .forEach((r) =>
            rows.push({
              date: formatDateDDMMYYYY(r.paymentDate),
              part: `${r.receiptNo} (${r.loanNo})`,
              type: t('कर्ज परतफेड', 'Loan Repayment'),
              amt: formatINRStrict(r.amountPaise),
            })
          );
        return { columns, rows };
      }
    }
  }, [reportId, members, dues, savingsTxs, loans, schedules, repayments, cashBankTxs, summary, fyFilter, memberFilter, fromDate, toDate, lang, t, dueStatusLabels, loanStatusLabels, modeLabels]);

  const canExport = can('canExportReports') || can('super_admin_only');
  const selectCls =
    'w-full px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-lg text-sm';

  return (
    <div className="space-y-5">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4 no-print">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {t('अहवाल निवडा (१५ प्रकार)', 'Select Report (15 Types)')}
            </label>
            <select value={reportId} onChange={(e) => setReportId(e.target.value as ReportId)} className={`${selectCls} font-medium`}>
              {(Object.entries(reportTitles) as Array<[ReportId, string]>).map(([id, title]) => (
                <option key={id} value={id}>
                  {title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {t('सदस्य फिल्टर', 'Member Filter')}
            </label>
            <select value={memberFilter} onChange={(e) => setMemberFilter(e.target.value)} className={selectCls}>
              <option value="ALL">{t('सर्व सदस्य', 'All Members')}</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.memberCode} - {m.fullName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {t('आर्थिक वर्ष', 'Financial Year')}
            </label>
            <select value={fyFilter} onChange={(e) => setFyFilter(e.target.value)} className={selectCls}>
              <option value="ALL">{t('सर्व वर्षे', 'All Years')}</option>
              {fyOptions.map((fy) => (
                <option key={fy} value={fy}>
                  {fy}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">{t('पासून', 'From')}</label>
              <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="w-full px-2 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-lg text-xs" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">{t('पर्यंत', 'To')}</label>
              <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="w-full px-2 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-lg text-xs" />
            </div>
          </div>
        </div>

        {canExport && (
          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              onClick={() => exportToExcel(`Bachat_${reportId}`, reportId, reportData.columns, reportData.rows)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-700 text-white text-xs font-semibold rounded-lg hover:bg-emerald-600"
            >
              <FileSpreadsheet className="w-4 h-4" />
              {t('Excel (.xlsx) डाउनलोड करा', 'Export Excel (.xlsx)')}
            </button>
            <button
              onClick={() =>
                exportToPDF({
                  filename: `Bachat_${reportId}`,
                  title: reportTitles[reportId],
                  subtitle: `${t('आर्थिक वर्ष', 'Financial Year')}: ${fyFilter === 'ALL' ? t('सर्व', 'All') : fyFilter}`,
                  groupName: settings?.groupName || t('बचत (BACHAT)', 'BACHAT'),
                  columns: reportData.columns,
                  rows: reportData.rows,
                  lang,
                })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 dark:bg-slate-800 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 dark:hover:bg-slate-700 border border-slate-700"
            >
              <FileDown className="w-4 h-4" />
              {t('PDF डाउनलोड करा', 'Export PDF')}
            </button>
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Printer className="w-4 h-4" />
              {t('प्रिंट करा', 'Print')}
            </button>
          </div>
        )}
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex justify-between items-center">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{reportTitles[reportId]}</h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {t('एकूण नोंदी', 'Total Rows')}: {reportData.rows.length}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                {reportData.columns.map((c) => (
                  <th key={c.key} className={`py-3 px-4 ${c.align === 'right' ? 'text-right' : ''}`}>
                    {c.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {reportData.rows.length === 0 ? (
                <tr>
                  <td colSpan={reportData.columns.length} className="py-10 text-center text-slate-400">
                    {t('निवडलेल्या फिल्टरमध्ये नोंदी उपलब्ध नाहीत.', 'No records match the selected filters.')}
                  </td>
                </tr>
              ) : (
                reportData.rows.map((r, idx) => (
                  <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    {reportData.columns.map((c) => (
                      <td
                        key={c.key}
                        className={`py-2.5 px-4 text-xs ${
                          c.align === 'right'
                            ? 'text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100'
                            : 'text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {r[c.key]}
                      </td>
                    ))}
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
