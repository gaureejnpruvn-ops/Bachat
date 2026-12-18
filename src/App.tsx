import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  CalendarDays,
  ClipboardCheck,
  CreditCard,
  FileSpreadsheet,
  FlaskConical,
  HandCoins,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Receipt,
  Send,
  Settings,
  ShieldCheck,
  User,
  UserCog,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { BachatProvider, useBachat } from './context/BachatContext';
import { PreferencesProvider, usePreferences } from './context/PreferencesContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthScreens } from './components/AuthScreens';
import { LanguageThemeControls, OfflineIndicator, PWAInstallButton } from './components/PWAComponents';
import { AdminDashboardView } from './components/AdminDashboardView';
import { MemberManagementView } from './components/MemberManagementView';
import { MonthlySavingsView, SavingsCollectionView } from './components/SavingsViews';
import {
  LoanApplicationsView,
  LoanDisbursementView,
  LoanManagementView,
  LoanRepaymentView,
} from './components/LoansViews';
import { AccountingTransactionsView, MemberPassbookView } from './components/AccountingAndPassbookViews';
import { ReportsView } from './components/ReportsView';
import {
  AuditLogView,
  NotificationsView,
  PermissionManagementView,
  SettingsView,
  StaffManagementView,
} from './components/AdminGovernanceViews';
import { MemberPortalViews, MemberTabId } from './components/MemberPortalViews';
import { AdminPaymentVerificationView } from './components/AdminPaymentVerificationView';
import { MemberAvatar } from './components/MemberDocumentsModal';
import { getRoleLabels } from './utils/formatters';

type AdminTabId =
  | 'dashboard'
  | 'members'
  | 'monthly_savings'
  | 'savings_collection'
  | 'payment_verification'
  | 'loan_apps'
  | 'loan_mgmt'
  | 'loan_disbursement'
  | 'loan_repayment'
  | 'accounting'
  | 'passbook'
  | 'reports'
  | 'staff'
  | 'permissions'
  | 'notifications'
  | 'audit'
  | 'settings';

