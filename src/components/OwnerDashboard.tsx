import React, { useEffect, useRef, useState } from 'react';
import {
  Briefcase,
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Heart,
  Inbox,
  Lock,
  MessageSquare,
  Plus,
  Printer,
  QrCode,
  Save,
  ShieldCheck,
  Store,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import QRCode from 'qrcode';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import {
  db,
  handleFirestoreError,
  isOfflineFirestoreError,
  OperationType,
} from '../lib/firebase';
import { clampString, generateDocId, LIMITS, sanitizeId } from '../lib/validation';
import type {
  ActivePlanTier,
  ApplicationStatus,
  Business,
  EmployeeInvite,
  JobApplication,
  JobPosting,
  PrivateFeedback,
  Review,
  StaffMember,
  WaitTimeOption,
} from '../types/qspot';

interface OwnerDashboardProps {
  onNavigate: (path: string) => void;
}

type DashboardTab = 'storefront' | 'team' | 'jobs' | 'feedback' | 'qr';

const WAIT_OPTIONS: WaitTimeOption[] = ['No Wait', '5–10 min', '15–20 min', '25+ min'];

const TIER_LABEL: Record<ActivePlanTier, string> = {
  starter: 'Starter Spot ($19/mo)',
  growth: 'Growth Spot ($49/mo)',
  pro: 'Multi-Spot Pro ($99/mo)',
};

export const OwnerDashboard: React.FC<OwnerDashboardProps> = ({ onNavigate }) => {
  const { authReady, user, userProfile, profileLoading, refreshUserProfile } = useAuth();

  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [selectedBizId, setSelectedBizId] = useState<string>('');
  const [bizLoading, setBizLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<DashboardTab>('storefront');
  const [toast, setToast] = useState<string | null>(null);

  // Storefront Editor form state
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [tagline, setTagline] = useState('');
  const [address, setAddress] = useState('');
  const [hours, setHours] = useState('');
  const [isOpen, setIsOpen] = useState(true);
  const [isPublished, setIsPublished] = useState(true);
  const [waitTime, setWaitTime] = useState<WaitTimeOption>('No Wait');
  const [wifiName, setWifiName] = useState('');
  const [wifiPassword, setWifiPassword] = useState('');
  const [dailySpecialTitle, setDailySpecialTitle] = useState('');
  const [dailySpecialDescription, setDailySpecialDescription] = useState('');
  const [workplaceCareSummary, setWorkplaceCareSummary] = useState('');
  const [savingStorefront, setSavingStorefront] = useState(false);

  // Add Location modal (Multi-Spot Pro)
  const [showAddLocation, setShowAddLocation] = useState(false);
  const [newLocName, setNewLocName] = useState('');
  const [newLocCategory, setNewLocCategory] = useState('Specialty Coffee');
  const [newLocAddress, setNewLocAddress] = useState('');
  const [creatingLocation, setCreatingLocation] = useState(false);

  // Team Invites & Consented Roster
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [invitesList, setInvitesList] = useState<EmployeeInvite[]>([]);
  const [inviteRoleInput, setInviteRoleInput] = useState('');
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [copiedInviteId, setCopiedInviteId] = useState<string | null>(null);

  // Jobs & Applicant Inbox
  const [jobsList, setJobsList] = useState<JobPosting[]>([]);
  const [applications, setApplications] = useState<JobApplication[]>([]);
  const [newJobTitle, setNewJobTitle] = useState('');
  const [newJobPay, setNewJobPay] = useState('');
  const [newJobSchedule, setNewJobSchedule] = useState('');
  const [newJobDesc, setNewJobDesc] = useState('');
  const [addingJob, setAddingJob] = useState(false);
  const [jobError, setJobError] = useState<string | null>(null);

  // Private Feedback & Public Reviews Moderation
  const [privateFeedbackList, setPrivateFeedbackList] = useState<PrivateFeedback[]>([]);
  const [reviewsList, setReviewsList] = useState<Review[]>([]);

  // QR Generator
  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3000);
  };

  // Load owned businesses for this user
  useEffect(() => {
    if (!authReady || !user || userProfile?.subscriptionStatus !== 'active') {
      setBizLoading(false);
      return;
    }

    const q = query(
      collection(db, 'businesses'),
      where('ownerId', '==', user.uid),
      limit(10)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Business);
        setBusinesses(list);
        if (list.length > 0) {
          setSelectedBizId((prev) =>
            prev && list.some((b) => b.id === prev) ? prev : list[0].id
          );
        }
        setBizLoading(false);
      },
      (err) => {
        if (isOfflineFirestoreError(err)) {
          setBizLoading(false);
          return;
        }
        handleFirestoreError(err, OperationType.LIST, 'businesses');
      }
    );

    return unsub;
  }, [authReady, user?.uid, userProfile?.subscriptionStatus]);

  const currentBusiness = businesses.find((b) => b.id === selectedBizId) || null;

  // Populate editor fields when selected business changes
  useEffect(() => {
    if (!currentBusiness) return;
    setName(currentBusiness.name);
    setCategory(currentBusiness.category);
    setTagline(currentBusiness.tagline);
    setAddress(currentBusiness.address);
    setHours(currentBusiness.hours);
    setIsOpen(currentBusiness.isOpen);
    setIsPublished(currentBusiness.isPublished !== false);
    setWaitTime(currentBusiness.waitTime);
    setWifiName(currentBusiness.wifiName);
    setWifiPassword(currentBusiness.wifiPassword);
    setDailySpecialTitle(currentBusiness.dailySpecialTitle);
    setDailySpecialDescription(currentBusiness.dailySpecialDescription);
    setWorkplaceCareSummary(currentBusiness.workplaceCareSummary || '');
  }, [currentBusiness?.id, currentBusiness?.updatedAt]);

  // Subscribe to staff, invites, jobs, privateFeedback, and reviews for selected business
  useEffect(() => {
    if (!currentBusiness) return;

    const staffQ = query(
      collection(db, 'businesses', currentBusiness.id, 'staff'),
      limit(50)
    );
    const unsubStaff = onSnapshot(
      staffQ,
      (snap) => {
        setStaffList(snap.docs.map((d) => d.data() as StaffMember));
      },
      (err) => {
        if (isOfflineFirestoreError(err)) return;
        handleFirestoreError(
          err,
          OperationType.LIST,
          `businesses/${currentBusiness.id}/staff`
        );
      }
    );

    const invitesQ = query(
      collection(db, 'businesses', currentBusiness.id, 'invites'),
      orderBy('createdAt', 'desc'),
      limit(25)
    );
    const unsubInvites = onSnapshot(
      invitesQ,
      (snap) => {
        setInvitesList(snap.docs.map((d) => d.data() as EmployeeInvite));
      },
      (err) => {
        if (isOfflineFirestoreError(err)) return;
        handleFirestoreError(
          err,
          OperationType.LIST,
          `businesses/${currentBusiness.id}/invites`
        );
      }
    );

    const jobsQ = query(
      collection(db, 'businesses', currentBusiness.id, 'jobs'),
      orderBy('createdAt', 'desc'),
      limit(30)
    );
    const unsubJobs = onSnapshot(
      jobsQ,
      (snap) => {
        setJobsList(snap.docs.map((d) => d.data() as JobPosting));
      },
      (err) => {
        if (isOfflineFirestoreError(err)) return;
        handleFirestoreError(
          err,
          OperationType.LIST,
          `businesses/${currentBusiness.id}/jobs`
        );
      }
    );

    const feedbackQ = query(
      collection(db, 'businesses', currentBusiness.id, 'privateFeedback'),
      orderBy('createdAt', 'desc'),
      limit(30)
    );
    const unsubFeedback = onSnapshot(
      feedbackQ,
      (snap) => {
        setPrivateFeedbackList(snap.docs.map((d) => d.data() as PrivateFeedback));
      },
      (err) => {
        if (isOfflineFirestoreError(err)) return;
        handleFirestoreError(
          err,
          OperationType.LIST,
          `businesses/${currentBusiness.id}/privateFeedback`
        );
      }
    );

    const reviewsQ = query(
      collection(db, 'businesses', currentBusiness.id, 'reviews'),
      orderBy('createdAt', 'desc'),
      limit(30)
    );
    const unsubReviews = onSnapshot(
      reviewsQ,
      (snap) => {
        setReviewsList(snap.docs.map((d) => d.data() as Review));
      },
      (err) => {
        if (isOfflineFirestoreError(err)) return;
        handleFirestoreError(
          err,
          OperationType.LIST,
          `businesses/${currentBusiness.id}/reviews`
        );
      }
    );

    return () => {
      unsubStaff();
      unsubInvites();
      unsubJobs();
      unsubFeedback();
      unsubReviews();
    };
  }, [currentBusiness?.id]);

  // Subscribe to applications for active business jobs
  useEffect(() => {
    if (!currentBusiness || jobsList.length === 0) {
      setApplications([]);
      return;
    }

    const unsubs: Array<() => void> = [];
    const appsByJob: Record<string, JobApplication[]> = {};

    for (const job of jobsList) {
      const appQ = query(
        collection(db, 'businesses', currentBusiness.id, 'jobs', job.id, 'applications'),
        orderBy('createdAt', 'desc'),
        limit(25)
      );
      const u = onSnapshot(
        appQ,
        (snap) => {
          appsByJob[job.id] = snap.docs.map((d) => d.data() as JobApplication);
          const merged = Object.values(appsByJob).flat();
          setApplications(merged);
        },
        (err) => {
          if (isOfflineFirestoreError(err)) return;
          handleFirestoreError(
            err,
            OperationType.LIST,
            `businesses/${currentBusiness.id}/jobs/${job.id}/applications`
          );
        }
      );
      unsubs.push(u);
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [currentBusiness?.id, jobsList.map((j) => j.id).join(',')]);

  // Render QR code when business or QR tab is active
  const spotUrl = currentBusiness
    ? `${window.location.origin}/spot/${currentBusiness.id}`
    : '';

  useEffect(() => {
    if (!spotUrl) return;
    QRCode.toDataURL(spotUrl, {
      width: 520,
      margin: 2,
      color: {
        dark: '#0F172A',
        light: '#FFFFFF',
      },
      errorCorrectionLevel: 'H',
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => {});

    if (qrCanvasRef.current) {
      QRCode.toCanvas(
        qrCanvasRef.current,
        spotUrl,
        {
          width: 260,
          margin: 2,
          color: { dark: '#0F172A', light: '#FFFFFF' },
          errorCorrectionLevel: 'H',
        },
        () => {}
      );
    }
  }, [spotUrl, activeTab]);

  // Protection Checks
  if (!authReady || profileLoading || bizLoading) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-6">
        <div className="h-20 rounded-2xl bg-stone-200 animate-pulse" />
        <div className="h-96 rounded-3xl bg-stone-200 animate-pulse" />
      </div>
    );
  }

  if (!user || userProfile?.subscriptionStatus !== 'active') {
    return (
      <div className="max-w-lg mx-auto px-4 py-16">
        <div className="bg-white rounded-3xl border border-stone-200 p-8 text-center shadow-xs space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700 mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Active Subscription Required
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            The Business Owner Dashboard is available to verified storefronts with an active Qspot subscription.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/claim')}
            className="w-full min-h-[46px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold transition-colors"
          >
            View Plans &amp; Complete Onboarding
          </button>
        </div>
      </div>
    );
  }

  const activeTier: ActivePlanTier =
    userProfile.subscriptionTier === 'growth' || userProfile.subscriptionTier === 'pro'
      ? userProfile.subscriptionTier
      : 'starter';

  const canManageTeam = activeTier === 'growth' || activeTier === 'pro';
  const maxStaff = activeTier === 'pro' ? Infinity : activeTier === 'growth' ? 15 : 0;
  const canManageJobs = activeTier === 'growth' || activeTier === 'pro';
  const maxActiveJobs = activeTier === 'pro' ? Infinity : activeTier === 'growth' ? 3 : 0;
  const isPro = activeTier === 'pro';

  const approvedStaffCount = staffList.filter(
    (s) => s.consentApproved !== false && !s.optedOut
  ).length;

  const handleSaveStorefront = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentBusiness || savingStorefront) return;
    setSavingStorefront(true);
    try {
      await updateDoc(doc(db, 'businesses', currentBusiness.id), {
        name: clampString(name, LIMITS.BUSINESS_NAME_MAX) || currentBusiness.name,
        category: clampString(category, LIMITS.CATEGORY_MAX) || currentBusiness.category,
        tagline: clampString(tagline, LIMITS.TAGLINE_MAX),
        address: clampString(address, LIMITS.ADDRESS_MAX),
        hours: clampString(hours, LIMITS.HOURS_MAX),
        isOpen,
        isPublished,
        waitTime,
        wifiName: clampString(wifiName, LIMITS.WIFI_MAX),
        wifiPassword: clampString(wifiPassword, LIMITS.WIFI_MAX),
        dailySpecialTitle: clampString(dailySpecialTitle, LIMITS.SPECIAL_TITLE_MAX),
        dailySpecialDescription: clampString(dailySpecialDescription, LIMITS.SPECIAL_DESC_MAX),
        workplaceCareSummary: clampString(workplaceCareSummary, LIMITS.WORKPLACE_CARE_MAX),
        updatedAt: serverTimestamp(),
      });
      showToast('Storefront details updated live');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `businesses/${currentBusiness.id}`);
    } finally {
      setSavingStorefront(false);
    }
  };

  const handleAddLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isPro || creatingLocation) return;
    const cleanName = clampString(newLocName, LIMITS.BUSINESS_NAME_MAX);
    if (!cleanName) return;

    setCreatingLocation(true);
    const newId = sanitizeId(`${cleanName}-${Date.now().toString(36).slice(-4)}`);
    try {
      await setDoc(doc(db, 'businesses', newId), {
        id: newId,
        ownerId: user.uid,
        name: cleanName,
        category: clampString(newLocCategory, LIMITS.CATEGORY_MAX) || 'Local Shop',
        tagline: 'Welcome! Scan our QR code for live wait times, specials, and team updates.',
        address: clampString(newLocAddress, LIMITS.ADDRESS_MAX),
        hours: 'Mon–Sun 8:00am – 6:00pm',
        isOpen: true,
        isPublished: true,
        waitTime: 'No Wait',
        wifiName: 'Guest_WiFi',
        wifiPassword: 'welcome2026',
        dailySpecialTitle: 'Today’s Spotlight',
        dailySpecialDescription: 'Ask your server about today’s seasonal feature.',
        workplaceCareSummary: 'Fair pay transparency, supportive scheduling, and 100% voluntary employee participation.',
        heroImageUrl: '/src/assets/images/spot_bakery_hero_1796590479902.jpg',
        vibeCounts: { greatMusic: 0, fastService: 0, cozyVibes: 0, friendlyStaff: 0 },
        tier: activeTier,
        isDemo: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const userSnap = await getDoc(doc(db, 'users', user.uid));
      const existingIds = ((userSnap.data()?.businessIds as string[]) || []).slice(0, 9);
      await updateDoc(doc(db, 'users', user.uid), {
        businessIds: [...existingIds, newId],
        updatedAt: serverTimestamp(),
      });
      await refreshUserProfile();

      setSelectedBizId(newId);
      setNewLocName('');
      setNewLocAddress('');
      setShowAddLocation(false);
      showToast(`${cleanName} location created`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `businesses/${newId}`);
    } finally {
      setCreatingLocation(false);
    }
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentBusiness || !canManageTeam || creatingInvite) return;
    if (approvedStaffCount >= maxStaff) {
      showToast('Staff limit reached for Growth Spot. Upgrade to Multi-Spot Pro for unlimited staff.');
      return;
    }

    setCreatingInvite(true);
    const inviteId = generateDocId('inv');
    try {
      await setDoc(doc(db, 'businesses', currentBusiness.id, 'invites', inviteId), {
        id: inviteId,
        businessId: currentBusiness.id,
        businessName: clampString(currentBusiness.name, LIMITS.BUSINESS_NAME_MAX),
        suggestedRole: clampString(inviteRoleInput, LIMITS.STAFF_ROLE_MAX),
        status: 'open',
        createdAt: serverTimestamp(),
      });
      setInviteRoleInput('');
      showToast('Participation invite created — share the link with your employee');
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.CREATE,
        `businesses/${currentBusiness.id}/invites/${inviteId}`
      );
    } finally {
      setCreatingInvite(false);
    }
  };

  const handleCopyInviteLink = async (inv: EmployeeInvite) => {
    if (!currentBusiness) return;
    const link = `${window.location.origin}/participate?biz=${encodeURIComponent(
      currentBusiness.id
    )}&invite=${encodeURIComponent(inv.id)}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopiedInviteId(inv.id);
      showToast('Employee invite link copied');
      setTimeout(() => setCopiedInviteId(null), 2500);
    } catch {
      showToast(`Invite Code: ${inv.id}`);
    }
  };

  const handleRevokeInvite = async (inv: EmployeeInvite) => {
    if (!currentBusiness || inv.status !== 'open') return;
    try {
      await updateDoc(doc(db, 'businesses', currentBusiness.id, 'invites', inv.id), {
        status: 'revoked',
      });
      showToast('Invitation revoked');
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.UPDATE,
        `businesses/${currentBusiness.id}/invites/${inv.id}`
      );
    }
  };

  const handleToggleShift = async (member: StaffMember) => {
    if (!currentBusiness) return;
    if (member.optedOut || member.consentApproved === false) {
      showToast('Cannot toggle shift: employee has withdrawn consent.');
      return;
    }
    try {
      await updateDoc(doc(db, 'businesses', currentBusiness.id, 'staff', member.id), {
        onShift: !member.onShift,
      });
      showToast(`${member.firstName} is now ${!member.onShift ? 'On Shift' : 'Off Shift'}`);
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.UPDATE,
        `businesses/${currentBusiness.id}/staff/${member.id}`
      );
    }
  };

  const handleDeleteStaff = async (member: StaffMember) => {
    if (!currentBusiness) return;
    try {
      await deleteDoc(doc(db, 'businesses', currentBusiness.id, 'staff', member.id));
      showToast(`Removed ${member.firstName}`);
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.DELETE,
        `businesses/${currentBusiness.id}/staff/${member.id}`
      );
    }
  };

  const handleToggleReviewApproval = async (rev: Review) => {
    if (!currentBusiness) return;
    const nextApproved = rev.isApproved === false;
    try {
      await updateDoc(doc(db, 'businesses', currentBusiness.id, 'reviews', rev.id), {
        isApproved: nextApproved,
      });
      showToast(nextApproved ? 'Review approved for public display' : 'Review hidden from public feed');
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.UPDATE,
        `businesses/${currentBusiness.id}/reviews/${rev.id}`
      );
    }
  };

  const handleDeletePrivateFeedback = async (fb: PrivateFeedback) => {
    if (!currentBusiness) return;
    try {
      await deleteDoc(doc(db, 'businesses', currentBusiness.id, 'privateFeedback', fb.id));
      showToast('Private note archived/deleted');
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.DELETE,
        `businesses/${currentBusiness.id}/privateFeedback/${fb.id}`
      );
    }
  };

  const activeJobCount = jobsList.filter((j) => j.isActive).length;

  const handleCreateJob = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentBusiness || !canManageJobs || addingJob) return;
    setJobError(null);

    if (activeJobCount >= maxActiveJobs) {
      setJobError(
        'Growth Spot allows up to 3 active job listings. Pause an existing listing or upgrade to Multi-Spot Pro for unlimited roles.'
      );
      return;
    }

    const title = clampString(newJobTitle, LIMITS.JOB_TITLE_MAX);
    const payRange = clampString(newJobPay, LIMITS.JOB_PAY_MAX);
    const schedule = clampString(newJobSchedule, LIMITS.JOB_SCHEDULE_MAX);
    if (!title || !payRange || !schedule) return;

    setAddingJob(true);
    const jobId = generateDocId('job');
    try {
      await setDoc(doc(db, 'businesses', currentBusiness.id, 'jobs', jobId), {
        id: jobId,
        businessId: currentBusiness.id,
        title,
        payRange,
        schedule,
        description: clampString(newJobDesc, LIMITS.JOB_DESC_MAX),
        isActive: true,
        createdAt: serverTimestamp(),
      });
      setNewJobTitle('');
      setNewJobPay('');
      setNewJobSchedule('');
      setNewJobDesc('');
      showToast('Job opening published to storefront');
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.CREATE,
        `businesses/${currentBusiness.id}/jobs/${jobId}`
      );
    } finally {
      setAddingJob(false);
    }
  };

  const handleToggleJobActive = async (job: JobPosting) => {
    if (!currentBusiness) return;
    setJobError(null);
    if (!job.isActive && activeJobCount >= maxActiveJobs) {
      setJobError('Active job limit reached (3 on Growth Spot). Pause another role first.');
      return;
    }
    try {
      await updateDoc(doc(db, 'businesses', currentBusiness.id, 'jobs', job.id), {
        isActive: !job.isActive,
      });
      showToast(`${job.title} ${!job.isActive ? 'activated' : 'paused'}`);
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.UPDATE,
        `businesses/${currentBusiness.id}/jobs/${job.id}`
      );
    }
  };

  const handleDeleteJob = async (job: JobPosting) => {
    if (!currentBusiness) return;
    try {
      await deleteDoc(doc(db, 'businesses', currentBusiness.id, 'jobs', job.id));
      showToast(`Deleted ${job.title}`);
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.DELETE,
        `businesses/${currentBusiness.id}/jobs/${job.id}`
      );
    }
  };

  const handleUpdateApplicationStatus = async (
    app: JobApplication,
    status: ApplicationStatus
  ) => {
    if (!currentBusiness) return;
    try {
      await updateDoc(
        doc(
          db,
          'businesses',
          currentBusiness.id,
          'jobs',
          app.jobId,
          'applications',
          app.id
        ),
        { status }
      );
      showToast(`Candidate marked ${status}`);
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.UPDATE,
        `businesses/${currentBusiness.id}/jobs/${app.jobId}/applications/${app.id}`
      );
    }
  };

  const handleDownloadQrCard = async () => {
    if (!currentBusiness || !qrDataUrl) return;
    const canvas = document.createElement('canvas');
    canvas.width = 900;
    canvas.height = 1200;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, 0, canvas.width, 280);

    ctx.fillStyle = '#D97706';
    ctx.fillRect(0, 272, canvas.width, 12);

    ctx.fillStyle = '#FBBF24';
    ctx.font = 'bold 28px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('QSPOT LIVE STOREFRONT', 450, 90);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 52px sans-serif';
    ctx.fillText(currentBusiness.name.slice(0, 28), 450, 175);

    ctx.fillStyle = '#CBD5E1';
    ctx.font = '500 28px sans-serif';
    ctx.fillText(currentBusiness.category, 450, 230);

    const img = new Image();
    img.onload = () => {
      ctx.drawImage(img, 190, 350, 520, 520);

      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 34px sans-serif';
      ctx.fillText('Scan with your phone camera', 450, 945);

      ctx.fillStyle = '#475569';
      ctx.font = '400 26px sans-serif';
      ctx.fillText('Live wait time · Guest Wi-Fi · Today’s special', 450, 1000);
      ctx.fillText('On-shift team kudos · 60-sec job apply', 450, 1042);

      ctx.fillStyle = '#94A3B8';
      ctx.font = '20px monospace';
      ctx.fillText(spotUrl, 450, 1135);

      const link = document.createElement('a');
      link.download = `qspot-qr-card-${currentBusiness.id}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    };
    img.src = qrDataUrl;
  };

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl bg-slate-900 text-white px-4 py-3 text-sm font-medium shadow-lg">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Top Workspace Header */}
      <div className="bg-white rounded-3xl border border-stone-200 p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
              Active · {TIER_LABEL[activeTier]}
            </span>
            <button
              type="button"
              onClick={() => onNavigate('/claim')}
              className="text-amber-700 font-semibold hover:underline"
            >
              Change Plan
            </button>
          </div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Owner Dashboard
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {businesses.length > 0 && (
            <select
              value={selectedBizId}
              onChange={(e) => setSelectedBizId(e.target.value)}
              className="min-h-[42px] px-3.5 rounded-xl border border-stone-200 bg-stone-50 text-sm font-semibold text-slate-900"
            >
              {businesses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          )}

          {isPro ? (
            <button
              type="button"
              onClick={() => setShowAddLocation(true)}
              className="min-h-[42px] px-3.5 py-2 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4 text-amber-600" />
              Add Location
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('/claim')}
              className="min-h-[42px] px-3.5 py-2 rounded-xl border border-stone-200 bg-stone-50 hover:bg-stone-100 text-xs font-medium text-slate-600 inline-flex items-center gap-1.5"
            >
              <Lock className="w-3.5 h-3.5 text-slate-400" />
              Multi-Location (Pro)
            </button>
          )}

          {currentBusiness && (
            <button
              type="button"
              onClick={() => onNavigate(`/spot/${currentBusiness.id}`)}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5"
            >
              <span>View Live QR Spot</span>
              <ExternalLink className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Tab Navigation */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {[
          { id: 'storefront' as const, label: 'Storefront Editor', icon: Store },
          { id: 'team' as const, label: `Team & Invites (${approvedStaffCount})`, icon: Users },
          {
            id: 'jobs' as const,
            label: `Jobs & Inbox (${applications.filter((a) => a.status === 'new').length} New)`,
            icon: Briefcase,
          },
          {
            id: 'feedback' as const,
            label: `Feedback & Reviews (${privateFeedbackList.length})`,
            icon: MessageSquare,
          },
          { id: 'qr' as const, label: 'QR Code Card', icon: QrCode },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 border transition-colors ${
                active
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-stone-200 hover:bg-stone-50'
              }`}
            >
              <Icon className={`w-4 h-4 ${active ? 'text-amber-400' : 'text-slate-500'}`} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {!currentBusiness ? (
        <div className="bg-white rounded-3xl border border-stone-200 p-8 text-center">
          <p className="text-sm text-slate-600">Loading your storefront...</p>
        </div>
      ) : (
        <>
          {/* TAB 1: Storefront Editor */}
          {activeTab === 'storefront' && (
            <form
              onSubmit={handleSaveStorefront}
              className="bg-white rounded-3xl border border-stone-200 p-6 sm:p-8 space-y-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Live Storefront &amp; Pulse Settings
                  </h2>
                  <p className="text-xs text-slate-500">
                    Changes publish immediately to visitors scanning your QR code.
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={savingStorefront}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors"
                >
                  <Save className="w-4 h-4" />
                  <span>{savingStorefront ? 'Saving...' : 'Save Changes'}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Business Name
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={LIMITS.BUSINESS_NAME_MAX}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-stone-200 bg-stone-50 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Category
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={LIMITS.CATEGORY_MAX}
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-stone-200 bg-stone-50 text-sm"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Tagline
                  </label>
                  <input
                    type="text"
                    maxLength={LIMITS.TAGLINE_MAX}
                    value={tagline}
                    onChange={(e) => setTagline(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-stone-200 bg-stone-50 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Street Address
                  </label>
                  <input
                    type="text"
                    maxLength={LIMITS.ADDRESS_MAX}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-stone-200 bg-stone-50 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Opening Hours
                  </label>
                  <input
                    type="text"
                    maxLength={LIMITS.HOURS_MAX}
                    value={hours}
                    onChange={(e) => setHours(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-stone-200 bg-stone-50 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Storefront Open Status
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setIsOpen(true)}
                      className={`flex-1 min-h-[44px] rounded-xl border text-xs font-semibold transition-colors ${
                        isOpen
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-stone-50 text-slate-700 border-stone-200'
                      }`}
                    >
                      Open Now
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsOpen(false)}
                      className={`flex-1 min-h-[44px] rounded-xl border text-xs font-semibold transition-colors ${
                        !isOpen
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-stone-50 text-slate-700 border-stone-200'
                      }`}
                    >
                      Closed
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Public Directory Visibility
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setIsPublished(true)}
                      className={`flex-1 min-h-[44px] rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                        isPublished
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-stone-50 text-slate-700 border-stone-200'
                      }`}
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Listed Publicly</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsPublished(false)}
                      className={`flex-1 min-h-[44px] rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                        !isPublished
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-stone-50 text-slate-700 border-stone-200'
                      }`}
                    >
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>Private / Unlisted</span>
                    </button>
                  </div>
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Live Wait Time Selector
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {WAIT_OPTIONS.map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setWaitTime(opt)}
                        className={`min-h-[44px] px-2 rounded-xl border text-xs font-semibold font-mono-num transition-colors ${
                          waitTime === opt
                            ? 'bg-amber-600 text-white border-amber-600'
                            : 'bg-stone-50 text-slate-700 border-stone-200 hover:bg-stone-100'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Guest Wi-Fi Network Name
                  </label>
                  <input
                    type="text"
                    maxLength={LIMITS.WIFI_MAX}
                    value={wifiName}
                    onChange={(e) => setWifiName(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-stone-200 bg-stone-50 text-sm font-mono-num"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Guest Wi-Fi Password
                  </label>
                  <input
                    type="text"
                    maxLength={LIMITS.WIFI_MAX}
                    value={wifiPassword}
                    onChange={(e) => setWifiPassword(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-stone-200 bg-stone-50 text-sm font-mono-num"
                  />
                </div>

                <div className="md:col-span-2 pt-2 border-t border-stone-100 space-y-4">
                  <h3 className="font-display text-base font-bold text-slate-900">
                    Daily Spotlight Special
                  </h3>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Special Title
                    </label>
                    <input
                      type="text"
                      maxLength={LIMITS.SPECIAL_TITLE_MAX}
                      value={dailySpecialTitle}
                      onChange={(e) => setDailySpecialTitle(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-stone-200 bg-amber-50/40 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Special Description
                    </label>
                    <textarea
                      rows={2}
                      maxLength={LIMITS.SPECIAL_DESC_MAX}
                      value={dailySpecialDescription}
                      onChange={(e) => setDailySpecialDescription(e.target.value)}
                      className="w-full p-3.5 rounded-xl border border-stone-200 bg-amber-50/40 text-sm"
                    />
                  </div>
                </div>

                <div className="md:col-span-2 pt-2 border-t border-stone-100 space-y-2">
                  <label className="block font-display text-base font-bold text-slate-900">
                    How You Support &amp; Value Your Team
                  </label>
                  <p className="text-xs text-slate-500">
                    Displayed on your storefront and Qspot discovery directory to recognize fair pay, training, scheduling care, and voluntary team culture.
                  </p>
                  <textarea
                    rows={2}
                    maxLength={LIMITS.WORKPLACE_CARE_MAX}
                    value={workplaceCareSummary}
                    onChange={(e) => setWorkplaceCareSummary(e.target.value)}
                    placeholder="e.g., Living base wage + pooled tips, predictable scheduling, and 100% voluntary employee Qspot profiles."
                    className="w-full p-3.5 rounded-xl border border-stone-200 bg-emerald-50/40 text-sm"
                  />
                </div>
              </div>
            </form>
          )}

          {/* TAB 2: Team Invites & Employee-Approved Roster */}
          {activeTab === 'team' && (
            <section className="space-y-6">
              {!canManageTeam ? (
                <div className="bg-white rounded-3xl border border-stone-200 p-8 text-center max-w-xl mx-auto space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700 mx-auto">
                    <Users className="w-6 h-6" />
                  </div>
                  <h2 className="font-display text-xl font-bold text-slate-900">
                    Upgrade to Growth Spot to unlock Voluntary Team Invites &amp; Kudos
                  </h2>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Starter Spot includes your live storefront, wait times, specials, and verified reviews. Upgrade to Growth Spot ($49/mo) to invite up to 15 team members who choose to participate, manage live on-shift toggles, and receive customer kudos.
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigate('/claim')}
                    className="min-h-[44px] px-6 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold"
                  >
                    Upgrade to Growth Spot
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  {/* Invite Employees (No unilateral owner creation) */}
                  <div className="lg:col-span-5 space-y-6">
                    <form
                      onSubmit={handleCreateInvite}
                      className="bg-white rounded-3xl border border-stone-200 p-6 space-y-4"
                    >
                      <div className="flex items-start gap-2.5">
                        <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                        <div>
                          <h2 className="font-display text-lg font-bold text-slate-900">
                            Invite Employee to Participate
                          </h2>
                          <p className="text-xs text-slate-500 font-mono-num mt-0.5">
                            {approvedStaffCount} /{' '}
                            {maxStaff === Infinity ? 'Unlimited' : maxStaff} consented profiles
                          </p>
                        </div>
                      </div>

                      <p className="text-xs text-slate-600 leading-relaxed bg-emerald-50/70 border border-emerald-200/80 rounded-2xl p-3.5">
                        Employees control their own participation. Generate an invite link below—staff choose their name or nickname, approve publication, and can opt out anytime.
                      </p>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Suggested Role (Optional)
                        </label>
                        <input
                          type="text"
                          maxLength={LIMITS.STAFF_ROLE_MAX}
                          value={inviteRoleInput}
                          onChange={(e) => setInviteRoleInput(e.target.value)}
                          placeholder="e.g., Head Barista, Baker"
                          className="w-full min-h-[42px] px-3.5 rounded-xl border border-stone-200 bg-stone-50 text-sm"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={creatingInvite}
                        className="w-full min-h-[44px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
                      >
                        <UserPlus className="w-4 h-4 text-amber-400" />
                        <span>
                          {creatingInvite ? 'Generating Link...' : 'Create Participation Invite'}
                        </span>
                      </button>
                    </form>

                    {/* Active & Past Invitations */}
                    <div className="bg-white rounded-3xl border border-stone-200 p-6 space-y-3">
                      <h3 className="font-display text-base font-bold text-slate-900">
                        Issued Invitations
                      </h3>
                      {invitesList.length === 0 ? (
                        <p className="text-xs text-slate-500">
                          No invitations sent yet. Create one above to share with a team member.
                        </p>
                      ) : (
                        <div className="space-y-2.5">
                          {invitesList.map((inv) => (
                            <div
                              key={inv.id}
                              className="rounded-2xl border border-stone-200 bg-stone-50 p-3.5 space-y-2"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-slate-900 truncate">
                                  {inv.suggestedRole || 'Team Member Invite'}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[11px] font-semibold capitalize ${
                                    inv.status === 'accepted'
                                      ? 'bg-emerald-100 text-emerald-900'
                                      : inv.status === 'open'
                                      ? 'bg-amber-100 text-amber-900'
                                      : 'bg-stone-200 text-slate-600'
                                  }`}
                                >
                                  {inv.status}
                                </span>
                              </div>
                              <p className="text-[11px] font-mono-num text-slate-500 truncate">
                                Code: {inv.id}
                              </p>
                              {inv.status === 'open' && (
                                <div className="flex items-center gap-2 pt-1">
                                  <button
                                    type="button"
                                    onClick={() => handleCopyInviteLink(inv)}
                                    className="flex-1 min-h-[34px] px-3 rounded-lg bg-white border border-stone-200 hover:bg-stone-100 text-xs font-semibold text-slate-800 inline-flex items-center justify-center gap-1.5"
                                  >
                                    {copiedInviteId === inv.id ? (
                                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                                    ) : (
                                      <Copy className="w-3.5 h-3.5 text-slate-500" />
                                    )}
                                    <span>
                                      {copiedInviteId === inv.id ? 'Copied Link' : 'Copy Link'}
                                    </span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleRevokeInvite(inv)}
                                    className="min-h-[34px] px-3 rounded-lg border border-stone-200 text-xs font-semibold text-slate-500 hover:text-red-600 hover:border-red-200"
                                  >
                                    Revoke
                                  </button>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Consented Roster List with Live On-Shift Toggle */}
                  <div className="lg:col-span-7 bg-white rounded-3xl border border-stone-200 p-6 space-y-4">
                    <div>
                      <h2 className="font-display text-lg font-bold text-slate-900">
                        Participating Team Roster
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Only employees who explicitly approved their card appear here. You can toggle live shift status for consented members.
                      </p>
                    </div>
                    {staffList.length === 0 ? (
                      <p className="text-sm text-slate-500 py-8 text-center">
                        No participating team members yet. Share an invite link on the left when staff wish to join.
                      </p>
                    ) : (
                      <div className="divide-y divide-stone-100">
                        {staffList.map((member) => {
                          const isOptedOut =
                            Boolean(member.optedOut) || member.consentApproved === false;
                          return (
                            <div
                              key={member.id}
                              className="py-4 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                              <div className="space-y-0.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-display font-bold text-slate-900">
                                    {member.firstName}
                                  </span>
                                  <span className="text-xs text-slate-500">· {member.role}</span>
                                  <span className="inline-flex items-center gap-1 text-xs font-mono-num text-amber-700 font-semibold">
                                    <Heart className="w-3 h-3 fill-amber-500 text-amber-500" />
                                    {member.kudosCount}
                                  </span>
                                </div>
                                {member.askMeAbout && (
                                  <p className="text-xs text-slate-600">
                                    Ask me about: {member.askMeAbout}
                                  </p>
                                )}
                                {isOptedOut && (
                                  <p className="text-xs font-semibold text-slate-500">
                                    Withdrew consent / Opted out — hidden from storefront (cannot be overridden)
                                  </p>
                                )}
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                {!isOptedOut ? (
                                  <button
                                    type="button"
                                    onClick={() => handleToggleShift(member)}
                                    className={`min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                                      member.onShift
                                        ? 'bg-emerald-600 text-white border-emerald-600'
                                        : 'bg-stone-100 text-slate-600 border-stone-200 hover:bg-stone-200'
                                    }`}
                                  >
                                    {member.onShift ? 'On Shift (Live)' : 'Off Shift'}
                                  </button>
                                ) : (
                                  <span className="min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-semibold border bg-stone-100 text-slate-500 border-stone-200 inline-flex items-center">
                                    Opted Out
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleDeleteStaff(member)}
                                  className="min-h-[38px] min-w-[38px] rounded-xl border border-stone-200 text-slate-500 hover:text-red-600 hover:border-red-200 flex items-center justify-center"
                                  aria-label={`Remove ${member.firstName}`}
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* TAB 3: Job Board & Applicant Inbox */}
          {activeTab === 'jobs' && (
            <section className="space-y-6">
              {!canManageJobs ? (
                <div className="bg-white rounded-3xl border border-stone-200 p-8 text-center max-w-xl mx-auto space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700 mx-auto">
                    <Briefcase className="w-6 h-6" />
                  </div>
                  <h2 className="font-display text-xl font-bold text-slate-900">
                    Upgrade to Growth Spot for Local Hiring &amp; Quick Apply
                  </h2>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Publish open shifts directly on your QR storefront and receive 60-second Quick Apply candidates in your inbox with Growth Spot ($49/mo) or Multi-Spot Pro ($99/mo).
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigate('/claim')}
                    className="min-h-[44px] px-6 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold"
                  >
                    Upgrade Plan
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  <div className="lg:col-span-5 space-y-6">
                    <form
                      onSubmit={handleCreateJob}
                      className="bg-white rounded-3xl border border-stone-200 p-6 space-y-4"
                    >
                      <div className="flex items-center justify-between">
                        <h2 className="font-display text-lg font-bold text-slate-900">
                          Post Job Opening
                        </h2>
                        <span className="text-xs font-mono-num font-semibold text-slate-600">
                          {activeJobCount} / {maxActiveJobs === Infinity ? '∞' : maxActiveJobs} Active
                        </span>
                      </div>

                      {jobError && (
                        <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">
                          {jobError}
                        </div>
                      )}

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Role Title
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={LIMITS.JOB_TITLE_MAX}
                          value={newJobTitle}
                          onChange={(e) => setNewJobTitle(e.target.value)}
                          placeholder="Morning Shift Barista"
                          className="w-full min-h-[42px] px-3.5 rounded-xl border border-stone-200 bg-stone-50 text-sm"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Hourly Pay Range
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={LIMITS.JOB_PAY_MAX}
                          value={newJobPay}
                          onChange={(e) => setNewJobPay(e.target.value)}
                          placeholder="$19 – $23/hr + tips"
                          className="w-full min-h-[42px] px-3.5 rounded-xl border border-stone-200 bg-stone-50 text-sm font-mono-num"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Shift Schedule
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={LIMITS.JOB_SCHEDULE_MAX}
                          value={newJobSchedule}
                          onChange={(e) => setNewJobSchedule(e.target.value)}
                          placeholder="Tue–Sat · 6:30am – 1:30pm"
                          className="w-full min-h-[42px] px-3.5 rounded-xl border border-stone-200 bg-stone-50 text-sm"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Role Details
                        </label>
                        <textarea
                          rows={2}
                          maxLength={LIMITS.JOB_DESC_MAX}
                          value={newJobDesc}
                          onChange={(e) => setNewJobDesc(e.target.value)}
                          placeholder="Friendly counter hospitality, espresso prep, paid training."
                          className="w-full p-3 rounded-xl border border-stone-200 bg-stone-50 text-sm"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={addingJob}
                        className="w-full min-h-[44px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
                      >
                        <Plus className="w-4 h-4" />
                        <span>{addingJob ? 'Publishing...' : 'Publish Job Opening'}</span>
                      </button>
                    </form>

                    <div className="bg-white rounded-3xl border border-stone-200 p-6 space-y-3">
                      <h3 className="font-display text-base font-bold text-slate-900">
                        Your Job Postings
                      </h3>
                      {jobsList.length === 0 ? (
                        <p className="text-xs text-slate-500">No job postings yet.</p>
                      ) : (
                        <div className="space-y-3">
                          {jobsList.map((job) => (
                            <div
                              key={job.id}
                              className="rounded-2xl border border-stone-200 bg-stone-50 p-3.5 flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-slate-900 truncate">
                                  {job.title}
                                </p>
                                <p className="text-xs text-slate-500 font-mono-num">
                                  {job.payRange}
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleToggleJobActive(job)}
                                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                                    job.isActive
                                      ? 'bg-emerald-600 text-white border-emerald-600'
                                      : 'bg-white text-slate-600 border-stone-200'
                                  }`}
                                >
                                  {job.isActive ? 'Active' : 'Paused'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteJob(job)}
                                  className="p-2 rounded-lg text-slate-400 hover:text-red-600"
                                  aria-label={`Delete ${job.title}`}
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Applicant Inbox */}
                  <div className="lg:col-span-7 bg-white rounded-3xl border border-stone-200 p-6 space-y-4">
                    <div className="flex items-center justify-between">
                      <h2 className="font-display text-lg font-bold text-slate-900 flex items-center gap-2">
                        <Inbox className="w-5 h-5 text-amber-600" />
                        <span>Applicant Inbox</span>
                      </h2>
                      <span className="text-xs font-mono-num text-slate-500">
                        {applications.length} total submissions
                      </span>
                    </div>

                    {applications.length === 0 ? (
                      <div className="rounded-2xl bg-stone-50 border border-stone-200 p-8 text-center text-sm text-slate-500">
                        Quick Apply candidates who scan your QR code will appear here in real time.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {applications.map((app) => (
                          <div
                            key={app.id}
                            className="rounded-2xl border border-stone-200 bg-stone-50/70 p-4 space-y-2.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <p className="font-display text-base font-bold text-slate-900">
                                  {app.applicantName}
                                </p>
                                <p className="text-xs text-slate-600">
                                  Applied for <strong>{app.jobTitle}</strong> ·{' '}
                                  <span className="font-mono-num">{app.contactInfo}</span>
                                </p>
                              </div>
                              <select
                                value={app.status}
                                onChange={(e) =>
                                  handleUpdateApplicationStatus(
                                    app,
                                    e.target.value as ApplicationStatus
                                  )
                                }
                                className={`min-h-[34px] px-2.5 rounded-lg text-xs font-semibold border ${
                                  app.status === 'new'
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                    : app.status === 'reviewed'
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : 'bg-stone-100 text-slate-600 border-stone-200'
                                }`}
                              >
                                <option value="new">New</option>
                                <option value="reviewed">Reviewed</option>
                                <option value="archived">Archived</option>
                              </select>
                            </div>
                            <p className="text-xs text-slate-600">
                              <strong>Availability:</strong> {app.availability}
                            </p>
                            {app.note && (
                              <p className="text-sm text-slate-700 bg-white rounded-xl border border-stone-200 p-3">
                                {app.note}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* TAB 4: Private Customer Feedback & Review Moderation */}
          {activeTab === 'feedback' && (
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Private Feedback Inbox */}
              <div className="lg:col-span-6 bg-white rounded-3xl border border-stone-200 p-6 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-900 flex items-center gap-2">
                      <Lock className="w-4 h-4 text-emerald-700" />
                      <span>Private Customer Notes</span>
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Visible only to you and the sender. Private notes never auto-publish.
                    </p>
                  </div>
                  <span className="text-xs font-mono-num text-slate-500">
                    {privateFeedbackList.length} notes
                  </span>
                </div>

                {privateFeedbackList.length === 0 ? (
                  <p className="py-8 text-center text-sm text-slate-500">
                    No private notes received yet.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {privateFeedbackList.map((fb) => (
                      <div
                        key={fb.id}
                        className="rounded-2xl border border-stone-200 bg-stone-50/70 p-4 flex items-start justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <p className="text-xs font-bold text-slate-900">
                            {fb.authorLabel}
                          </p>
                          <p className="text-sm text-slate-700 leading-relaxed">
                            {fb.message}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeletePrivateFeedback(fb)}
                          className="p-2 rounded-lg text-slate-400 hover:text-red-600 shrink-0"
                          aria-label="Delete private note"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Public Reviews Visibility */}
              <div className="lg:col-span-6 bg-white rounded-3xl border border-stone-200 p-6 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-900">
                      Public Reviews Visibility
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Control whether posted visitor reviews appear on your public storefront.
                    </p>
                  </div>
                  <span className="text-xs font-mono-num text-slate-500">
                    {reviewsList.length} total
                  </span>
                </div>

                {reviewsList.length === 0 ? (
                  <p className="py-8 text-center text-sm text-slate-500">
                    No visitor reviews yet.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {reviewsList.map((rev) => {
                      const visible = rev.isApproved !== false;
                      return (
                        <div
                          key={rev.id}
                          className="rounded-2xl border border-stone-200 bg-stone-50/70 p-4 flex items-start justify-between gap-3"
                        >
                          <div className="space-y-1 min-w-0">
                            <p className="text-xs font-bold text-slate-900">
                              {rev.authorName} · {rev.rating}/5 stars
                            </p>
                            <p className="text-sm text-slate-700 leading-relaxed">
                              {rev.comment}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleToggleReviewApproval(rev)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border shrink-0 ${
                              visible
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-white text-slate-600 border-stone-200'
                            }`}
                          >
                            {visible ? 'Public' : 'Hidden'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* TAB 5: QR Code Card Generator */}
          {activeTab === 'qr' && (
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-6 flex justify-center">
                <div
                  id="qspot-printable-card"
                  className="w-full max-w-sm rounded-3xl bg-white border-2 border-slate-900 overflow-hidden shadow-lg"
                >
                  <div className="bg-slate-900 px-6 py-6 text-center border-b-4 border-amber-500">
                    <p className="text-[11px] font-bold tracking-widest text-amber-400">
                      QSPOT LIVE STOREFRONT
                    </p>
                    <h2 className="font-display text-2xl font-extrabold text-white mt-1">
                      {currentBusiness.name}
                    </h2>
                    <p className="text-xs text-slate-300 mt-0.5">{currentBusiness.category}</p>
                  </div>

                  <div className="p-6 flex flex-col items-center text-center space-y-4">
                    <div className="p-3 rounded-2xl bg-white border border-stone-200">
                      <canvas ref={qrCanvasRef} className="block" />
                    </div>
                    <div className="space-y-1">
                      <p className="font-display text-sm font-bold text-slate-900">
                        Scan with your phone camera
                      </p>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        Live wait time · Guest Wi-Fi · Today&apos;s special · Team kudos &amp; open roles
                      </p>
                    </div>
                    <p className="text-[11px] font-mono-num text-slate-400 break-all">
                      {spotUrl}
                    </p>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-6 bg-white rounded-3xl border border-stone-200 p-6 sm:p-8 space-y-5">
                <div>
                  <h2 className="font-display text-xl font-bold text-slate-900">
                    Table-Tent &amp; Window QR Card
                  </h2>
                  <p className="text-sm text-slate-600 mt-1 leading-relaxed">
                    Download a high-contrast PNG card or print directly for your front counter, window decal, or table tents. Every scan opens your live mobile storefront instantly—no app download required for visitors.
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row gap-3">
                  <button
                    type="button"
                    onClick={handleDownloadQrCard}
                    className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
                  >
                    <Download className="w-4 h-4 text-amber-400" />
                    <span>Download PNG Card</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-slate-900 text-sm font-semibold inline-flex items-center justify-center gap-2"
                  >
                    <Printer className="w-4 h-4" />
                    <span>Print Card</span>
                  </button>
                </div>

                <div className="pt-2 border-t border-stone-100">
                  <button
                    type="button"
                    onClick={() => onNavigate(`/spot/${currentBusiness.id}`)}
                    className="text-xs font-semibold text-amber-700 hover:underline inline-flex items-center gap-1"
                  >
                    <span>Test live QR destination in browser</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </section>
          )}
        </>
      )}

      {/* Multi-Spot Pro Add Location Modal */}
      {showAddLocation && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
          onClick={() => setShowAddLocation(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-white border border-stone-200 p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-lg font-bold text-slate-900">
              Add New Storefront Location
            </h3>
            <form onSubmit={handleAddLocation} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Location Name
                </label>
                <input
                  type="text"
                  required
                  maxLength={LIMITS.BUSINESS_NAME_MAX}
                  value={newLocName}
                  onChange={(e) => setNewLocName(e.target.value)}
                  placeholder="Hearth & Pour — Northside"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-stone-200 bg-stone-50 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Category
                </label>
                <input
                  type="text"
                  required
                  maxLength={LIMITS.CATEGORY_MAX}
                  value={newLocCategory}
                  onChange={(e) => setNewLocCategory(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-stone-200 bg-stone-50 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Address
                </label>
                <input
                  type="text"
                  maxLength={LIMITS.ADDRESS_MAX}
                  value={newLocAddress}
                  onChange={(e) => setNewLocAddress(e.target.value)}
                  placeholder="512 Cedar Ave"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-stone-200 bg-stone-50 text-sm"
                />
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowAddLocation(false)}
                  className="flex-1 min-h-[44px] rounded-xl border border-stone-200 text-sm font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingLocation}
                  className="flex-1 min-h-[44px] rounded-xl bg-slate-900 text-white text-sm font-semibold"
                >
                  {creatingLocation ? 'Creating...' : 'Create Spot'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
};
