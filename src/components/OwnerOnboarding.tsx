import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  CreditCard,
  FileSignature,
  Lock,
  LogOut,
  MailCheck,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { clampString, generateDocId, LIMITS, sanitizeId } from '../lib/validation';
import type { ActivePlanTier } from '../types/qspot';

interface OwnerOnboardingProps {
  onNavigate: (path: string) => void;
}

interface PricingTierInfo {
  id: ActivePlanTier;
  name: string;
  price: number;
  audience: string;
  popular?: boolean;
  features: string[];
}

const PRICING_TIERS: PricingTierInfo[] = [
  {
    id: 'starter',
    name: 'Starter Spot',
    price: 19,
    audience: 'For single-counter cafes & local shops',
    features: [
      'Custom printable Qspot QR code card',
      'Live storefront hours & wait time badge',
      'Tap-to-copy guest Wi-Fi & daily specials',
      'Real-time verified reviews & vibe reactions',
    ],
  },
  {
    id: 'growth',
    name: 'Growth Spot',
    price: 49,
    audience: 'For active hospitality teams hiring locally',
    popular: true,
    features: [
      'Everything in Starter Spot',
      'Live "Who\'s Working" roster (up to 15 staff)',
      'Direct staff tip links & live Kudos counter',
      'Up to 3 active job listings with 60-Sec Quick Apply',
    ],
  },
  {
    id: 'pro',
    name: 'Multi-Spot Pro',
    price: 99,
    audience: 'For multi-location neighborhood groups',
    features: [
      'Everything in Growth Spot',
      'Unlimited staff profiles & shift toggles',
      'Unlimited active job openings & inbox',
      'Multi-location switcher & unified dashboard',
    ],
  },
];

