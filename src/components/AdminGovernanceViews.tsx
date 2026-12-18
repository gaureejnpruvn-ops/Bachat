import React, { useMemo, useState } from 'react';
import { Bell, Check, Download, FileKey, KeyRound, Shield, UserPlus } from 'lucide-react';
import { DEFAULT_STAFF_FLAGS, useBachat } from '../context/BachatContext';
import { usePreferences } from '../context/PreferencesContext';
import { InterestMethod, RepaymentFrequency, StaffPermissionFlags } from '../types/bachat';
import { getRoleLabels, paiseToRupees, rupeesToPaise } from '../utils/formatters';

function usePermLabels(): Array<{ key: keyof StaffPermissionFlags; label: string }> {
  const { t } = usePreferences();
  return useMemo(
    () => [
      { key: 'canViewMembers', label: t('सदस्य पहा (View Members)', 'View Members') },
      { key: 'canAddMembers', label: t('सदस्य जोडा / संपादन (Add Members)', 'Add / Edit Members') },
      { key: 'canRecordSavings', label: t('बचत संकलन नोंदवा (Record Savings)', 'Record Savings') },
      { key: 'canRecordRepayments', label: t('कर्ज परतफेड नोंदवा (Record Repayments)', 'Record Loan Repayments') },
      { key: 'canViewLoans', label: t('कर्ज तपशील पहा (View Loans)', 'View Loan Details') },
      { key: 'canApproveLoans', label: t('कर्ज मंजुरी (Approve Loans)', 'Approve / Reject Loans') },
      { key: 'canDisburseLoans', label: t('कर्ज वितरण (Disburse Loans)', 'Disburse Loans') },
      { key: 'canVerifyPayments', label: t('पेमेंट पडताळणी (Verify Payments)', 'Verify Member Payments') },
      { key: 'canViewReports', label: t('आर्थिक अहवाल पहा (View Reports)', 'View Financial Reports') },
      { key: 'canExportReports', label: t('Excel / PDF निर्यात (Export Reports)', 'Export Excel / PDF Reports') },
      { key: 'canManageSettings', label: t('सेटिंग्ज व्यवस्थापन (Manage Settings)', 'Manage Group Settings') },
    ],
    [t]
  );
}

