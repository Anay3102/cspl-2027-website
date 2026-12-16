CSPL 2027 Player Registration
==============================

The existing website is in Marathi; the registration form in index.html is in
English. The separate payment page is payment.html and the secure Admin
Dashboard is admin.html. Player details and normalized photos are stored in
Supabase.

Supabase setup
--------------
Fresh project:
1. Create a Supabase project and run supabase/schema.sql in SQL Editor.

Existing project:
1. Back up the project before applying the migration.
2. Run supabase/migrations/20261214_payment_page_workflow.sql. It preserves
   registrations and photos, maps old payment states to the new workflow, and
   removes the old UTR column and its stored values.
3. Run supabase/migrations/20261214174500_bowling_hand_choices.sql to accept
   the three new bowling choices while preserving older player records.
4. Run the updated supabase/schema.sql to install the payment functions and
   policies.

The public status rate-limit migration is an alternative for installing only
that change on an already initialized database. Fresh projects should use
schema.sql, which includes the same table and RPC; do not apply the standalone
migration as an additional setup step.

Then complete setup:
1. In Authentication > Users, create the first Admin account.
2. Copy that user's UUID and register it in SQL Editor:
     insert into public.admin_users (user_id) values ('ADMIN-AUTH-USER-UUID');
   Only add trusted administrator accounts to this table.
3. Install the Supabase CLI and link this project.
4. Set a random, private 32-character-or-longer rate-limit pepper:
     supabase secrets set REGISTRATION_RATE_LIMIT_SECRET=YOUR_RANDOM_SECRET
   Supabase provides SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to the Edge
   Functions. Never put the service-role key in website code or GitHub variables.
   The payment-status lookup also uses REGISTRATION_RATE_LIMIT_SECRET to hash
   the caller IP before applying its server-side rate limit.
5. Deploy the public Edge Functions:
     supabase functions deploy submit-registration
     supabase functions deploy confirm-payment
     supabase functions deploy get-registration-status
   supabase/config.toml disables JWT verification for these public endpoints.
   The functions use the service-role key only server-side. The public status
   endpoint accepts a random UUIDv4 as a bearer reference and returns only the
   payment state; it returns the final Registration ID only after admin approval.
6. In Authentication > URL Configuration, set the public site URL and include
   the local development URL in the allowed redirect URLs.

Registration and payment workflow
----------------------------------
- Players complete the existing registration form. The browser validates the
  details and normalizes the photo to 512x512 before saving.
- The form is in English. Bowling has three choices: Right Hand, Left Hand, and
  Nothing. Existing records remain intact when the bowling migration is applied.
- Batting style is no longer collected or shown in reports. Existing projects
  retain any previously stored values; the fresh schema no longer includes it.
- Supabase creates a unique registration reference and stores the player and
  private photo with status Awaiting Payment. The form does not collect a UTR.
- After the database confirms the save, the browser opens payment.html with the
  reference. The reference is also kept in local storage so a refresh or return
  visit can reload payment status without storing player details in the browser.
- The payment page displays the reference, fee, PhonePe / Google Pay / Paytm
  links, the official QR and UPI ID. It does not retrieve or display the
  player's name or registration date. Its payment button only submits a request
  for manual verification; it never confirms payment.
- The request changes status to Payment Verification Pending. An Admin checks
  the UPI account statement, then approves or rejects the payment in admin.html.
- Only Admin approval changes status to Payment Verified and creates the final
  CSPL27 registration ID. The payment page polls for status and displays
  Registration Confirmed Successfully after approval.
- Rejected payments can be paid again and resubmitted for manual verification.
  The unique WhatsApp index prevents duplicate registrations.

UPI payment details
-------------------
PhonePe, Google Pay, and Paytm use the configured UPI ID and a ₹199 payment
link. Set VITE_UPI_ID as needed and optionally set VITE_UPI_QR_URL to display
the official QR image. If no QR image is configured or it cannot be loaded,
the payment page says the QR code will be available soon; UPI app links and
copying the UPI ID remain available. Clicking the payment confirmation button
is not proof of payment.

Local development
-----------------
1. Install Node.js 22 or newer and run npm ci.
2. Copy .env.example to .env and fill in the Supabase URL and public anon /
   publishable key. These values are public frontend settings; do not use a
   service-role key. UPI variables are optional overrides.
3. Run npm run dev and open the local Vite URL.
4. Run npm test and npm run build to check the application.
5. To preview the built site, run npm start after npm run build.

GitHub Pages deployment
-----------------------
1. In GitHub repository Settings > Pages, select GitHub Actions as the source.
2. In Settings > Secrets and variables > Actions > Variables, add
   VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY. Optionally add VITE_UPI_ID and
   VITE_UPI_QR_URL to configure the optional QR image. Never add a Supabase
   service-role key.
3. Push to the main branch or manually run the Deploy CSPL website workflow.
   The static build includes index.html, payment.html and admin.html.

Admin use and reports
---------------------
- Open admin.html and sign in with a Supabase Auth account listed in admin_users.
- Search by player name or WhatsApp, filter payment states, and view the
  registration reference, date, player photo and complete player details.
- Approve or reject only Payment Verification Pending requests. Check the UPI
  account statement independently; the website does not verify a payment.
- Approval assigns the final Registration ID. Reports use database records and
  include the reference, final ID when assigned, player details, payment state,
  dates and photo. No UTR is collected or included.
- Photos remain private and are accessed only through Admin authorization.

Data and security
-----------------
- Row Level Security prevents public reads of registration records and photos.
- Public payment pages use the random UUIDv4 registration reference as a bearer
  capability to retrieve the payment state and, after approval, the final
  Registration ID. It is not identity authentication; keep the reference
  private. The status endpoint validates references, rate-limits requests per
  caller IP using a keyed hash, and never returns player names or registration
  dates. Admin access is required for full player records, photos and approval
  actions.
- Registration, payment confirmation and status lookup are server-side Edge
  Functions. Only the Admin-only database function can verify a payment or
  assign a final Registration ID.
- Processed photos are kept in a private Supabase Storage bucket. Configure
  Supabase backups and review Free Plan storage/database limits before opening
  registration.
