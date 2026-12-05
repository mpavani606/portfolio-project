# B-9 credential verification

## Current verification path

Owner credential routes can record `owner_entered`, `unverified`, or `link_provided`. A supplied verification URL always results in `link_provided`; it is not treated as issuer confirmation. Owners cannot set `issuer_verified`, `expired`, or `revoked` directly.

`POST /api/admin/credentials/:id/verify` is the current trusted path. It requires a verified superadmin session and a valid CSRF token. Its request must include `verificationSource` and `evidenceNote`; the server records both with `verifiedAt` when it sets `issuer_verified`.

Credential `expiresAt` and `revokedAt` are evaluated when serializing a response. Revocation takes precedence when both a revocation and expiry date are present; otherwise, an elapsed expiry date returns `expired`, regardless of the stored status.

## Provider adapter extension point

No issuer provider adapter is configured by B-9. A future adapter must contact or otherwise authenticate with the issuer and confirm that the credential record matches. A URL being reachable, a credential being present in owner input, or a user-supplied screenshot alone must not set `issuer_verified`.

An adapter should pass its confirmed result through `recordIssuerVerification` in `server/src/modules/passports/credential-verification.service.ts`, the same trusted service called by the superadmin route. Record a stable provider name in `verificationSource` and concise confirmation details in `evidenceNote`; the service records `verifiedAt`. The adapter must not expose provider secrets in DTOs or logs. Expiry and revocation still override issuer verification at read time.
