# Blueprint — Rownaa Requirements Integration (Car/Ambulance Registration, Ambulance Service, Event & Wedding Service)

## Objective
Implement the four specification documents in `Requirements/`:
1. `Car-Registration.docx` — 3-Case Staff Admin Car Registration (no OTP), Admin Approval with Category override, Organization Vehicle/Driver Explorer, Case 1/2 locked driver vs Case 3 Replacement Driver (`বদলি ড্রাইভার`) swap, Customer live driver/vehicle sync.
2. `Ambulance-Registration.docx` — 3-Case Staff Admin Ambulance Registration (no OTP), 4 Ambulance categories + equipment checklist (`সঙ্গে কী কী আছে`), Admin Approval, Organization view, Replacement Driver swap for Case 3 only, Customer live sync.
3. `Rownaa_Ambulance_Service.docx` — Admin-editable Ambulance pricing (4 default categories + Add Category + per-category ON/OFF toggle + Base Fare + Per-KM Rate + Intercity round-trip rules), Customer booking flow hiding OFF categories and hiding Base/Per-KM breakdown (showing only final Total Price).
4. `Rownaa_Event_Wedding_Service_Specification.docx` — Event & Wedding service (`Wedding Groom Car`, `Wedding Guest Car`, `Event Car`), multi-row vehicle categories (`+ Add another category`), optional `approximateGuestCount`, strict 3-step pricing precedence (2+ cars -> no price / representative contact -> Admin manual quote & per-row car/driver; Outside Dhaka -> Intercity rates & no Decoration in form + Admin manual Decoration Charge; 1 car Inside Dhaka -> Groom/Guest separate Inside-Dhaka tables or Event separate Hourly table), Groom Decoration privacy & 100% advance rule (invisible to owners/drivers, excluded from owner payout & commission), and post-submit Groom <-> Guest cross-sell prompt creating linked bookings.

---

## Dependency Graph & Parallel Execution Lanes

```text
[Step 1: Blueprint & Architect Review]
                 │
                 ▼
[Step 2: Lane 1 — Database & Backend Modules]
   (database.js, shared/validations.js, src/modules/pricing/*,
    src/modules/fleetRegistry/*, src/modules/bookings/*, src/app.js)
                 │
        ┌────────┴────────┐
        ▼                 ▼
[Step 3A: Lane 2]   [Step 3B: Lane 3]
 Pricing & Booking   Admin Registry,
 Frontend Flow       Staff Form, Owner
 (js/pricing.js,     Isolation & Driver
  js/admin-pricing,  Registration
  index.html,        (admin-panel.html,
  js/app.js,          owner-panel.html,
  checkout.html,      driver-register.html)
  customer-panel.html)
        └────────┬────────┘
                 ▼
[Step 4: Automated Test Suite + Review Gates]
   (New unit/integration/security tests + full npm test + code-reviewer + security-reviewer)
```

---

## Step Details & Exit Criteria

### Step 1: Blueprint & Architecture Alignment
- **Owner:** Lead System Architect (`architect` subagent review)
- **Exit Criteria:** Schema, RBAC redaction rules, pricing precedence, and file ownership boundaries verified with zero conflicts.

### Step 2: Backend Core (Lane 1)
- **Files Owned:**
  - `database.js`
  - `shared/validations.js`
  - `src/app.js`
  - `src/modules/pricing/pricing.repository.js`
  - `src/modules/pricing/pricing.service.js`
  - `src/modules/fleetRegistry/*` (new repository, service, controller, routes)
  - `src/modules/bookings/bookings.repository.js`
  - `src/modules/bookings/bookings.service.js`
  - `src/modules/bookings/bookings.controller.js`
  - `src/modules/bookings/bookings.routes.js`
- **Key Invariants:**
  - Existing `npm test` suites remain 100% green (backwards-compatible config migration & booking schemas).
  - Case 1 & Case 2 vehicles cannot be assigned a different driver (`400`/`403`).
  - Case 3 driver swap validates replacement driver belongs to same `organizationId` and marks `isReplacementDriver = true`.
  - Only `approved` registry vehicles can be assigned to bookings.
  - Owner/Driver roles NEVER receive `decorationTier` or `decorationCharge` in booking payloads, and `price`/`carFare` excludes decoration.
- **Verification:** `npm test` passes.

### Step 3A: Frontend Pricing & Customer Booking Flow (Lane 2) — Parallel with Step 3B
- **Files Owned:**
  - `js/pricing.js`
  - `js/admin-pricing.js`
  - `index.html`
  - `js/app.js`
  - `checkout.html`
  - `customer-panel.html`
- **Key Invariants:**
  - Ambulance hides OFF categories completely and shows ONLY final Total Price (no Base Fare / Per-KM rate shown to customer).
  - Event & Wedding enforces 2+ cars -> no price -> `"Our representative will contact you very soon."`; Outside Dhaka -> Intercity rates + no Decoration option; 1 car Inside Dhaka -> Groom/Guest/Event own rate tables.
  - Groom <-> Guest post-submit prompt pre-fills date, pickup, venue and links via `linkedBookingId`.
  - Customer Panel displays assigned vehicle + driver details, live driver swap updates, and manual quote confirmation + advance payment.

### Step 3B: Admin Staff Registration, Fleet Management & Owner Isolation (Lane 3) — Parallel with Step 3A
- **Files Owned:**
  - `admin-panel.html`
  - `owner-panel.html`
  - `driver-register.html`
- **Key Invariants:**
  - Admin Panel supports full 3-Case Car & Ambulance registration (no OTP), approval workflow with Car Category override, Organization detail view (all cars + all drivers + owner attribution), and Case 3 Replacement Driver (`বদলি ড্রাইভার`) assignment.
  - Admin Pricing UI exposes Ambulance & Event/Wedding rate editors, toggles, decoration prices, advance %, and Inside-Dhaka area list.
  - Admin Bookings UI supports manual total price for 2+ cars, row-by-row car/driver assignment, manual decoration charge for Groom outside-Dhaka, and linked booking badge.
  - Owner Panel never displays decoration charges and computes payouts strictly on car fare.

### Step 4: QA Verification & Security/Code Review Gate
- **Files Owned:** `tests/requirements-v2.test.js`
- **Verification:**
  - Full Jest test suite (`npm test`) passes with exit code 0, covering all new API endpoints, pricing rules, RBAC decoration redaction, Case 1/2/3 driver lock/swap constraints, and frontend script/DOM integrity.
  - `code-reviewer` and `security-reviewer` subagents verify final diff.
