import React, { useEffect, useState } from 'react';
import {
  Briefcase,
  Check,
  Clock,
  Coffee,
  Copy,
  Edit3,
  ExternalLink,
  Heart,
  HeartHandshake,
  Lock,
  LogIn,
  LogOut,
  MapPin,
  MessageSquarePlus,
  Send,
  Sparkles,
  Star,
  Trash2,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  increment,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import { DEMO_STORE_MAP, ensureDemoBusinessInFirestore } from '../lib/demoData';
import {
  db,
  handleFirestoreError,
  isOfflineFirestoreError,
  OperationType,
} from '../lib/firebase';
import { clampString, generateDocId, isSafeHttpUrl, LIMITS } from '../lib/validation';
import type {
  Business,
  JobPosting,
  PrivateFeedback,
  Review,
  StaffMember,
  VibeCounts,
  VibeKey,
} from '../types/qspot';

interface CustomerStorefrontProps {
  businessId: string;
  onClaimClick: () => void;
  onNavigate?: (path: string) => void;
}

const VIBE_OPTIONS: Array<{ key: VibeKey; label: string }> = [
  { key: 'greatMusic', label: 'Great Music' },
  { key: 'fastService', label: 'Fast Service' },
  { key: 'cozyVibes', label: 'Cozy Vibes' },
  { key: 'friendlyStaff', label: 'Friendly Staff' },
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase() || 'QS';
}

function getTimestampMillis(ts: Review['createdAt']): number {
  if (!ts) return Date.now();
  if (ts instanceof Date) return ts.getTime();
  if (typeof (ts as { toDate?: () => Date }).toDate === 'function') {
    return (ts as { toDate: () => Date }).toDate().getTime();
  }
  return Date.now();
}

function formatRelativeTime(ts: Review['createdAt']): string {
  if (!ts) return 'Just now';
  const diffMin = Math.max(0, Math.floor((Date.now() - getTimestampMillis(ts)) / 60000));
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return `${diffHrs}h ago`;
  const diffDays = Math.floor(diffHrs / 24);
  return `${diffDays}d ago`;
}

export const CustomerStorefront: React.FC<CustomerStorefrontProps> = ({
  businessId,
  onClaimClick,
  onNavigate,
}) => {
  const { user, signInWithGoogle, logout } = useAuth();
  const demoBundle = DEMO_STORE_MAP[businessId];

  const [business, setBusiness] = useState<Business | null>(demoBundle?.business ?? null);
  const [reviews, setReviews] = useState<Review[]>(demoBundle?.reviews ?? []);
  const [myPrivateFeedback, setMyPrivateFeedback] = useState<PrivateFeedback[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>(demoBundle?.staff ?? []);
  const [jobs, setJobs] = useState<JobPosting[]>(demoBundle?.jobs ?? []);
  const [loading, setLoading] = useState(!demoBundle);
  const [notFound, setNotFound] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);

  // Interactive UI states
  const [copiedWifi, setCopiedWifi] = useState(false);
  const [vibePending, setVibePending] = useState<VibeKey | null>(null);
  const [tappedVibes, setTappedVibes] = useState<Record<string, boolean>>({});
  const [kudosPendingId, setKudosPendingId] = useState<string | null>(null);
  const [kudosSentIds, setKudosSentIds] = useState<Record<string, boolean>>({});
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [authPending, setAuthPending] = useState(false);

  // Review create/edit modal state
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [editingReview, setEditingReview] = useState<Review | null>(null);
  const [reviewAuthor, setReviewAuthor] = useState('');
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewVibeTags, setReviewVibeTags] = useState<string[]>(['Friendly Staff']);
  const [reviewSubmitting, setReviewSubmitting] = useState(false);

  // Private Feedback modal state
  const [showPrivateModal, setShowPrivateModal] = useState(false);
  const [privateAuthorLabel, setPrivateAuthorLabel] = useState('');
  const [privateMessage, setPrivateMessage] = useState('');
  const [privateSubmitting, setPrivateSubmitting] = useState(false);

  // 60-Sec Quick Apply drawer state
  const [applyJob, setApplyJob] = useState<JobPosting | null>(null);
  const [applicantName, setApplicantName] = useState('');
  const [contactInfo, setContactInfo] = useState('');
  const [availability, setAvailability] = useState('Weekdays & Weekends (Flexible)');
  const [applicantNote, setApplicantNote] = useState('');
  const [applySubmitting, setApplySubmitting] = useState(false);
  const [applySuccessJobTitle, setApplySuccessJobTitle] = useState<string | null>(null);

  useEffect(() => {
    setImageFailed(false);
    setNotFound(false);
    const fallback = DEMO_STORE_MAP[businessId];
    setBusiness(fallback?.business ?? null);
    setReviews(fallback?.reviews ?? []);
    setStaff(fallback?.staff ?? []);
    setJobs(fallback?.jobs ?? []);
    setLoading(!fallback);

    const bizRef = doc(db, 'businesses', businessId);
    const unsubBiz = onSnapshot(
      bizRef,
      (snap) => {
        if (snap.exists()) {
          setBusiness(snap.data() as Business);
          setNotFound(false);
          setLoading(false);
        } else if (fallback) {
          setBusiness(fallback.business);
          setLoading(false);
        } else {
          setBusiness(null);
          setNotFound(true);
          setLoading(false);
        }
      },
      (err) => {
        if (isOfflineFirestoreError(err)) {
          setLoading(false);
          return;
        }
        handleFirestoreError(err, OperationType.GET, `businesses/${businessId}`);
      }
    );

    const reviewsQ = query(
      collection(db, 'businesses', businessId, 'reviews'),
      where('isApproved', '==', true),
      limit(30)
    );
    const unsubReviews = onSnapshot(
      reviewsQ,
      (snap) => {
        if (!snap.empty) {
          const list = snap.docs
            .map((d) => d.data() as Review)
            .sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
          setReviews(list);
        } else if (fallback) {
          setReviews(fallback.reviews);
        } else {
          setReviews([]);
        }
      },
      (err) => {
        if (isOfflineFirestoreError(err)) return;
        handleFirestoreError(err, OperationType.LIST, `businesses/${businessId}/reviews`);
      }
    );

    const staffQ = query(
      collection(db, 'businesses', businessId, 'staff'),
      where('consentApproved', '==', true),
      limit(30)
    );
    const unsubStaff = onSnapshot(
      staffQ,
      (snap) => {
        if (!snap.empty) {
          setStaff(snap.docs.map((d) => d.data() as StaffMember));
        } else if (fallback) {
          setStaff(fallback.staff);
        } else {
          setStaff([]);
        }
      },
      (err) => {
        if (isOfflineFirestoreError(err)) return;
        handleFirestoreError(err, OperationType.LIST, `businesses/${businessId}/staff`);
      }
    );

    const jobsQ = query(collection(db, 'businesses', businessId, 'jobs'), limit(20));
    const unsubJobs = onSnapshot(
      jobsQ,
      (snap) => {
        if (!snap.empty) {
          setJobs(snap.docs.map((d) => d.data() as JobPosting));
        } else if (fallback) {
          setJobs(fallback.jobs);
        } else {
          setJobs([]);
        }
      },
      (err) => {
        if (isOfflineFirestoreError(err)) return;
        handleFirestoreError(err, OperationType.LIST, `businesses/${businessId}/jobs`);
      }
    );

    return () => {
      unsubBiz();
      unsubReviews();
      unsubStaff();
      unsubJobs();
    };
  }, [businessId]);

  // Optional: load signed-in customer's own private feedback submissions
  useEffect(() => {
    if (!user) {
      setMyPrivateFeedback([]);
      return;
    }
    const q = query(
      collection(db, 'businesses', businessId, 'privateFeedback'),
      where('authorUid', '==', user.uid),
      limit(15)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as PrivateFeedback)
          .sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
        setMyPrivateFeedback(list);
      },
      (err) => {
        if (isOfflineFirestoreError(err)) return;
        handleFirestoreError(
          err,
          OperationType.LIST,
          `businesses/${businessId}/privateFeedback`
        );
      }
    );
    return unsub;
  }, [businessId, user?.uid]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3000);
  };

  const handleOptionalCustomerSignIn = async () => {
    setAuthPending(true);
    try {
      await signInWithGoogle();
      showToast('Signed in — you can now manage your own reviews & private notes');
    } catch {
      showToast('Sign-in was canceled or could not complete');
    } finally {
      setAuthPending(false);
    }
  };

  const handleCopyWifi = async () => {
    if (!business?.wifiPassword) return;
    try {
      await navigator.clipboard.writeText(business.wifiPassword);
      setCopiedWifi(true);
      showToast(`Wi-Fi password "${business.wifiPassword}" copied`);
      setTimeout(() => setCopiedWifi(false), 2500);
    } catch {
      showToast(`Wi-Fi Password: ${business.wifiPassword}`);
    }
  };

  const handleTapVibe = async (key: VibeKey) => {
    if (!business || vibePending || tappedVibes[key]) return;
    setVibePending(key);
    try {
      if (business.isDemo) {
        await ensureDemoBusinessInFirestore(business.id);
      }
      const nextVibes: VibeCounts = {
        ...business.vibeCounts,
        [key]: (business.vibeCounts[key] || 0) + 1,
      };
      await updateDoc(doc(db, 'businesses', business.id), {
        vibeCounts: nextVibes,
      });
      setBusiness((prev) => (prev ? { ...prev, vibeCounts: nextVibes } : prev));
      setTappedVibes((prev) => ({ ...prev, [key]: true }));
      showToast('Vibe shared with walk-in visitors');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `businesses/${business.id}`);
    } finally {
      setVibePending(null);
    }
  };

  const handleSendKudos = async (member: StaffMember) => {
    if (!business || kudosPendingId) return;
    setKudosPendingId(member.id);
    try {
      if (business.isDemo) {
        await ensureDemoBusinessInFirestore(business.id);
      }
      await updateDoc(doc(db, 'businesses', business.id, 'staff', member.id), {
        kudosCount: increment(1),
      });
      setKudosSentIds((prev) => ({ ...prev, [member.id]: true }));
      showToast(`Kudos sent to ${member.firstName}!`);
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.UPDATE,
        `businesses/${business.id}/staff/${member.id}`
      );
    } finally {
      setKudosPendingId(null);
    }
  };

  const openNewReviewModal = () => {
    setEditingReview(null);
    setReviewAuthor(user?.displayName ? user.displayName.split(' ')[0] : '');
    setReviewRating(5);
    setReviewComment('');
    setReviewVibeTags(['Friendly Staff']);
    setShowReviewModal(true);
  };

  const openEditReviewModal = (rev: Review) => {
    setEditingReview(rev);
    setReviewAuthor(rev.authorName);
    setReviewRating(rev.rating);
    setReviewComment(rev.comment);
    setReviewVibeTags(rev.vibeTags || []);
    setShowReviewModal(true);
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!business || reviewSubmitting) return;
    const author = clampString(reviewAuthor, LIMITS.REVIEW_AUTHOR_MAX);
    const comment = clampString(reviewComment, LIMITS.REVIEW_COMMENT_MAX);
    if (!author || !comment) return;

    setReviewSubmitting(true);
    const reviewId = editingReview ? editingReview.id : generateDocId('rev');
    try {
      if (business.isDemo) {
        await ensureDemoBusinessInFirestore(business.id);
      }

      if (editingReview) {
        await updateDoc(doc(db, 'businesses', business.id, 'reviews', editingReview.id), {
          authorName: author,
          rating: Math.min(5, Math.max(1, Math.round(reviewRating))),
          comment,
          vibeTags: reviewVibeTags.slice(0, 4),
        });
        showToast('Your review was updated');
      } else {
        const payload: Record<string, unknown> = {
          id: reviewId,
          businessId: business.id,
          authorName: author,
          rating: Math.min(5, Math.max(1, Math.round(reviewRating))),
          comment,
          vibeTags: reviewVibeTags.slice(0, 4),
          verifiedOnSite: true,
          isApproved: true,
          createdAt: serverTimestamp(),
        };
        if (user) {
          payload.authorUid = user.uid;
        }
        await setDoc(doc(db, 'businesses', business.id, 'reviews', reviewId), payload);
        showToast('On-site review published live');
      }

      setShowReviewModal(false);
      setEditingReview(null);
      setReviewAuthor('');
      setReviewComment('');
      setReviewRating(5);
      setReviewVibeTags(['Friendly Staff']);
    } catch (err) {
      handleFirestoreError(
        err,
        editingReview ? OperationType.UPDATE : OperationType.CREATE,
        `businesses/${business.id}/reviews/${reviewId}`
      );
    } finally {
      setReviewSubmitting(false);
    }
  };

  const handleDeleteOwnReview = async (rev: Review) => {
    if (!business || !user || rev.authorUid !== user.uid) return;
    try {
      await deleteDoc(doc(db, 'businesses', business.id, 'reviews', rev.id));
      showToast('Your review was removed');
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.DELETE,
        `businesses/${business.id}/reviews/${rev.id}`
      );
    }
  };

  const handleSubmitPrivateFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!business || privateSubmitting) return;
    const label =
      clampString(privateAuthorLabel, LIMITS.REVIEW_AUTHOR_MAX) || 'Walk-in Neighbor';
    const message = clampString(privateMessage, LIMITS.PRIVATE_FEEDBACK_MAX);
    if (!message) return;

    setPrivateSubmitting(true);
    const feedbackId = generateDocId('fb');
    try {
      if (business.isDemo) {
        await ensureDemoBusinessInFirestore(business.id);
      }
      const payload: Record<string, unknown> = {
        id: feedbackId,
        businessId: business.id,
        authorLabel: label,
        message,
        createdAt: serverTimestamp(),
      };
      if (user) {
        payload.authorUid = user.uid;
      }
      await setDoc(
        doc(db, 'businesses', business.id, 'privateFeedback', feedbackId),
        payload
      );
      setShowPrivateModal(false);
      setPrivateAuthorLabel('');
      setPrivateMessage('');
      showToast('Private note sent directly to the shop owner');
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.CREATE,
        `businesses/${business.id}/privateFeedback/${feedbackId}`
      );
    } finally {
      setPrivateSubmitting(false);
    }
  };

  const handleDeletePrivateFeedback = async (fb: PrivateFeedback) => {
    if (!business || !user || fb.authorUid !== user.uid) return;
    try {
      await deleteDoc(doc(db, 'businesses', business.id, 'privateFeedback', fb.id));
      showToast('Private note deleted');
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.DELETE,
        `businesses/${business.id}/privateFeedback/${fb.id}`
      );
    }
  };

  const handleQuickApplySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!business || !applyJob || applySubmitting) return;
    const name = clampString(applicantName, LIMITS.APPLICANT_NAME_MAX);
    const contact = clampString(contactInfo, LIMITS.CONTACT_MAX);
    const avail = clampString(availability, LIMITS.AVAILABILITY_MAX);
    const note = clampString(applicantNote, LIMITS.APPLICATION_NOTE_MAX);
    if (!name || contact.length < 3 || !avail) return;

    setApplySubmitting(true);
    const appId = generateDocId('app');
    try {
      if (business.isDemo) {
        await ensureDemoBusinessInFirestore(business.id);
      }
      await setDoc(
        doc(db, 'businesses', business.id, 'jobs', applyJob.id, 'applications', appId),
        {
          id: appId,
          businessId: business.id,
          jobId: applyJob.id,
          jobTitle: clampString(applyJob.title, LIMITS.JOB_TITLE_MAX),
          applicantName: name,
          contactInfo: contact,
          availability: avail,
          note,
          status: 'new',
          createdAt: serverTimestamp(),
        }
      );
      const submittedTitle = applyJob.title;
      setApplyJob(null);
      setApplicantName('');
      setContactInfo('');
      setApplicantNote('');
      setApplySuccessJobTitle(submittedTitle);
      setTimeout(() => setApplySuccessJobTitle(null), 5000);
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.CREATE,
        `businesses/${business.id}/jobs/${applyJob.id}/applications/${appId}`
      );
    } finally {
      setApplySubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="h-56 sm:h-72 rounded-3xl bg-stone-200 animate-pulse" />
        <div className="h-28 rounded-2xl bg-stone-200 animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-64 rounded-2xl bg-stone-200 animate-pulse" />
          <div className="h-64 rounded-2xl bg-stone-200 animate-pulse" />
        </div>
      </div>
    );
  }

  if (notFound || !business) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16 text-center">
        <div className="bg-white rounded-3xl border border-stone-200 p-8 shadow-sm">
          <Coffee className="w-10 h-10 text-amber-600 mx-auto mb-3" />
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Spot not claimed yet
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            This QR spot ID isn&apos;t registered on Qspot yet. If this is your brick-and-mortar business, you can claim it in minutes.
          </p>
          <button
            type="button"
            onClick={onClaimClick}
            className="mt-6 min-h-[44px] px-6 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors"
          >
            Claim Your Qspot
          </button>
        </div>
      </div>
    );
  }

  const onShiftStaff = staff.filter(
    (s) => s.onShift && !s.optedOut && s.consentApproved !== false
  );
  const approvedReviews = reviews.filter((r) => r.isApproved !== false);
  const activeJobs = jobs.filter((j) => j.isActive);
  const avgRating =
    approvedReviews.length > 0
      ? (
          approvedReviews.reduce((sum, r) => sum + r.rating, 0) / approvedReviews.length
        ).toFixed(1)
      : '5.0';

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 pt-5 pb-16 space-y-6">
      {/* Toast Notification */}
      {toastMsg && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl bg-slate-900 text-white px-4 py-3 text-sm font-medium shadow-lg">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {applySuccessJobTitle && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <Check className="w-5 h-5" />
            </span>
            <div>
              <p className="text-sm font-semibold text-emerald-950">
                Application sent for {applySuccessJobTitle}
              </p>
              <p className="text-xs text-emerald-800">
                The shop owner sees your submission immediately in their Qspot Applicant Inbox.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setApplySuccessJobTitle(null)}
            className="p-1.5 text-emerald-700 hover:text-emerald-950"
            aria-label="Dismiss confirmation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 1. Header & Live Pulse Card */}
      <section className="bg-white rounded-3xl border border-stone-200 overflow-hidden shadow-xs">
        <div className="relative h-48 sm:h-64 w-full bg-slate-900 overflow-hidden">
          {!imageFailed && business.heroImageUrl ? (
            <img
              src={business.heroImageUrl}
              alt={`${business.name} storefront`}
              referrerPolicy="no-referrer"
              onError={() => setImageFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-slate-800 via-slate-900 to-amber-950 flex items-center justify-center">
              <Coffee className="w-12 h-12 text-amber-400/70" />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/35 to-transparent" />
          <div className="absolute bottom-4 left-4 right-4 sm:bottom-6 sm:left-6 sm:right-6 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-amber-300 tracking-wide">
                {business.category}
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-white leading-tight text-balance">
                {business.name}
              </h1>
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border ${
                  business.isOpen
                    ? 'bg-emerald-500/95 text-white border-emerald-400'
                    : 'bg-slate-800/90 text-stone-200 border-slate-600'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-current" aria-hidden="true" />
                {business.isOpen ? 'Open Now' : 'Closed'}
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-white/95 text-slate-900 font-mono-num">
                <Clock className="w-3.5 h-3.5 text-amber-600" />
                Wait: {business.waitTime}
              </span>
            </div>
          </div>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-2">
              <p className="text-sm sm:text-base text-slate-700 leading-relaxed max-w-2xl">
                {business.tagline}
              </p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-slate-400" />
                  {business.address}
                </span>
                <span aria-hidden="true">·</span>
                <span>{business.hours}</span>
              </div>
            </div>

            {business.wifiName && (
              <button
                type="button"
                onClick={handleCopyWifi}
                className="min-h-[44px] px-4 py-2 rounded-full border border-stone-200 bg-stone-50 hover:bg-stone-100 text-left flex items-center gap-2.5 shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
              >
                <Wifi className="w-4 h-4 text-emerald-700 shrink-0" />
                <div className="leading-tight">
                  <span className="block text-[11px] font-medium text-slate-500">
                    Tap to copy Wi-Fi · {business.wifiName}
                  </span>
                  <span className="block text-xs font-semibold text-slate-900 font-mono-num">
                    {copiedWifi ? 'Password Copied' : business.wifiPassword}
                  </span>
                </div>
                {copiedWifi ? (
                  <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                )}
              </button>
            )}
          </div>

          {/* Daily Spotlight Special Banner */}
          {business.dailySpecialTitle && (
            <div className="rounded-2xl bg-amber-50/90 border border-amber-200/90 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800">
                  <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                  <span>Daily Spotlight Special</span>
                </div>
                <h2 className="font-display text-base sm:text-lg font-bold text-slate-900">
                  {business.dailySpecialTitle}
                </h2>
                <p className="text-sm text-slate-700 leading-relaxed">
                  {business.dailySpecialDescription}
                </p>
              </div>
              <span className="self-start sm:self-center px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-semibold whitespace-nowrap shrink-0">
                Available Today
              </span>
            </div>
          )}

          {/* Reciprocal Community Workplace Care Highlight */}
          {business.workplaceCareSummary && (
            <div className="rounded-2xl bg-emerald-50/75 border border-emerald-200/80 p-4 sm:p-5 flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
                <HeartHandshake className="w-5 h-5" />
              </div>
              <div className="space-y-0.5">
                <p className="text-xs font-bold text-emerald-950">
                  How {business.name} Supports Their Team
                </p>
                <p className="text-sm text-emerald-950/90 leading-relaxed">
                  {business.workplaceCareSummary}
                </p>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Main 2-Column Content Grid on Desktop, Single Stack on Mobile */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column (7 cols): Live Verified Reviews & Vibe Reactions + Local Job Board */}
        <div className="lg:col-span-7 space-y-6">
          {/* 2. Live Verified Reviews & Vibe Reactions */}
          <section className="bg-white rounded-3xl border border-stone-200 p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900">
                  Live Walk-In Pulse &amp; Reviews
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 font-mono-num">
                  {avgRating} average · {approvedReviews.length} approved on-site reviews
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPrivateAuthorLabel(
                      user?.displayName ? user.displayName.split(' ')[0] : ''
                    );
                    setShowPrivateModal(true);
                  }}
                  className="min-h-[42px] px-3.5 py-2 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                >
                  <Lock className="w-3.5 h-3.5 text-slate-500" />
                  <span>Private Note</span>
                </button>
                <button
                  type="button"
                  onClick={openNewReviewModal}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                >
                  <MessageSquarePlus className="w-4 h-4" />
                  <span>Post On-Site Review</span>
                </button>
              </div>
            </div>

            {/* Optional Customer Sign-In Bar */}
            <div className="rounded-2xl bg-stone-50 border border-stone-200/80 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              {user ? (
                <>
                  <span className="text-slate-700">
                    Signed in as{' '}
                    <strong className="text-slate-900">
                      {user.displayName || user.email}
                    </strong>{' '}
                    — you can edit or delete your own submissions.
                  </span>
                  <button
                    type="button"
                    onClick={() => logout()}
                    className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 font-semibold"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign out</span>
                  </button>
                </>
              ) : (
                <>
                  <span className="text-slate-600">
                    No sign-up needed to browse or post. Optional sign-in lets you edit or remove your reviews later.
                  </span>
                  <button
                    type="button"
                    disabled={authPending}
                    onClick={handleOptionalCustomerSignIn}
                    className="inline-flex items-center gap-1.5 text-amber-800 hover:text-amber-950 font-semibold whitespace-nowrap shrink-0"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>{authPending ? 'Signing in...' : 'Optional Google Sign-In'}</span>
                  </button>
                </>
              )}
            </div>

            {/* Tappable Vibe Reaction Pills */}
            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-500">
                Tap a vibe to share what stands out right now
              </p>
              <div className="flex flex-wrap gap-2">
                {VIBE_OPTIONS.map((vibe) => {
                  const count = business.vibeCounts?.[vibe.key] ?? 0;
                  const active = Boolean(tappedVibes[vibe.key]);
                  return (
                    <button
                      key={vibe.key}
                      type="button"
                      disabled={vibePending === vibe.key || active}
                      onClick={() => handleTapVibe(vibe.key)}
                      className={`min-h-[40px] px-3.5 py-2 rounded-full text-xs font-semibold border inline-flex items-center gap-2 transition-all active:scale-95 ${
                        active
                          ? 'bg-amber-100 border-amber-300 text-amber-950'
                          : 'bg-stone-50 border-stone-200 text-slate-800 hover:border-amber-300 hover:bg-amber-50/60'
                      }`}
                    >
                      <span>{vibe.label}</span>
                      <span className="font-mono-num text-[11px] px-1.5 py-0.5 rounded-full bg-white border border-stone-200 text-slate-700">
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Real-Time Review Feed */}
            <div className="divide-y divide-stone-100">
              {approvedReviews.length === 0 ? (
                <p className="py-6 text-sm text-slate-500 text-center">
                  No walk-in reviews posted yet. Be the first visitor to share today&apos;s vibe.
                </p>
              ) : (
                approvedReviews.map((rev) => {
                  const isOwnReview = Boolean(user && rev.authorUid === user.uid);
                  return (
                    <article key={rev.id} className="py-4 first:pt-2 last:pb-0 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-slate-900">
                            {rev.authorName}
                          </span>
                          <span className="text-xs text-emerald-700 font-medium">
                            · Verified On-Site
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          {isOwnReview && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditReviewModal(rev)}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-stone-100"
                                aria-label="Edit your review"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteOwnReview(rev)}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50"
                                aria-label="Delete your review"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                          <span className="text-xs text-slate-400 font-mono-num">
                            {formatRelativeTime(rev.createdAt)}
                          </span>
                        </div>
                      </div>
                      <div
                        className="flex items-center gap-1"
                        aria-label={`${rev.rating} out of 5 stars`}
                      >
                        {[1, 2, 3, 4, 5].map((star) => (
                          <Star
                            key={star}
                            className={`w-3.5 h-3.5 ${
                              star <= rev.rating
                                ? 'text-amber-500 fill-amber-500'
                                : 'text-stone-200 fill-stone-200'
                            }`}
                          />
                        ))}
                      </div>
                      <p className="text-sm text-slate-700 leading-relaxed">{rev.comment}</p>
                      {rev.vibeTags && rev.vibeTags.length > 0 && (
                        <p className="text-xs text-slate-500">
                          {rev.vibeTags.join(' · ')}
                        </p>
                      )}
                    </article>
                  );
                })
              )}
            </div>

            {/* Signed-in Customer's Own Private Feedback History */}
            {user && myPrivateFeedback.length > 0 && (
              <div className="pt-4 border-t border-stone-200 space-y-2.5">
                <p className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-slate-500" />
                  <span>Your Private Notes Sent to {business.name} (Never Public)</span>
                </p>
                <div className="space-y-2">
                  {myPrivateFeedback.map((fb) => (
                    <div
                      key={fb.id}
                      className="rounded-xl bg-stone-50 border border-stone-200 p-3 flex items-start justify-between gap-3 text-xs"
                    >
                      <div className="space-y-0.5">
                        <p className="text-slate-700 leading-relaxed">{fb.message}</p>
                        <p className="text-[11px] text-slate-400 font-mono-num">
                          Sent {formatRelativeTime(fb.createdAt)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeletePrivateFeedback(fb)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600"
                        aria-label="Delete private note"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* 4. Local Job Board */}
          <section className="bg-white rounded-3xl border border-stone-200 p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 flex items-center gap-2">
                  <Briefcase className="w-5 h-5 text-amber-600" />
                  <span>Local Job Board</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Open roles at {business.name} · No resume upload needed
                </p>
              </div>
              <span className="text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full font-mono-num">
                {activeJobs.length} Open
              </span>
            </div>

            {business.tier === 'starter' ? (
              <div className="rounded-2xl bg-stone-50 border border-stone-200 p-4 text-sm text-slate-600">
                Hiring inquiries are handled in-person at the counter.
              </div>
            ) : activeJobs.length === 0 ? (
              <div className="rounded-2xl bg-stone-50 border border-stone-200 p-5 text-center text-sm text-slate-500">
                No open shifts listed right now. Check back soon!
              </div>
            ) : (
              <div className="space-y-3">
                {activeJobs.map((job) => (
                  <div
                    key={job.id}
                    className="rounded-2xl border border-stone-200 bg-stone-50/70 p-4 space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                      <div>
                        <h3 className="font-display text-base font-bold text-slate-900">
                          {job.title}
                        </h3>
                        <p className="text-xs text-slate-600 mt-0.5">
                          <span className="font-mono-num font-semibold text-emerald-800">
                            {job.payRange}
                          </span>
                          <span aria-hidden="true"> · </span>
                          <span>{job.schedule}</span>
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setApplyJob(job)}
                        className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                      >
                        60-Sec Quick Apply
                      </button>
                    </div>
                    {job.description && (
                      <p className="text-sm text-slate-600 leading-relaxed">
                        {job.description}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right Column (5 cols): Who's Working (Voluntary Employee-Approved Roster) */}
        <aside className="lg:col-span-5 space-y-6">
          <section className="bg-white rounded-3xl border border-stone-200 p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 flex items-center gap-2">
                  <Users className="w-5 h-5 text-emerald-700" />
                  <span>Who&apos;s Working</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Voluntary, employee-approved team profiles on shift
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 font-mono-num">
                {onShiftStaff.length} On Shift
              </span>
            </div>

            {business.tier === 'starter' ? (
              <div className="rounded-2xl bg-stone-50 border border-stone-200 p-4 text-sm text-slate-600">
                Live staff shift roster is available on Growth and Multi-Spot Pro storefronts.
              </div>
            ) : onShiftStaff.length === 0 ? (
              <div className="rounded-2xl bg-stone-50 border border-stone-200 p-5 text-center text-sm text-slate-500">
                No participating team members are checked in on shift right now.
              </div>
            ) : (
              <div className="space-y-3">
                {onShiftStaff.map((member) => {
                  const sent = Boolean(kudosSentIds[member.id]);
                  const safeTip =
                    member.tipUrl && isSafeHttpUrl(member.tipUrl) ? member.tipUrl : '';
                  return (
                    <div
                      key={member.id}
                      className="rounded-2xl border border-stone-200 bg-stone-50/70 p-4 space-y-3"
                    >
                      <div className="flex items-start gap-3">
                        <div className="w-11 h-11 rounded-full bg-slate-900 text-amber-300 font-display font-bold text-sm flex items-center justify-center shrink-0">
                          {getInitials(member.firstName)}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="font-display text-base font-bold text-slate-900 truncate">
                              {member.firstName}
                            </h3>
                            <span className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full shrink-0">
                              On Shift
                            </span>
                          </div>
                          <p className="text-xs font-medium text-slate-600">{member.role}</p>
                          {member.askMeAbout && (
                            <p className="mt-2 text-xs text-slate-700 bg-white border border-stone-200/80 rounded-xl px-3 py-2 leading-relaxed">
                              <span className="font-semibold text-slate-900">
                                Ask me about:{' '}
                              </span>
                              {member.askMeAbout}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          disabled={kudosPendingId === member.id}
                          onClick={() => handleSendKudos(member)}
                          className={`flex-1 min-h-[42px] px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 border transition-all active:scale-95 ${
                            sent
                              ? 'bg-amber-100 border-amber-300 text-amber-950'
                              : 'bg-white border-stone-200 text-slate-900 hover:bg-amber-50 hover:border-amber-300'
                          }`}
                        >
                          <Heart
                            className={`w-3.5 h-3.5 ${
                              sent ? 'text-amber-600 fill-amber-600' : 'text-amber-600'
                            }`}
                          />
                          <span>{sent ? 'Kudos Sent' : 'Send Kudos'}</span>
                          <span className="font-mono-num text-slate-600">
                            ({member.kudosCount})
                          </span>
                        </button>

                        {safeTip && (
                          <a
                            href={safeTip}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                          >
                            <span>Tip {member.firstName}</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {onNavigate && (
              <div className="pt-2 border-t border-stone-100">
                <button
                  type="button"
                  onClick={() =>
                    onNavigate(`/participate?biz=${encodeURIComponent(business.id)}`)
                  }
                  className="text-xs font-semibold text-emerald-800 hover:underline"
                >
                  Work at {business.name}? Manage your voluntary profile or opt out &rarr;
                </button>
              </div>
            )}
          </section>

          {/* Owner CTA Card */}
          <div className="rounded-3xl bg-slate-900 text-white p-5 sm:p-6 space-y-3">
            <p className="text-xs font-semibold text-amber-400">Powered by Qspot</p>
            <h3 className="font-display text-lg font-bold leading-snug">
              Own a local cafe, shop, or studio?
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Launch your scannable QR storefront with live wait times, voluntary team kudos, and 60-second hiring.
            </p>
            <button
              type="button"
              onClick={onClaimClick}
              className="w-full min-h-[44px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-bold transition-colors"
            >
              Preview Plans &amp; Claim Storefront
            </button>
          </div>
        </aside>
      </div>

      {/* Post / Edit On-Site Review Modal */}
      {showReviewModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
          onClick={() => setShowReviewModal(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-white border border-stone-200 p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900">
                {editingReview ? 'Edit Your Review' : 'Post On-Site Review'}
              </h3>
              <button
                type="button"
                onClick={() => setShowReviewModal(false)}
                className="p-2 rounded-lg text-slate-400 hover:text-slate-700"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitReview} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Your First Name or Nickname
                </label>
                <input
                  type="text"
                  required
                  maxLength={LIMITS.REVIEW_AUTHOR_MAX}
                  value={reviewAuthor}
                  onChange={(e) => setReviewAuthor(e.target.value)}
                  placeholder="e.g., Jordan L."
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-stone-200 bg-stone-50 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Rating
                </label>
                <div className="flex items-center gap-2">
                  {[1, 2, 3, 4, 5].map((num) => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => setReviewRating(num)}
                      className="min-w-[44px] min-h-[44px] rounded-xl border border-stone-200 flex items-center justify-center hover:bg-amber-50 transition-colors"
                      aria-label={`Rate ${num} stars`}
                    >
                      <Star
                        className={`w-5 h-5 ${
                          num <= reviewRating
                            ? 'text-amber-500 fill-amber-500'
                            : 'text-stone-300'
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Vibe Tags (Optional)
                </label>
                <div className="flex flex-wrap gap-2">
                  {VIBE_OPTIONS.map((v) => {
                    const selected = reviewVibeTags.includes(v.label);
                    return (
                      <button
                        key={v.key}
                        type="button"
                        onClick={() =>
                          setReviewVibeTags((prev) =>
                            selected
                              ? prev.filter((t) => t !== v.label)
                              : prev.length < 4
                              ? [...prev, v.label]
                              : prev
                          )
                        }
                        className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                          selected
                            ? 'bg-amber-100 border-amber-300 text-amber-950'
                            : 'bg-stone-50 border-stone-200 text-slate-600'
                        }`}
                      >
                        {v.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  How was your visit?
                </label>
                <textarea
                  required
                  rows={3}
                  maxLength={LIMITS.REVIEW_COMMENT_MAX}
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  placeholder="Share a quick note about the drinks, service, or atmosphere..."
                  className="w-full p-3.5 rounded-xl border border-stone-200 bg-stone-50 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <button
                type="submit"
                disabled={reviewSubmitting}
                className="w-full min-h-[46px] rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Send className="w-4 h-4" />
                <span>
                  {reviewSubmitting
                    ? 'Saving...'
                    : editingReview
                    ? 'Save Review Changes'
                    : 'Publish Live Review'}
                </span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Send Private Feedback Modal (Never Auto-Published) */}
      {showPrivateModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
          onClick={() => setShowPrivateModal(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-white border border-stone-200 p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900">
                Send Private Note to Owner
              </h3>
              <button
                type="button"
                onClick={() => setShowPrivateModal(false)}
                className="p-2 rounded-lg text-slate-400 hover:text-slate-700"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-950 flex items-start gap-2">
              <Lock className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <span>
                Private submissions are delivered directly to the business owner&apos;s inbox and are never auto-published to public feeds.
              </span>
            </div>

            <form onSubmit={handleSubmitPrivateFeedback} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Your Name or Nickname (Optional)
                </label>
                <input
                  type="text"
                  maxLength={LIMITS.REVIEW_AUTHOR_MAX}
                  value={privateAuthorLabel}
                  onChange={(e) => setPrivateAuthorLabel(e.target.value)}
                  placeholder="Walk-in Neighbor"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-stone-200 bg-stone-50 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Private Feedback or Suggestion
                </label>
                <textarea
                  required
                  rows={4}
                  maxLength={LIMITS.PRIVATE_FEEDBACK_MAX}
                  value={privateMessage}
                  onChange={(e) => setPrivateMessage(e.target.value)}
                  placeholder="Share constructive feedback, accessibility requests, or an appreciation note privately..."
                  className="w-full p-3.5 rounded-xl border border-stone-200 bg-stone-50 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <button
                type="submit"
                disabled={privateSubmitting}
                className="w-full min-h-[46px] rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Send className="w-4 h-4" />
                <span>{privateSubmitting ? 'Sending Privately...' : 'Send Private Note'}</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* 60-Sec Quick Apply Slide-Up Drawer */}
      {applyJob && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-sm sm:p-4"
          onClick={() => setApplyJob(null)}
        >
          <div
            className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-white border border-stone-200 p-6 shadow-2xl max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1.5 bg-stone-300 rounded-full mx-auto mb-4 sm:hidden" />
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-amber-700">60-Sec Quick Apply</p>
                <h3 className="font-display text-lg font-bold text-slate-900">
                  {applyJob.title}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {business.name} · <span className="font-mono-num">{applyJob.payRange}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setApplyJob(null)}
                className="p-2 rounded-lg text-slate-400 hover:text-slate-700"
                aria-label="Close drawer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleQuickApplySubmit} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Full Name or Preferred Name
                </label>
                <input
                  type="text"
                  required
                  maxLength={LIMITS.APPLICANT_NAME_MAX}
                  value={applicantName}
                  onChange={(e) => setApplicantName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-stone-200 bg-stone-50 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Phone Number or Email
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={LIMITS.CONTACT_MAX}
                  value={contactInfo}
                  onChange={(e) => setContactInfo(e.target.value)}
                  placeholder="(555) 234-8910 or alex@example.com"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-stone-200 bg-stone-50 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Availability
                </label>
                <select
                  value={availability}
                  onChange={(e) => setAvailability(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-stone-200 bg-stone-50 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                >
                  <option value="Weekdays & Weekends (Flexible)">
                    Weekdays &amp; Weekends (Flexible)
                  </option>
                  <option value="Morning Shifts (6am – 2pm)">
                    Morning Shifts (6am – 2pm)
                  </option>
                  <option value="Afternoon / Evening Shifts">
                    Afternoon / Evening Shifts
                  </option>
                  <option value="Weekends Only">Weekends Only</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Short Intro Note
                </label>
                <textarea
                  rows={3}
                  maxLength={LIMITS.APPLICATION_NOTE_MAX}
                  value={applicantNote}
                  onChange={(e) => setApplicantNote(e.target.value)}
                  placeholder="Tell the owner why you love this spot or any relevant experience..."
                  className="w-full p-3.5 rounded-xl border border-stone-200 bg-stone-50 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <button
                type="submit"
                disabled={applySubmitting}
                className="w-full min-h-[48px] rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Send className="w-4 h-4" />
                <span>
                  {applySubmitting ? 'Submitting...' : 'Submit 60-Sec Application'}
                </span>
              </button>
            </form>
          </div>
        </div>
      )}
    </main>
  );
};
