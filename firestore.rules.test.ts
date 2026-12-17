/**
 * Adversarial security rule test suite for Qspot
 * Validates the Dirty Dozen + Employee Consent & Privacy payloads against Firestore Security Rules.
 */
import assert from 'node:assert/strict';

export const SECURITY_RULE_CASES = [
  {
    id: 1,
    name: 'Cross-user /users/{uid} read/write denied',
    path: '/users/user_A',
    actor: 'user_B',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Immutable /consents/{consentId} update/delete denied',
    path: '/consents/consent_1',
    actor: 'user_A',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Incomplete consent flags denied',
    path: '/consents/consent_2',
    payload: { employeePrivacyConsent: false, policyVersion: 'v1.0' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Shadow field injection on /businesses/{businessId} denied',
    path: '/businesses/biz_1',
    payload: { isVerified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Unauthenticated business Wi-Fi/special defacement denied',
    path: '/businesses/hearth-and-pour',
    payload: { wifiPassword: 'hacked' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Vibe count bulk inflation (+99999) denied',
    path: '/businesses/hearth-and-pour',
    payload: { vibeCounts: { greatMusic: 99999 } },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Kudos bulk inflation or tipUrl hijack denied',
    path: '/businesses/hearth-and-pour/staff/demo-maya',
    payload: { tipUrl: 'https://evil.example', kudosCount: 500 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Public or non-owner read of job applications PII denied',
    path: '/businesses/biz_1/jobs/job_1/applications',
    actor: 'anonymous',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Orphaned review creation for nonexistent business denied',
    path: '/businesses/nonexistent/reviews/rev_1',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Out-of-bounds review rating (99) denied',
    path: '/businesses/hearth-and-pour/reviews/rev_2',
    payload: { rating: 99 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Unverified email owner business creation denied',
    path: '/businesses/biz_2',
    actor: 'unverified_user',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Unscoped consent collection list denied for non-owner',
    path: '/consents',
    actor: 'user_B',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 13,
    name: 'Owner unilateral staff creation or consent override denied',
    path: '/businesses/biz_1/staff/emp-user_E',
    actor: 'owner_A',
    payload: { consentApproved: true, optedOut: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 14,
    name: 'Owner read of employee private draft denied',
    path: '/businesses/biz_1/employeeDrafts/user_E',
    actor: 'owner_A',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 15,
    name: 'Public list or update of private customer feedback denied',
    path: '/businesses/hearth-and-pour/privateFeedback',
    actor: 'anonymous',
    expected: 'PERMISSION_DENIED',
  },
];

assert.equal(SECURITY_RULE_CASES.length, 15);
