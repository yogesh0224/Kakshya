# School sign-in and edge protection pilot

The school policy is off unless the backend receives KAKSHYA_SCHOOL_LOGIN_IPS. No external rules, account permissions, session behavior, or infrastructure settings are configured by this PR. The Pages body cap takes effect upon frontend deployment.

## Sign-in policy

Use only dedicated school gateways with stable, independently verified public addresses. Never include a shared ISP exit, reverse proxy, address range or user-provided address. List individual IPs separated by commas. Reconfirm ownership before each term and after network changes. Configure the existing server-side edge identity verification on both sides and use one shared Redis primary. Keep keys and real network identifiers out of Git.

Only an authenticated proxy assertion matching the configured list selects the new policy. Other requests keep the original Django REST Framework throttle. The existing identifier and network failure checks still apply. The rate setting must use N/min, where N is 1 to 120. Use the default 60/min for initial staging.

- In a rolling minute, Redis admits at most N failed or still-pending attempts and 2N total submissions per selected address.
- Successful sign-in removes its pending reservation. It still counts against the total. A class can sign in in waves. A simultaneous burst beyond N may still see 429 before the first sign-ins finish.
- The proxy limits password login POST bodies to 16 KiB including requests with no length header. File uploads and lesson writes retain their existing handling.
- A denied reservation returns 429 with Retry-After. A cache failure during reservation returns 503. If releasing a reservation fails, it expires automatically. No raw IP or student identifier is stored by the new limiter.

## Staging checklist

1. Confirm the effective deployment uses the reviewed Pages function, a protected API origin, an authenticated edge identity and the intended Redis service. Verify provider DDoS coverage and the origin access policy separately.
2. Run a supervised synthetic class at the expected size. Check login success, 429, 503, user-visible wait time, CPU, database connections and simultaneous board saves. Include a second network and normal enrollment and recovery flows. Do not infer live capacity from the CI counter simulation.
3. Start provider request rules in observation mode where available. Exclude legitimate classroom traffic from interactive challenges only after checking school networks. Preserve baseline DDoS protections, file access controls and login throttles. Inspect provider aggregate traffic and origin errors. Keep credentials and request bodies out of logs.
4. Hold rollout if legitimate pupils are blocked, board saves slow down or cache availability is uncertain. Remove the opt-in list consistently across workers to return to the baseline. Schedule changes outside class starts since switching policies changes counter namespaces. Roll back the Pages revision separately if necessary.

## Scope

The school allowance can double password verification work on the selected gateway, so do not activate it before capacity testing. The counter assumes a single healthy primary with sufficient memory and expiry support. Worker access uses the same Django RedisCache internals as classroom access. Recheck after Django upgrades. There is no global infrastructure traffic ceiling here.

Body size checks and login budgets do not absorb volumetric attacks. Confirm the hosting provider's network protections and ensure origin traffic follows the intended path before rollout. No live traffic tests are part of this rehearsal.

References: [Django REST Framework throttling](https://www.django-rest-framework.org/api-guide/throttling/) and [Cloudflare DDoS protection](https://developers.cloudflare.com/ddos-protection/).
