# Qspot Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Owner Account Isolation**: `/users/{uid}` is strictly private to `uid` (or admin).
2. **Write-Once Legal Consent**: `/consents/{consentId}` is immutable (`allow update, delete: if false`) with `policyVersion == "v1.0"` and `acceptedAt == request.time`.
3. **Public Storefront Discovery vs. Owner Mutations**: `/businesses/{businessId}` only lists `isPublished == true` (or legacy docs without `isPublished`) publicly; owner fields are editable only by verified `ownerId`, while visitors may increment `vibeCounts` by `+1`.
4. **Employee Autonomy & Non-Overrideable Consent**:
   - Business owners cannot unilaterally publish `/businesses/{businessId}/staff/{staffId}` profiles for non-demo businesses; they issue `/invites/{inviteId}`.
   - Private employee drafts live in `/businesses/{businessId}/employeeDrafts/{uid}`, strictly unreadable by business owners or the public.
   - Public `/staff` cards require `consentApproved == true && optedOut == false`. Only the employee (`employeeUid == request.auth.uid`) can approve publication, edit their nickname/prompt/tip link, or withdraw consent (`optedOut: true` or delete). Owners may only toggle `onShift` on already-approved, non-opted-out staff.
5. **Private Customer Feedback & Applicant PII Isolation**:
   - `/businesses/{businessId}/privateFeedback/{feedbackId}` is readable only by the submitting `authorUid` and the business owner—never auto-published.
   - `/businesses/{businessId}/jobs/{jobId}/applications/{applicationId}` is readable only by the verified business owner.

## 2. The "Dirty Dozen" Adversarial Payloads
1. Cross-user `/users/{uid}` read/write -> `PERMISSION_DENIED`.
2. Immutable `/consents/{consentId}` update/delete -> `PERMISSION_DENIED`.
3. Incomplete consent flags (`employeePrivacyConsent: false`) -> `PERMISSION_DENIED`.
4. Owner attempting to directly create a non-demo `/staff/{staffId}` without employee auth/consent -> `PERMISSION_DENIED`.
5. Owner attempting to override `optedOut: false` or `consentApproved: true` on an employee's `/staff/{staffId}` -> `PERMISSION_DENIED`.
6. Owner or public user attempting to read `/businesses/{businessId}/employeeDrafts/{uid}` -> `PERMISSION_DENIED`.
7. Public visitor attempting to read `/businesses/{businessId}/privateFeedback` -> `PERMISSION_DENIED`.
8. Unauthenticated business Wi-Fi/special defacement -> `PERMISSION_DENIED`.
9. Vibe count bulk inflation (+99999) -> `PERMISSION_DENIED`.
10. Kudos bulk inflation or tipUrl hijack -> `PERMISSION_DENIED`.
11. Public or non-owner read of job applications PII -> `PERMISSION_DENIED`.
12. Unapproved review tampering by non-author -> `PERMISSION_DENIED`.