const BachatShell: React.FC = () => {
  const {
    isDemoMode,
    exitDemoMode,
    switchDemoActor,
    authState,
    settings,
    users,
    members,
    memberPaymentSubmissions,
    notifications,
    can,
    changePin,
    requestEmailVerificationLink,
    logout,
  } = useBachat();
  const { lang, t } = usePreferences();
  const roleLabels = getRoleLabels(lang);

  const [adminTab, setAdminTab] = useState<AdminTabId>('dashboard');
  const [memberTab, setMemberTab] = useState<MemberTabId>('m_dashboard');
  const [passbookMemberId, setPassbookMemberId] = useState<string | undefined>(undefined);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedDemoUid, setSelectedDemoUid] = useState('demo_admin_1');
  const [showPinModal, setShowPinModal] = useState(false);
  const [pinForm, setPinForm] = useState({ currentPin: '', email: '', newPin: '', confirmPin: '' });
  const [pinBusy, setPinBusy] = useState(false);
  const [pinMessage, setPinMessage] = useState<string | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);
  const [verifyLink, setVerifyLink] = useState<string | null>(null);

  const currentProfile = useMemo(() => {
    if (isDemoMode) {
      return users.find((u) => u.uid === selectedDemoUid) || users[0];
    }
    return authState.userProfile;
  }, [isDemoMode, users, selectedDemoUid, authState.userProfile]);

  const currentMemberRecord = useMemo(() => {
    if (!currentProfile?.memberId) return null;
    return members.find((m) => m.id === currentProfile.memberId) || null;
  }, [currentProfile, members]);

  const settingsName = settings?.groupName || t('बचत (BACHAT)', 'BACHAT');

  const showAuth = !isDemoMode && (!authState.authReady || !authState.userProfile || authState.userProfile.status !== 'active');
  if (showAuth) {
    return <AuthScreens />;
  }

  const isMemberView = currentProfile?.role === 'member';
  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const pendingPaymentVerifyCount = memberPaymentSubmissions.filter(
    (s) => s.status === 'SUBMITTED' || s.status === 'UNDER VERIFICATION'
  ).length;

  const rawAdminNavItems: Array<{ id: AdminTabId; label: string; icon: React.ReactNode; visible: boolean }> = [
    { id: 'dashboard', label: t('मुख्य डॅशबोर्ड', 'Dashboard'), icon: <LayoutDashboard className="w-4 h-4 shrink-0" />, visible: true },
    { id: 'members', label: t('सदस्य व्यवस्थापन', 'Members'), icon: <Users className="w-4 h-4 shrink-0" />, visible: can('super_admin_only') || can('canViewMembers') },
    { id: 'monthly_savings', label: t('मासिक बचत', 'Monthly Savings'), icon: <CalendarDays className="w-4 h-4 shrink-0" />, visible: can('super_admin_only') || can('canRecordSavings') },
    { id: 'savings_collection', label: t('बचत संकलन', 'Savings Collection'), icon: <Wallet className="w-4 h-4 shrink-0" />, visible: can('super_admin_only') || can('canRecordSavings') },
    {
      id: 'payment_verification',
      label: `${t('पेमेंट पडताळणी', 'Payment Verification')}${pendingPaymentVerifyCount > 0 ? ` (${pendingPaymentVerifyCount})` : ''}`,
      icon: <ClipboardCheck className="w-4 h-4 shrink-0" />,
      visible: can('super_admin_only') || can('canVerifyPayments'),
    },
    { id: 'loan_apps', label: t('कर्ज अर्ज', 'Loan Applications'), icon: <FileSpreadsheet className="w-4 h-4 shrink-0" />, visible: can('super_admin_only') || can('canViewLoans') },
    { id: 'loan_mgmt', label: t('कर्ज व्यवस्थापन', 'Loan Management'), icon: <CreditCard className="w-4 h-4 shrink-0" />, visible: can('super_admin_only') || can('canViewLoans') },
    { id: 'loan_disbursement', label: t('कर्ज वितरण', 'Loan Disbursement'), icon: <HandCoins className="w-4 h-4 shrink-0" />, visible: can('super_admin_only') || can('canDisburseLoans') },
    { id: 'loan_repayment', label: t('कर्ज परतफेड', 'Loan Repayments'), icon: <ArrowLeftRight className="w-4 h-4 shrink-0" />, visible: can('super_admin_only') || can('canRecordRepayments') },
    { id: 'accounting', label: t('आर्थिक व्यवहार', 'Accounting & Ledger'), icon: <BarChart3 className="w-4 h-4 shrink-0" />, visible: can('super_admin_only') || can('canViewReports') },
    { id: 'passbook', label: t('सदस्य पासबुक', 'Member Passbook'), icon: <BookOpen className="w-4 h-4 shrink-0" />, visible: can('super_admin_only') || can('canViewMembers') || can('canViewReports') },
    { id: 'reports', label: t('आर्थिक अहवाल', 'Financial Reports'), icon: <FileSpreadsheet className="w-4 h-4 shrink-0" />, visible: can('super_admin_only') || can('canViewReports') },
    { id: 'staff', label: t('कर्मचारी व्यवस्थापन', 'Staff Management'), icon: <UserCog className="w-4 h-4 shrink-0" />, visible: can('super_admin_only') },
    { id: 'permissions', label: t('परवानगी व्यवस्थापन', 'Permissions'), icon: <ShieldCheck className="w-4 h-4 shrink-0" />, visible: can('super_admin_only') },
    { id: 'notifications', label: `${t('सूचना', 'Notifications')}${unreadCount > 0 ? ` (${unreadCount})` : ''}`, icon: <Bell className="w-4 h-4 shrink-0" />, visible: true },
    { id: 'audit', label: t('ऑडिट लॉग', 'Audit Log'), icon: <Award className="w-4 h-4 shrink-0" />, visible: can('super_admin_only') },
    { id: 'settings', label: t('सेटिंग्ज', 'Settings'), icon: <Settings className="w-4 h-4 shrink-0" />, visible: can('super_admin_only') || can('canManageSettings') },
  ];
  const adminNavItems = rawAdminNavItems.filter((item) => item.visible);

  const memberNavItems: Array<{ id: MemberTabId; label: string; icon: React.ReactNode }> = [
    { id: 'm_dashboard', label: t('माझा डॅशबोर्ड', 'My Dashboard'), icon: <LayoutDashboard className="w-4 h-4 shrink-0" /> },
    { id: 'm_payment_update', label: t('माझे पेमेंट अपडेट करा', 'Update My Payment'), icon: <Send className="w-4 h-4 shrink-0" /> },
    { id: 'm_payment_history', label: t('माझे पेमेंट इतिहास', 'My Payment History'), icon: <ClipboardCheck className="w-4 h-4 shrink-0" /> },
    { id: 'm_savings', label: t('माझी बचत', 'My Savings'), icon: <Wallet className="w-4 h-4 shrink-0" /> },
    { id: 'm_loans', label: t('माझे कर्ज', 'My Loans'), icon: <CreditCard className="w-4 h-4 shrink-0" /> },
    { id: 'm_loan_apply', label: t('कर्ज अर्ज', 'Apply for Loan'), icon: <HandCoins className="w-4 h-4 shrink-0" /> },
    { id: 'm_repayments', label: t('कर्ज परतफेड', 'Repayments'), icon: <ArrowLeftRight className="w-4 h-4 shrink-0" /> },
    { id: 'm_passbook', label: t('माझे पासबुक', 'My Passbook'), icon: <BookOpen className="w-4 h-4 shrink-0" /> },
    { id: 'm_receipts', label: t('पावत्या', 'Receipts'), icon: <Receipt className="w-4 h-4 shrink-0" /> },
    { id: 'm_notifications', label: `${t('सूचना', 'Notifications')}${unreadCount > 0 ? ` (${unreadCount})` : ''}`, icon: <Bell className="w-4 h-4 shrink-0" /> },
    { id: 'm_profile', label: t('माझे प्रोफाइल', 'My Profile'), icon: <User className="w-4 h-4 shrink-0" /> },
  ];

  const currentPageTitle = isMemberView
    ? memberNavItems.find((i) => i.id === memberTab)?.label || t('माझा डॅशबोर्ड', 'My Dashboard')
    : adminNavItems.find((i) => i.id === adminTab)?.label || t('मुख्य डॅशबोर्ड', 'Dashboard');

  const handleOpenPassbook = (mId: string) => {
    setPassbookMemberId(mId);
    setAdminTab('passbook');
  };

  const renderAdminContent = () => {
    switch (adminTab) {
      case 'dashboard':
        return <AdminDashboardView />;
      case 'members':
        return <MemberManagementView onOpenPassbook={handleOpenPassbook} />;
      case 'monthly_savings':
        return <MonthlySavingsView />;
      case 'savings_collection':
        return <SavingsCollectionView />;
      case 'payment_verification':
        return <AdminPaymentVerificationView />;
      case 'loan_apps':
        return <LoanApplicationsView />;
      case 'loan_mgmt':
        return <LoanManagementView />;
      case 'loan_disbursement':
        return <LoanDisbursementView />;
      case 'loan_repayment':
        return <LoanRepaymentView />;
      case 'accounting':
        return <AccountingTransactionsView />;
      case 'passbook':
        return <MemberPassbookView initialMemberId={passbookMemberId} />;
      case 'reports':
        return <ReportsView />;
      case 'staff':
        return <StaffManagementView />;
      case 'permissions':
        return <PermissionManagementView />;
      case 'notifications':
        return <NotificationsView />;
      case 'audit':
        return <AuditLogView />;
      case 'settings':
        return <SettingsView />;
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Isolated Demo Sandbox Banner */}
      {isDemoMode && (
        <div className="bg-amber-950 text-amber-50 border-b border-amber-900 px-4 py-2 text-xs flex flex-wrap items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-2 font-medium">
            <FlaskConical className="w-4 h-4 text-amber-300 shrink-0" />
            <span>
              {t(
                'डेमो चाचणी पर्यावरण — प्रत्यक्ष डेटाबेसपासून पूर्णपणे वेगळे',
                'Isolated Demo Sandbox — Completely separate from live database'
              )}
            </span>
          </div>
          <div className="flex items-center gap-2.5">
            <label className="text-amber-200">{t('भूमिका बदला:', 'Switch Role:')}</label>
            <select
              value={selectedDemoUid}
              onChange={(e) => {
                const uid = e.target.value;
                setSelectedDemoUid(uid);
                switchDemoActor(uid);
                setAdminTab('dashboard');
                setMemberTab('m_dashboard');
              }}
              className="px-2.5 py-1 rounded bg-amber-900 border border-amber-700 text-white text-xs"
            >
              {users.map((u) => (
                <option key={u.uid} value={u.uid}>
                  {u.fullName} ({roleLabels[u.role]})
                </option>
              ))}
            </select>
            <button
              onClick={exitDemoMode}
              className="px-2.5 py-1 rounded bg-white text-amber-950 font-semibold hover:bg-amber-100 whitespace-nowrap"
            >
              {t('डेमो बंद करा', 'Exit Demo')}
            </button>
          </div>
        </div>
      )}

      <div className="flex-1 flex min-h-0">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:flex-col w-64 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 shrink-0 no-print">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-emerald-700 text-white flex items-center justify-center font-bold shrink-0">
                ₹
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                  {t('बचत (BACHAT)', 'BACHAT')}
                </div>
                <div className="text-[11px] text-emerald-700 dark:text-emerald-400 truncate">{settingsName}</div>
              </div>
            </div>
          </div>

          <nav className="flex-1 overflow-y-auto p-3 space-y-1">
            {isMemberView
              ? memberNavItems.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => setMemberTab(item.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                      memberTab === item.id
                        ? 'bg-emerald-700 text-white'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {item.icon}
                    <span className="truncate">{item.label}</span>
                  </button>
                ))
              : adminNavItems.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => setAdminTab(item.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                      adminTab === item.id
                        ? 'bg-emerald-700 text-white'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {item.icon}
                    <span className="truncate">{item.label}</span>
                  </button>
                ))}
          </nav>

          <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <div className="px-2 py-1 flex items-center gap-2.5 text-xs">
              {currentMemberRecord ? (
                <MemberAvatar photoDocId={currentMemberRecord.photoDocId} name={currentMemberRecord.fullName} sizeClass="w-8 h-8" />
              ) : null}
              <div className="min-w-0">
                <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">{currentProfile?.fullName}</div>
                <div className="text-slate-500 dark:text-slate-400 truncate">{currentProfile ? roleLabels[currentProfile.role] : ''}</div>
              </div>
            </div>
            {!isDemoMode && (
              <button
                onClick={() => {
                  setPinForm({ currentPin: '', email: currentProfile?.email || '', newPin: '', confirmPin: '' });
                  setPinMessage(null);
                  setPinError(null);
                  setVerifyLink(null);
                  setShowPinModal(true);
                }}
                className="w-full flex items-center justify-center gap-2 px-3 py-1.5 border border-emerald-200 dark:border-emerald-800 rounded-lg text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
              >
                <KeyRound className="w-3.5 h-3.5" />
                {t('पिन / सुरक्षा', 'PIN & Security')}
              </button>
            )}
            <button
              onClick={logout}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <LogOut className="w-3.5 h-3.5" />
              {t('बाहेर पडा', 'Logout')}
            </button>
          </div>
        </aside>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex no-print">
            <div className="fixed inset-0 bg-slate-950/70" onClick={() => setMobileMenuOpen(false)} />
            <div className="relative w-72 max-w-[85vw] bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 h-full flex flex-col z-10 shadow-xl">
              <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <span className="font-bold text-slate-900 dark:text-slate-100">{t('बचत (BACHAT)', 'BACHAT')}</span>
                <button onClick={() => setMobileMenuOpen(false)} className="p-1 text-slate-500 dark:text-slate-400">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="flex-1 overflow-y-auto p-3 space-y-1">
                {isMemberView
                  ? memberNavItems.map((item) => (
                      <button
                        key={item.id}
                        onClick={() => {
                          setMemberTab(item.id);
                          setMobileMenuOpen(false);
                        }}
                        className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium ${
                          memberTab === item.id
                            ? 'bg-emerald-700 text-white'
                            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {item.icon}
                        {item.label}
                      </button>
                    ))
                  : adminNavItems.map((item) => (
                      <button
                        key={item.id}
                        onClick={() => {
                          setAdminTab(item.id);
                          setMobileMenuOpen(false);
                        }}
                        className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium ${
                          adminTab === item.id
                            ? 'bg-emerald-700 text-white'
                            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {item.icon}
                        {item.label}
                      </button>
                    ))}
              </nav>
              <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex justify-center">
                  <LanguageThemeControls />
                </div>
                <button
                  onClick={logout}
                  className="w-full flex items-center justify-center gap-2 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200"
                >
                  <LogOut className="w-4 h-4" />
                  {t('बाहेर पडा', 'Logout')}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Main Content Viewport */}
        <div className="flex-1 flex flex-col min-w-0">
          <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-3 flex items-center justify-between gap-4 no-print">
            <div className="flex items-center gap-3 min-w-0">
              <button
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                aria-label={t('मेनू उघडा', 'Open menu')}
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 truncate">
                  {currentPageTitle}
                </h1>
              </div>
            </div>

            <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
              <LanguageThemeControls />
              <PWAInstallButton />
              <span className="hidden xl:inline text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                {currentProfile?.fullName} · {currentProfile ? roleLabels[currentProfile.role] : ''}
              </span>
            </div>
          </header>

          <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
            {isMemberView ? (
              <MemberPortalViews activeTab={memberTab} onNavigate={setMemberTab} />
            ) : (
              renderAdminContent()
            )}
          </main>
        </div>
      </div>
      <OfflineIndicator />

      {showPinModal && currentProfile && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4 no-print">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {t('४-अंकी पिन व ईमेल सुरक्षा', '4-Digit PIN & Email Security')}
              </h3>
              <button onClick={() => setShowPinModal(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            {!currentProfile.emailVerified && (
              <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs space-y-2">
                <p className="text-amber-900 dark:text-amber-200 font-medium">
                  {t('ईमेल अद्याप सत्यापित नाही (OTP शिवाय सत्यापन लिंक).', 'Email not verified yet (link-based verification, no OTP).')}
                </p>
                <button
                  type="button"
                  onClick={async () => {
                    const link = await requestEmailVerificationLink();
                    setVerifyLink(link);
                  }}
                  className="px-3 py-1.5 rounded bg-amber-600 text-white font-semibold hover:bg-amber-700"
                >
                  {t('सत्यापन लिंक मिळवा', 'Generate Verification Link')}
                </button>
                {verifyLink && (
                  <div className="pt-1 break-all">
                    <a
                      href={verifyLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-emerald-700 dark:text-emerald-400 underline font-medium"
                    >
                      {t('ईमेल सत्यापित करण्यासाठी येथे क्लिक करा', 'Click here to verify email')}
                    </a>
                  </div>
                )}
              </div>
            )}

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setPinBusy(true);
                setPinError(null);
                setPinMessage(null);
                try {
                  const msg = await changePin(pinForm);
                  setPinMessage(msg);
                  setPinForm((p) => ({ ...p, currentPin: '', newPin: '', confirmPin: '' }));
                } catch (err: any) {
                  setPinError(err?.message || 'PIN update failed');
                } finally {
                  setPinBusy(false);
                }
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {t('नोंदणीकृत ईमेल (पडताळणीसाठी)', 'Registered Email (Verification)')}
                </label>
                <input
                  type="email"
                  value={pinForm.email}
                  onChange={(e) => setPinForm((p) => ({ ...p, email: e.target.value }))}
                  required
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm bg-white dark:bg-slate-950"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {t('सध्याचा पिन', 'Current PIN')}
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    pattern="\d{4}"
                    value={pinForm.currentPin}
                    onChange={(e) => setPinForm((p) => ({ ...p, currentPin: e.target.value.replace(/\D/g, '').slice(0, 4) }))}
                    required
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm font-mono text-center tracking-widest bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {t('नवीन पिन', 'New PIN')}
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    pattern="\d{4}"
                    value={pinForm.newPin}
                    onChange={(e) => setPinForm((p) => ({ ...p, newPin: e.target.value.replace(/\D/g, '').slice(0, 4) }))}
                    required
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm font-mono text-center tracking-widest bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {t('पुष्टी पिन', 'Confirm PIN')}
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    pattern="\d{4}"
                    value={pinForm.confirmPin}
                    onChange={(e) => setPinForm((p) => ({ ...p, confirmPin: e.target.value.replace(/\D/g, '').slice(0, 4) }))}
                    required
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-sm font-mono text-center tracking-widest bg-white dark:bg-slate-950"
                  />
                </div>
              </div>

              {pinError && <p className="text-xs text-red-600 dark:text-red-400">{pinError}</p>}
              {pinMessage && <p className="text-xs text-emerald-700 dark:text-emerald-400">{pinMessage}</p>}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPinModal(false)}
                  className="px-3.5 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-semibold"
                >
                  {t('बंद करा', 'Close')}
                </button>
                <button
                  type="submit"
                  disabled={pinBusy}
                  className="px-4 py-2 bg-emerald-700 text-white rounded-lg text-xs font-semibold hover:bg-emerald-800 disabled:opacity-60"
                >
                  {pinBusy ? t('बदलत आहे...', 'Updating...') : t('पिन बदला', 'Update PIN')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <PreferencesProvider>
        <BachatProvider>
          <BachatShell />
        </BachatProvider>
      </PreferencesProvider>
    </ErrorBoundary>
  );
}