/* ==================== 1. STAFF & ADMIN ACCOUNT MANAGEMENT ==================== */
export const StaffManagementView: React.FC = () => {
  const {
    users,
    invites,
    preAuthorizedAdmins,
    inviteStaff,
    revokeInvite,
    toggleUserStatus,
    adminResetPin,
  } = useBachat();
  const { lang, t } = usePreferences();
  const roleLabels = getRoleLabels(lang);
  const permLabels = usePermLabels();

  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [presetPerms, setPresetPerms] = useState<StaffPermissionFlags>({ ...DEFAULT_STAFF_FLAGS });
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleInviteStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await inviteStaff({
        fullName,
        mobile,
        email,
        presetPermissions: presetPerms,
      });
      setMsg(
        lang === 'en'
          ? `Authorized Staff record created for ${fullName}. They can activate their 4-digit PIN using Mobile + Email on the Admin/Staff login screen.`
          : `${fullName} यांच्यासाठी अधिकृत कर्मचारी नोंद तयार झाली आहे. ते मोबाईल + ईमेल वापरून ४-अंकी पिन सेट करू शकतात.`
      );
      setFullName('');
      setMobile('');
      setEmail('');
    } catch (err: unknown) {
      setMsg(err instanceof Error ? err.message : t('कर्मचारी नोंद तयार करता आली नाही.', 'Failed to invite staff.'));
    } finally {
      setBusy(false);
    }
  };

  const handlePinReset = async (uid: string) => {
    setBusy(true);
    try {
      const m = await adminResetPin({ targetUid: uid });
      setMsg(m);
    } catch (err: unknown) {
      setMsg(err instanceof Error ? err.message : t('पिन रीसेट अयशस्वी.', 'PIN reset failed.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Two Pre-Authorized Super Admins Banner */}
      {preAuthorizedAdmins.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {t('दोन पूर्व-अधिकृत सुपर ॲडमिन खाती (Fixed Dual Governance)', 'Two Pre-Authorized Super Admin Accounts')}
          </h3>
          <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3">
            {preAuthorizedAdmins.map((a) => (
              <div
                key={a.slot}
                className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs"
              >
                <div>
                  <div className="font-bold text-slate-900 dark:text-slate-100">
                    {t(`प्रमुख ${a.slot}`, `Admin ${a.slot}`)} · {a.fullName}
                  </div>
                  <div className="font-mono text-slate-600 dark:text-slate-400 mt-0.5">
                    {a.mobile} · {a.email}
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded font-semibold ${
                    a.activated
                      ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                      : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                  }`}
                >
                  {a.activated ? t('पिन सक्रिय', 'PIN Active') : t('प्रलंबित', 'Pending')}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <form onSubmit={handleInviteStaff} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <UserPlus className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {t('नवीन अधिकृत कर्मचारी जोडा (Authorized Staff)', 'Add Authorized Staff')}
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('पूर्ण नाव *', 'Full Name *')}</label>
            <input
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('मोबाईल क्रमांक *', 'Mobile Number *')}</label>
            <input
              required
              inputMode="numeric"
              maxLength={10}
              value={mobile}
              onChange={(e) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('ईमेल पत्ता *', 'Email Address *')}</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 rounded-lg p-4">
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2">
            {t('कर्मचारी पूर्व-परवानग्या निवडा (मंजुरी/ॲडमिन अधिकार आपोआप दिले जात नाहीत):', 'Select Initial Staff Permissions (no automatic admin rights):')}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {permLabels.map((p) => (
              <label key={p.key} className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={presetPerms[p.key]}
                  onChange={(e) => setPresetPerms({ ...presetPerms, [p.key]: e.target.checked })}
                  className="rounded text-emerald-700 accent-emerald-600"
                />
                {p.label}
              </label>
            ))}
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={busy}
            className="px-5 py-2 bg-emerald-700 text-white text-sm font-semibold rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors"
          >
            {busy ? t('प्रक्रिया सुरू...', 'Processing...') : t('कर्मचारी नोंदवा', 'Register Staff Account')}
          </button>
        </div>
      </form>

      {msg && (
        <div className="p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200 text-sm">
          {msg}
        </div>
      )}

      {/* Active Users */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {t('सक्रिय वापरकर्ते व पिन सुरक्षा', 'Active Users & PIN Security')} ({users.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <th className="py-3 px-4">{t('नाव', 'Name')}</th>
                <th className="py-3 px-4">{t('मोबाईल / ईमेल', 'Mobile / Email')}</th>
                <th className="py-3 px-4">{t('भूमिका', 'Role')}</th>
                <th className="py-3 px-4">{t('स्थिती', 'Status')}</th>
                <th className="py-3 px-4 text-right">{t('कृती', 'Actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
              {users.map((u) => (
                <tr key={u.uid} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                  <td className="py-3 px-4 font-semibold text-slate-900 dark:text-slate-100">{u.fullName}</td>
                  <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-400">
                    <div>{u.mobile || '-'}</div>
                    <div>{u.email}</div>
                  </td>
                  <td className="py-3 px-4 text-xs font-semibold text-emerald-700 dark:text-emerald-400">{roleLabels[u.role]}</td>
                  <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300">
                    {u.status === 'active' ? t('सक्रिय', 'Active') : t('निष्क्रिय', 'Inactive')}
                    {u.pinLockedUntil && Date.now() < u.pinLockedUntil ? ` · ${t('लॉक', 'Locked')}` : ''}
                    {u.pinResetRequired ? ` · ${t('पिन रीसेट प्रलंबित', 'Reset Pending')}` : ''}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        onClick={() => handlePinReset(u.uid)}
                        title={t('पिन रीसेट व अनलॉक करा', 'Admin-Assisted PIN Reset')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        {t('पिन रीसेट', 'Reset PIN')}
                      </button>
                      <button
                        onClick={() => toggleUserStatus(u.uid, u.status === 'active' ? 'inactive' : 'active')}
                        className="px-2.5 py-1 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded text-xs hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        {u.status === 'active' ? t('निष्क्रिय करा', 'Deactivate') : t('सक्रिय करा', 'Activate')}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Staff Invites */}
      {invites.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {t('कर्मचारी नोंदणी व पिन स्थिती', 'Staff Registration & Activation Invites')} ({invites.length})
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                  <th className="py-2.5 px-4">{t('नाव', 'Name')}</th>
                  <th className="py-2.5 px-4">{t('मोबाईल', 'Mobile')}</th>
                  <th className="py-2.5 px-4">{t('ईमेल', 'Email')}</th>
                  <th className="py-2.5 px-4">{t('स्थिती', 'Status')}</th>
                  <th className="py-2.5 px-4 text-right">{t('कृती', 'Action')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-slate-800 dark:text-slate-200">
                {invites.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 font-semibold">{inv.fullName}</td>
                    <td className="py-2.5 px-4 font-mono">{inv.mobile || '-'}</td>
                    <td className="py-2.5 px-4 font-mono">{inv.email}</td>
                    <td className="py-2.5 px-4 font-semibold">{inv.status}</td>
                    <td className="py-2.5 px-4 text-right">
                      {inv.status === 'pending' && (
                        <button
                          onClick={() => revokeInvite(inv.id)}
                          className="text-red-600 dark:text-red-400 hover:underline"
                        >
                          {t('रद्द करा', 'Revoke')}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

/* ==================== 2. PERMISSION MANAGEMENT ==================== */
export const PermissionManagementView: React.FC = () => {
  const { staffPermissions, updateStaffPermissionDoc } = useBachat();
  const { lang, t } = usePreferences();
  const permLabels = usePermLabels();
  const [msg, setMsg] = useState<string | null>(null);

  const handleToggle = async (
    staff: (typeof staffPermissions)[0],
    key: keyof StaffPermissionFlags
  ) => {
    const flags: StaffPermissionFlags = {
      canViewMembers: staff.canViewMembers,
      canAddMembers: staff.canAddMembers,
      canRecordSavings: staff.canRecordSavings,
      canRecordRepayments: staff.canRecordRepayments,
      canViewLoans: staff.canViewLoans,
      canApproveLoans: staff.canApproveLoans,
      canDisburseLoans: staff.canDisburseLoans,
      canVerifyPayments: staff.canVerifyPayments,
      canViewReports: staff.canViewReports,
      canExportReports: staff.canExportReports,
      canManageSettings: staff.canManageSettings,
      [key]: !staff[key],
    };
    await updateStaffPermissionDoc(staff.userId, flags, staff.isActive);
    setMsg(
      lang === 'en'
        ? `Updated server-enforced permissions for ${staff.fullName}.`
        : `${staff.fullName} यांच्या परवानग्या सर्व्हर सुरक्षा नियमांसह अद्ययावत केल्या.`
    );
  };

  return (
    <div className="space-y-5">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
        <div className="flex items-center gap-2">
          <Shield className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {t('सूक्ष्म परवानगी नियंत्रण (Granular Staff RBAC)', 'Granular Staff Permission Control (RBAC)')}
          </h3>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          {t(
            'सर्व परवानग्या सर्व्हर व डेटाबेस सुरक्षा नियमांद्वारे लागू केल्या आहेत. केवळ सुपर ॲडमिन परवानग्या बदलू शकतात.',
            'All permission flags are enforced server-side. Only Super Admins may modify staff rights.'
          )}
        </p>
      </div>

      {msg && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200 text-sm">
          {msg}
        </div>
      )}

      {staffPermissions.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-sm text-slate-400 dark:text-slate-500">
          {t(
            'अद्याप कोणतेही सक्रिय कर्मचारी खाते जोडलेले नाही. "कर्मचारी व्यवस्थापन" मधून कर्मचारी जोडा.',
            'No active staff accounts found yet. Add staff members from Staff Management.'
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {staffPermissions.map((staff) => (
            <div key={staff.userId} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-3">
                <div>
                  <h4 className="font-bold text-slate-900 dark:text-slate-100">{staff.fullName}</h4>
                  <p className="text-xs font-mono text-slate-500 dark:text-slate-400">{staff.email}</p>
                </div>
                <button
                  onClick={() =>
                    updateStaffPermissionDoc(
                      staff.userId,
                      {
                        canViewMembers: staff.canViewMembers,
                        canAddMembers: staff.canAddMembers,
                        canRecordSavings: staff.canRecordSavings,
                        canRecordRepayments: staff.canRecordRepayments,
                        canViewLoans: staff.canViewLoans,
                        canApproveLoans: staff.canApproveLoans,
                        canDisburseLoans: staff.canDisburseLoans,
                        canVerifyPayments: staff.canVerifyPayments,
                        canViewReports: staff.canViewReports,
                        canExportReports: staff.canExportReports,
                        canManageSettings: staff.canManageSettings,
                      },
                      !staff.isActive
                    )
                  }
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                    staff.isActive
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60'
                      : 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800/60'
                  }`}
                >
                  {staff.isActive
                    ? t('प्रवेश सक्रिय (Click to Revoke)', 'Access Active (Click to Revoke)')
                    : t('प्रवेश बंद (Click to Activate)', 'Access Revoked (Click to Activate)')}
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {permLabels.map((p) => (
                  <label
                    key={p.key}
                    className="flex items-center gap-2.5 p-2.5 border border-slate-200 dark:border-slate-700/80 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                  >
                    <input
                      type="checkbox"
                      checked={staff[p.key]}
                      onChange={() => handleToggle(staff, p.key)}
                      className="rounded text-emerald-700 accent-emerald-600"
                    />
                    {p.label}
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

/* ==================== 3. NOTIFICATIONS ==================== */
export const NotificationsView: React.FC = () => {
  const { notifications, markNotificationRead } = useBachat();
  const { t } = usePreferences();

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <Bell className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">{t('सूचना केंद्र (Notifications)', 'Notification Center')}</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t('मासिक बचत, कर्ज अर्ज, मंजुरी, वितरण, सदस्य प्रवेश मंजुरी व हप्त्यांच्या सर्व सूचना.', 'Alerts for savings, loan applications, member approvals, disbursements, and instalments.')}
            </p>
          </div>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden">
        {notifications.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400 dark:text-slate-500">{t('कोणत्याही नवीन सूचना नाहीत.', 'No notifications found.')}</div>
        ) : (
          notifications.map((n) => (
            <div
              key={n.id}
              className={`p-4 flex items-start justify-between gap-4 ${
                n.isRead ? 'opacity-70' : 'bg-emerald-50/40 dark:bg-emerald-950/30'
              }`}
            >
              <div>
                <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{n.title}</h4>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{n.message}</p>
              </div>
              {!n.isRead && (
                <button
                  onClick={() => markNotificationRead(n.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 border border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-300 rounded text-xs font-medium hover:bg-emerald-50 dark:hover:bg-emerald-950/50 shrink-0 transition-colors"
                >
                  <Check className="w-3.5 h-3.5" />
                  {t('वाचले', 'Mark Read')}
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};

/* ==================== 4. AUDIT LOG & DOCUMENT ACCESS LOG ==================== */
export const AuditLogView: React.FC = () => {
  const { auditLogs, documentAccessLogs } = useBachat();
  const { lang, t } = usePreferences();
  const roleLabels = getRoleLabels(lang);
  const [search, setSearch] = useState('');
  const [logTab, setLogTab] = useState<'audit' | 'documents'>('audit');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return auditLogs.filter(
      (a) =>
        !q ||
        a.action.toLowerCase().includes(q) ||
        a.userName.toLowerCase().includes(q) ||
        a.entityType.toLowerCase().includes(q) ||
        a.txId.toLowerCase().includes(q)
    );
  }, [auditLogs, search]);

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return documentAccessLogs.filter(
      (d) =>
        !q ||
        d.memberCode.toLowerCase().includes(q) ||
        d.viewerName.toLowerCase().includes(q) ||
        d.docType.toLowerCase().includes(q)
    );
  }, [documentAccessLogs, search]);

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {t('ऑडिट व केवायसी दस्तऐवज प्रवेश लॉग', 'Audit Trail & Document Access Logs')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t(
                'दोन्ही सुपर ॲडमिन व कर्मचाऱ्यांनी केलेल्या सर्व आर्थिक कृती आणि दस्तऐवज प्रवेश नोंदी.',
                'Complete log of financial operations and private KYC document views/downloads.'
              )}
            </p>
          </div>
          <div className="flex p-1 bg-slate-100 dark:bg-slate-800 rounded-lg text-xs font-medium">
            <button
              onClick={() => setLogTab('audit')}
              className={`px-3 py-1.5 rounded-md ${
                logTab === 'audit'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {t('ऑडिट लॉग', 'Audit Trail')} ({auditLogs.length})
            </button>
            <button
              onClick={() => setLogTab('documents')}
              className={`px-3 py-1.5 rounded-md flex items-center gap-1 ${
                logTab === 'documents'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <FileKey className="w-3.5 h-3.5" />
              {t('दस्तऐवज प्रवेश लॉग', 'Document Access')} ({documentAccessLogs.length})
            </button>
          </div>
        </div>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('वापरकर्ता, कृती किंवा ID शोधा...', 'Search user, action or ID...')}
          className="px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm w-64 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
        />
      </div>

      {logTab === 'audit' ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-3 px-4">{t('व्यवहार ID', 'Transaction ID')}</th>
                  <th className="py-3 px-4">{t('दिनांक', 'Date')}</th>
                  <th className="py-3 px-4">{t('वापरकर्ता / भूमिका', 'Actor / Role')}</th>
                  <th className="py-3 px-4">{t('कृती / घटक', 'Action / Entity')}</th>
                  <th className="py-3 px-4">{t('मागील मूल्य', 'Previous Value')}</th>
                  <th className="py-3 px-4">{t('नवीन मूल्य', 'New Value')}</th>
                  <th className="py-3 px-4">{t('शेरा', 'Remarks')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400 dark:text-slate-500">
                      {t('ऑडिट नोंदी उपलब्ध नाहीत.', 'No audit entries found.')}
                    </td>
                  </tr>
                ) : (
                  filtered.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-2.5 px-4 font-mono font-semibold text-slate-800 dark:text-slate-200">{a.txId}</td>
                      <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-400">{a.txDate}</td>
                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">{a.userName}</div>
                        <div className="text-slate-500 dark:text-slate-400">{roleLabels[a.userRole]}</div>
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="font-mono font-semibold text-emerald-800 dark:text-emerald-400">{a.action}</div>
                        <div className="text-slate-500 dark:text-slate-400">{a.entityType}</div>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-400 max-w-[180px] truncate">{a.previousValue}</td>
                      <td className="py-2.5 px-4 font-mono text-slate-800 dark:text-slate-200 max-w-[200px] truncate">{a.newValue}</td>
                      <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400">{a.remarks}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-3 px-4">{t('वेळ', 'Timestamp')}</th>
                  <th className="py-3 px-4">{t('सदस्य कोड', 'Member Code')}</th>
                  <th className="py-3 px-4">{t('दस्तऐवज प्रकार', 'Document Type')}</th>
                  <th className="py-3 px-4">{t('कृती', 'Action')}</th>
                  <th className="py-3 px-4">{t('पाहणारा वापरकर्ता', 'Viewer')}</th>
                  <th className="py-3 px-4">{t('भूमिका', 'Role')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                {filteredDocs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-400 dark:text-slate-500">
                      {t('अद्याप कोणतीही दस्तऐवज प्रवेश नोंद नाही.', 'No document access logs yet.')}
                    </td>
                  </tr>
                ) : (
                  filteredDocs.map((d) => (
                    <tr key={d.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-400">{d.accessedAt.slice(0, 19).replace('T', ' ')}</td>
                      <td className="py-2.5 px-4 font-mono font-semibold text-emerald-800 dark:text-emerald-400">{d.memberCode}</td>
                      <td className="py-2.5 px-4 font-mono">{d.docType}</td>
                      <td className="py-2.5 px-4 font-semibold uppercase">{d.action}</td>
                      <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-slate-100">{d.viewerName}</td>
                      <td className="py-2.5 px-4">{roleLabels[d.viewerRole]}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

/* ==================== 5. SETTINGS & BACKUP ==================== */
export const SettingsView: React.FC = () => {
  const { settings, preAuthorizedAdmins, users, can, updateGroupSettings, exportBackupData } = useBachat();
  const { t } = usePreferences();

  const [form, setForm] = useState({
    groupName: settings?.groupName || '',
    groupTagline: settings?.groupTagline || '',
    groupAddress: settings?.groupAddress || '',
    financialYear: settings?.financialYear || '',
    monthlySavingsRupees: String(paiseToRupees(settings?.standardMonthlySavingsPaise ?? 200000)),
    collectionDueDay: String(settings?.collectionDueDay ?? 10),
    defaultInterestRate: String(settings?.defaultInterestRate ?? 12),
    defaultInterestMethod: (settings?.defaultInterestMethod || 'reducing') as InterestMethod,
    repaymentFrequency: (settings?.repaymentFrequency || 'monthly') as RepaymentFrequency,
    openingCashRupees: String(paiseToRupees(settings?.openingCashPaise ?? 0)),
    openingBankRupees: String(paiseToRupees(settings?.openingBankPaise ?? 0)),
  });
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await updateGroupSettings({
        groupName: form.groupName,
        groupTagline: form.groupTagline,
        groupAddress: form.groupAddress,
        financialYear: form.financialYear,
        standardMonthlySavingsPaise: rupeesToPaise(form.monthlySavingsRupees),
        collectionDueDay: Math.min(28, Math.max(1, parseInt(form.collectionDueDay, 10) || 10)),
        defaultInterestRate: parseFloat(form.defaultInterestRate) || 12,
        defaultInterestMethod: form.defaultInterestMethod,
        repaymentFrequency: form.repaymentFrequency,
        openingCashPaise: rupeesToPaise(form.openingCashRupees),
        openingBankPaise: rupeesToPaise(form.openingBankRupees),
      });
      setMsg(t('गट सेटिंग्ज यशस्वीरित्या अद्ययावत झाल्या.', 'Group settings updated successfully.'));
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadBackup = () => {
    const data = exportBackupData();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Bachat_Backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const superAdmins = users.filter((u) => u.role === 'super_admin');

  return (
    <div className="space-y-6">
      <form onSubmit={handleSave} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">{t('बचत गट सेटिंग्ज', 'Group Settings')}</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('गटाचे नाव', 'Group Name')}</label>
            <input required value={form.groupName} onChange={(e) => setForm({ ...form, groupName: e.target.value })} className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('ब्रीदवाक्य', 'Tagline')}</label>
            <input value={form.groupTagline} onChange={(e) => setForm({ ...form, groupTagline: e.target.value })} className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('पत्ता', 'Address')}</label>
            <input value={form.groupAddress} onChange={(e) => setForm({ ...form, groupAddress: e.target.value })} className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('आर्थिक वर्ष', 'Financial Year')}</label>
            <input value={form.financialYear} onChange={(e) => setForm({ ...form, financialYear: e.target.value })} className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('मानक मासिक बचत (₹)', 'Standard Monthly Savings (₹)')}</label>
            <input type="number" value={form.monthlySavingsRupees} onChange={(e) => setForm({ ...form, monthlySavingsRupees: e.target.value })} className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm tabular-nums bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('देय दिवस (१-२८)', 'Collection Due Day (1-28)')}</label>
            <input type="number" min="1" max="28" value={form.collectionDueDay} onChange={(e) => setForm({ ...form, collectionDueDay: e.target.value })} className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm tabular-nums bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('डीफॉल्ट व्याजदर (%)', 'Default Interest Rate (% p.a.)')}</label>
            <input type="number" step="0.1" value={form.defaultInterestRate} onChange={(e) => setForm({ ...form, defaultInterestRate: e.target.value })} className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm tabular-nums bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('व्याज पद्धत', 'Interest Method')}</label>
            <select value={form.defaultInterestMethod} onChange={(e) => setForm({ ...form, defaultInterestMethod: e.target.value as InterestMethod })} className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
              <option value="reducing">{t('घटती शिल्लक (Reducing Balance)', 'Reducing Balance')}</option>
              <option value="flat">{t('सपाट व्याज (Flat)', 'Flat Interest')}</option>
              <option value="custom">{t('सानुकूल (Custom)', 'Custom Method')}</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('परतफेड कालावधी', 'Repayment Frequency')}</label>
            <select value={form.repaymentFrequency} onChange={(e) => setForm({ ...form, repaymentFrequency: e.target.value as RepaymentFrequency })} className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
              <option value="monthly">{t('मासिक', 'Monthly')}</option>
              <option value="biweekly">{t('पाक्षिक', 'Bi-weekly')}</option>
              <option value="weekly">{t('साप्ताहिक', 'Weekly')}</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('प्रारंभिक रोख शिल्लक (₹)', 'Opening Cash Balance (₹)')}</label>
            <input type="number" value={form.openingCashRupees} onChange={(e) => setForm({ ...form, openingCashRupees: e.target.value })} className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm tabular-nums bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">{t('प्रारंभिक बँक शिल्लक (₹)', 'Opening Bank Balance (₹)')}</label>
            <input type="number" value={form.openingBankRupees} onChange={(e) => setForm({ ...form, openingBankRupees: e.target.value })} className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm tabular-nums bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100" />
          </div>
        </div>

        {msg && (
          <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200 text-sm">
            {msg}
          </div>
        )}

        {(can('canManageSettings') || can('super_admin_only')) && (
          <div className="flex justify-end">
            <button type="submit" disabled={busy} className="px-5 py-2.5 bg-emerald-700 text-white text-sm font-semibold rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors">
              {t('सेटिंग्ज जतन करा', 'Save Settings')}
            </button>
          </div>
        )}
      </form>

      {/* Super Admins & Backup */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {t('दोन सुपर ॲडमिन खाती', 'Two Super Admin Accounts')} ({preAuthorizedAdmins.length || superAdmins.length})
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {t('दोन्ही प्रमुखांना समान पूर्ण अधिकार आहेत आणि सर्व कृती ऑडिट लॉगमध्ये दिसतात.', 'Both Super Admins have equal full access and see each other’s actions.')}
          </p>
          <div className="mt-3 space-y-2">
            {(preAuthorizedAdmins.length > 0 ? preAuthorizedAdmins : superAdmins).map((item, idx) => (
              <div key={idx} className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 rounded-lg flex items-center justify-between text-xs">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100">{item.fullName}</div>
                  <div className="font-mono text-slate-500 dark:text-slate-400">
                    {item.mobile || ''} · {item.email}
                  </div>
                </div>
                <span className="font-semibold text-emerald-700 dark:text-emerald-400">{t('पूर्ण अधिकार', 'Full Access')}</span>
              </div>
            ))}
          </div>
        </div>

        {can('super_admin_only') && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between">
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">{t('डेटा बॅकअप व सुरक्षित पुनर्प्राप्ती', 'Data Backup & Recovery')}</h4>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                {t(
                  'सर्व सदस्य, बचत नोंदी, कर्जे, वेळापत्रक, रोख-बँक खातेवही, दस्तऐवज नोंदी आणि ऑडिट लॉग यांचा संपूर्ण JSON बॅकअप डाउनलोड करा.',
                  'Download a complete JSON backup of all members, savings, loans, repayment schedules, cash/bank ledger, and audit logs.'
                )}
              </p>
            </div>
            <button
              onClick={handleDownloadBackup}
              className="mt-4 inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-900 dark:bg-emerald-700 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 dark:hover:bg-emerald-800 w-fit transition-colors"
            >
              <Download className="w-4 h-4" />
              {t('संपूर्ण डेटा बॅकअप डाउनलोड करा (.JSON)', 'Download Full JSON Backup')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
