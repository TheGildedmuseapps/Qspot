import type { Timestamp } from 'firebase/firestore';

export type AccountRole = 'owner' | 'employee' | 'customer';
export type PlanTier = 'none' | 'starter' | 'growth' | 'pro';
export type ActivePlanTier = 'starter' | 'growth' | 'pro';
export type SubscriptionStatus = 'inactive' | 'active' | 'past_due' | 'canceled';
export type WaitTimeOption = 'No Wait' | '5–10 min' | '15–20 min' | '25+ min';
export type VibeKey = 'greatMusic' | 'fastService' | 'cozyVibes' | 'friendlyStaff';
export type ApplicationStatus = 'new' | 'reviewed' | 'archived';
export type InviteStatus = 'open' | 'accepted' | 'declined' | 'revoked';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  accountRole?: AccountRole;
  subscriptionTier: PlanTier;
  subscriptionStatus: SubscriptionStatus;
  stripeCustomerId?: string;
  stripeSubscriptionId?: string;
  consentId?: string;
  businessIds?: string[];
  createdAt?: Timestamp | Date;
  updatedAt?: Timestamp | Date;
}

export interface ConsentRecord {
  uid: string;
  signedName: string;
  ownershipAuthority: boolean;
  employeePrivacyConsent: boolean;
  termsAndBillingConsent: boolean;
  policyVersion: 'v1.0';
  acceptedAt?: Timestamp | Date;
}

export interface VibeCounts {
  greatMusic: number;
  fastService: number;
  cozyVibes: number;
  friendlyStaff: number;
}

export interface Business {
  id: string;
  ownerId: string;
  name: string;
  category: string;
  tagline: string;
  address: string;
  hours: string;
  isOpen: boolean;
  isPublished?: boolean;
  waitTime: WaitTimeOption;
  wifiName: string;
  wifiPassword: string;
  dailySpecialTitle: string;
  dailySpecialDescription: string;
  workplaceCareSummary?: string;
  heroImageUrl: string;
  vibeCounts: VibeCounts;
  tier: ActivePlanTier;
  isDemo: boolean;
  createdAt?: Timestamp | Date;
  updatedAt?: Timestamp | Date;
}

export interface Review {
  id: string;
  businessId: string;
  authorUid?: string;
  authorName: string;
  rating: number;
  comment: string;
  vibeTags: string[];
  verifiedOnSite: boolean;
  isApproved?: boolean;
  createdAt?: Timestamp | Date;
}

export interface PrivateFeedback {
  id: string;
  businessId: string;
  authorUid?: string;
  authorLabel: string;
  message: string;
  createdAt?: Timestamp | Date;
}

export interface StaffMember {
  id: string;
  businessId: string;
  employeeUid?: string;
  firstName: string;
  role: string;
  askMeAbout: string;
  tipUrl: string;
  onShift: boolean;
  consentApproved?: boolean;
  optedOut?: boolean;
  kudosCount: number;
  createdAt?: Timestamp | Date;
}

export interface EmployeeDraft {
  uid: string;
  businessId: string;
  displayNameOrNickname: string;
  role: string;
  askMeAbout: string;
  tipUrl: string;
  consentApproved: boolean;
  optedOut: boolean;
  updatedAt?: Timestamp | Date;
}

export interface EmployeeInvite {
  id: string;
  businessId: string;
  businessName: string;
  suggestedRole: string;
  status: InviteStatus;
  claimedByUid?: string;
  createdAt?: Timestamp | Date;
}

export interface JobPosting {
  id: string;
  businessId: string;
  title: string;
  payRange: string;
  schedule: string;
  description: string;
  isActive: boolean;
  createdAt?: Timestamp | Date;
}

export interface JobApplication {
  id: string;
  businessId: string;
  jobId: string;
  jobTitle: string;
  applicantName: string;
  contactInfo: string;
  availability: string;
  note: string;
  status: ApplicationStatus;
  createdAt?: Timestamp | Date;
}
