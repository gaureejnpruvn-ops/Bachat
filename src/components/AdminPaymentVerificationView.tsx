import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  FileDown,
  FileSearch,
  RotateCcw,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { useBachat } from '../context/BachatContext';
import { usePreferences } from '../context/PreferencesContext';
import { MemberPaymentSubmission, PaymentSubmissionStatus } from '../types/bachat';
import {
  formatDateDDMMYYYY,
  formatINR,
  formatINRStrict,
  formatPaymentMonthLabel,
  getPaymentModeLabels,
  getPaymentSubmissionStatusLabels,
} from '../utils/formatters';
import { exportVerifiedPaymentReceiptPDF } from '../utils/exportUtils';

const STATUS_BADGE_MAP: Record<PaymentSubmissionStatus, string> = {
  SUBMITTED: 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800',
  'UNDER VERIFICATION': 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800',
  APPROVED: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
  REJECTED: 'bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 border-red-200 dark:border-red-900',
  'CORRECTION REQUIRED': 'bg-orange-50 dark:bg-orange-950/60 text-orange-800 dark:text-orange-300 border-orange-200 dark:border-orange-800',
};

export const AdminPaymentVerificationView: React.FC = () => {
  const {
    settings,
    memberPaymentSubmissions,
    verifyMemberPayment,
    fetchPaymentAttachmentUrl,
  } = useBachat();
  const { lang, t } = usePreferences();
  const statusLabels = getPaymentSubmissionStatusLabels(lang);
  const modeLabels = getPaymentModeLabels(lang);

  const [statusFilter, setStatusFilter] = useState<'ALL' | PaymentSubmissionStatus>('ALL');
  const [monthFilter, setMonthFilter] = useState('');
  const [search, setSearch] = useState('');

  const [selectedSub, setSelectedSub] = useState<MemberPaymentSubmission | null>(null);
  const [remarks, setRemarks] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionErr, setActionErr] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const [proofPreview, setProofPreview] = useState<{ url: string; mimeType: string; name: string } | null>(null);
  const [proofLoading, setProofLoading] = useState(false);
  const [proofErr, setProofErr] = useState<string | null>(null);

  const summaryCounts = useMemo(() => {
    const submitted = memberPaymentSubmissions.filter((s) => s.status === 'SUBMITTED').length;
    const pendingVerify = memberPaymentSubmissions.filter(
      (s) => s.status === 'UNDER VERIFICATION' || s.status === 'CORRECTION REQUIRED'
    ).length;
    const approvedSubs = memberPaymentSubmissions.filter((s) => s.status === 'APPROVED');
    const rejected = memberPaymentSubmissions.filter((s) => s.status === 'REJECTED').length;
    const verifiedTotalPaise = approvedSubs.reduce((acc, s) => acc + s.total_amount, 0);
    return {
      newPayments: submitted,
      pendingVerification: submitted + pendingVerify,
      approved: approvedSubs.length,
      rejected,
      verifiedTotalPaise,
    };
  }, [memberPaymentSubmissions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return memberPaymentSubmissions
      .filter((s) => {
        if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
        if (monthFilter && s.payment_month !== monthFilter) return false;
        if (
          q &&
          !s.member_code.toLowerCase().includes(q) &&
          !s.member_name.toLowerCase().includes(q) &&
          !s.payment_reference_no.toLowerCase().includes(q) &&
          !s.transaction_id.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.submitted_at.localeCompare(a.submitted_at));
  }, [memberPaymentSubmissions, statusFilter, monthFilter, search]);

  const openModal = async (sub: MemberPaymentSubmission) => {
    setSelectedSub(sub);
    setRemarks(sub.verification_remarks || '');
    setRejectionReason(sub.rejection_reason || '');
    setActionErr(null);
    setActionSuccess(null);
    setProofErr(null);
    if (proofPreview) {
      URL.revokeObjectURL(proofPreview.url);
      setProofPreview(null);
    }
    if (sub.attachment_path) {
      setProofLoading(true);
      try {
        const res = await fetchPaymentAttachmentUrl(sub.id, false);
        setProofPreview({
          url: res.url,
          mimeType: res.mimeType,
          name: sub.attachment_file_name || 'receipt',
        });
      } catch (err: unknown) {
        setProofErr(err instanceof Error ? err.message : t('पावती लोड करता आली नाही.', 'Could not load proof file.'));
      } finally {
        setProofLoading(false);
      }
    }
  };

  const closeModal = () => {
    if (proofPreview) {
      URL.revokeObjectURL(proofPreview.url);
      setProofPreview(null);
    }
    setSelectedSub(null);
  };

  const handleAction = async (action: PaymentSubmissionStatus) => {
    if (!selectedSub) return;
    if (action === 'REJECTED' && !rejectionReason.trim()) {
      setActionErr(
        t('पेमेंट नाकारण्यासाठी कारण (Rejection Reason) लिहिणे आवश्यक आहे.', 'Rejection Reason is mandatory to reject a payment.')
      );
      return;
    }
    if (action === 'CORRECTION REQUIRED' && !rejectionReason.trim() && !remarks.trim()) {
      setActionErr(
        t('दुरुस्तीसाठी कारण किंवा अभिप्राय नमूद करा.', 'Please provide reason or remarks for correction request.')
      );
      return;
    }

    setBusy(true);
    setActionErr(null);
    setActionSuccess(null);
    try {
      const res = await verifyMemberPayment(selectedSub.id, {
        action,
        verification_remarks: remarks.trim() || undefined,
        rejection_reason: rejectionReason.trim() || undefined,
      });
      setSelectedSub(res.submission);
      setActionSuccess(
        action === 'APPROVED'
          ? t(
              `पेमेंट मंजूर झाले व खात्यात नोंद पूर्ण झाली! अधिकृत पावती क्र.: ${res.receiptNo || res.submission.official_receipt_no}`,
              `Payment Approved and accounting posted! Official Receipt No: ${res.receiptNo || res.submission.official_receipt_no}`
            )
          : t('पेमेंट पडताळणी स्थिती अद्ययावत केली आहे.', 'Payment verification status updated.')
      );
    } catch (err: unknown) {
      setActionErr(err instanceof Error ? err.message : t('कारवाई अयशस्वी झाली.', 'Verification action failed.'));
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadPdf = (sub: MemberPaymentSubmission) => {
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
      {/* 5 Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        <div className="bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded-xl p-4">
          <p className="text-xs font-medium text-blue-800 dark:text-blue-300">{t('नवीन पेमेंट', 'New Payments')}</p>
          <p className="mt-1.5 text-xl font-bold font-mono text-blue-900 dark:text-blue-100">{summaryCounts.newPayments}</p>
        </div>
        <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl p-4">
          <p className="text-xs font-medium text-amber-800 dark:text-amber-300">{t('पडताळणी प्रलंबित', 'Pending Verification')}</p>
          <p className="mt-1.5 text-xl font-bold font-mono text-amber-900 dark:text-amber-100">{summaryCounts.pendingVerification}</p>
        </div>
        <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl p-4">
          <p className="text-xs font-medium text-emerald-800 dark:text-emerald-300">{t('मंजूर पेमेंट', 'Approved Payments')}</p>
          <p className="mt-1.5 text-xl font-bold font-mono text-emerald-900 dark:text-emerald-100">{summaryCounts.approved}</p>
        </div>
        <div className="bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-xl p-4">
          <p className="text-xs font-medium text-red-800 dark:text-red-300">{t('नाकारलेले पेमेंट', 'Rejected Payments')}</p>
          <p className="mt-1.5 text-xl font-bold font-mono text-red-900 dark:text-red-100">{summaryCounts.rejected}</p>
        </div>
        <div className="bg-emerald-900 dark:bg-emerald-950 border border-emerald-800 text-white rounded-xl p-4">
          <p className="text-xs font-medium text-emerald-200">{t('एकूण संकलन (मंजूर)', 'Verified Collection')}</p>
          <p className="mt-1.5 text-xl font-bold font-mono">{formatINR(summaryCounts.verifiedTotalPaise)}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-end gap-3">
        <div>
          <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
            {t('पडताळणी स्थिती', 'Verification Status')}
          </label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | PaymentSubmissionStatus)}
            className="px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          >
            <option value="ALL">{t('सर्व नोंदी', 'All Submissions')}</option>
            <option value="SUBMITTED">{statusLabels.SUBMITTED}</option>
            <option value="UNDER VERIFICATION">{statusLabels['UNDER VERIFICATION']}</option>
            <option value="CORRECTION REQUIRED">{statusLabels['CORRECTION REQUIRED']}</option>
            <option value="APPROVED">{statusLabels.APPROVED}</option>
            <option value="REJECTED">{statusLabels.REJECTED}</option>
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
            {t('पेमेंट महिना', 'Payment Month')}
          </label>
          <input
            type="month"
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          />
        </div>
        <div className="flex-1 min-w-[200px]">
          <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
            {t('सदस्य / संदर्भ / UTR शोध', 'Search Member / Ref / UTR')}
          </label>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('सदस्य नाव, BCH001 किंवा UTR...', 'Member name, BCH001 or UTR...')}
            className="w-full px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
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
            className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-600 dark:text-slate-300"
          >
            {t('साफ करा', 'Clear')}
          </button>
        )}
      </div>

      {/* Main Verification Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {t('सदस्य पेमेंट पडताळणी यादी (Admin Payment Verification)', 'Member Payment Verification Queue')} ({filtered.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                <th className="py-3 px-3">{t('सदस्य ID', 'Member ID')}</th>
                <th className="py-3 px-3">{t('सदस्याचे नाव', 'Member Name')}</th>
                <th className="py-3 px-3">{t('पेमेंट महिना', 'Payment Month')}</th>
                <th className="py-3 px-3">{t('पेमेंट दिनांक', 'Payment Date')}</th>
                <th className="py-3 px-3 text-right">{t('बचत', 'Savings')}</th>
                <th className="py-3 px-3 text-right">{t('मुद्दल', 'Principal')}</th>
                <th className="py-3 px-3 text-right">{t('व्याज', 'Interest')}</th>
                <th className="py-3 px-3 text-right">{t('इतर शुल्क', 'Other')}</th>
                <th className="py-3 px-3 text-right">{t('एकूण रक्कम', 'Total Amount')}</th>
                <th className="py-3 px-3">{t('ट्रान्झॅक्शन ID', 'Transaction ID')}</th>
                <th className="py-3 px-3">{t('माध्यम', 'Mode')}</th>
                <th className="py-3 px-3">{t('सादर दिनांक', 'Submitted On')}</th>
                <th className="py-3 px-3">{t('स्थिती', 'Status')}</th>
                <th className="py-3 px-3 text-right">{t('कृती', 'Actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-slate-800 dark:text-slate-200">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={14} className="py-10 text-center text-slate-400 dark:text-slate-500">
                    {t('पडताळणीसाठी कोणत्याही पेमेंट नोंदी आढळल्या नाहीत.', 'No payment submissions found.')}
                  </td>
                </tr>
              ) : (
                filtered.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 align-top">
                    <td className="py-3 px-3 font-mono font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">{s.member_code}</td>
                    <td className="py-3 px-3 font-semibold whitespace-nowrap">{s.member_name}</td>
                    <td className="py-3 px-3 whitespace-nowrap">{formatPaymentMonthLabel(s.payment_month, lang)}</td>
                    <td className="py-3 px-3 font-mono whitespace-nowrap">{formatDateDDMMYYYY(s.payment_date)}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">{formatINRStrict(s.savings_amount)}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">{formatINRStrict(s.principal_amount)}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">{formatINRStrict(s.interest_amount)}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">{formatINRStrict(s.other_charges)}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {formatINRStrict(s.total_amount)}
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px]">
                      <div>{s.transaction_id || '-'}</div>
                      <div className="text-slate-400">{s.payment_reference_no}</div>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">{modeLabels[s.payment_mode]}</td>
                    <td className="py-3 px-3 font-mono whitespace-nowrap">{formatDateDDMMYYYY(s.submitted_at.slice(0, 10))}</td>
                    <td className="py-3 px-3">
                      <span className={`inline-block px-2 py-0.5 rounded border text-[11px] font-semibold whitespace-nowrap ${STATUS_BADGE_MAP[s.status]}`}>
                        {statusLabels[s.status]}
                      </span>
                      {s.allocation_mismatch_flag && (
                        <div className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 text-[10px] font-semibold">
                          <AlertTriangle className="w-3 h-3" />
                          {t('तफावत सूचना', 'Mismatch Flag')}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openModal(s)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-700 text-white rounded text-[11px] font-semibold hover:bg-emerald-800"
                        >
                          <Eye className="w-3 h-3" />
                          {s.status === 'APPROVED' ? t('पाहा', 'View') : t('पडताळणी', 'Verify')}
                        </button>
                        {s.status === 'APPROVED' && s.accounting_posted && s.official_receipt_no && (
                          <button
                            type="button"
                            onClick={() => handleDownloadPdf(s)}
                            className="inline-flex items-center gap-1 px-2 py-1 border border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 rounded text-[11px] font-semibold hover:bg-emerald-50 dark:hover:bg-emerald-950/60"
                          >
                            <FileDown className="w-3 h-3" />
                            PDF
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

      {/* Verification Inspection Modal */}
      {selectedSub && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-4xl w-full p-6 space-y-5 shadow-2xl my-auto max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {t('पेमेंट पडताळणी तपशील', 'Payment Verification Details')}
                  </h4>
                  <span className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${STATUS_BADGE_MAP[selectedSub.status]}`}>
                    {statusLabels[selectedSub.status]}
                  </span>
                </div>
                <p className="text-xs font-mono text-emerald-700 dark:text-emerald-400 mt-1">
                  {selectedSub.payment_reference_no} · {selectedSub.member_code} ({selectedSub.member_name})
                </p>
              </div>
              <button onClick={closeModal} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            {selectedSub.allocation_mismatch_flag && selectedSub.allocation_mismatch_note && (
              <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <strong>{t('प्रणाली विभागणी सूचना:', 'System Allocation Notice:')}</strong> {selectedSub.allocation_mismatch_note}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Left Column: Breakdown Details */}
              <div className="space-y-4">
                <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2 text-xs">
                  <div className="flex justify-between py-1 border-b border-slate-200 dark:border-slate-800">
                    <span className="text-slate-500">{t('पेमेंट महिना', 'Payment Month')}</span>
                    <span className="font-bold">{formatPaymentMonthLabel(selectedSub.payment_month, lang)}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-200 dark:border-slate-800">
                    <span className="text-slate-500">{t('पेमेंट दिनांक', 'Payment Date')}</span>
                    <span className="font-mono">{formatDateDDMMYYYY(selectedSub.payment_date)}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-200 dark:border-slate-800">
                    <span className="text-slate-500">{t('मासिक बचत', 'Monthly Savings')}</span>
                    <span className="font-mono font-semibold">{formatINRStrict(selectedSub.savings_amount)}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-200 dark:border-slate-800">
                    <span className="text-slate-500">{t('कर्ज मुद्दल परतफेड', 'Loan Principal Repayment')}</span>
                    <span className="font-mono font-semibold">{formatINRStrict(selectedSub.principal_amount)}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-200 dark:border-slate-800">
                    <span className="text-slate-500">{t('कर्ज व्याज', 'Loan Interest')}</span>
                    <span className="font-mono font-semibold">{formatINRStrict(selectedSub.interest_amount)}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-200 dark:border-slate-800">
                    <span className="text-slate-500">{t('इतर शुल्क', 'Other Charges')}</span>
                    <span className="font-mono font-semibold">{formatINRStrict(selectedSub.other_charges)}</span>
                  </div>
                  <div className="flex justify-between py-2 px-2 rounded bg-emerald-50 dark:bg-emerald-950/60">
                    <span className="font-bold text-emerald-900 dark:text-emerald-200">{t('एकूण रक्कम', 'Total Payment')}</span>
                    <span className="font-mono font-bold text-base text-emerald-800 dark:text-emerald-300">{formatINRStrict(selectedSub.total_amount)}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-200 dark:border-slate-800">
                    <span className="text-slate-500">{t('पेमेंट माध्यम', 'Payment Mode')}</span>
                    <span className="font-semibold">{modeLabels[selectedSub.payment_mode]}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-200 dark:border-slate-800">
                    <span className="text-slate-500">{t('ट्रान्झॅक्शन ID / UTR', 'Transaction ID / UTR')}</span>
                    <span className="font-mono font-bold">{selectedSub.transaction_id || '-'}</span>
                  </div>
                  <div className="flex justify-between py-1">
                    <span className="text-slate-500">{t('सदस्य शेरा', 'Member Remarks')}</span>
                    <span className="text-right">{selectedSub.remarks || '-'}</span>
                  </div>
                </div>

                {selectedSub.accounting_posted && selectedSub.status === 'APPROVED' ? (
                  <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 space-y-2 text-xs">
                    <div className="flex items-center gap-2 font-bold text-emerald-800 dark:text-emerald-300">
                      <ShieldCheck className="w-4 h-4" />
                      <span>{t('पेमेंट मंजूर व अधिकृत खात्यात नोंदवलेले आहे', 'Payment Approved & Posted to Official Accounting')}</span>
                    </div>
                    <div>{t('अधिकृत पावती क्र.:', 'Official Receipt No:')} <span className="font-mono font-bold">{selectedSub.official_receipt_no}</span></div>
                    <div>{t('सत्यापित करणारे:', 'Verified By:')} {selectedSub.verified_by_name}</div>
                    <div>{t('मंजुरी दिनांक:', 'Approval Date:')} {formatDateDDMMYYYY((selectedSub.verified_at || '').slice(0, 10))}</div>
                    <button
                      type="button"
                      onClick={() => handleDownloadPdf(selectedSub)}
                      className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-700 text-white font-semibold rounded-lg hover:bg-emerald-800"
                    >
                      <FileDown className="w-4 h-4" />
                      {t('अधिकृत पावती PDF डाउनलोड करा', 'Download Official Receipt PDF')}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3 text-xs">
                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        {t('प्रशासक पडताळणी शेरा (ऐच्छिक)', 'Admin Verification Remarks (Optional)')}
                      </label>
                      <input
                        value={remarks}
                        onChange={(e) => setRemarks(e.target.value)}
                        placeholder={t('उदा. बँक खात्यात रक्कम तपासून जमा केली', 'e.g. Verified in bank statement')}
                        className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        {t('नाकारण्याचे / दुरुस्तीचे कारण (Reject / Correction साठी अनिवार्य)', 'Rejection / Correction Reason (Mandatory for Reject / Correction)')}
                      </label>
                      <textarea
                        rows={2}
                        value={rejectionReason}
                        onChange={(e) => setRejectionReason(e.target.value)}
                        placeholder={t('उदा. UTR क्रमांक चुकीचा किंवा स्क्रीनशॉट अस्पष्ट आहे...', 'e.g. UTR mismatch or blurry screenshot...')}
                        className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                      />
                    </div>

                    {actionErr && (
                      <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300">
                        {actionErr}
                      </div>
                    )}
                    {actionSuccess && (
                      <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300">
                        {actionSuccess}
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleAction('UNDER VERIFICATION')}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 rounded-lg font-semibold hover:bg-amber-50 dark:hover:bg-amber-950/40 disabled:opacity-50"
                      >
                        <Clock className="w-3.5 h-3.5" />
                        {t('पडताळणी सुरू', 'Under Verification')}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleAction('CORRECTION REQUIRED')}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 border border-orange-300 dark:border-orange-700 text-orange-800 dark:text-orange-300 rounded-lg font-semibold hover:bg-orange-50 dark:hover:bg-orange-950/40 disabled:opacity-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        {t('दुरुस्ती मागवा', 'Request Correction')}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleAction('REJECTED')}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-red-700 text-white rounded-lg font-semibold hover:bg-red-800 disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        {t('पेमेंट नाकारा', 'Reject Payment')}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleAction('APPROVED')}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-emerald-700 text-white rounded-lg font-semibold hover:bg-emerald-800 disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {t('मंजूर व खात्यात जमा', 'Approve & Post')}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Right Column: Private Payment Screenshot / Receipt Proof */}
              <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 mb-3">
                  <FileSearch className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                  <span>{t('पेमेंट स्क्रीनशॉट / पावती प्रत', 'Payment Screenshot / Receipt Proof')}</span>
                </div>
                {!selectedSub.attachment_path ? (
                  <div className="flex-1 min-h-[220px] flex items-center justify-center text-xs text-slate-400">
                    {t('सदस्याने कोणताही स्क्रीनशॉट अपलोड केलेला नाही.', 'No screenshot or receipt file uploaded.')}
                  </div>
                ) : proofLoading ? (
                  <div className="flex-1 min-h-[220px] flex items-center justify-center text-xs text-slate-400">
                    {t('पावती लोड होत आहे...', 'Loading private proof...')}
                  </div>
                ) : proofErr ? (
                  <div className="flex-1 min-h-[220px] flex items-center justify-center text-xs text-red-600 dark:text-red-400 text-center">
                    {proofErr}
                  </div>
                ) : proofPreview ? (
                  <div className="flex-1 flex flex-col items-center justify-center">
                    {proofPreview.mimeType === 'application/pdf' ? (
                      <iframe src={proofPreview.url} title={proofPreview.name} className="w-full h-80 rounded border border-slate-200 dark:border-slate-800" />
                    ) : (
                      <img src={proofPreview.url} alt={proofPreview.name} className="max-h-80 object-contain rounded border border-slate-200 dark:border-slate-800" />
                    )}
                    <p className="mt-2 text-[11px] font-mono text-slate-500">{proofPreview.name}</p>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
