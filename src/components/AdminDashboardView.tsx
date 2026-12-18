import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CheckCircle2, AlertTriangle } from 'lucide-react';
import { useBachat } from '../context/BachatContext';
import { usePreferences } from '../context/PreferencesContext';
import { computeFinancialSummary } from '../engine/accountingEngine';
import { formatINR, formatPeriodLabel, todayISO } from '../utils/formatters';

export const AdminDashboardView: React.FC = () => {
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
    memberPaymentSubmissions,
  } = useBachat();
  const { lang, theme, t } = usePreferences();

  const [fyFilter, setFyFilter] = useState<string>('ALL');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');

  const availableFYs = useMemo(() => {
    const set = new Set<string>();
    if (settings?.financialYear) set.add(settings.financialYear);
    savingsTxs.forEach((tTx) => set.add(tTx.financialYear));
    loans.forEach((l) => set.add(l.financialYear));
    repayments.forEach((r) => set.add(r.financialYear));
    return Array.from(set).sort();
  }, [settings, savingsTxs, loans, repayments]);

  const inDateRange = (d: string) => {
    if (fromDate && d < fromDate) return false;
    if (toDate && d > toDate) return false;
    return true;
  };

  const filteredData = useMemo(() => {
    const fSavings = savingsTxs.filter(
      (tTx) => (fyFilter === 'ALL' || tTx.financialYear === fyFilter) && inDateRange(tTx.paymentDate)
    );
    const fDues = dues.filter(
      (d) => (fyFilter === 'ALL' || d.financialYear === fyFilter) && inDateRange(d.dueDate)
    );
    const fLoans = loans.filter(
      (l) => (fyFilter === 'ALL' || l.financialYear === fyFilter) && inDateRange(l.disbursementDate)
    );
    const fRepayments = repayments.filter(
      (r) => (fyFilter === 'ALL' || r.financialYear === fyFilter) && inDateRange(r.paymentDate)
    );
    const fCashBank = cashBankTxs.filter(
      (c) => (fyFilter === 'ALL' || c.financialYear === fyFilter) && inDateRange(c.txDate)
    );
    return { fSavings, fDues, fLoans, fRepayments, fCashBank };
  }, [savingsTxs, dues, loans, repayments, cashBankTxs, fyFilter, fromDate, toDate]);

  const stats = useMemo(
    () =>
      computeFinancialSummary({
        settings,
        members,
        dues: filteredData.fDues,
        savingsTxs: filteredData.fSavings,
        loanApps,
        loans: filteredData.fLoans,
        schedules,
        repayments: filteredData.fRepayments,
        cashBankTxs: filteredData.fCashBank,
        todayISO: todayISO(),
      }),
    [settings, members, filteredData, loanApps, schedules]
  );

  const monthlySeries = useMemo(() => {
    const map = new Map<
      string,
      {
        period: string;
        label: string;
        savings: number;
        disbursed: number;
        principalRecovered: number;
        interestCollected: number;
      }
    >();

    const ensure = (period: string) => {
      if (!map.has(period)) {
        map.set(period, {
          period,
          label: formatPeriodLabel(period, lang),
          savings: 0,
          disbursed: 0,
          principalRecovered: 0,
          interestCollected: 0,
        });
      }
      return map.get(period)!;
    };

    filteredData.fSavings.forEach((tx) => {
      const p = tx.periodKey || tx.paymentDate.slice(0, 7);
      ensure(p).savings += tx.amountPaise / 100;
    });
    filteredData.fLoans.forEach((l) => {
      const p = l.disbursementDate.slice(0, 7);
      ensure(p).disbursed += l.principalPaise / 100;
    });
    filteredData.fRepayments.forEach((r) => {
      const p = r.paymentDate.slice(0, 7);
      const row = ensure(p);
      row.principalRecovered += r.principalAllocatedPaise / 100;
      row.interestCollected += r.interestAllocatedPaise / 100;
    });

    return Array.from(map.values()).sort((a, b) => a.period.localeCompare(b.period));
  }, [filteredData, lang]);

  const memberGrowthSeries = useMemo(() => {
    const sorted = [...members].sort((a, b) => a.joiningDate.localeCompare(b.joiningDate));
    const map = new Map<string, number>();
    let running = 0;
    sorted.forEach((m) => {
      running += 1;
      const month = m.joiningDate.slice(0, 7);
      map.set(month, running);
    });
    return Array.from(map.entries()).map(([month, count]) => ({
      month: formatPeriodLabel(month, lang),
      members: count,
    }));
  }, [members, lang]);

  const fundsVsLoansData = useMemo(
    () => [
      { name: t('उपलब्ध रोख', 'Available Cash'), value: Math.max(0, stats.availableCashPaise / 100), color: '#10b981' },
      { name: t('उपलब्ध बँक', 'Available Bank'), value: Math.max(0, stats.availableBankPaise / 100), color: '#059669' },
      { name: t('येणे मुद्दल', 'Outstanding Principal'), value: Math.max(0, stats.outstandingLoanPrincipalPaise / 100), color: '#f59e0b' },
      { name: t('येणे व्याज', 'Outstanding Interest'), value: Math.max(0, stats.outstandingInterestPaise / 100), color: '#64748b' },
    ],
    [stats, t]
  );

  const kpiCards = [
    { label: t('१. एकूण सदस्य', '1. Total Members'), value: String(stats.totalMembers), tone: 'neutral' },
    { label: t('२. सक्रिय सदस्य', '2. Active Members'), value: String(stats.activeMembers), tone: 'green' },
    { label: t('३. एकूण जमा बचत', '3. Total Savings Collected'), value: formatINR(stats.totalSavingsCollectedPaise), tone: 'green' },
    { label: t('४. प्रलंबित / थकीत बचत', '4. Pending / Overdue Savings'), value: formatINR(stats.totalPendingSavingsPaise), tone: 'amber' },
    { label: t('५. एकूण कर्ज वितरण', '5. Total Loans Disbursed'), value: formatINR(stats.totalLoansDisbursedPaise), tone: 'neutral' },
    { label: t('६. वसूल मुद्दल', '6. Principal Recovered'), value: formatINR(stats.totalPrincipalRecoveredPaise), tone: 'green' },
    { label: t('७. संकलित व्याज (उत्पन्न)', '7. Interest Collected (Income)'), value: formatINR(stats.totalInterestCollectedPaise), tone: 'green' },
    { label: t('८. येणे कर्ज मुद्दल', '8. Outstanding Principal'), value: formatINR(stats.outstandingLoanPrincipalPaise), tone: 'amber' },
    { label: t('९. येणे व्याज', '9. Outstanding Interest'), value: formatINR(stats.outstandingInterestPaise), tone: 'neutral' },
    { label: t('१०. उपलब्ध रोख शिल्लक', '10. Cash Balance'), value: formatINR(stats.availableCashPaise), tone: 'green' },
    { label: t('११. उपलब्ध बँक शिल्लक', '11. Bank Balance'), value: formatINR(stats.availableBankPaise), tone: 'green' },
    { label: t('१२. एकूण उपलब्ध गट निधी', '12. Available Group Funds'), value: formatINR(stats.totalGroupFundsPaise), tone: 'highlight' },
    { label: t('१३. प्रलंबित कर्ज अर्ज', '13. Pending Applications'), value: String(stats.pendingLoanApplicationsCount), tone: 'amber' },
    { label: t('१४. आगामी हप्ते (१४ दिवस)', '14. Upcoming Instalments (14d)'), value: String(stats.upcomingRepaymentsCount), tone: 'neutral' },
    { label: t('१५. थकीत कर्ज हप्ते', '15. Overdue Instalments'), value: String(stats.overdueRepaymentsCount), tone: stats.overdueRepaymentsCount > 0 ? 'red' : 'neutral' },
  ];

  const paymentSummaryCards = useMemo(() => {
    const newPayments = memberPaymentSubmissions.filter((s) => s.status === 'SUBMITTED').length;
    const pendingVerification = memberPaymentSubmissions.filter(
      (s) => s.status === 'SUBMITTED' || s.status === 'UNDER VERIFICATION' || s.status === 'CORRECTION REQUIRED'
    ).length;
    const approvedSubs = memberPaymentSubmissions.filter((s) => s.status === 'APPROVED');
    const rejected = memberPaymentSubmissions.filter((s) => s.status === 'REJECTED').length;
    const totalVerifiedCollectionPaise = approvedSubs.reduce((acc, s) => acc + s.total_amount, 0);
    return [
      { label: t('नवीन पेमेंट', 'New Payments'), value: String(newPayments), tone: 'neutral' },
      { label: t('पडताळणी प्रलंबित', 'Pending Verification'), value: String(pendingVerification), tone: pendingVerification > 0 ? 'amber' : 'neutral' },
      { label: t('मंजूर पेमेंट', 'Approved Payments'), value: String(approvedSubs.length), tone: 'green' },
      { label: t('नाकारलेले पेमेंट', 'Rejected Payments'), value: String(rejected), tone: rejected > 0 ? 'red' : 'neutral' },
      { label: t('एकूण संकलन (पडताळणी)', 'Verified Collection'), value: formatINR(totalVerifiedCollectionPaise), tone: 'highlight' },
    ];
  }, [memberPaymentSubmissions, t]);

  const isDark = theme === 'dark';
  const gridColor = isDark ? '#1e293b' : '#e2e8f0';
  const tickColor = isDark ? '#94a3b8' : '#475569';
  const tooltipStyle = {
    backgroundColor: isDark ? '#0f172a' : '#ffffff',
    borderColor: isDark ? '#334155' : '#e2e8f0',
    color: isDark ? '#f1f5f9' : '#0f172a',
    borderRadius: '8px',
    fontSize: '12px',
  };

  return (
    <div className="space-y-6">
      {/* Filter & Reconciliation Strip */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              {t('आर्थिक वर्ष', 'Financial Year')}
            </label>
            <select
              value={fyFilter}
              onChange={(e) => setFyFilter(e.target.value)}
              className="px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-medium bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              <option value="ALL">{t('सर्व आर्थिक वर्षे', 'All Financial Years')}</option>
              {availableFYs.map((fy) => (
                <option key={fy} value={fy}>
                  {fy}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              {t('तारखेपासून', 'From Date')}
            </label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="px-3 py-1.5 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-lg text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              {t('तारखेपर्यंत', 'To Date')}
            </label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="px-3 py-1.5 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-lg text-xs"
            />
          </div>
          {(fyFilter !== 'ALL' || fromDate || toDate) && (
            <button
              onClick={() => {
                setFyFilter('ALL');
                setFromDate('');
                setToDate('');
              }}
              className="mt-4 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              {t('फिल्टर साफ करा', 'Clear Filters')}
            </button>
          )}
        </div>

        <div
          className={`flex items-center gap-2.5 px-3.5 py-2 rounded-lg border text-xs font-medium ${
            stats.isReconciled
              ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
              : 'bg-red-50 dark:bg-red-950/60 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
          }`}
        >
          {stats.isReconciled ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
          <span>
            {stats.isReconciled
              ? t(
                  `खातेवही व गट निधी समतोल अचूक जुळला आहे (${formatINR(stats.totalGroupFundsPaise)})`,
                  `Ledger & Group Funds reconciled (${formatINR(stats.totalGroupFundsPaise)})`
                )
              : t(
                  `समतोल फरक आढळला: ${formatINR(stats.reconciliationDiffPaise)}`,
                  `Reconciliation variance detected: ${formatINR(stats.reconciliationDiffPaise)}`
                )}
          </span>
        </div>
      </div>

      {/* 15 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5">
        {kpiCards.map((k) => (
          <div
            key={k.label}
            className={`rounded-xl border p-4 ${
              k.tone === 'highlight'
                ? 'bg-emerald-900 dark:bg-emerald-950 border-emerald-800 text-white'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100'
            }`}
          >
            <p
              className={`text-xs font-medium ${
                k.tone === 'highlight' ? 'text-emerald-200' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {k.label}
            </p>
            <p
              className={`mt-2 text-xl font-bold tabular-nums font-mono ${
                k.tone === 'highlight'
                  ? 'text-white'
                  : k.tone === 'red'
                  ? 'text-red-600 dark:text-red-400'
                  : k.tone === 'amber'
                  ? 'text-amber-700 dark:text-amber-400'
                  : k.tone === 'green'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-slate-900 dark:text-slate-100'
              }`}
            >
              {k.value}
            </p>
          </div>
        ))}
      </div>

      {/* Admin Payment Verification 5-Card Summary */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
            {t('सदस्य पेमेंट पडताळणी सारांश (Member Payment Submissions)', 'Member Payment Submissions Summary')}
          </h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {paymentSummaryCards.map((c) => (
            <div
              key={c.label}
              className={`rounded-lg border p-3.5 ${
                c.tone === 'highlight'
                  ? 'bg-emerald-900 dark:bg-emerald-950 border-emerald-800 text-white'
                  : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800'
              }`}
            >
              <p className={`text-[11px] font-medium ${c.tone === 'highlight' ? 'text-emerald-200' : 'text-slate-500 dark:text-slate-400'}`}>
                {c.label}
              </p>
              <p
                className={`mt-1 text-lg font-bold font-mono tabular-nums ${
                  c.tone === 'highlight'
                    ? 'text-white'
                    : c.tone === 'amber'
                      ? 'text-amber-700 dark:text-amber-400'
                      : c.tone === 'red'
                        ? 'text-red-600 dark:text-red-400'
                        : c.tone === 'green'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-slate-900 dark:text-slate-100'
                }`}
              >
                {c.value}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Graphical Reports */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {t('मासिक बचत संकलन व कर्ज वितरण (₹)', 'Monthly Savings Collection vs Loan Disbursement (₹)')}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {t('प्रत्यक्ष नोंदींवर आधारित तुलनात्मक आलेख', 'Comparative chart based on actual transactions')}
          </p>
          <div className="h-64 mt-4">
            {monthlySeries.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                {t('निवडलेल्या कालावधीत व्यवहार उपलब्ध नाहीत.', 'No transactions found for the selected period.')}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: tickColor }} />
                  <YAxis tick={{ fontSize: 11, fill: tickColor }} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v) => `₹${Number(v ?? 0).toLocaleString('en-IN')}`} />
                  <Legend wrapperStyle={{ fontSize: 12, color: tickColor }} />
                  <Bar dataKey="savings" name={t('बचत संकलन', 'Savings Collected')} fill="#10b981" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="disbursed" name={t('कर्ज वितरण', 'Loans Disbursed')} fill="#0d9488" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {t('मुद्दल वसुली व व्याज संकलन (₹)', 'Principal Recovery vs Interest Collection (₹)')}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {t('परतफेडीचे विभागवार विश्लेषण', 'Breakdown of repayments received')}
          </p>
          <div className="h-64 mt-4">
            {monthlySeries.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                {t('निवडलेल्या कालावधीत परतफेड नोंदी नाहीत.', 'No repayment records in selected range.')}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={monthlySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: tickColor }} />
                  <YAxis tick={{ fontSize: 11, fill: tickColor }} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v) => `₹${Number(v ?? 0).toLocaleString('en-IN')}`} />
                  <Legend wrapperStyle={{ fontSize: 12, color: tickColor }} />
                  <Area type="monotone" dataKey="principalRecovered" name={t('मुद्दल वसुली', 'Principal Recovered')} stroke="#10b981" fill="#065f46" fillOpacity={0.35} />
                  <Area type="monotone" dataKey="interestCollected" name={t('व्याज संकलन', 'Interest Collected')} stroke="#f59e0b" fill="#b45309" fillOpacity={0.3} />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {t('सदस्य संख्या वाढ', 'Member Growth')}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {t('नोंदणी तारखेनुसार एकूण सदस्य', 'Cumulative members by joining date')}
          </p>
          <div className="h-64 mt-4">
            {memberGrowthSeries.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                {t('अद्याप सदस्य नोंदणी नाही.', 'No members registered yet.')}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={memberGrowthSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: tickColor }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: tickColor }} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Line type="monotone" dataKey="members" name={t('एकूण सदस्य', 'Total Members')} stroke="#10b981" strokeWidth={2.5} dot={{ r: 4 }} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {t('उपलब्ध गट निधी व येणे कर्ज विभागणी (₹)', 'Available Group Funds vs Outstanding Loans (₹)')}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {t('रोख, बँक आणि कर्ज येणे रक्कम स्वतंत्र दर्शवलेली आहे', 'Cash, bank, and outstanding loans shown separately')}
          </p>
          <div className="h-64 mt-4">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={fundsVsLoansData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={52}
                  outerRadius={86}
                  paddingAngle={3}
                >
                  {fundsVsLoansData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip contentStyle={tooltipStyle} formatter={(v) => `₹${Number(v ?? 0).toLocaleString('en-IN')}`} />
                <Legend wrapperStyle={{ fontSize: 12, color: tickColor }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};
