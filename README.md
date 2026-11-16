# Vanguard Commercial Distribution

BI, distribution-management and anomaly-detection app. React 18 + TypeScript + Vite + Tailwind on the front end; Supabase (Postgres 17, Auth, RLS, RPCs) as the backend.

## What is verified, and what is not

| Item | Status | How |
|---|---|---|
| Schema (15 tables incl. the 13 required), RLS on all, 9 migrations | Applied to the Supabase project | `list_migrations` / SQL checks |
| Seed: 24,500+ persisted rows, no orphans, no duplicates, no ledger drift | Verified by SQL | `admin_health_report()` + test suite |
| 14 anomaly rules each detect their seeded case; scan is idempotent | Verified (local and remote) | `supabase/tests/rls_permission_matrix.sql` |
| Role/permission matrix (anon, inactive, viewer, analyst, admin) | 55/55 local; remote 54/55 on first run, the single failure (anon default grants) fixed by migration 09 and re-verified by direct query | same file |
| `npm run typecheck` and `npm run build` | Pass | — |
| Light/dark layout at desktop and phone width | Rendered against **mocked** API responses | Playwright screenshots |
| Browser login, sign-up, forgot/reset password, email delivery | **Not tested** (no Auth users exist; depends on your Auth email settings) | — |
| Pages against live data as a real signed-in user | **Not tested** end-to-end | — |
| Unit/component tests for the front end | **Not written** | — |

## Setup

```bash
npm install
cp .env.example .env.local     # set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY
npm run dev
```

Only the **publishable** key belongs in the front end. Never put the service-role key or the database password in any `VITE_*` variable or source file.

### First administrator
1. Create a user (Dashboard → Authentication → Users, or use "Request access" on the login page).
2. Edit the email in `supabase/bootstrap_admin.sql` and run it in the SQL editor.
3. Sign in. Further users are activated and given roles on the **Users** page.

## Database

Apply `supabase/migrations/*.sql` in order (`supabase db push`, or paste into the SQL editor).

| File | Purpose |
|---|---|
| 01 schema | tables, enums, indexes, constraints |
| 02 security | role helpers, audit and guard triggers, RLS policies, column grants |
| 03 analytics | list views (`security_invoker`), dashboard/report/admin RPCs |
| 04 anomaly detection | 14 rules, idempotent `run_anomaly_scan()` |
| 05–07 | profile-name view replacement, audit hardening, detection tuning |
| 08 reports | customer activity, payment reconciliation, carrier performance |
| 09 revoke anon defaults | removes Supabase's default anon grants, closes them for future objects |

### Seeding
`supabase/seed/01…05_*.sql`, run in order as postgres. Deterministic (md5-based) and re-runnable (`ON CONFLICT DO NOTHING`). Result: 40 suppliers, 300 products, 600 customers, ~2,550 orders with items, ledger movements, shipments, transactions, and detected anomalies.

### Tests
`supabase/tests/rls_permission_matrix.sql` creates throw-away users inside one transaction and **always rolls back** (the result is the exception message: `TESTS PASSED` / `TESTS FAILED` plus one line per check). Run it as postgres in the SQL editor or psql. It covers the permission matrix, review workflow, ledger rules, scan idempotency, 15,000-record target, duplicate detection, ledger-vs-stock, total formulas, RLS coverage and anon privileges.

## Permission matrix

| Capability | viewer | analyst | admin |
|---|---|---|---|
| Read business data, dashboard, reports, search | yes | yes | yes |
| Export CSV | no | yes | yes |
| Investigate anomalies: assign to self, add notes, mark investigating | no | yes | yes |
| Assign to others, resolve / dismiss / reopen | no | no | yes |
| Edit products, customers, suppliers, orders, shipments; adjust stock | no | no | yes |
| Run detection scan, health checks, settings, rules, users, audit log | no | no | yes |
| Change own role or activation | no | no | no |

Roles are read from `public.profiles`, never from JWT `user_metadata`. Anon has no access to anything.

## Definitions
- **Booked revenue**: orders in confirmed, processing, shipped or delivered status.
- **Outstanding**: max(order total − net completed payments, 0).
- **Pending shipments**: pending, in transit or delayed. **Overdue**: not delivered and past expected date.
- **Inventory value**: Σ max(stock, 0) × unit cost. Stock is maintained by an append-only ledger.

## Known behaviour
- The seed deliberately plants integrity issues (negative stock, subtotal mismatches, duplicate references) so the rules have something to find. Health checks report these as warnings; structural problems are failures.
- Several rules can legitimately fire on the same record.
- The Supabase project also contains six unrelated tables (`sales_fact` and five `*_dimension`). They are not used by this app. Migration 09's blanket `revoke … from anon` also removed anon grants on them.
- Migration history is not exposed through the API; the migration files in this repo are the source of truth.
- `list_assignable_users()` is `SECURITY DEFINER` by design (viewers get an empty list); the Supabase linter flags it as a warning.
