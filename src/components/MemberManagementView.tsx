import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  FileCheck2,
  KeyRound,
  Plus,
  Search,
  UserX,
} from 'lucide-react';
import { useBachat } from '../context/BachatContext';
import { usePreferences } from '../context/PreferencesContext';
import { Member } from '../types/bachat';
import {
  formatDateDDMMYYYY,
  formatINR,
  paiseToRupees,
  rupeesToPaise,
  todayISO,
} from '../utils/formatters';
import { MemberAvatar, MemberKycPanel } from './MemberDocumentsModal';

export const MemberManagementView: React.FC<{ onOpenPassbook: (memberId: string) => void }> = ({
  onOpenPassbook,
}) => {
  const {
    members,
    memberDocuments,
    savingsTxs,
    loans,
    settings,
    can,
    addMember,
    editMember,
    approveMemberLogin,
    uploadMemberDocument,
    adminResetPin,
  } = useBachat();
  const { t } = usePreferences();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive' | 'pending_approval'>('all');
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingMember, setEditingMember] = useState<Member | null>(null);
  const [kycMemberId, setKycMemberId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const nextMemberCode = useMemo(() => {
    const nums = members
      .map((m) => parseInt(m.memberCode.replace(/\D/g, ''), 10))
      .filter((n) => !isNaN(n));
    const max = nums.length > 0 ? Math.max(...nums) : 0;
    return `BCH${String(max + 1).padStart(3, '0')}`;
  }, [members]);

  const [form, setForm] = useState({
    memberCode: '',
    fullName: '',
    mobile: '',
    email: '',
    address: '',
    joiningDate: todayISO(),
    monthlySavingsRupees: String(paiseToRupees(settings?.standardMonthlySavingsPaise ?? 200000)),
    aadhaarNumber: '',
  });

  const [files, setFiles] = useState<{
    aadhaar: File | null;
    pan: File | null;
    bank_passbook: File | null;
    passport_photo: File | null;
  }>({
    aadhaar: null,
    pan: null,
    bank_passbook: null,
    passport_photo: null,
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members
      .filter((m) => {
        if (statusFilter === 'pending_approval') return m.loginStatus === 'pending_approval';
        return statusFilter === 'all' || m.status === statusFilter;
      })
      .filter(
        (m) =>
          !q ||
          m.memberCode.toLowerCase().includes(q) ||
          m.fullName.toLowerCase().includes(q) ||
          m.mobile.includes(q) ||
          m.email.toLowerCase().includes(q)
      )
      .sort((a, b) => a.memberCode.localeCompare(b.memberCode));
  }, [members, search, statusFilter]);

  const kycMember = useMemo(
    () => members.find((m) => m.id === kycMemberId) || null,
    [members, kycMemberId]
  );

  const getMemberTotals = (memberId: string) => {
    const saved = savingsTxs
      .filter((tTx) => tTx.memberId === memberId)
      .reduce((s, tTx) => s + tTx.amountPaise, 0);
    const activeLoanOut = loans
      .filter((l) => l.memberId === memberId && l.status !== 'closed')
      .reduce((s, l) => s + l.outstandingPrincipalPaise, 0);
    const docCount = memberDocuments.filter((d) => d.memberId === memberId).length;
    return { saved, activeLoanOut, docCount };
  };

  const openAdd = () => {
    setEditingMember(null);
    setForm({
      memberCode: nextMemberCode,
      fullName: '',
      mobile: '',
      email: '',
      address: '',
      joiningDate: todayISO(),
      monthlySavingsRupees: String(paiseToRupees(settings?.standardMonthlySavingsPaise ?? 200000)),
      aadhaarNumber: '',
    });
    setFiles({ aadhaar: null, pan: null, bank_passbook: null, passport_photo: null });
    setShowAddModal(true);
  };

  const openEdit = (m: Member) => {
    setEditingMember(m);
    setForm({
      memberCode: m.memberCode,
      fullName: m.fullName,
      mobile: m.mobile,
      email: m.email,
      address: m.address,
      joiningDate: m.joiningDate,
      monthlySavingsRupees: String(paiseToRupees(m.monthlySavingsPaise)),
      aadhaarNumber: '',
    });
    setFiles({ aadhaar: null, pan: null, bank_passbook: null, passport_photo: null });
    setShowAddModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      let targetMemberId = editingMember?.id || '';
      if (editingMember) {
        await editMember(editingMember.id, {
          fullName: form.fullName,
          mobile: form.mobile,
          email: form.email,
          address: form.address,
          joiningDate: form.joiningDate,
          monthlySavingsPaise: rupeesToPaise(form.monthlySavingsRupees),
          aadhaarNumber: form.aadhaarNumber || undefined,
        });
      } else {
        const created = await addMember({
          memberCode: form.memberCode,
          fullName: form.fullName,
          mobile: form.mobile,
          email: form.email,
          address: form.address,
          joiningDate: form.joiningDate,
          monthlySavingsPaise: rupeesToPaise(form.monthlySavingsRupees),
          aadhaarNumber: form.aadhaarNumber || undefined,
        });
        targetMemberId = created.id;
      }

      // Upload attached KYC documents securely to private vault
      if (targetMemberId) {
        const uploads: Array<Promise<unknown>> = [];
        if (files.passport_photo) {
          uploads.push(
            uploadMemberDocument({
              memberId: targetMemberId,
              docType: 'passport_photo',
              file: files.passport_photo,
            })
          );
        }
        if (files.aadhaar) {
          uploads.push(
            uploadMemberDocument({
              memberId: targetMemberId,
              docType: 'aadhaar',
              file: files.aadhaar,
              aadhaarNumber: form.aadhaarNumber || undefined,
            })
          );
        }
        if (files.pan) {
          uploads.push(
            uploadMemberDocument({
              memberId: targetMemberId,
              docType: 'pan',
              file: files.pan,
            })
          );
        }
        if (files.bank_passbook) {
          uploads.push(
            uploadMemberDocument({
              memberId: targetMemberId,
              docType: 'bank_passbook',
              file: files.bank_passbook,
            })
          );
        }
        if (uploads.length > 0) {
          await Promise.all(uploads);
        }
      }

      setFeedback(
        editingMember
          ? t(
              `${editingMember.memberCode} ची माहिती व कागदपत्रे अद्ययावत झाली.`,
              `Updated details & KYC documents for ${editingMember.memberCode}.`
            )
          : t(
              `नवीन सदस्य ${form.memberCode} (${form.fullName}) नोंदवला गेला. आता सदस्य नोंदणीकृत मोबाईल + ईमेल वापरून ४-अंकी पिन सेट करू शकतात.`,
              `Registered member ${form.memberCode} (${form.fullName}). They can now complete first-time PIN setup via Mobile + Email.`
            )
      );
      setShowAddModal(false);
    } catch (err: unknown) {
      setFeedback(err instanceof Error ? err.message : t('त्रुटी आली.', 'An error occurred.'));
    } finally {
      setBusy(false);
    }
  };

  const handleApproveMember = async (m: Member) => {
    setBusy(true);
    try {
      await approveMemberLogin(m.id);
      setFeedback(
        t(
          `${m.fullName} यांचा सदस्य लॉगिन प्रवेश मंजूर व सक्रिय केला आहे.`,
          `Approved & activated login access for ${m.fullName}.`
        )
      );
    } catch (err: unknown) {
      setFeedback(err instanceof Error ? err.message : t('मंजुरी अयशस्वी.', 'Approval failed.'));
    } finally {
      setBusy(false);
    }
  };

  const handleAdminPinReset = async (m: Member) => {
    setBusy(true);
    try {
      const message = await adminResetPin({ memberId: m.id });
      setFeedback(message);
    } catch (err: unknown) {
      setFeedback(err instanceof Error ? err.message : t('पिन रीसेट अयशस्वी.', 'PIN reset failed.'));
    } finally {
      setBusy(false);
    }
  };

  const renderLoginStatus = (m: Member) => {
    if (m.loginStatus === 'pending_approval') {
      return (
        <span className="inline-block px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 font-semibold">
          {t('मंजुरी प्रलंबित', 'Pending Approval')}
        </span>
      );
    }
    if (m.loginStatus === 'pin_reset_required') {
      return (
        <span className="inline-block px-2 py-0.5 rounded bg-sky-100 dark:bg-sky-950/70 text-sky-800 dark:text-sky-300 font-semibold">
          {t('नवीन पिन आवश्यक', 'PIN Reset Pending')}
        </span>
      );
    }
    if (m.hasLoginAccount || m.loginStatus === 'active') {
      return (
        <span className="text-emerald-700 dark:text-emerald-400 font-medium">
          {t('लॉगिन सक्रिय', 'PIN Active')}
        </span>
      );
    }
    return (
      <span className="text-slate-500 dark:text-slate-400">
        {t('पिन सेट प्रलंबित', 'Unregistered')}
      </span>
    );
  };

  const inputCls =
    'w-full px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600';

  return (
    <div className="space-y-5">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('सदस्य कोड, नाव, मोबाईल शोधा...', 'Search member ID, name, mobile...')}
              className="w-full pl-9 pr-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg text-xs font-medium overflow-x-auto">
            {(['all', 'active', 'pending_approval', 'inactive'] as const).map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-md transition-colors whitespace-nowrap ${
                  statusFilter === st
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {st === 'all'
                  ? t('सर्व', 'All')
                  : st === 'active'
                    ? t('सक्रिय', 'Active')
                    : st === 'pending_approval'
                      ? t('मंजुरी प्रलंबित', 'Pending Approval')
                      : t('निष्क्रिय', 'Inactive')}
              </button>
            ))}
          </div>
        </div>

        {(can('canAddMembers') || can('super_admin_only')) && (
          <button
            onClick={openAdd}
            className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-700 text-white text-sm font-semibold rounded-lg hover:bg-emerald-600 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            {t('नवीन सदस्य नोंदणी (KYC)', 'Register Member (KYC)')}
          </button>
        )}
      </div>

      {feedback && (
        <div className="p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-sm flex items-center justify-between gap-4">
          <span>{feedback}</span>
          <button onClick={() => setFeedback(null)} className="text-xs font-semibold underline shrink-0">
            {t('बंद करा', 'Dismiss')}
          </button>
        </div>
      )}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <th className="py-3 px-4">{t('सदस्य', 'Member')}</th>
                <th className="py-3 px-4">{t('मोबाईल / ईमेल', 'Mobile / Email')}</th>
                <th className="py-3 px-4">{t('आधार / KYC', 'Aadhaar / KYC')}</th>
                <th className="py-3 px-4">{t('सामील दिनांक', 'Joining Date')}</th>
                <th className="py-3 px-4 text-right">{t('एकूण बचत', 'Total Saved')}</th>
                <th className="py-3 px-4 text-right">{t('येणे कर्ज', 'Active Loan')}</th>
                <th className="py-3 px-4">{t('स्थिती / प्रवेश', 'Status / Login')}</th>
                <th className="py-3 px-4 text-right">{t('कृती', 'Actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    {t('कोणतेही सदस्य आढळले नाहीत. कृपया नवीन सदस्य जोडा.', 'No members found. Please register a new member.')}
                  </td>
                </tr>
              ) : (
                filtered.map((m) => {
                  const totals = getMemberTotals(m.id);
                  return (
                    <tr key={m.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <MemberAvatar photoDocId={m.photoDocId} name={m.fullName} />
                          <div>
                            <div className="font-mono text-xs font-bold text-emerald-800 dark:text-emerald-400">
                              {m.memberCode}
                            </div>
                            <div className="font-semibold text-slate-900 dark:text-slate-100">{m.fullName}</div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[180px]">
                              {m.address || '-'}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <div className="font-mono text-slate-800 dark:text-slate-200">{m.mobile}</div>
                        <div className="text-slate-500 dark:text-slate-400">{m.email}</div>
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <div className="font-mono text-slate-700 dark:text-slate-300">
                          {m.aadhaarMasked || t('मास्क्ड नाही', 'Not entered')}
                        </div>
                        <div className="text-slate-500 dark:text-slate-400">
                          {totals.docCount}/4 {t('दस्तऐवज', 'docs')}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-slate-600 dark:text-slate-400">
                        {formatDateDDMMYYYY(m.joiningDate)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                        {formatINR(totals.saved)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">
                        {formatINR(totals.activeLoanOut)}
                      </td>
                      <td className="py-3 px-4 text-xs space-y-1">
                        <div>
                          <span
                            className={
                              m.status === 'active'
                                ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                                : 'text-slate-500 dark:text-slate-400'
                            }
                          >
                            {m.status === 'active' ? t('सक्रिय', 'Active') : t('निष्क्रिय', 'Inactive')}
                          </span>
                        </div>
                        <div>{renderLoginStatus(m)}</div>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          {can('super_admin_only') && m.loginStatus === 'pending_approval' && (
                            <button
                              onClick={() => handleApproveMember(m)}
                              disabled={busy}
                              title={t('सदस्य प्रवेश मंजूर करा', 'Approve Member Access')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-700 text-white text-xs font-semibold rounded hover:bg-emerald-600"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {t('मंजूर करा', 'Approve')}
                            </button>
                          )}
                          <button
                            onClick={() => setKycMemberId(m.id)}
                            title={t('केवायसी कागदपत्रे पहा', 'KYC Documents Vault')}
                            className="p-1.5 text-sky-700 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/60 rounded-md"
                          >
                            <FileCheck2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => onOpenPassbook(m.id)}
                            title={t('सदस्य खातेवही / पासबुक', 'Member Passbook')}
                            className="p-1.5 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 rounded-md"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {(can('canAddMembers') || can('super_admin_only')) && (
                            <button
                              onClick={() => openEdit(m)}
                              className="px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              {t('संपादन', 'Edit')}
                            </button>
                          )}
                          {can('super_admin_only') && (m.hasLoginAccount || m.loginStatus === 'active') && (
                            <button
                              onClick={() => handleAdminPinReset(m)}
                              disabled={busy}
                              title={t('पिन रीसेट व अनलॉक करा', 'Admin-Assisted PIN Reset')}
                              className="p-1.5 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md"
                            >
                              <KeyRound className="w-4 h-4" />
                            </button>
                          )}
                          {can('super_admin_only') && (
                            <button
                              onClick={() =>
                                editMember(m.id, {
                                  status: m.status === 'active' ? 'inactive' : 'active',
                                })
                              }
                              title={
                                m.status === 'active'
                                  ? t('सदस्य निष्क्रिय करा', 'Deactivate Member')
                                  : t('सदस्य सक्रिय करा', 'Activate Member')
                              }
                              className="p-1.5 text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/60 rounded-md"
                            >
                              <UserX className="w-4 h-4" />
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

      {/* Add / Edit Member + KYC Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-2xl w-full p-6 shadow-lg max-h-[92vh] overflow-y-auto">
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {editingMember
                ? `${t('सदस्य संपादन', 'Edit Member')} — ${editingMember.memberCode}`
                : t('नवीन सदस्य नोंदणी (KYC सहित)', 'Register New Member (with KYC)')}
            </h3>
            <form onSubmit={handleSave} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t('सदस्य कोड *', 'Member ID *')}
                  </label>
                  <input
                    required
                    disabled={!!editingMember}
                    value={form.memberCode}
                    onChange={(e) => setForm({ ...form, memberCode: e.target.value.toUpperCase() })}
                    className={`${inputCls} font-mono disabled:bg-slate-100 dark:disabled:bg-slate-800`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t('पूर्ण नाव *', 'Full Name *')}
                  </label>
                  <input
                    required
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t('मोबाईल क्रमांक *', 'Mobile Number *')}
                  </label>
                  <input
                    required
                    inputMode="numeric"
                    maxLength={10}
                    value={form.mobile}
                    onChange={(e) => setForm({ ...form, mobile: e.target.value.replace(/\D/g, '').slice(0, 10) })}
                    className={`${inputCls} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t('ईमेल पत्ता (अनिवार्य) *', 'Email Address (Mandatory) *')}
                  </label>
                  <input
                    type="email"
                    required
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t('सामील दिनांक *', 'Joining Date *')}
                  </label>
                  <input
                    type="date"
                    required
                    value={form.joiningDate}
                    onChange={(e) => setForm({ ...form, joiningDate: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t('मासिक बचत रक्कम (₹) *', 'Monthly Savings Amount (₹) *')}
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={form.monthlySavingsRupees}
                    onChange={(e) => setForm({ ...form, monthlySavingsRupees: e.target.value })}
                    className={`${inputCls} tabular-nums`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t('संपूर्ण पत्ता *', 'Complete Address *')}
                  </label>
                  <input
                    required
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t('आधार क्रमांक (फक्त अंतिम ४ अंक जतन केले जातील)', 'Aadhaar Number (stored masked as XXXX-XXXX-1234)')}
                  </label>
                  <input
                    inputMode="numeric"
                    maxLength={14}
                    value={form.aadhaarNumber}
                    onChange={(e) => setForm({ ...form, aadhaarNumber: e.target.value })}
                    placeholder={editingMember?.aadhaarMasked || '1234 5678 9012'}
                    className={`${inputCls} font-mono`}
                  />
                </div>
              </div>

              <div className="p-4 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3">
                <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  {t(
                    'केवायसी कागदपत्रे अपलोड करा (PDF, JPG, JPEG, PNG — कमाल ५ MB)',
                    'Upload KYC Documents (PDF, JPG, JPEG, PNG — max 5 MB each)'
                  )}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t('पासपोर्ट साइज फोटो (प्रोफाइल फोटो)', 'Passport Size Photograph (Profile Picture)')}
                    </label>
                    <input
                      type="file"
                      accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                      onChange={(e) => setFiles({ ...files, passport_photo: e.target.files?.[0] || null })}
                      className="block w-full text-xs text-slate-600 dark:text-slate-300 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-emerald-700 file:text-white file:font-medium hover:file:bg-emerald-600"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t('आधार कार्ड (Aadhaar Card)', 'Aadhaar Card')}
                    </label>
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                      onChange={(e) => setFiles({ ...files, aadhaar: e.target.files?.[0] || null })}
                      className="block w-full text-xs text-slate-600 dark:text-slate-300 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-slate-700 file:text-white file:font-medium hover:file:bg-slate-600"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t('पॅन कार्ड (PAN Card)', 'PAN Card')}
                    </label>
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                      onChange={(e) => setFiles({ ...files, pan: e.target.files?.[0] || null })}
                      className="block w-full text-xs text-slate-600 dark:text-slate-300 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-slate-700 file:text-white file:font-medium hover:file:bg-slate-600"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t('बँक पासबुक (Bank Passbook)', 'Bank Passbook')}
                    </label>
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                      onChange={(e) => setFiles({ ...files, bank_passbook: e.target.files?.[0] || null })}
                      className="block w-full text-xs text-slate-600 dark:text-slate-300 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-slate-700 file:text-white file:font-medium hover:file:bg-slate-600"
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-sm font-medium rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {t('रद्द करा', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-5 py-2 bg-emerald-700 text-white text-sm font-semibold rounded-lg hover:bg-emerald-600 disabled:opacity-50"
                >
                  {busy ? t('जतन होत आहे...', 'Saving...') : t('जतन करा', 'Save Member')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Private KYC Documents Modal */}
      {kycMember && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-3xl w-full p-6 shadow-lg max-h-[92vh] overflow-y-auto">
            <MemberKycPanel
              member={kycMember}
              allowUpload={can('canAddMembers') || can('super_admin_only')}
              onClose={() => setKycMemberId(null)}
            />
          </div>
        </div>
      )}
    </div>
  );
};
