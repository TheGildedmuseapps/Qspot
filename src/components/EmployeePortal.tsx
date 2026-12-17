import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  EyeOff,
  FileText,
  Heart,
  LogOut,
  MailCheck,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  UserX,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import { DEMO_STORES, ensureDemoBusinessInFirestore } from '../lib/demoData';
import {
  db,
  handleFirestoreError,
  isOfflineFirestoreError,
  OperationType,
} from '../lib/firebase';
import { clampString, isSafeHttpUrl, LIMITS, VALID_ID_REGEX } from '../lib/validation';
import type {
  Business,
  EmployeeDraft,
  EmployeeInvite,
  StaffMember,
} from '../types/qspot';

interface EmployeePortalProps {
  onNavigate: (path: string) => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase() || 'QS';
}

export const EmployeePortal: React.FC<EmployeePortalProps> = ({ onNavigate }) => {
  const {
    authReady,
    user,
    userProfile,
    signInWithGoogle,
    signUpWithEmail,
    signInWithEmail,
    refreshUserProfile,
    logout,
  } = useAuth();

  // Read URL invite parameters if present
  const [selectedBizId, setSelectedBizId] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    const biz = params.get('biz')?.trim() || '';
    return VALID_ID_REGEX.test(biz) ? biz : DEMO_STORES[0].business.id;
  });
  const [customBizIdInput, setCustomBizIdInput] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('biz')?.trim() || '';
  });
  const [inviteId, setInviteId] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    const inv = params.get('invite')?.trim() || '';
    return VALID_ID_REGEX.test(inv) ? inv : '';
  });

  const [businesses, setBusinesses] = useState<Business[]>(
    DEMO_STORES.map((s) => s.business)
  );
  const [inviteRecord, setInviteRecord] = useState<EmployeeInvite | null>(null);
  const [inviteError, setInviteError] = useState<string | null>(null);

  // Auth panel state
  const [authMode, setAuthMode] = useState<'signup' | 'signin'>('signin');
  const [authName, setAuthName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authPending, setAuthPending] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Employee draft + public card state
  const [displayNameOrNickname, setDisplayNameOrNickname] = useState('');
  const [role, setRole] = useState('');
  const [askMeAbout, setAskMeAbout] = useState('');
  const [tipUrl, setTipUrl] = useState('');
  const [explicitConsentChecked, setExplicitConsentChecked] = useState(false);
  const [draftState, setDraftState] = useState<EmployeeDraft | null>(null);
  const [publicStaffCard, setPublicStaffCard] = useState<StaffMember | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [actionPending, setActionPending] = useState<'draft' | 'publish' | 'optout' | 'delete' | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  // Load published participating businesses
  useEffect(() => {
    const q = query(
      collection(db, 'businesses'),
      where('isPublished', '==', true),
      limit(30)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const byId = new Map<string, Business>();
        for (const demo of DEMO_STORES) {
          byId.set(demo.business.id, demo.business);
        }
        for (const d of snap.docs) {
          const b = d.data() as Business;
          byId.set(b.id, b);
        }
        setBusinesses(Array.from(byId.values()));
      },
      (err) => {
        if (isOfflineFirestoreError(err)) return;
        handleFirestoreError(err, OperationType.LIST, 'businesses');
      }
    );
    return unsub;
  }, []);

  // Fetch invite details when signed in and inviteId + selectedBizId exist
  useEffect(() => {
    if (!authReady || !user || !selectedBizId || !inviteId || !VALID_ID_REGEX.test(inviteId)) {
      setInviteRecord(null);
      setInviteError(null);
      return;
    }

    let cancelled = false;
    getDoc(doc(db, 'businesses', selectedBizId, 'invites', inviteId))
      .then((snap) => {
        if (cancelled) return;
        if (snap.exists()) {
          const inv = snap.data() as EmployeeInvite;
          setInviteRecord(inv);
          setInviteError(null);
          if (inv.suggestedRole && !role) {
            setRole(inv.suggestedRole);
          }
        } else {
          setInviteRecord(null);
          setInviteError('Invite code was not found for this business.');
        }
      })
      .catch((err) => {
        if (cancelled || isOfflineFirestoreError(err)) return;
        setInviteRecord(null);
        setInviteError('This invite is no longer open or accessible.');
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, user?.uid, selectedBizId, inviteId]);

  // Load employee's private draft & public staff card for the selected business
  useEffect(() => {
    if (!authReady || !user || !selectedBizId || !VALID_ID_REGEX.test(selectedBizId)) {
      setDraftState(null);
      setPublicStaffCard(null);
      return;
    }

    setLoadingProfile(true);
    const staffDocId = `emp-${user.uid}`;

    const unsubDraft = onSnapshot(
      doc(db, 'businesses', selectedBizId, 'employeeDrafts', user.uid),
      (snap) => {
        if (snap.exists()) {
          const d = snap.data() as EmployeeDraft;
          setDraftState(d);
          setDisplayNameOrNickname(d.displayNameOrNickname);
          setRole(d.role);
          setAskMeAbout(d.askMeAbout || '');
          setTipUrl(d.tipUrl || '');
          setExplicitConsentChecked(Boolean(d.consentApproved && !d.optedOut));
        } else {
          setDraftState(null);
          setDisplayNameOrNickname(
            (prev) => prev || (user.displayName ? user.displayName.split(' ')[0] : '')
          );
        }
        setLoadingProfile(false);
      },
      (err) => {
        setLoadingProfile(false);
        if (isOfflineFirestoreError(err)) return;
        handleFirestoreError(
          err,
          OperationType.GET,
          `businesses/${selectedBizId}/employeeDrafts/${user.uid}`
        );
      }
    );

    const unsubStaff = onSnapshot(
      doc(db, 'businesses', selectedBizId, 'staff', staffDocId),
      (snap) => {
        if (snap.exists()) {
          const s = snap.data() as StaffMember;
          setPublicStaffCard(s);
          // Populate fields if draft didn't exist
          setDisplayNameOrNickname((prev) => prev || s.firstName);
          setRole((prev) => prev || s.role);
          setAskMeAbout((prev) => prev || s.askMeAbout || '');
          setTipUrl((prev) => prev || s.tipUrl || '');
          if (s.consentApproved && !s.optedOut) {
            setExplicitConsentChecked(true);
          }
        } else {
          setPublicStaffCard(null);
        }
      },
      (err) => {
        if (isOfflineFirestoreError(err)) return;
        handleFirestoreError(
          err,
          OperationType.GET,
          `businesses/${selectedBizId}/staff/${staffDocId}`
        );
      }
    );

    return () => {
      unsubDraft();
      unsubStaff();
    };
  }, [authReady, user?.uid, selectedBizId]);

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setAuthPending(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google Sign-In failed');
    } finally {
      setAuthPending(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthPending(true);
    try {
      if (authMode === 'signup') {
        await signUpWithEmail(authEmail, authPassword, authName || 'Qspot Team Member');
      } else {
        await signInWithEmail(authEmail, authPassword);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setAuthPending(false);
    }
  };

  const handleApplyCustomBizId = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = customBizIdInput.trim();
    if (!cleaned || !VALID_ID_REGEX.test(cleaned)) {
      setFormError('Enter a valid storefront ID (letters, numbers, hyphens, underscores).');
      return;
    }
    setFormError(null);
    setSelectedBizId(cleaned);
  };

  const validateProfileInputs = () => {
    const cleanName = clampString(displayNameOrNickname, LIMITS.STAFF_NAME_MAX);
    const cleanRole = clampString(role, LIMITS.STAFF_ROLE_MAX);
    const cleanPrompt = clampString(askMeAbout, LIMITS.STAFF_PROMPT_MAX);
    const cleanTip = clampString(tipUrl, LIMITS.TIP_URL_MAX);

    if (!cleanName || !cleanRole) {
      setFormError('Please enter your first name or chosen nickname, plus your role.');
      return null;
    }
    if (cleanTip && !isSafeHttpUrl(cleanTip)) {
      setFormError('Tip URL must start with https:// or http://');
      return null;
    }
    setFormError(null);
    return { cleanName, cleanRole, cleanPrompt, cleanTip };
  };

  const handleSaveDraft = async () => {
    if (!user || !selectedBizId || actionPending) return;
    const validated = validateProfileInputs();
    if (!validated) return;

    setActionPending('draft');
    try {
      await ensureDemoBusinessInFirestore(selectedBizId);
      const isAlreadyPublic = Boolean(
        publicStaffCard && publicStaffCard.consentApproved !== false && !publicStaffCard.optedOut
      );
      await setDoc(doc(db, 'businesses', selectedBizId, 'employeeDrafts', user.uid), {
        uid: user.uid,
        businessId: selectedBizId,
        displayNameOrNickname: validated.cleanName,
        role: validated.cleanRole,
        askMeAbout: validated.cleanPrompt,
        tipUrl: validated.cleanTip,
        consentApproved: isAlreadyPublic,
        optedOut: false,
        updatedAt: serverTimestamp(),
      });
      showToast('Private draft saved (only visible to you)');
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.WRITE,
        `businesses/${selectedBizId}/employeeDrafts/${user.uid}`
      );
    } finally {
      setActionPending(null);
    }
  };

  const handleApproveAndPublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !selectedBizId || actionPending) return;
    const validated = validateProfileInputs();
    if (!validated) return;

    if (!explicitConsentChecked) {
      setFormError(
        'Please check the voluntary consent confirmation box before publishing your profile.'
      );
      return;
    }

    setActionPending('publish');
    const staffDocId = `emp-${user.uid}`;
    try {
      await ensureDemoBusinessInFirestore(selectedBizId);

      // 1. Save private draft record with explicit approval
      await setDoc(doc(db, 'businesses', selectedBizId, 'employeeDrafts', user.uid), {
        uid: user.uid,
        businessId: selectedBizId,
        displayNameOrNickname: validated.cleanName,
        role: validated.cleanRole,
        askMeAbout: validated.cleanPrompt,
        tipUrl: validated.cleanTip,
        consentApproved: true,
        optedOut: false,
        updatedAt: serverTimestamp(),
      });

      // 2. Publish or update self-approved public staff card
      const staffRef = doc(db, 'businesses', selectedBizId, 'staff', staffDocId);
      const existingSnap = await getDoc(staffRef);
      if (existingSnap.exists()) {
        await updateDoc(staffRef, {
          firstName: validated.cleanName,
          role: validated.cleanRole,
          askMeAbout: validated.cleanPrompt,
          tipUrl: validated.cleanTip,
          consentApproved: true,
          optedOut: false,
          onShift: true,
        });
      } else {
        await setDoc(staffRef, {
          id: staffDocId,
          businessId: selectedBizId,
          employeeUid: user.uid,
          firstName: validated.cleanName,
          role: validated.cleanRole,
          askMeAbout: validated.cleanPrompt,
          tipUrl: validated.cleanTip,
          onShift: true,
          consentApproved: true,
          optedOut: false,
          kudosCount: 0,
          createdAt: serverTimestamp(),
        });
      }

      // 3. Mark invite accepted if an open invite was attached
      if (inviteRecord && inviteRecord.status === 'open') {
        await updateDoc(
          doc(db, 'businesses', selectedBizId, 'invites', inviteRecord.id),
          {
            status: 'accepted',
            claimedByUid: user.uid,
          }
        );
        setInviteRecord({ ...inviteRecord, status: 'accepted', claimedByUid: user.uid });
      }

      // 4. Tag user profile role if unset
      if (userProfile && !userProfile.accountRole) {
        await updateDoc(doc(db, 'users', user.uid), {
          accountRole: 'employee',
          updatedAt: serverTimestamp(),
        });
        await refreshUserProfile();
      }

      showToast('Profile approved and published to the storefront');
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.WRITE,
        `businesses/${selectedBizId}/staff/${staffDocId}`
      );
    } finally {
      setActionPending(null);
    }
  };

  const handleWithdrawConsent = async () => {
    if (!user || !selectedBizId || actionPending) return;
    setActionPending('optout');
    const staffDocId = `emp-${user.uid}`;
    try {
      await ensureDemoBusinessInFirestore(selectedBizId);

      // Mark public card optedOut & hidden if it exists
      const staffRef = doc(db, 'businesses', selectedBizId, 'staff', staffDocId);
      const existingSnap = await getDoc(staffRef);
      if (existingSnap.exists()) {
        await updateDoc(staffRef, {
          consentApproved: false,
          optedOut: true,
          onShift: false,
        });
      }

      // Update draft so employee retains record of opt-out
      const cleanName = clampString(displayNameOrNickname, LIMITS.STAFF_NAME_MAX) || 'Team Member';
      const cleanRole = clampString(role, LIMITS.STAFF_ROLE_MAX) || 'Staff';
      await setDoc(doc(db, 'businesses', selectedBizId, 'employeeDrafts', user.uid), {
        uid: user.uid,
        businessId: selectedBizId,
        displayNameOrNickname: cleanName,
        role: cleanRole,
        askMeAbout: clampString(askMeAbout, LIMITS.STAFF_PROMPT_MAX),
        tipUrl: clampString(tipUrl, LIMITS.TIP_URL_MAX),
        consentApproved: false,
        optedOut: true,
        updatedAt: serverTimestamp(),
      });

      setExplicitConsentChecked(false);
      showToast('Consent withdrawn. Your public card is hidden.');
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.UPDATE,
        `businesses/${selectedBizId}/staff/${staffDocId}`
      );
    } finally {
      setActionPending(null);
    }
  };

  const handleDeletePublicAndDraft = async () => {
    if (!user || !selectedBizId || actionPending) return;
    setActionPending('delete');
    const staffDocId = `emp-${user.uid}`;
    try {
      const staffRef = doc(db, 'businesses', selectedBizId, 'staff', staffDocId);
      const staffSnap = await getDoc(staffRef);
      if (staffSnap.exists()) {
        await deleteDoc(staffRef);
      }
      const draftRef = doc(db, 'businesses', selectedBizId, 'employeeDrafts', user.uid);
      const draftSnap = await getDoc(draftRef);
      if (draftSnap.exists()) {
        await deleteDoc(draftRef);
      }
      setDraftState(null);
      setPublicStaffCard(null);
      setExplicitConsentChecked(false);
      showToast('Your draft and public card have been permanently deleted');
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.DELETE,
        `businesses/${selectedBizId}/staff/${staffDocId}`
      );
    } finally {
      setActionPending(null);
    }
  };

  const handleDeclineInvite = async () => {
    if (!user || !selectedBizId || !inviteRecord || inviteRecord.status !== 'open') return;
    try {
      await updateDoc(
        doc(db, 'businesses', selectedBizId, 'invites', inviteRecord.id),
        {
          status: 'declined',
          claimedByUid: user.uid,
        }
      );
      setInviteRecord({ ...inviteRecord, status: 'declined', claimedByUid: user.uid });
      showToast('Invitation declined. Your decision is respected.');
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.UPDATE,
        `businesses/${selectedBizId}/invites/${inviteRecord.id}`
      );
    }
  };

  const selectedBusiness = businesses.find((b) => b.id === selectedBizId);
  const isPublishedLive = Boolean(
    publicStaffCard && publicStaffCard.consentApproved !== false && !publicStaffCard.optedOut
  );
  const isOptedOut = Boolean(publicStaffCard?.optedOut || draftState?.optedOut);

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl bg-slate-900 text-white px-4 py-3 text-sm font-medium shadow-lg">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Header + Non-Negotiable Employee Rights Overview (Publicly Readable) */}
      <section className="bg-white rounded-3xl border border-stone-200 p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-semibold text-emerald-700 tracking-wide">
              Voluntary Employee Participation &amp; Consent Portal
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
              Your profile, your nickname, your consent.
            </h1>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
              On Qspot, employees are never added without their own approval. Business owners can invite you, but only you decide what information to share, whether to use a nickname, and when to publish or opt out.
            </p>
          </div>

          {user && (
            <div className="flex items-center gap-3 text-xs text-slate-600 bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2">
              <span className="truncate max-w-[180px] font-medium text-slate-900">
                {user.email || user.displayName}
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

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          {[
            {
              title: '100% Optional',
              desc: 'Participating on Qspot is never mandatory for your job.',
            },
            {
              title: 'Nicknames Welcome',
              desc: 'Use your first name or a chosen nickname. Zero demographics collected.',
            },
            {
              title: 'Private Draft First',
              desc: 'Your draft stays invisible to owners until you explicitly approve.',
            },
            {
              title: 'One-Click Opt Out',
              desc: 'Withdraw consent or delete your card anytime—owners cannot override it.',
            },
          ].map((item) => (
            <div
              key={item.title}
              className="rounded-2xl bg-emerald-50/60 border border-emerald-200/80 p-4 space-y-1"
            >
              <p className="font-bold text-emerald-950 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>{item.title}</span>
              </p>
              <p className="text-slate-700 leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Optional Sign-In Gate (Only Needed to Manage Your Own Consent & Draft) */}
      {!authReady ? (
        <div className="h-64 rounded-3xl bg-stone-200 animate-pulse" />
      ) : !user ? (
        <section className="max-w-lg mx-auto bg-white rounded-3xl border border-stone-200 p-6 sm:p-8 shadow-xs space-y-5">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900">
              Sign in to manage your employee profile
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              An account ensures only you can view your private draft, publish your card, or opt out at any time.
            </p>
          </div>

          <button
            type="button"
            disabled={authPending}
            onClick={handleGoogleSignIn}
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
                setAuthMode('signin');
                setAuthError(null);
              }}
              className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors ${
                authMode === 'signin' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('signup');
                setAuthError(null);
              }}
              className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors ${
                authMode === 'signup' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handleEmailAuth} className="space-y-3.5">
            {authMode === 'signup' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Display Name or Nickname
                </label>
                <input
                  type="text"
                  required
                  value={authName}
                  onChange={(e) => setAuthName(e.target.value)}
                  placeholder="Alex"
                  className="w-full min-h-[42px] px-3.5 rounded-xl border border-stone-200 bg-stone-50 text-sm"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Email
              </label>
              <input
                type="email"
                required
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-stone-200 bg-stone-50 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Password
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                placeholder="At least 6 characters"
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-stone-200 bg-stone-50 text-sm"
              />
            </div>

            {authError && (
              <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{authError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={authPending}
              className="w-full min-h-[44px] rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
            >
              <span>{authPending ? 'Please wait...' : authMode === 'signup' ? 'Create Account' : 'Sign In'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </section>
      ) : (
        /* Signed-In Employee Consent & Draft Workspace */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Business Selector, Invite Banner & Optional Profile Editor */}
          <div className="lg:col-span-7 space-y-6">
            {/* Workplace & Invite Picker */}
            <section className="bg-white rounded-3xl border border-stone-200 p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold text-slate-900">
                  1. Choose Participating Workplace
                </h2>
                {selectedBusiness && (
                  <button
                    type="button"
                    onClick={() => onNavigate(`/spot/${selectedBusiness.id}`)}
                    className="text-xs font-semibold text-amber-700 hover:underline"
                  >
                    View Storefront &rarr;
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Participating Business
                  </label>
                  <select
                    value={businesses.some((b) => b.id === selectedBizId) ? selectedBizId : '__custom'}
                    onChange={(e) => {
                      if (e.target.value !== '__custom') {
                        setSelectedBizId(e.target.value);
                        setCustomBizIdInput(e.target.value);
                      }
                    }}
                    className="w-full min-h-[42px] px-3.5 rounded-xl border border-stone-200 bg-stone-50 text-sm text-slate-900"
                  >
                    {businesses.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                    {!businesses.some((b) => b.id === selectedBizId) && (
                      <option value="__custom">{selectedBizId}</option>
                    )}
                  </select>
                </div>

                <form onSubmit={handleApplyCustomBizId} className="flex items-end gap-2">
                  <div className="flex-1">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Or Enter Storefront ID
                    </label>
                    <input
                      type="text"
                      value={customBizIdInput}
                      onChange={(e) => setCustomBizIdInput(e.target.value)}
                      placeholder="e.g. hearth-and-pour"
                      className="w-full min-h-[42px] px-3 rounded-xl border border-stone-200 bg-stone-50 text-sm font-mono-num"
                    />
                  </div>
                  <button
                    type="submit"
                    className="min-h-[42px] px-3.5 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-xs font-semibold text-slate-800"
                  >
                    Load
                  </button>
                </form>
              </div>

              {/* Optional Invite Code */}
              <div className="pt-2 border-t border-stone-100 space-y-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Workplace Invitation Code (Optional)
                </label>
                <input
                  type="text"
                  value={inviteId}
                  onChange={(e) => setInviteId(e.target.value.trim())}
                  placeholder="Paste invite code if your manager sent one"
                  className="w-full min-h-[40px] px-3.5 rounded-xl border border-stone-200 bg-stone-50 text-xs font-mono-num"
                />
                {inviteError && (
                  <p className="text-xs text-amber-800">{inviteError}</p>
                )}
                {inviteRecord && (
                  <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <p className="text-xs font-bold text-emerald-950 flex items-center gap-1.5">
                        <MailCheck className="w-4 h-4 text-emerald-700" />
                        <span>
                          Invite from {inviteRecord.businessName} ({inviteRecord.status})
                        </span>
                      </p>
                      {inviteRecord.suggestedRole && (
                        <p className="text-xs text-emerald-900">
                          Suggested role: {inviteRecord.suggestedRole}
                        </p>
                      )}
                    </div>
                    {inviteRecord.status === 'open' && (
                      <button
                        type="button"
                        onClick={handleDeclineInvite}
                        className="px-3 py-1.5 rounded-lg border border-emerald-300 bg-white text-xs font-semibold text-slate-700 hover:bg-stone-50"
                      >
                        Decline Invite
                      </button>
                    )}
                  </div>
                )}
              </div>
            </section>

            {/* Employee Optional Information & Explicit Consent Form */}
            <form
              onSubmit={handleApproveAndPublish}
              className="bg-white rounded-3xl border border-stone-200 p-6 space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    2. Your Optional Storefront Card
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Share only what you are comfortable sharing. No demographic information is requested.
                  </p>
                </div>
                {loadingProfile ? (
                  <span className="text-xs text-slate-400">Loading...</span>
                ) : isPublishedLive ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Publicly Approved
                  </span>
                ) : isOptedOut ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 bg-stone-100 border border-stone-200 px-2.5 py-1 rounded-full">
                    <EyeOff className="w-3.5 h-3.5" />
                    Opted Out (Hidden)
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-full">
                    <FileText className="w-3.5 h-3.5" />
                    Private Draft Only
                  </span>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  First Name or Chosen Nickname
                </label>
                <input
                  type="text"
                  required
                  maxLength={LIMITS.STAFF_NAME_MAX}
                  value={displayNameOrNickname}
                  onChange={(e) => setDisplayNameOrNickname(e.target.value)}
                  placeholder="e.g., Maya or 'Roast Ninja'"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-stone-200 bg-stone-50 text-sm text-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Role or Craft
                </label>
                <input
                  type="text"
                  required
                  maxLength={LIMITS.STAFF_ROLE_MAX}
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  placeholder="e.g., Espresso Lead, Baker, Bookseller"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-stone-200 bg-stone-50 text-sm text-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Optional &ldquo;Ask me about...&rdquo; Conversation Prompt
                </label>
                <input
                  type="text"
                  maxLength={LIMITS.STAFF_PROMPT_MAX}
                  value={askMeAbout}
                  onChange={(e) => setAskMeAbout(e.target.value)}
                  placeholder="e.g., Favorite seasonal tea blends or neighborhood hikes"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-stone-200 bg-stone-50 text-sm text-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Optional Direct Tip Link
                </label>
                <input
                  type="url"
                  maxLength={LIMITS.TIP_URL_MAX}
                  value={tipUrl}
                  onChange={(e) => setTipUrl(e.target.value)}
                  placeholder="https://venmo.com/... or https://cash.app/..."
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-stone-200 bg-stone-50 text-sm text-slate-900"
                />
              </div>

              <label className="flex items-start gap-3 p-4 rounded-2xl border border-stone-200 bg-stone-50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={explicitConsentChecked}
                  onChange={(e) => setExplicitConsentChecked(e.target.checked)}
                  className="mt-1 w-5 h-5 rounded border-stone-300 text-emerald-700 focus:ring-emerald-600 shrink-0"
                />
                <span className="text-xs text-slate-700 leading-relaxed">
                  <strong>Voluntary Publication Consent:</strong> I freely choose to publish the name/nickname, role, optional prompt, and optional tip link above on{' '}
                  <strong>{selectedBusiness?.name || selectedBizId}</strong>. I know this is completely optional and I can withdraw consent or opt out at any time.
                </span>
              </label>

              {formError && (
                <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-800 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-3">
                <button
                  type="button"
                  disabled={actionPending !== null}
                  onClick={handleSaveDraft}
                  className="flex-1 min-h-[44px] px-4 py-2 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-slate-900 text-xs sm:text-sm font-semibold transition-colors"
                >
                  {actionPending === 'draft' ? 'Saving Draft...' : 'Save Private Draft'}
                </button>
                <button
                  type="submit"
                  disabled={actionPending !== null}
                  className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <UserCheck className="w-4 h-4" />
                  <span>
                    {actionPending === 'publish'
                      ? 'Publishing...'
                      : isPublishedLive
                      ? 'Update Approved Profile'
                      : 'Approve & Publish'}
                  </span>
                </button>
              </div>
            </form>
          </div>

          {/* Right: Live Private Preview & Consent / Opt-Out Controls */}
          <aside className="lg:col-span-5 space-y-6">
            <section className="bg-white rounded-3xl border border-stone-200 p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Private Card Preview
                </h2>
                <span className="text-xs text-slate-500">
                  {isPublishedLive ? 'Live on storefront' : 'Not published yet'}
                </span>
              </div>

              <div className="rounded-2xl border border-stone-200 bg-stone-50/70 p-4 space-y-3">
                <div className="flex items-start gap-3">
                  <div className="w-11 h-11 rounded-full bg-slate-900 text-amber-300 font-display font-bold text-sm flex items-center justify-center shrink-0">
                    {getInitials(displayNameOrNickname || 'You')}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-base font-bold text-slate-900 truncate">
                        {displayNameOrNickname || 'Your Name / Nickname'}
                      </h3>
                      <span className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full shrink-0">
                        On Shift
                      </span>
                    </div>
                    <p className="text-xs font-medium text-slate-600">
                      {role || 'Your Role'}
                    </p>
                    {askMeAbout && (
                      <p className="mt-2 text-xs text-slate-700 bg-white border border-stone-200/80 rounded-xl px-3 py-2 leading-relaxed">
                        <span className="font-semibold text-slate-900">Ask me about: </span>
                        {askMeAbout}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <div className="flex-1 min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 border bg-white border-stone-200 text-slate-700">
                    <Heart className="w-3.5 h-3.5 text-amber-600" />
                    <span>Send Kudos</span>
                    <span className="font-mono-num text-slate-500">
                      ({publicStaffCard?.kudosCount ?? 0})
                    </span>
                  </div>
                  {tipUrl && isSafeHttpUrl(tipUrl) && (
                    <span className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold inline-flex items-center">
                      Tip {displayNameOrNickname || 'Me'}
                    </span>
                  )}
                </div>
              </div>

              {selectedBusiness?.workplaceCareSummary && (
                <div className="rounded-2xl bg-stone-50 border border-stone-200 p-4 space-y-1">
                  <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                    <span>Employer Commitment</span>
                  </p>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {selectedBusiness.workplaceCareSummary}
                  </p>
                </div>
              )}
            </section>

            {/* Opt-Out & Deletion Controls */}
            <section className="bg-white rounded-3xl border border-stone-200 p-6 space-y-4">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Withdraw Consent &amp; Opt Out
                </h2>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Changed your mind? Immediately hide your public card or permanently erase your draft and storefront profile. Business owners cannot re-enable it.
                </p>
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={actionPending !== null || (!publicStaffCard && !draftState)}
                  onClick={handleWithdrawConsent}
                  className="w-full min-h-[42px] px-4 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 disabled:opacity-50 text-amber-950 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <UserX className="w-4 h-4" />
                  <span>
                    {actionPending === 'optout'
                      ? 'Withdrawing Consent...'
                      : 'Withdraw Consent & Hide Public Card'}
                  </span>
                </button>

                {(publicStaffCard || draftState) && (
                  <button
                    type="button"
                    disabled={actionPending !== null}
                    onClick={handleDeletePublicAndDraft}
                    className="w-full min-h-[42px] px-4 py-2 rounded-xl border border-stone-200 bg-white hover:bg-red-50 hover:border-red-200 hover:text-red-700 disabled:opacity-50 text-slate-600 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>
                      {actionPending === 'delete'
                        ? 'Deleting...'
                        : 'Permanently Delete Draft & Public Card'}
                    </span>
                  </button>
                )}
              </div>
            </section>
          </aside>
        </div>
      )}
    </main>
  );
};
