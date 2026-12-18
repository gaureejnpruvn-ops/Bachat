import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  FlaskConical,
  KeyRound,
  Lock,
  MailCheck,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import { useBachat } from '../context/BachatContext';
import { usePreferences } from '../context/PreferencesContext';
import { InterestMethod, RepaymentFrequency } from '../types/bachat';
import { getCurrentFinancialYear, rupeesToPaise } from '../utils/formatters';
import { LanguageThemeControls, PWAInstallButton } from './PWAComponents';

type PortalView = 'welcome' | 'admin' | 'member';
type AuthModeTab = 'login' | 'activate';

export const AuthScreens: React.FC = () => {
  const {
    authState,
    bootstrapStatus,
    setupTwoAdminsAndGroup,
    activateAdminOrStaff,
    loginAdminOrStaff,
    activateMemberAccount,
    loginMemberAccount,
    clearPendingApprovalNotice,
    enterDemoMode,
  } = useBachat();
  const { t } = usePreferences();

  const [portal, setPortal] = useState<PortalView>('welcome');
  const [adminTab, setAdminTab] = useState<AuthModeTab>('login');
  const [memberTab, setMemberTab] = useState<AuthModeTab>('login');
  const [showPin, setShowPin] = useState(false);

  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [msg, setMsg] = useState<{ type: 'error' | 'info'; text: string; link?: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const [setupForm, setSetupForm] = useState({
    groupName: 'सह्याद्री बचत गट',
    groupTagline: 'आपली बचत, आपली जबाबदारी!',
    groupAddress: '',
    financialYear: getCurrentFinancialYear(),
    monthlySavingsRupees: '2000',
    collectionDueDay: '10',
    defaultInterestRate: '12',
    defaultInterestMethod: 'reducing' as InterestMethod,
    repaymentFrequency: 'monthly' as RepaymentFrequency,
    openingCashRupees: '0',
    openingBankRupees: '0',
    admin1Name: '',
    admin1Mobile: '',
    admin1Email: '',
    admin2Name: '',
    admin2Mobile: '',
    admin2Email: '',
    setupKey: '',
  });

  const resetInputs = () => {
    setMobile('');
    setEmail('');
    setPin('');
    setConfirmPin('');
    setMsg(null);
    setShowPin(false);
  };

  const sanitizePinInput = (val: string) => val.replace(/\D/g, '').slice(0, 4);
  const sanitizeMobileInput = (val: string) => val.replace(/\D/g, '').slice(0, 10);

  const handleBootstrapSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await setupTwoAdminsAndGroup({
        admin1Name: setupForm.admin1Name,
        admin1Mobile: setupForm.admin1Mobile,
        admin1Email: setupForm.admin1Email,
        admin2Name: setupForm.admin2Name,
        admin2Mobile: setupForm.admin2Mobile,
        admin2Email: setupForm.admin2Email,
        groupName: setupForm.groupName,
        groupTagline: setupForm.groupTagline,
        groupAddress: setupForm.groupAddress,
        financialYear: setupForm.financialYear,
        standardMonthlySavingsPaise: rupeesToPaise(setupForm.monthlySavingsRupees),
        collectionDueDay: Math.min(28, Math.max(1, parseInt(setupForm.collectionDueDay, 10) || 10)),
        defaultInterestRate: parseFloat(setupForm.defaultInterestRate) || 12,
        defaultInterestMethod: setupForm.defaultInterestMethod,
        repaymentFrequency: setupForm.repaymentFrequency,
        openingCashPaise: rupeesToPaise(setupForm.openingCashRupees),
        openingBankPaise: rupeesToPaise(setupForm.openingBankRupees),
        setupKey: setupForm.setupKey || undefined,
      });
      setAdminTab('activate');
      setMsg({
        type: 'info',
        text: t(
          'दोन्ही सुपर ॲडमिन नोंदी सुरक्षितरीत्या लॉक झाल्या आहेत! आता तुमचा नोंदणीकृत मोबाईल व ईमेल वापरून ४-अंकी पिन सेट करा.',
          'Both Super Admin records are securely locked! Now activate your account using your registered mobile, email, and a 4-digit PIN.'
        ),
      });
    } catch (err: unknown) {
      setMsg({
        type: 'error',
        text: err instanceof Error ? err.message : t('प्रारंभिक सेटअप पूर्ण करताना त्रुटी आली.', 'Setup failed.'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      if (adminTab === 'activate') {
        await activateAdminOrStaff({ mobile, email, pin, confirmPin });
      } else {
        await loginAdminOrStaff({ mobile, pin });
      }
    } catch (err: unknown) {
      setMsg({
        type: 'error',
        text: err instanceof Error ? err.message : t('प्रवेश अयशस्वी झाला.', 'Authentication failed.'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleMemberSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      if (memberTab === 'activate') {
        const res = await activateMemberAccount({ mobile, email, pin, confirmPin });
        if (res.status === 'pending_approval') {
          setMsg({
            type: 'info',
            text:
              res.message ||
              t(
                'पिन सेट झाला आहे. प्रशासक (Admin) मंजुरीनंतर प्रवेश सुरू होईल.',
                'PIN set successfully. Access will activate after Administrator approval.'
              ),
            link: res.verificationLink,
          });
        }
      } else {
        await loginMemberAccount({ mobile, pin });
      }
    } catch (err: unknown) {
      setMsg({
        type: 'error',
        text: err instanceof Error ? err.message : t('लॉगिन अयशस्वी झाला.', 'Sign-in failed.'),
      });
    } finally {
      setBusy(false);
    }
  };

  const inputCls =
    'w-full px-3 py-2.5 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600';

  if (!authState.authReady) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="text-center">
          <div className="w-10 h-10 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="mt-3 text-sm font-medium text-slate-600 dark:text-slate-300">
            {t('बचत प्रणाली लोड होत आहे...', 'Loading Bachat system...')}
          </p>
        </div>
      </div>
    );
  }

  // Pending Administrator Approval screen after Member First Login PIN Setup
  if (authState.pendingApprovalMessage) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div className="w-11 h-11 rounded-lg bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 flex items-center justify-center text-amber-600 dark:text-amber-400">
              <Clock className="w-6 h-6" />
            </div>
            <LanguageThemeControls />
          </div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            {t('प्रशासक मंजुरी प्रलंबित आहे', 'Administrator Approval Pending')}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {authState.pendingApprovalMessage}
          </p>
          {authState.verificationLink && (
            <div className="p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs space-y-2">
              <div className="flex items-center gap-1.5 font-semibold text-emerald-800 dark:text-emerald-300">
                <MailCheck className="w-4 h-4" />
                {t('ईमेल पडताळणी लिंक (ऐच्छिक)', 'Email Verification Link')}
              </div>
              <a
                href={authState.verificationLink}
                target="_blank"
                rel="noreferrer"
                className="inline-block underline font-semibold text-emerald-700 dark:text-emerald-400"
              >
                {t('ईमेल पत्ता प्रमाणित करण्यासाठी येथे क्लिक करा', 'Click here to verify your email address')}
              </a>
            </div>
          )}
          <div className="flex flex-col gap-2.5 pt-2">
            <button
              onClick={() => {
                clearPendingApprovalNotice();
                setPortal('member');
                setMemberTab('login');
              }}
              className="w-full py-2.5 px-4 bg-emerald-700 text-white text-sm font-semibold rounded-lg hover:bg-emerald-600 transition-colors"
            >
              {t('मंजुरीनंतर लॉगिन करा', 'Proceed to Member Login')}
            </button>
            <button
              onClick={() => {
                clearPendingApprovalNotice();
                setPortal('welcome');
              }}
              className="w-full py-2 px-4 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-sm font-medium rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {t('मुख्य स्वागत स्क्रीनवर जा', 'Back to Welcome Screen')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col">
      <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-emerald-700 text-white flex items-center justify-center font-bold text-lg shrink-0">
            ₹
          </div>
          <div>
            <span className="text-lg font-bold text-slate-900 dark:text-slate-100 block leading-tight">
              {t('बचत (BACHAT)', 'बचत (BACHAT)')}
            </span>
            <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
              {t('आपली बचत, आपली जबाबदारी!', 'आपली बचत, आपली जबाबदारी!')}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2.5">
          <LanguageThemeControls />
          <PWAInstallButton />
        </div>
      </header>

      {/* Initial Two-Admin Pre-Authorization Setup (Shown only if Admin Login selected & not yet configured) */}
      {portal === 'admin' && bootstrapStatus && !bootstrapStatus.configured ? (
        <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-8">
          <button
            onClick={() => {
              setPortal('welcome');
              resetInputs();
            }}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-emerald-700 dark:hover:text-emerald-400 mb-4"
          >
            <ArrowLeft className="w-4 h-4" />
            {t('मागे जा', 'Back to Welcome')}
          </button>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 shadow-sm">
            <div className="border-b border-slate-200 dark:border-slate-800 pb-4">
              <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                {t('प्रारंभिक एक-वेळ सुरक्षित सेटअप', 'One-Time Initial Secure Setup')}
              </p>
              <h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100">
                {t('दोन सुपर ॲडमिन व बचत गट नोंदणी', 'Pre-Authorize Two Super Admins & Group')}
              </h1>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {t(
                  'या प्रक्रियेनंतर फक्त हेच दोन नोंदणीकृत मोबाईल व ईमेल ४-अंकी पिनसह सुपर ॲडमिन म्हणून खाते सक्रिय करू शकतील. नंतर कोणताही त्रयस्थ ॲडमिन बनू शकणार नाही.',
                  'Once locked, only these two registered mobile + email pairs may activate Super Admin access with a 4-digit PIN.'
                )}
              </p>
            </div>

            <form onSubmit={handleBootstrapSubmit} className="mt-6 space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
                  <h3 className="text-sm font-bold text-emerald-800 dark:text-emerald-400">
                    {t('प्रमुख १ (Super Admin 1) *', 'Super Admin 1 *')}
                  </h3>
                  <input
                    required
                    placeholder={t('पूर्ण नाव *', 'Full Name *')}
                    value={setupForm.admin1Name}
                    onChange={(e) => setSetupForm({ ...setupForm, admin1Name: e.target.value })}
                    className={inputCls}
                  />
                  <input
                    required
                    inputMode="numeric"
                    placeholder={t('१०-अंकी मोबाईल क्रमांक *', '10-Digit Mobile Number *')}
                    value={setupForm.admin1Mobile}
                    onChange={(e) =>
                      setSetupForm({ ...setupForm, admin1Mobile: sanitizeMobileInput(e.target.value) })
                    }
                    className={`${inputCls} font-mono`}
                  />
                  <input
                    type="email"
                    required
                    placeholder={t('ईमेल पत्ता *', 'Email Address *')}
                    value={setupForm.admin1Email}
                    onChange={(e) => setSetupForm({ ...setupForm, admin1Email: e.target.value })}
                    className={inputCls}
                  />
                </div>

                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
                  <h3 className="text-sm font-bold text-emerald-800 dark:text-emerald-400">
                    {t('प्रमुख २ (Super Admin 2) *', 'Super Admin 2 *')}
                  </h3>
                  <input
                    required
                    placeholder={t('पूर्ण नाव *', 'Full Name *')}
                    value={setupForm.admin2Name}
                    onChange={(e) => setSetupForm({ ...setupForm, admin2Name: e.target.value })}
                    className={inputCls}
                  />
                  <input
                    required
                    inputMode="numeric"
                    placeholder={t('१०-अंकी मोबाईल क्रमांक *', '10-Digit Mobile Number *')}
                    value={setupForm.admin2Mobile}
                    onChange={(e) =>
                      setSetupForm({ ...setupForm, admin2Mobile: sanitizeMobileInput(e.target.value) })
                    }
                    className={`${inputCls} font-mono`}
                  />
                  <input
                    type="email"
                    required
                    placeholder={t('ईमेल पत्ता *', 'Email Address *')}
                    value={setupForm.admin2Email}
                    onChange={(e) => setSetupForm({ ...setupForm, admin2Email: e.target.value })}
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-slate-200 dark:border-slate-800 pt-5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t('बचत गटाचे नाव *', 'Savings Group Name *')}
                  </label>
                  <input
                    required
                    value={setupForm.groupName}
                    onChange={(e) => setSetupForm({ ...setupForm, groupName: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t('मानक मासिक बचत (₹)', 'Monthly Savings (₹)')}
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={setupForm.monthlySavingsRupees}
                    onChange={(e) => setSetupForm({ ...setupForm, monthlySavingsRupees: e.target.value })}
                    className={`${inputCls} tabular-nums`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t('डीफॉल्ट व्याजदर (%)', 'Default Interest Rate (%)')}
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    required
                    value={setupForm.defaultInterestRate}
                    onChange={(e) => setSetupForm({ ...setupForm, defaultInterestRate: e.target.value })}
                    className={`${inputCls} tabular-nums`}
                  />
                </div>
                {bootstrapStatus.setupKeyRequired && (
                  <div className="sm:col-span-3">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t('प्रारंभिक सेटअप की (Setup Key) *', 'Bootstrap Setup Key *')}
                    </label>
                    <input
                      type="password"
                      required
                      value={setupForm.setupKey}
                      onChange={(e) => setSetupForm({ ...setupForm, setupKey: e.target.value })}
                      className={inputCls}
                    />
                  </div>
                )}
              </div>

              {msg && (
                <div
                  className={`p-3 rounded-lg text-xs border ${
                    msg.type === 'error'
                      ? 'bg-red-50 dark:bg-red-950/60 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
                      : 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                  }`}
                >
                  {msg.text}
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full py-3 px-5 bg-emerald-700 text-white font-semibold rounded-lg hover:bg-emerald-600 transition-colors disabled:opacity-50"
              >
                {busy
                  ? t('नोंदणी लॉक होत आहे...', 'Locking Setup...')
                  : t('दोन सुपर ॲडमिन नोंदणी पूर्ण करा व पुढे जा', 'Save & Lock Two Super Admins')}
              </button>
            </form>
          </div>
        </main>
      ) : (
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          {/* Left Hero Summary */}
          <div className="lg:col-span-7 space-y-6">
            <div>
              <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 tracking-wide">
                {t('गट बचत व कर्ज व्यवस्थापन प्रणाली', 'Group Savings & Loan Management System')}
              </p>
              <h1 className="mt-2 text-3xl sm:text-4xl font-bold text-slate-900 dark:text-slate-50 leading-tight max-w-xl">
                {t('बचत (BACHAT)', 'बचत (BACHAT)')}
              </h1>
              <p className="mt-1.5 text-lg font-semibold text-emerald-700 dark:text-emerald-400">
                {t('आपली बचत, आपली जबाबदारी!', 'आपली बचत, आपली जबाबदारी!')}
              </p>
              <p className="mt-3 text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-xl leading-relaxed">
                {t(
                  'मोबाईल क्रमांक, ईमेल पत्ता आणि ४-अंकी सुरक्षित पिनसह संपूर्ण डिजिटल बचत, कर्ज व्याज गणना, केवायसी दस्तऐवज सुरक्षा आणि आर्थिक अहवाल प्रणाली.',
                  'Complete digital savings, loan interest schedules, KYC document vault, and financial reporting secured with Mobile Number, Email Address, and a 4-Digit PIN.'
                )}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                <ShieldCheck className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
                <h3 className="mt-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t('दोन सुपर ॲडमिन सुरक्षा', 'Dual Super Admin Lock')}
                </h3>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {t(
                    'केवळ पूर्व-अधिकृत दोन प्रमुख आणि प्रशासक-नोंदणीकृत सदस्यांनाच प्रवेश.',
                    'Strict pre-authorized dual-admin registration and admin-approved member access.'
                  )}
                </p>
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                <Lock className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
                <h3 className="mt-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t('४-अंकी पिन सुरक्षा', 'Hashed 4-Digit PIN')}
                </h3>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {t(
                    'सर्व्हर-साइड हॅशिंग, ५ चुकीच्या प्रयत्नांवर तात्पुरते लॉक व ॲडमिन पिन रीसेट.',
                    'Server-side cryptographic PIN hashing, attempt lockout, and admin-assisted reset.'
                  )}
                </p>
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                <CheckCircle2 className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
                <h3 className="mt-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t('खाजगी केवायसी व्हॉल्ट', 'Private KYC Vault')}
                </h3>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {t(
                    'आधार मास्किंग, पासपोर्ट फोटो प्रोफाइल आणि संपूर्ण दस्तऐवज प्रवेश लॉग.',
                    'Masked Aadhaar numbers, passport photo profiles, and document access logs.'
                  )}
                </p>
              </div>
            </div>

            <div className="bg-emerald-950 border border-emerald-900 text-white rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-emerald-300 text-xs font-semibold">
                  <FlaskConical className="w-4 h-4" />
                  {t('वेगळे डेमो चाचणी पर्यावरण (Isolated Demo)', 'Isolated Demo Sandbox Environment')}
                </div>
                <p className="mt-1 text-sm text-emerald-100">
                  {t(
                    'प्रत्यक्ष डेटाबेसशिवाय सुपर ॲडमिन, कर्मचारी आणि सदस्य कार्यप्रणाली तपासून पहा.',
                    'Explore Super Admin, Staff, and Member workflows safely without modifying live records.'
                  )}
                </p>
              </div>
              <button
                onClick={() => enterDemoMode('demo_admin_1')}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-500 text-slate-950 text-sm font-semibold rounded-lg hover:bg-emerald-400 transition-colors whitespace-nowrap shrink-0"
              >
                {t('डेमो सुरू करा', 'Launch Demo')}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Right Welcome / Portal Login Card */}
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 shadow-sm">
            {portal === 'welcome' && (
              <div className="space-y-5">
                <div className="text-center pb-2">
                  <div className="w-12 h-12 rounded-xl bg-emerald-700 text-white font-bold text-xl flex items-center justify-center mx-auto">
                    ₹
                  </div>
                  <h2 className="mt-3 text-2xl font-bold text-slate-900 dark:text-slate-100">
                    {t('बचत (BACHAT)', 'बचत (BACHAT)')}
                  </h2>
                  <p className="mt-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    {t('आपली बचत, आपली जबाबदारी!', 'आपली बचत, आपली जबाबदारी!')}
                  </p>
                </div>

                <div className="space-y-3">
                  <button
                    onClick={() => {
                      resetInputs();
                      setPortal('admin');
                    }}
                    className="w-full p-4 rounded-xl border-2 border-emerald-600/30 dark:border-emerald-700/60 bg-emerald-50/70 dark:bg-emerald-950/40 hover:border-emerald-600 transition-all text-left flex items-center justify-between gap-3 group"
                  >
                    <div className="flex items-center gap-3.5">
                      <div className="w-10 h-10 rounded-lg bg-emerald-700 text-white flex items-center justify-center shrink-0">
                        <ShieldCheck className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {t('ॲडमिन लॉगिन (Admin Login)', 'Admin Login')}
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-400">
                          {t(
                            'सुपर ॲडमिन व अधिकृत कर्मचारी — मोबाईल + ४-अंकी पिन',
                            'Super Admins & Authorized Staff — Mobile + 4-Digit PIN'
                          )}
                        </div>
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 group-hover:translate-x-0.5 transition-transform" />
                  </button>

                  <button
                    onClick={() => {
                      resetInputs();
                      setPortal('member');
                    }}
                    className="w-full p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:border-emerald-600 transition-all text-left flex items-center justify-between gap-3 group"
                  >
                    <div className="flex items-center gap-3.5">
                      <div className="w-10 h-10 rounded-lg bg-slate-800 dark:bg-slate-800 text-white flex items-center justify-center shrink-0">
                        <Users className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {t('सदस्य लॉगिन (Member Login)', 'Member Login')}
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-400">
                          {t(
                            'नोंदणीकृत गट सदस्य — मोबाईल + ४-अंकी पिन',
                            'Registered Group Members — Mobile + 4-Digit PIN'
                          )}
                        </div>
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0 group-hover:translate-x-0.5 transition-transform" />
                  </button>
                </div>

                {bootstrapStatus?.configured && (
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <span>{t('सुपर ॲडमिन स्थिती:', 'Admin Slots:')}</span>
                    <div className="flex items-center gap-2">
                      {bootstrapStatus.adminSlots.map((s) => (
                        <span
                          key={s.slot}
                          className={`px-2 py-0.5 rounded font-medium ${
                            s.activated
                              ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {t(`प्रमुख ${s.slot}`, `Admin ${s.slot}`)}:{' '}
                          {s.activated ? t('सक्रिय', 'Active') : t('प्रलंबित', 'Pending')}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Admin / Staff Portal */}
            {portal === 'admin' && (
              <div>
                <button
                  onClick={() => {
                    setPortal('welcome');
                    resetInputs();
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-emerald-700 dark:hover:text-emerald-400 mb-3"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  {t('स्वागत स्क्रीन', 'Welcome Screen')}
                </button>

                <div className="flex items-center gap-2.5">
                  <ShieldCheck className="w-6 h-6 text-emerald-700 dark:text-emerald-400" />
                  <div>
                    <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                      {t('ॲडमिन लॉगिन', 'Admin Login')}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {t(
                        'फक्त पूर्व-नोंदणीकृत २ सुपर ॲडमिन व अधिकृत कर्मचारी',
                        'Pre-authorized Super Admins & Authorized Staff only'
                      )}
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex p-1 bg-slate-100 dark:bg-slate-800 rounded-lg text-xs font-medium">
                  <button
                    type="button"
                    onClick={() => {
                      setAdminTab('login');
                      setMsg(null);
                    }}
                    className={`flex-1 py-2 rounded-md transition-colors ${
                      adminTab === 'login'
                        ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {t('नियमित लॉगिन (PIN)', 'Sign In (PIN)')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAdminTab('activate');
                      setMsg(null);
                    }}
                    className={`flex-1 py-2 rounded-md transition-colors ${
                      adminTab === 'activate'
                        ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {t('प्रथम नोंदणी / पिन सेट करा', 'First-Time Activation')}
                  </button>
                </div>

                {msg && (
                  <div
                    className={`mt-4 p-3 rounded-lg text-xs border ${
                      msg.type === 'error'
                        ? 'bg-red-50 dark:bg-red-950/60 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
                        : 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                    }`}
                  >
                    {msg.text}
                  </div>
                )}

                <form onSubmit={handleAdminSubmit} className="mt-4 space-y-3.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t('नोंदणीकृत मोबाईल क्रमांक *', 'Registered Mobile Number *')}
                    </label>
                    <input
                      required
                      inputMode="numeric"
                      value={mobile}
                      onChange={(e) => setMobile(sanitizeMobileInput(e.target.value))}
                      placeholder="98XXXXXXXX"
                      className={`${inputCls} font-mono`}
                    />
                  </div>

                  {adminTab === 'activate' && (
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        {t('नोंदणीकृत ईमेल पत्ता *', 'Registered Email Address *')}
                      </label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="admin@example.com"
                        className={inputCls}
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {adminTab === 'activate'
                        ? t('नवीन ४-अंकी पिन तयार करा *', 'Create 4-Digit PIN *')
                        : t('४-अंकी पिन *', '4-Digit PIN *')}
                    </label>
                    <div className="relative">
                      <input
                        type={showPin ? 'text' : 'password'}
                        required
                        inputMode="numeric"
                        maxLength={4}
                        pattern="\d{4}"
                        value={pin}
                        onChange={(e) => setPin(sanitizePinInput(e.target.value))}
                        placeholder="••••"
                        className={`${inputCls} font-mono tracking-[0.4em] pr-10`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPin((s) => !s)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                        aria-label={t('पिन दाखवा/लपवा', 'Toggle PIN visibility')}
                      >
                        {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {adminTab === 'activate' && (
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        {t('४-अंकी पिन पुष्टी करा *', 'Confirm 4-Digit PIN *')}
                      </label>
                      <input
                        type={showPin ? 'text' : 'password'}
                        required
                        inputMode="numeric"
                        maxLength={4}
                        pattern="\d{4}"
                        value={confirmPin}
                        onChange={(e) => setConfirmPin(sanitizePinInput(e.target.value))}
                        placeholder="••••"
                        className={`${inputCls} font-mono tracking-[0.4em]`}
                      />
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2.5 bg-emerald-700 text-white text-sm font-semibold rounded-lg hover:bg-emerald-600 disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
                  >
                    <KeyRound className="w-4 h-4" />
                    {busy
                      ? t('पडताळणी सुरू आहे...', 'Verifying...')
                      : adminTab === 'activate'
                        ? t('पडताळून खाते सक्रिय करा', 'Verify & Activate Admin Account')
                        : t('ॲडमिन डॅशबोर्ड उघडा', 'Sign In to Admin Dashboard')}
                  </button>
                </form>
              </div>
            )}

            {/* Member Portal */}
            {portal === 'member' && (
              <div>
                <button
                  onClick={() => {
                    setPortal('welcome');
                    resetInputs();
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-emerald-700 dark:hover:text-emerald-400 mb-3"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  {t('स्वागत स्क्रीन', 'Welcome Screen')}
                </button>

                <div className="flex items-center gap-2.5">
                  <UserCheck className="w-6 h-6 text-emerald-700 dark:text-emerald-400" />
                  <div>
                    <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                      {t('सदस्य लॉगिन', 'Member Login')}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {t(
                        'फक्त गट प्रमुखांनी नोंदणीकृत केलेले सदस्य',
                        'Admin-registered group members only'
                      )}
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex p-1 bg-slate-100 dark:bg-slate-800 rounded-lg text-xs font-medium">
                  <button
                    type="button"
                    onClick={() => {
                      setMemberTab('login');
                      setMsg(null);
                    }}
                    className={`flex-1 py-2 rounded-md transition-colors ${
                      memberTab === 'login'
                        ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {t('नियमित लॉगिन (PIN)', 'Sign In (PIN)')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMemberTab('activate');
                      setMsg(null);
                    }}
                    className={`flex-1 py-2 rounded-md transition-colors ${
                      memberTab === 'activate'
                        ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {t('प्रथम लॉगिन / पिन सेट करा', 'First-Time Login')}
                  </button>
                </div>

                {msg && (
                  <div
                    className={`mt-4 p-3 rounded-lg text-xs border space-y-1.5 ${
                      msg.type === 'error'
                        ? 'bg-red-50 dark:bg-red-950/60 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
                        : 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                    }`}
                  >
                    <p>{msg.text}</p>
                    {msg.link && (
                      <a href={msg.link} target="_blank" rel="noreferrer" className="underline font-semibold block">
                        {t('ईमेल पडताळणी लिंक उघडा', 'Verify Email via Link')}
                      </a>
                    )}
                  </div>
                )}

                <form onSubmit={handleMemberSubmit} className="mt-4 space-y-3.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t('नोंदणीकृत मोबाईल क्रमांक *', 'Registered Mobile Number *')}
                    </label>
                    <input
                      required
                      inputMode="numeric"
                      value={mobile}
                      onChange={(e) => setMobile(sanitizeMobileInput(e.target.value))}
                      placeholder="98XXXXXXXX"
                      className={`${inputCls} font-mono`}
                    />
                  </div>

                  {memberTab === 'activate' && (
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        {t('नोंदणीकृत ईमेल पत्ता *', 'Registered Email Address *')}
                      </label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="member@example.com"
                        className={inputCls}
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {memberTab === 'activate'
                        ? t('नवीन ४-अंकी पिन तयार करा *', 'Create 4-Digit PIN *')
                        : t('४-अंकी पिन *', '4-Digit PIN *')}
                    </label>
                    <div className="relative">
                      <input
                        type={showPin ? 'text' : 'password'}
                        required
                        inputMode="numeric"
                        maxLength={4}
                        pattern="\d{4}"
                        value={pin}
                        onChange={(e) => setPin(sanitizePinInput(e.target.value))}
                        placeholder="••••"
                        className={`${inputCls} font-mono tracking-[0.4em] pr-10`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPin((s) => !s)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                        aria-label={t('पिन दाखवा/लपवा', 'Toggle PIN visibility')}
                      >
                        {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {memberTab === 'activate' && (
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        {t('४-अंकी पिन पुष्टी करा *', 'Confirm 4-Digit PIN *')}
                      </label>
                      <input
                        type={showPin ? 'text' : 'password'}
                        required
                        inputMode="numeric"
                        maxLength={4}
                        pattern="\d{4}"
                        value={confirmPin}
                        onChange={(e) => setConfirmPin(sanitizePinInput(e.target.value))}
                        placeholder="••••"
                        className={`${inputCls} font-mono tracking-[0.4em]`}
                      />
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2.5 bg-emerald-700 text-white text-sm font-semibold rounded-lg hover:bg-emerald-600 disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
                  >
                    <KeyRound className="w-4 h-4" />
                    {busy
                      ? t('प्रक्रिया सुरू आहे...', 'Processing...')
                      : memberTab === 'activate'
                        ? t('पिन सेट करा व मंजुरीसाठी पाठवा', 'Set PIN & Request Admin Approval')
                        : t('सदस्य पोर्टलमध्ये प्रवेश करा', 'Sign In to Member Portal')}
                  </button>

                  <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center">
                    {t(
                      'पिन विसरलात? कृपया गट प्रमुखांकडून (Admin) पिन रीसेट मदत घ्या.',
                      'Forgot PIN? Ask your Group Admin for an assisted PIN reset.'
                    )}
                  </p>
                </form>
              </div>
            )}
          </div>
        </main>
      )}
    </div>
  );
};
