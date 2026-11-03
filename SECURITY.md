# Security Policy

## Scope

ClaimCheck is an academic proof of concept (MSIS Capstone, Indiana University Kelley School of Business; sponsor Accenture, target Marriott) designed to verify factual claims in hotel promotional marketing emails against an authority registry.

- **Environment**: Local demonstration and evaluation testbed.
- **Data**: Synthetic and sample data only (fictitious properties, rates, amenities, and loyalty perks).
- **Personal Data**: No guest, customer, employee, or personal identifiable information (PII) is stored, handled, or transmitted.

---

## Security Controls Enforced in Code

1. **Independent Deterministic Verifier**:
   - The verifier (`lib/verify`) operates completely independently from the copy drafting engine.
   - It never trusts tags or metadata produced by generative models; it extracts and verifies factual claims directly from the final text against the static authority registry.

2. **Hash-Locked Approval Chain**:
   - Approvals cryptographically bind the exact email copy using SHA-256 hashes (`lib/review/hash.ts` and `lib/review/chain.ts`).
   - Any post-approval modification to the email text or underlying authority records causes the approval to drift into a stale state, immediately blocking send status until re-verified.

3. **Non-Overridable Legal Verifications**:
   - Regulatory and statutory checks (such as CAN-SPAM unsubscribe mechanisms, physical address disclosures, and mandatory resort/destination fee disclosures) cannot be manually overridden.
   - Marketing users cannot bypass legal escalations.

4. **Zero-Egress Email Safeguard**:
   - ClaimCheck is architected strictly as a verification and decision-support gate.
   - The application contains no SMTP transport, mail server integrations, or email delivery clients. It never sends emails.

5. **HTTP Security Headers**:
   - Configured centrally in `next.config.ts`:
     - `Content-Security-Policy`: Restricts scripts, styles, fonts, objects, and connect endpoints.
     - `X-Content-Type-Options: nosniff`: Prevents MIME-type sniffing.
     - `X-Frame-Options: DENY`: Prevents framing and clickjacking.
     - `Referrer-Policy: strict-origin-when-cross-origin`: Controls referrer leakage.
     - `Permissions-Policy`: Restricts camera, microphone, geolocation, and payment APIs.
     - `Cross-Origin-Opener-Policy: same-origin`: Isolates the browsing context.
     - `X-Powered-By`: Disabled (`poweredByHeader: false`).
     - `Strict-Transport-Security`: Enforced when `CLAIMCHECK_HSTS=1`.

6. **Integration API Protection**:
   - Optional API key and request throttling for the integration API:
     - `CLAIMCHECK_API_KEY`: when set, programmatic calls to the integration and export endpoints need `Authorization: Bearer <key>` or `X-API-Key`.
     - `CLAIMCHECK_RATE_LIMIT_PER_MIN`: a simple in-process request limit per client. It slows down scripted misuse of a single demo server; it is not denial-of-service protection.

---

## Out of Scope & Simulated Capabilities

As a capstone proof of concept, certain enterprise infrastructure controls are simulated and must be integrated prior to enterprise production deployment:

- **Authentication & Authorization**: there is no real sign-in. Owner routing (which role answers which claim) is implemented, but the person acting is not authenticated, so anyone who can reach the app can act as any reviewer or owner. Production deployment requires enterprise Single Sign-On (SSO) via SAML 2.0 / OIDC and role-based access control enforced on the server.
- **Durable Storage & Audit Persistence**: Review state and audit chains are currently stored locally in `.runtime/`. Production deployment requires an ACID-compliant database with encryption at rest, immutable append-only audit logging, and automated backups.
- **Key & Secret Management**: Local environment variables are used for development. Production deployment requires integration with an enterprise Key Management Service (KMS) or Vault solution.

---

## Running Security Tests

To validate the security mechanisms, run the following test commands:

```bash
# Verifier independence, zero-egress safeguard, and temporal authority checks
npx vitest run tests/audit/

# Approval chain integrity and hash-locked pre-send verification
npx vitest run tests/review/runtime.test.ts tests/api/v1.test.ts

# Health endpoint and registry integrity checks
npx vitest run tests/api/health.test.ts

# Production dependency vulnerability audit
npm audit --omit=dev --audit-level=high

# Static type checking and code linting
npm run typecheck && npm run lint
```

---

## Reporting a Vulnerability

If you discover a security vulnerability in this project, please report it **privately to the repository owner on GitHub**. Do not open a public issue or pull request for it.