export const OwnerOnboarding: React.FC<OwnerOnboardingProps> = ({ onNavigate }) => {
  const {
    authReady,
    user,
    userProfile,
    profileLoading,
    signInWithGoogle,
    signUpWithEmail,
    signInWithEmail,
    resendVerificationEmail,
    refreshAuthUser,
    refreshUserProfile,
    logout,
    getIdToken,
  } = useAuth();
  const verifyingRef = useRef(false);

  // Step calculation
  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Step 1: Auth form state
  const [authMode, setAuthMode] = useState<'signup' | 'signin'>('signup');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showEmailConsoleHelp, setShowEmailConsoleHelp] = useState(false);

  // Step 2: Mandatory Consent Form state
  const [ownershipAuthority, setOwnershipAuthority] = useState(false);
  const [employeePrivacyConsent, setEmployeePrivacyConsent] = useState(false);
  const [termsAndBillingConsent, setTermsAndBillingConsent] = useState(false);
  const [signedName, setSignedName] = useState('');
  const [consentSubmitting, setConsentSubmitting] = useState(false);
  const [consentError, setConsentError] = useState<string | null>(null);

  // Step 3: Stripe Checkout state
  const [stripeMode, setStripeMode] = useState<'stripe' | 'sandbox'>('sandbox');
  const [checkoutTierPending, setCheckoutTierPending] = useState<ActivePlanTier | null>(null);
  const [checkoutVerifying, setCheckoutVerifying] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [sandboxModal, setSandboxModal] = useState<{
    tier: ActivePlanTier;
    checkoutUrl: string;
  } | null>(null);

  // Check server Stripe config once
  useEffect(() => {
    fetch('/api/stripe/config')
      .then((r) => r.json())
      .then((data: { mode?: 'stripe' | 'sandbox' }) => {
        if (data.mode) setStripeMode(data.mode);
      })
      .catch(() => {});
  }, []);

  // Automatically sync step based on auth & consent state
  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setStep(1);
      return;
    }
    if (userProfile?.consentId) {
      setStep(3);
    } else if (step === 1) {
      setStep(2);
    }
  }, [authReady, user, userProfile?.consentId]);

  // Handle return from Stripe Checkout (?checkout=success)
  useEffect(() => {
    if (!authReady || !user || profileLoading || verifyingRef.current) return;
    const params = new URLSearchParams(window.location.search);
    const checkout = params.get('checkout');
    const sessionId = params.get('session_id');
    const sandboxToken = params.get('sandbox_token');

    if (checkout === 'canceled') {
      setStep(3);
      setCheckoutError('Checkout was canceled. Select a plan below whenever you are ready.');
      window.history.replaceState({}, '', '/claim');
      return;
    }

    if (checkout === 'success' && (sessionId || sandboxToken)) {
      verifyingRef.current = true;
      const verifyAndActivate = async () => {
        setCheckoutVerifying(true);
        setCheckoutError(null);
        try {
          const token = await getIdToken();
          if (!token) throw new Error('Session expired. Please sign in again.');

          const queryStr = sandboxToken
            ? `sandbox_token=${encodeURIComponent(sandboxToken)}`
            : `session_id=${encodeURIComponent(sessionId || '')}`;

          const resp = await fetch(`/api/stripe/verify-session?${queryStr}`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          const data = (await resp.json()) as {
            verified?: boolean;
            tier?: ActivePlanTier;
            status?: 'active' | 'inactive';
            stripeCustomerId?: string;
            stripeSubscriptionId?: string;
            error?: string;
          };

          if (!resp.ok || !data.verified || !data.tier) {
            throw new Error(data.error || 'Could not verify Stripe subscription.');
          }

          await activateOwnerSubscription(
            data.tier,
            data.stripeCustomerId || '',
            data.stripeSubscriptionId || ''
          );
          window.history.replaceState({}, '', '/dashboard');
          onNavigate('/dashboard');
        } catch (err) {
          setCheckoutError(err instanceof Error ? err.message : 'Subscription verification failed.');
          setStep(3);
        } finally {
          setCheckoutVerifying(false);
        }
      };
      verifyAndActivate();
    }
  }, [authReady, user, profileLoading]);

  const activateOwnerSubscription = async (
    tier: ActivePlanTier,
    stripeCustomerId: string,
    stripeSubscriptionId: string
  ) => {
    if (!user) return;
    const freshUserSnap = await getDoc(doc(db, 'users', user.uid));
    const currentBizIds = freshUserSnap.exists()
      ? ((freshUserSnap.data()?.businessIds as string[]) || [])
      : userProfile?.businessIds || [];
    let updatedBizIds = [...currentBizIds];

    // Create starter storefront if owner does not have a business yet
    if (updatedBizIds.length === 0) {
      const defaultName = `${(user.displayName || 'My Local').split(' ')[0]}'s Spot`;
      const newBizId = sanitizeId(`${defaultName}-${user.uid.slice(0, 6)}`);
      try {
        await setDoc(doc(db, 'businesses', newBizId), {
          id: newBizId,
          ownerId: user.uid,
          name: clampString(defaultName, LIMITS.BUSINESS_NAME_MAX),
          category: 'Local Cafe & Shop',
          tagline: 'Welcome! Scan our counter QR code for today’s specials, Wi-Fi, and open roles.',
          address: '100 Main Street',
          hours: 'Mon–Sun 8:00am – 6:00pm',
          isOpen: true,
          isPublished: true,
          waitTime: 'No Wait',
          wifiName: 'Guest_WiFi',
          wifiPassword: 'welcome2026',
          dailySpecialTitle: 'Today’s House Feature',
          dailySpecialDescription: 'Update this daily spotlight special anytime from your Owner Dashboard.',
          workplaceCareSummary: 'Fair pay transparency, supportive scheduling, and 100% voluntary employee participation.',
          heroImageUrl: '/src/assets/images/spot_roastery_hero_1796590479416.jpg',
          vibeCounts: {
            greatMusic: 0,
            fastService: 0,
            cozyVibes: 0,
            friendlyStaff: 0,
          },
          tier,
          isDemo: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        updatedBizIds = [newBizId];
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `businesses/${newBizId}`);
      }
    } else {
      // Sync tier onto existing owned storefronts
      for (const bid of updatedBizIds) {
        try {
          await updateDoc(doc(db, 'businesses', bid), {
            tier,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `businesses/${bid}`);
        }
      }
    }

    try {
      await updateDoc(doc(db, 'users', user.uid), {
        accountRole: 'owner',
        subscriptionTier: tier,
        subscriptionStatus: 'active',
        stripeCustomerId: clampString(stripeCustomerId, 128),
        stripeSubscriptionId: clampString(stripeSubscriptionId, 128),
        businessIds: updatedBizIds.slice(0, 10),
        updatedAt: serverTimestamp(),
      });
      await refreshUserProfile();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
    }
  };

  const handleGoogleLogin = async () => {
    setAuthError(null);
    setShowEmailConsoleHelp(false);
    setAuthLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google Sign-In failed');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setShowEmailConsoleHelp(false);
    setAuthLoading(true);
    try {
      if (authMode === 'signup') {
        await signUpWithEmail(email, password, fullName);
      } else {
        await signInWithEmail(email, password);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed';
      if (msg.includes('operation-not-allowed')) {
        setShowEmailConsoleHelp(true);
        setAuthError(
          'Email/Password sign-in is not yet enabled in your Firebase project.'
        );
      } else {
        setAuthError(msg);
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleConsentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!ownershipAuthority || !employeePrivacyConsent || !termsAndBillingConsent) {
      setConsentError('Please check all three mandatory consent confirmations.');
      return;
    }
    const cleanSignature = clampString(signedName, LIMITS.SIGNED_NAME_MAX);
    if (cleanSignature.length < 2) {
      setConsentError('Please type your full legal name as your electronic signature.');
      return;
    }

    setConsentError(null);
    setConsentSubmitting(true);
    const consentId = generateDocId('consent');
    try {
      await setDoc(doc(db, 'consents', consentId), {
        uid: user.uid,
        signedName: cleanSignature,
        ownershipAuthority: true,
        employeePrivacyConsent: true,
        termsAndBillingConsent: true,
        policyVersion: 'v1.0',
        acceptedAt: serverTimestamp(),
      });

      await updateDoc(doc(db, 'users', user.uid), {
        consentId,
        updatedAt: serverTimestamp(),
      });
      await refreshUserProfile();
      setStep(3);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `consents/${consentId}`);
    } finally {
      setConsentSubmitting(false);
    }
  };

  const handleSelectPlan = async (tier: ActivePlanTier) => {
    if (!user) return;
    setCheckoutError(null);

    if (!user.emailVerified) {
      setCheckoutError(
        'Please verify your email address (or sign in with Google) before activating a storefront subscription.'
      );
      return;
    }

    setCheckoutTierPending(tier);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication token unavailable. Please sign in again.');

      const resp = await fetch('/api/stripe/create-checkout-session', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ tier }),
      });
      const data = (await resp.json()) as {
        mode?: 'stripe' | 'sandbox';
        checkoutUrl?: string;
        error?: string;
      };
      if (!resp.ok || !data.checkoutUrl) {
        throw new Error(data.error || 'Could not initiate Stripe Checkout.');
      }

      if (data.mode === 'sandbox') {
        setSandboxModal({ tier, checkoutUrl: data.checkoutUrl });
      } else {
        window.location.href = data.checkoutUrl;
      }
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : 'Checkout error');
    } finally {
      setCheckoutTierPending(null);
    }
  };

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8">
      {/* Header & Progress Stepper */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
              Claim Your Storefront on Qspot
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Set up your scannable QR hub for walk-in visitors, live staff kudos, and 60-second hiring.
            </p>
          </div>
          {user && (
            <div className="flex items-center gap-3 text-xs text-slate-600 bg-white border border-stone-200 rounded-xl px-3.5 py-2">
              <span className="truncate max-w-[180px] font-medium text-slate-900">
                {user.email}
              </span>
              <button
                type="button"
                onClick={() => logout()}
                className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-900 font-semibold"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign out
              </button>
            </div>
          )}
        </div>

        {/* 3-Step Indicator */}
        <div className="grid grid-cols-3 gap-2 sm:gap-4">
          {[
            { num: 1 as const, label: '01. Owner Sign Up' },
            { num: 2 as const, label: '02. Setup Consent' },
            { num: 3 as const, label: '03. Plan & Checkout' },
          ].map((item) => {
            const isActive = step === item.num;
            const isComplete = step > item.num;
            return (
              <div
                key={item.num}
                className={`rounded-xl px-3 py-2.5 border text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors ${
                  isActive
                    ? 'bg-slate-900 text-white border-slate-900'
                    : isComplete
                    ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                    : 'bg-white text-slate-500 border-stone-200'
                }`}
              >
                {isComplete ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <span className="font-mono-num shrink-0">{item.num}</span>
                )}
                <span className="truncate">{item.label.replace(/^\d+\.\s*/, '')}</span>
              </div>
            );
          })}
        </div>
      </div>

      {checkoutVerifying && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-6 flex items-center gap-3">
          <RefreshCw className="w-5 h-5 text-amber-700 animate-spin shrink-0" />
          <div>
            <p className="text-sm font-bold text-slate-900">
              Confirming your Stripe subscription...
            </p>
            <p className="text-xs text-slate-600">
              Activating your storefront dashboard and syncing your plan tier.
            </p>
          </div>
        </div>
      )}

      {/* Email Verification Banner if signed in via unverified Email/Password */}
      {user && !user.emailVerified && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <MailCheck className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-slate-900">
                Verify your email address to publish storefront updates
              </p>
              <p className="text-xs text-slate-700 mt-0.5">
                We sent a verification link to <strong>{user.email}</strong>. Click the link, then refresh below—or sign in with Google for instant verification.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => resendVerificationEmail()}
              className="min-h-[40px] px-3 py-1.5 rounded-lg border border-amber-300 bg-white text-xs font-semibold text-slate-800 hover:bg-amber-100"
            >
              Resend Email
            </button>
            <button
              type="button"
              onClick={() => refreshAuthUser()}
              className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh Status
            </button>
          </div>
        </div>
      )}

      {/* STEP 1: Public Overview, Pricing Preview & Optional Owner Sign Up / Sign In */}
      {step === 1 && (
        <div className="space-y-10">
          {/* Publicly Readable Pricing Preview */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-bold text-slate-900">
                  Transparent Monthly Storefront Plans
                </h2>
                <p className="text-sm text-slate-600 mt-0.5">
                  Explore plans and privacy commitments below before creating an owner account.
                </p>
              </div>
              <span className="text-xs font-mono-num text-slate-500">
                No sign-in required to compare
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
              {PRICING_TIERS.map((tier) => (
                <div
                  key={tier.id}
                  className={`rounded-3xl p-6 flex flex-col justify-between border ${
                    tier.popular
                      ? 'bg-slate-900 text-white border-slate-900 shadow-lg'
                      : 'bg-white text-slate-900 border-stone-200'
                  }`}
                >
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-xl font-bold">{tier.name}</h3>
                      {tier.popular && (
                        <span className="px-2.5 py-1 rounded-full bg-amber-500 text-slate-950 text-[11px] font-bold whitespace-nowrap shrink-0">
                          Most Popular
                        </span>
                      )}
                    </div>

                    <p
                      className={`text-xs ${
                        tier.popular ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      {tier.audience}
                    </p>

                    <div className="flex items-baseline gap-1">
                      <span className="font-display text-4xl font-extrabold font-mono-num">
                        ${tier.price}
                      </span>
                      <span
                        className={`text-sm ${
                          tier.popular ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        /month
                      </span>
                    </div>

                    <ul className="space-y-2.5 pt-1">
                      {tier.features.map((feat) => (
                        <li key={feat} className="flex items-start gap-2 text-xs sm:text-sm">
                          <Check
                            className={`w-4 h-4 shrink-0 mt-0.5 ${
                              tier.popular ? 'text-amber-400' : 'text-emerald-600'
                            }`}
                          />
                          <span className={tier.popular ? 'text-slate-200' : 'text-slate-700'}>
                            {feat}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const el = document.getElementById('owner-account-panel');
                      el?.scrollIntoView({ behavior: 'smooth' });
                    }}
                    className={`mt-6 w-full min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold transition-colors ${
                      tier.popular
                        ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                        : 'bg-stone-100 hover:bg-stone-200 text-slate-900'
                    }`}
                  >
                    Sign in below to select {tier.name}
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* Publicly Readable Owner Privacy & Employee Autonomy Standards */}
          <section className="rounded-3xl bg-white border border-stone-200 p-6 space-y-3">
            <div className="flex items-center gap-2 text-slate-900">
              <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0" />
              <h2 className="font-display text-lg font-bold">
                What Qspot Requires from Every Business Owner
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Before activating a plan, owners sign a compliance pledge (Policy <span className="font-mono-num">v1.0</span>): confirming business ownership authority, honoring employee self-approved participation (owners invite staff—never force or override profiles), and posting honest pay and hours.
            </p>
          </section>

          {/* Optional Owner Account Sign-Up / Sign-In Form */}
          <section
            id="owner-account-panel"
            className="max-w-lg mx-auto bg-white rounded-3xl border border-stone-200 p-6 sm:p-8 shadow-xs space-y-6"
          >
            <div>
              <h2 className="font-display text-xl font-bold text-slate-900">
                Ready to claim your spot? Sign in or create an owner account
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                Sign in with Google for instant verification or use Email &amp; Password.
              </p>
            </div>

            <button
              type="button"
              disabled={authLoading}
              onClick={handleGoogleLogin}
              className="w-full min-h-[48px] px-4 py-2.5 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-slate-900 text-sm font-semibold flex items-center justify-center gap-2.5 transition-colors"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                />
              </svg>
              <span>Continue with Google</span>
            </button>

            <div className="relative flex items-center">
              <div className="flex-grow border-t border-stone-200" />
              <span className="mx-3 text-xs font-medium text-slate-400">or with email</span>
              <div className="flex-grow border-t border-stone-200" />
            </div>

            <div className="flex p-1 bg-stone-100 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('signup');
                  setAuthError(null);
                }}
                className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors ${
                  authMode === 'signup'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                Sign Up
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('signin');
                  setAuthError(null);
                }}
                className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors ${
                  authMode === 'signin'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                Sign In
              </button>
            </div>

            <form onSubmit={handleEmailSubmit} className="space-y-4">
              {authMode === 'signup' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Elena Rostova"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-stone-200 bg-stone-50 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Work Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="owner@yourshop.com"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-stone-200 bg-stone-50 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Password
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-stone-200 bg-stone-50 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              {authError && (
                <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-800 space-y-2">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{authError}</span>
                  </div>
                  {showEmailConsoleHelp && (
                    <p className="text-red-700 pl-6 leading-relaxed">
                      To enable Email/Password auth: open Firebase Console &rarr; Authentication &rarr; Sign-in method &rarr; Add new provider &rarr; Email/Password &rarr; Enable, or click <strong>Continue with Google</strong> above.
                    </p>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={authLoading}
                className="w-full min-h-[46px] rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <span>
                  {authLoading
                    ? 'Please wait...'
                    : authMode === 'signup'
                    ? 'Create Owner Account'
                    : 'Sign In'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </section>
        </div>
      )}

      {/* STEP 2: Mandatory Business Setup Consent Form */}
      {step === 2 && user && (
        <section className="max-w-2xl mx-auto bg-white rounded-3xl border border-stone-200 p-6 sm:p-8 shadow-xs space-y-6">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700 shrink-0">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h2 className="font-display text-xl font-bold text-slate-900">
                Mandatory Business Setup Consent
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                Before choosing your subscription tier, please review and sign our three storefront compliance &amp; privacy attestations (Policy <span className="font-mono-num">v1.0</span>).
              </p>
            </div>
          </div>

          <form onSubmit={handleConsentSubmit} className="space-y-4">
            <label className="flex items-start gap-3.5 p-4 rounded-2xl border border-stone-200 bg-stone-50/70 hover:bg-stone-50 cursor-pointer transition-colors">
              <input
                type="checkbox"
                checked={ownershipAuthority}
                onChange={(e) => setOwnershipAuthority(e.target.checked)}
                className="mt-1 w-5 h-5 rounded border-stone-300 text-amber-600 focus:ring-amber-500 shrink-0"
              />
              <div className="space-y-1">
                <span className="block text-sm font-bold text-slate-900">
                  1. Business Ownership &amp; Authority
                </span>
                <span className="block text-xs text-slate-600 leading-relaxed">
                  I confirm that I am an authorized owner, partner, or general manager of the brick-and-mortar business I am claiming on Qspot and have authority to publish hours, specials, and job openings.
                </span>
              </div>
            </label>

            <label className="flex items-start gap-3.5 p-4 rounded-2xl border border-stone-200 bg-stone-50/70 hover:bg-stone-50 cursor-pointer transition-colors">
              <input
                type="checkbox"
                checked={employeePrivacyConsent}
                onChange={(e) => setEmployeePrivacyConsent(e.target.checked)}
                className="mt-1 w-5 h-5 rounded border-stone-300 text-amber-600 focus:ring-amber-500 shrink-0"
              />
              <div className="space-y-1">
                <span className="block text-sm font-bold text-slate-900">
                  2. Employee Privacy &amp; Shift Visibility Consent
                </span>
                <span className="block text-xs text-slate-600 leading-relaxed">
                  I confirm that I have obtained explicit consent from every staff member before displaying their first name, role, conversation prompt, tip link, and live shift status publicly on Qspot.
                </span>
              </div>
            </label>

            <label className="flex items-start gap-3.5 p-4 rounded-2xl border border-stone-200 bg-stone-50/70 hover:bg-stone-50 cursor-pointer transition-colors">
              <input
                type="checkbox"
                checked={termsAndBillingConsent}
                onChange={(e) => setTermsAndBillingConsent(e.target.checked)}
                className="mt-1 w-5 h-5 rounded border-stone-300 text-amber-600 focus:ring-amber-500 shrink-0"
              />
              <div className="space-y-1">
                <span className="block text-sm font-bold text-slate-900">
                  3. Terms of Service, Privacy &amp; Monthly Billing
                </span>
                <span className="block text-xs text-slate-600 leading-relaxed">
                  I agree to Qspot&apos;s Terms of Service and Privacy Policy, acknowledge the auto-renewing monthly subscription terms, and commit to posting accurate hourly pay ranges and shift schedules.
                </span>
              </div>
            </label>

            <div className="pt-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center gap-1.5">
                <FileSignature className="w-4 h-4 text-amber-600" />
                <span>Electronic Signature (Type Your Full Name)</span>
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={LIMITS.SIGNED_NAME_MAX}
                value={signedName}
                onChange={(e) => setSignedName(e.target.value)}
                placeholder="e.g., Maya Lin"
                className="w-full min-h-[46px] px-4 rounded-xl border border-stone-300 bg-white text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
              <p className="text-[11px] text-slate-500 mt-1.5">
                Recorded as a permanent write-once audit entry with timestamp and policy version <span className="font-mono-num">v1.0</span>.
              </p>
            </div>

            {consentError && (
              <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{consentError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={consentSubmitting}
              className="w-full min-h-[48px] rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Lock className="w-4 h-4 text-amber-400" />
              <span>{consentSubmitting ? 'Recording Audit Consent...' : 'Sign & Continue to Plans'}</span>
            </button>
          </form>
        </section>
      )}

      {/* STEP 3: Tiered Monthly Pricing & Stripe Checkout */}
      {step === 3 && user && (
        <section className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-emerald-50 border border-emerald-200 rounded-2xl px-4 py-3 text-xs text-emerald-900">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>
                Legal &amp; Employee Privacy Consent signed and recorded (<span className="font-mono-num">v1.0</span>).
              </span>
            </div>
            {userProfile?.subscriptionStatus === 'active' && (
              <button
                type="button"
                onClick={() => onNavigate('/dashboard')}
                className="font-bold underline hover:text-emerald-950"
              >
                Go to Owner Dashboard &rarr;
              </button>
            )}
          </div>

          {checkoutError && (
            <div className="rounded-2xl bg-red-50 border border-red-200 p-4 text-sm text-red-800 flex items-start gap-2.5">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{checkoutError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
            {PRICING_TIERS.map((tier) => {
              const isCurrent =
                userProfile?.subscriptionStatus === 'active' &&
                userProfile?.subscriptionTier === tier.id;
              return (
                <div
                  key={tier.id}
                  className={`rounded-3xl p-6 flex flex-col justify-between border transition-shadow ${
                    tier.popular
                      ? 'bg-slate-900 text-white border-slate-900 shadow-lg'
                      : 'bg-white text-slate-900 border-stone-200'
                  }`}
                >
                  <div className="space-y-5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-xl font-bold">{tier.name}</h3>
                      {tier.popular && (
                        <span className="px-2.5 py-1 rounded-full bg-amber-500 text-slate-950 text-[11px] font-bold whitespace-nowrap shrink-0">
                          Most Popular
                        </span>
                      )}
                    </div>

                    <p
                      className={`text-xs ${
                        tier.popular ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      {tier.audience}
                    </p>

                    <div className="flex items-baseline gap-1">
                      <span className="font-display text-4xl font-extrabold font-mono-num">
                        ${tier.price}
                      </span>
                      <span
                        className={`text-sm ${
                          tier.popular ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        /month
                      </span>
                    </div>

                    <ul className="space-y-3 pt-2">
                      {tier.features.map((feat) => (
                        <li key={feat} className="flex items-start gap-2.5 text-sm">
                          <Check
                            className={`w-4 h-4 shrink-0 mt-0.5 ${
                              tier.popular ? 'text-amber-400' : 'text-emerald-600'
                            }`}
                          />
                          <span
                            className={
                              tier.popular ? 'text-slate-200' : 'text-slate-700'
                            }
                          >
                            {feat}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    disabled={checkoutTierPending !== null}
                    onClick={() => handleSelectPlan(tier.id)}
                    className={`mt-8 w-full min-h-[46px] px-4 py-2.5 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors ${
                      tier.popular
                        ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                        : 'bg-slate-900 hover:bg-slate-800 text-white'
                    }`}
                  >
                    <CreditCard className="w-4 h-4" />
                    <span>
                      {checkoutTierPending === tier.id
                        ? 'Opening Checkout...'
                        : isCurrent
                        ? 'Current Plan — Re-subscribe'
                        : `Choose ${tier.name}`}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>

          <p className="text-center text-xs text-slate-500">
            Monthly recurring billing powered by Stripe Checkout ({stripeMode === 'stripe' ? 'Live Stripe Session' : 'Preview Sandbox Mode'}). Cancel anytime.
          </p>
        </section>
      )}

      {/* Sandbox Checkout Confirmation Modal when STRIPE_SECRET_KEY is not configured in env */}
      {sandboxModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
          onClick={() => setSandboxModal(null)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-white border border-stone-200 p-6 shadow-2xl space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700">
                <CreditCard className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-semibold text-amber-700">Stripe Checkout Sandbox</p>
                <h3 className="font-display text-lg font-bold text-slate-900">
                  {PRICING_TIERS.find((t) => t.id === sandboxModal.tier)?.name} — $
                  {PRICING_TIERS.find((t) => t.id === sandboxModal.tier)?.price}/mo
                </h3>
              </div>
            </div>

            <p className="text-sm text-slate-600 leading-relaxed">
              No <code className="font-mono text-xs bg-stone-100 px-1.5 py-0.5 rounded">STRIPE_SECRET_KEY</code> is set in the server environment yet, so Qspot is running a signed Sandbox Checkout session. Confirm below to test the full subscription activation and Owner Dashboard.
            </p>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setSandboxModal(null)}
                className="flex-1 min-h-[44px] rounded-xl border border-stone-200 text-sm font-semibold text-slate-700 hover:bg-stone-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const url = sandboxModal.checkoutUrl;
                  setSandboxModal(null);
                  window.location.href = url;
                }}
                className="flex-1 min-h-[44px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold"
              >
                Confirm Subscription
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
};
