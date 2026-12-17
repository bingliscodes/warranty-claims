# Warranty Claims App — Design

**Date:** 2026-11-19
**Status:** Approved by the owner on 2026-11-19. Amended 2026-11-19 with deployment readiness (§17), approved by the owner. Amended 2026-12-02 with the owner's hosting decisions: Postgres in a container on a VPS, Caddy in place of nginx, and Cloudflare R2 for photos.
**Source:** `warranty_wireframe_v2.excalidraw` (repo root), plus decisions made in conversation on 2026-11-19.

**How to read this:** unmarked statements are the owner's decisions. **[Proposal]** marks Claude's calls, which the owner can overrule while reviewing.

---

## 1. Why

Today, techs email photos and claim information to the reviewer, Kim. She renames the photos and organizes them by hand.

The app replaces that:
- Techs file each claim, with its photos, from their iPhone.
- Kim gets every claim in one place, talks to the tech on the claim, tracks its status, and exports the photos already named in the warranty company's convention.

## 2. Goals, non-goals, anti-goals

**Who v1 is for:** the owner, developing on a personal laptop with their own iPhone on the same Wi-Fi, building toward a demo for Kim. After the demo and any changes, the next step is deploying for a pilot with Kim and techs. That deployment is a separate plan.

**Goals (v1)**
- A tech files a complete claim from an iPhone in one sitting, without losing work if Safari reloads the page.
- Year, make and model are prefilled from the VIN.
- A reviewer sees every claim and can:
  - edit it and set its status;
  - chat with the tech about it;
  - export its photos, named per the convention, in one step.
- Reviewers are emailed when a new claim comes in. In v1 that email lands in a local mail catcher.
- Techs and reviewers see at a glance which claims have unread activity.

**Non-goals (v1)**
- **Real customer data.** v1 runs in test mode with anonymous sessions.
- **Planned for after the demo:** hosting, HTTPS, a real email service and monitoring (Dozzle, §17).
- **Not planned yet:** Entra ID sign-in, and anything involving invoices.
- **Not building:** real-time chat, email to techs on replies (the unread marker covers it), deleting photos, and shrinking photos before upload.

**Anti-goals [Proposal]** These would make v1 a failure even if it otherwise works:
- A tech loses an in-progress claim.
- Real customer data is entered while anonymous mode is on.
- Exported photos carry wrong or inconsistent names.
- A tech can see another tech's claims.

## 3. Constraints

- Intake happens on iPhone Safari. Review happens on a laptop, possibly on mobile later.
- **Frontend:** React + Vite + TypeScript, tested with Vitest + React Testing Library.
- **UI:** shadcn/ui components (on Tailwind CSS) for a clean, modern look, with light and dark themes.
  - **The components sit on Base UI, not Radix** (owner's decision, 2026-11-24). Base UI is shadcn's default now and is where its new components are built. Switching cost almost nothing before any screens existed, and would touch every screen later. **[Proposal]** The theme follows the device's setting by default, and a toggle in the nav bar overrides it and is remembered on that device.
- **Backend:** FastAPI + Uvicorn + SQLAlchemy + Pydantic, tested with pytest.
- **Database:** PostgreSQL, with jsonb for flexible form data.
- **Photo storage:**
  - S3-compatible object storage: Cloudflare R2 in production (owner's decision, 2026-12-02), SeaweedFS on the laptop. Nothing AWS-specific.
  - The bucket is private; uploads and downloads go through pre-signed URLs. Uploads use pre-signed PUT, because R2 doesn't support pre-signed POST (§8).
  - Photos are stored as untouched originals: full resolution, with the photo's original date/time information.
- **Photo reading:** the VIN photo's barcode is read in the browser with zxing-wasm. It only prefills the VIN. No OCR in v1 (§8).
- **VIN decoding:** NHTSA's free vPIC service. It only prefills fields.
- **Local development:** the owner's personal laptop, which has Node and Docker. **[Proposal]** Docker Compose runs Postgres, an S3-compatible store and a local mail catcher. The store is SeaweedFS (owner's decision, 2026-11-19): MinIO's official Docker images were withdrawn, and SeaweedFS passed a check of pre-signed POST limits, the `uploads/` expiry rule, server-side copy, download filenames and CORS. That check covered pre-signed POST; the task that moves uploads to PUT (§8) checks PUT on SeaweedFS too.
- **Phone access in v1:** the iPhone reaches the laptop over local Wi-Fi. The app, the API and the pre-signed upload/download URLs must use an address the phone can reach, not `localhost`.
- No real customer data until Entra ID sign-in replaces anonymous sessions.

## 4. Approaches considered

| Decision | Options weighed | Chosen, and why |
|---|---|---|
| Claim storage | All jsonb / hybrid / all columns | **Hybrid.** A field gets its own column if the app *does something* with it: search, filter, filenames, email. Display-only fields live in a jsonb `form_data`, so form changes don't need migrations. |
| Keeping intake safe on iPhone | A: draft on device, upload everything at submit / B: upload each photo as it's picked, keep a small draft on device / C: server-side draft claim | **B.** A reload re-uploads nothing, and submit is one small request. Cost: orphaned photos from abandoned drafts, which a bucket cleanup rule removes. A was rejected because iOS can clear large browser storage and the upload fails at the worst moment. C adds draft states, cleanup, and drafts leaking into queries. |
| Sign-in for v1 | Email + password / Entra ID now / anonymous persistent session | **Anonymous session** while data is fake. It avoids building a credential flow Entra will replace anyway. It's built so Entra replaces only the step that creates a user. |
| Chat delivery | Polling / server-sent events / WebSockets | **Polling** while a claim page is open. Chat doesn't need to be real-time. |
| Frontend | React / Jinja + HTMX / Vue | **React + Vite + TypeScript.** It suits the photo-heavy intake, the in-browser barcode reader, direct uploads and draft recovery. |
| Reviewer notification | Email / SMS / in-app only | **Email.** |
| Warranty company names | Free text with suggestions / list in a settings file / list reviewers manage | **Free text that suggests names used before** (confirmed by the owner, 2026-11-23). The phone gets every name used so far from `GET /api/options` and filters it as the tech types, so typing sends no requests. |
| Damage photo descriptions | Free text / a fixed list plus an "Other" free-text choice / a fixed list. Where the list lives: a Python enum stored as an enum column / a list in code that the API checks, with a plain text column / a database table | **A fixed list in code, checked by the API; the column stays plain text** (owner's decision, 2026-11-23; wireframe v3). An enum column would refuse to load old claims once a label is retired, and a table is more than a placeholder list needs. "Other" was dropped: it would let any text through, so the API couldn't enforce the list, and a fixed list lets the naming code assume clean labels. |
| Bad photos after submission | Nothing / reviewer excludes from export / reviewer deletes | **Exclude from export**, reversibly. Deleting can come later; the exclude flag already marks the photos involved. |
| Photo size | Untouched originals / shrink on the phone | **Originals.** See how upload speed holds up. |
| Runtime versions | Postgres 16 and Python 3.12 / the newest releases (Postgres 18, Python 3.15) / the newest our dependencies fully support | **Postgres 18 and Python 3.14** (owner's decision, 2026-11-19). Postgres 19 isn't released. Python 3.15 is a month old and uvicorn's compiled extras don't ship for it yet. In production Postgres runs from the `postgres:18` image (see "Database hosting"), so no host has to offer it. |
| Database hosting | The host's managed Postgres / Postgres in a Docker container on our own VPS, with backup scripts | **A container on the VPS** (owner's decision, 2026-12-02). The app only sees `DATABASE_URL`, so the code doesn't change. Cost: we take on what a managed database does for us: backups with a tested restore, copies kept off the VPS, and version upgrades (18 to 19 needs a dump and restore). |
| Photo storage host | DigitalOcean Spaces / Vultr Object Storage / Cloudflare R2 | **Cloudflare R2** (owner's decision, 2026-12-02). Cost: R2 doesn't support pre-signed POST, so uploads move to pre-signed PUT, and the 30 MB cap moves to submit (§8). |
| Production serving | A: one container, FastAPI serves the built frontend and `/api` / B: a web server container (first planned as nginx) serves the built frontend and reverse-proxies `/api` to a separate backend container / C: frontend and API on separate domains | **B.** The owner has run this setup before. It mirrors the dev setup, where Vite proxies `/api`. C was ruled out because it breaks the same-origin session cookie and Origin check. **The web server is Caddy, not nginx** (owner's decision, 2026-12-02), and Caddy also handles HTTPS on the VPS (owner's decision, 2026-12-02). See §17. |
| Claim lifecycle | No status / reviewer-set status | **Reviewer-set status.** |
| Time zone for the export month | One company time zone / tech's time zone | **The tech's time zone** at submission. |

## 5. Roles and access

- **First visit:** a role picker asks for a name and a role (tech or reviewer). Reviewers also enter a notification email, which they can change later.
  - **An empty email box means no email** (owner's decision, 2026-11-24). The role picker and the profile page send `null`, never `""`, which the backend rejects. A tech's profile sends only the name.
  - **A rejected form says why** (owner's decision, 2026-11-24). When the backend refuses the role picker or the profile page (a 422, such as a bad email), a red alert above the button shows its message.
- **Tech:**
  - Creates claims and sees only their own.
  - After submitting, can **add new photos**: damage photos (with descriptions), plus a mileage photo if the claim doesn't have one yet. Cannot change any existing field, photo or description.
  - **[Proposal]** Can't add photos once a claim is Closed. Chat stays open.
  - Chats on their own claims.
- **Reviewer:**
  - Sees all claims.
  - After submission, can:
    - edit every claim field, including photo descriptions;
    - set the claim's status;
    - exclude a photo from export, or include it again.
  - Chats, exports, and gets an email for each new claim.
- Anyone can pick any role. That's acceptable only because the data is fake.

## 6. Sessions (test mode) and the path to Entra ID

- The session cookie is the identity. The server sets it as HttpOnly. Safari caps cookies set by JavaScript at 7 days, so it must not be a JavaScript cookie.
- **[Proposal]** The cookie lasts about one year and renews on each visit. Expiry would delete a tech's identity.
- If a tech clears Safari data or switches phones, they lose their identity and their "my claims" list. Their claims stay visible to reviewers.
- **[Proposal]** A "Test mode — don't enter real customer data" banner shows whenever anonymous mode is on.
- **"Switch role" ends the session and forgets the stored current user** (owner's decision, 2026-11-24), so the previous name never flashes after picking a role again.
- **Only a 401 sends you to the role picker** (owner's decision, 2026-11-24). When the backend can't be reached or fails another way, the page says "Can't reach the server" with a Retry button. Otherwise a sleeping laptop would make people create a second user for nothing.
- **When Entra ID arrives:**
  - The users table already carries a role and an empty external-ID column for the Entra user ID.
  - Sessions and the single "who is the current user?" check every route uses stay as they are.
  - Only the step that creates a user changes.
  - How long Entra sessions last will be decided with IT.

## 7. Claim contents

**Required to submit**
- **Customer:** first name, last name, phone (10-digit US), address, city, state (searchable dropdown), ZIP (5 digits).
  - **A phone number with the country code is accepted** (owner's decision, 2026-11-23). An 11-digit number that starts with 1, such as iPhone autofill's "+1 (608) 555-0134", loses the 1 and is stored as 10 digits. US area codes never start with 1, so a leading 1 there is always the country code. Any other 11-digit number is still rejected.
- **Vehicle:** year (4 digits), make, model.
- **VIN [Proposal]:** the VIN value is required, following from "VIN photo required"; the VIN appears in every export filename and in the reviewer email. Rule: 17 characters, letters and digits except I, O and Q.
- **Warranty company:** free text, suggesting names already used on earlier claims.
- **Photos:**
  - A VIN photo.
  - At least one damage photo. **Every damage photo needs a description, picked from the list of damage labels** (§8).

**Optional**
- Claim number and contract number. The reviewer usually adds these later.
- Mileage value and mileage photo.

**Set by the app**
- **Status:** Submitted, Approved or Closed. A new claim starts as Submitted.
  - **[Proposal]** Reviewers can set any status at any time, including reopening a claim.
  - **[Proposal]** Status is independent of the claim number; entering a claim number doesn't change it.
- **Submission time and the tech's time zone.** The browser supplies the time zone.

**Where each field lives [Proposal]**
- **Columns:** customer first name, customer last name, VIN, warranty company, claim number, status, submission time zone.
- **`form_data` (jsonb):** phone, address, city, state, ZIP, year, make, model, mileage, contract number.

## 8. Intake (iPhone)

This follows the wireframe's two intake phases.

1. **Free response:**
   - Customer fields and the warranty company.
   - The vehicle section starts with the VIN photo and the VIN field, so the VIN lookup can fill year, make and model on the same screen. This moves the VIN photo up from the wireframe's photo phase.
   - Optional claim number and contract number.
2. **Photos:**
   - Damage photos, each with a required description picked from a searchable dropdown of damage labels (wireframe v3; owner's decision, 2026-11-23).
     - The API rejects any description that isn't on the list. There is no "Other" choice.
     - The list lives in the backend code, and the phone gets it from `GET /api/options`.
     - **The real list** (owner, 2026-12-02; it replaced the placeholder `Wheel RF`, `Wheel LF`, `Wheel LR`, `Wheel RR`): `Hood`, `Roof`, `Roof Rails`, `Front Fender(s)`, `Rear Quarter(s)`, `Front Door(s)`, `Rear Door(s)`, `Door Edges`, `Tailgate/Liftgate/Decklid`, `Truck Bedside(s)`, `Cab Corners (Trucks)`, `Rocker Panel`. **Added 2026-12-17 (owner):** `Wheel Cosmetic/Curb Rash`, `Wheel Bent`, `Wheel Remanufacturing`, `Windshield`, `Interior`.
     - **One label covers tailgate, liftgate and decklid** (owner's decision, 2026-12-02), to keep the dropdown short. It's spelled `Decklid`, the usual one-word form, so its filename follows the same rule as every other label (§12).
     - **The wheel labels have no dash** (owner's decision, 2026-12-17): `Wheel Bent`, not `Wheel - Bent`. A label can't hold a `-` (§12).
   - The optional mileage photo with the mileage field.

**Getting there:** a "New claim" link in the nav bar, shown only to techs (owner's decision, 2026-11-30). A reviewer who opens `/intake` is sent to the claims list. The claims list (Task 15) may add a button too.

**The form** (2026-11-30):
- **Searchable dropdowns use Base UI's own widgets** (owner's decision). The tech types into the field and the list filters below it.
  - State and the damage labels use Base UI's Combobox, through shadcn's `combobox` component.
  - The warranty company uses Base UI's Autocomplete: free text, with earlier names suggested. shadcn has no autocomplete component, so ours copies the combobox's styling.
  - Rejected: Popover plus Command, the older pattern from shadcn's Radix version. It opens a separate search panel, and has no free-text mode for the company.
- **My proposals, accepted by the owner:**
  - Field errors appear after the first tap on Next, then update as the tech fixes them. Next also focuses the first bad field, so the phone scrolls to it.
  - A disabled Submit lists what's still missing.
  - A photo the phone can't open (for example, HEIC picked on a laptop) shows "Couldn't open that photo. Use a JPEG or PNG." iPhone Safari should convert HEIC to JPEG itself, because the file input accepts only JPEG and PNG.
  - If the form options fail to load, step 2 shows an error with Retry: a damage photo can't get a label without them.
  - The mileage photo can be removed. The VIN photo can't: it's required, and picking a new one replaces it.
  - After a successful submit, the phone opens the claim's page.
  - Damage photos picked together are listed in the order each one is ready (its thumbnail made), which may differ from the order picked. The export names photos by their description, so order only affects the list. Rejected: keeping the pick order, which would mean `addPhoto` adding a placeholder before the thumbnail.

**Behavior**
- **Uploads:**
  - Each original photo uploads straight to storage through a pre-signed URL as soon as it's picked.
  - **Uploads use pre-signed PUT, not POST** (owner's decision, 2026-12-02). Cloudflare R2 doesn't support pre-signed POST. The PUT URL signs the photo's content type, so the store still refuses any other type. Checked on R2 on 2026-12-09: an upload with another type got 403 (deployment plan, Task 5, Step 5).
  - **The 30 MB cap is checked at submit** (owner's decision, 2026-12-02). With pre-signed POST the store enforced it, but R2's docs don't promise to enforce a size signed into a PUT URL. Submit already looks up each upload in storage, so it also refuses any photo over 30 MB. An oversized file can still land in `uploads/`, but it's never attached, and the 7-day rule deletes it. Rejected: also signing the exact size into the URL, which needs testing against a real R2 bucket.
  - **The phone also refuses a photo over 30 MB before uploading it** (owner's decision, 2026-12-02), as it refuses other file types. Without this, the photo would upload and fail only at submit, without saying which photo.
  - **The move to PUT is its own task, before Task 16** (owner's decision, 2026-12-02), so Task 16's end-to-end check covers it.
  - **[Proposal]** Each photo shows uploading, done or failed status, with a retry.
- **Draft:**
  - The draft lives on the device: text fields, references to uploaded photos, descriptions and small thumbnails.
  - It's restored after a reload and cleared after a successful submit.
  - **After a reload, every photo without a key comes back as failed with "Pick again"** (owner's decision, 2026-11-25). Picked files live only in memory, so a reload loses them. A photo that was still uploading, or had already failed, can't be retried and has to be picked again. An uploaded photo keeps its key and needs nothing.
  - **"Pick again" keeps the photo's place and its description** (owner's decision, 2026-11-25). The new file takes over the same slot and uploads. Rejected: removing the photo and adding the new file, which makes the tech pick the description again and moves the photo to the end.
- **Reading photos:**
  - **No OCR in v1** (owner's decision, 2026-12-01: "a lot leaner, and mileage is much easier to enter than VIN"). Tesseract.js read the VIN from none of 2 real labels and the mileage from none of 2 odometer photos, and it filled a wrong mileage both times. A web image of a segment-display odometer gave a stray "9". A phone photo of a digital cluster showing 93040 gave "2204" (the speedometer's "220" and a stray digit); OCR never read 93040, even cropped to it and inverted. On the iPhone it took about 1.5 minutes on a noisy label. Removing it drops two packages and about 15 MB of files the app served. The mileage photo still uploads as evidence, and the tech types the mileage. Rejected: filling only a plausible mileage (OCR never saw the real number); showing the read as a suggestion (new UI for the same wrong numbers).
  - The VIN photo's barcode prefills the VIN. The field stays editable, and a failed read never blocks the tech.
  - **The app serves the reader's files itself, not a CDN** (owner's decision, 2026-11-25, made for Tesseract.js and kept for zxing-wasm). By default the phone would download them from the jsDelivr CDN on first use. Serving them from the app means no third-party code runs in the page, reading works without internet access, and the files always match the installed version.
  - **A script copies the files** from `node_modules` into `frontend/public/barcode/` (gitignored) before `npm run dev` and `npm run build` (my proposal, accepted by the owner on 2026-11-25). Vite serves `public/` in development and copies it into the build, so Caddy serves the files in production.
  - **Barcode reading is part of v1** (owner's decision, 2026-11-30, first planned for after v1). On the iPhone, OCR read neither of two real VIN labels: the windshield plate above, and a door-jamb sticker whose VIN is printed sideways (turned upright, OCR still dropped or misread a character). Both labels carry a barcode of the VIN (a Data Matrix on the plate, a linear barcode on the sticker), and a barcode is read exactly or not at all.
    - **The library is `zxing-wasm`, reader only** (owner's decision, 2026-11-30). It reads linear barcodes (Code 39, Code 128) and 2D codes (Data Matrix, QR). It's MIT licensed with no runtime dependencies, and its ~950 KB wasm file is served by the app like the OCR files. Rejected: `barcode-detector`, a wrapper over the same engine whose native path iPhone Safari lacks; `@zxing/library`, pure JavaScript but no longer actively developed, slower and weaker on photos.
    - **Barcode first, OCR only if it finds no VIN** (owner's decision, 2026-11-30; replaced by barcode only on 2026-12-01, below). The barcode text goes through the same VIN checks, check digit included, allowing the leading `I` some import barcodes add. Rejected: running both at once, which always costs the OCR download and work.
    - **The photo read shows a hint above the VIN field** (owner's idea; details my proposal, accepted, 2026-11-30): grey text, "Reading the VIN from the photo…" while it runs, then "Couldn't read the VIN from the photo. Type it below." if nothing was found. It shows only while the field is empty, and a new pick starts over. The mileage photo did the same until OCR was removed. This replaces "OCR failures are silent" for the photo read; a failed VIN lookup stays silent.
    - **Built as its own task after Task 14 is committed** (owner's decision, 2026-11-30), with its own iPhone check.
    - **The VIN is read from its barcode only; OCR no longer reads VIN photos** (owner's decision, 2026-12-01). On the iPhone the barcode filled the windshield plate's VIN in about 2 seconds, while OCR took about 1.5 minutes to find nothing on the door sticker. OCR found the VIN in 0 of 2 real photos, and most vehicles the techs see should carry a VIN barcode. A label without a readable barcode gets "Couldn't read the VIN…", and the tech types it. `extractVin` and its tests were deleted (they're in git history up to Task 14's commit). Rejected: keeping OCR with "You can type it now" in the hint, which still holds up a mileage read behind it (OCR reads one photo at a time); giving up after about 15 seconds, which needs OCR restarted to stop a read partway.
  - **All VINs are treated as North American, so a VIN read from a photo must pass the check digit** (owner's decision, 2026-11-30, "for now"; to confirm with the end user). Every vehicle built for the US market since 1981 has one, so a VIN that fails it is a misread. The barcode read requires it. (`extractVin` also dropped its VIN-shaped try for this reason, before VIN OCR was removed: that try filled a VIN one character off from a close-up of the door sticker.) Typed VINs are unchanged: they need only the VIN shape, as on the backend.
  - **OCR history** (Task 12 built it, Task 14b took it off the VIN, Task 14c removed it):
    - **A check digit catches typos, not junk:** about 1 in 11 random strings pass it, so every extra candidate `extractVin` tries is another chance of a fake VIN.
      - When OCR adds characters to a VIN, the last try slides a 17-character window along them, and a wrong window can pass by chance. A synthetic label drawn in one font did this in testing; the same label in another font read exactly. Left as is (owner's decision, 2026-11-30).
      - **Gluing is capped at 4 pieces** (owner's decision, 2026-11-30). On a real photo of a windshield VIN plate, OCR read the dusty glass as about 1,000 junk words, and the gluing try built check-digit-valid fake VINs from 6 to 10 junk pieces in each of 4 reads. A real VIN split by OCR comes in 2 or 3 pieces. Rejected: filling only VINs the lookup recognizes, which makes OCR depend on vPIC being up.
    - **Some plates can't be read, accepted for v1** (owner's decision, 2026-11-30). Tesseract read nothing from a windshield VIN plate's thin, light lettering on a grey plate, even cropped to the text line and cleaned up. The tech types the VIN, as with any OCR failure.
- **VIN decoding:**
  - When a valid VIN is entered or read from the photo, the app looks up year, make and model through NHTSA vPIC and fills them in. They stay editable.
  - If the lookup fails, the fields stay blank for the tech to fill.
  - **The lookup route is strict** (owner's decision, 2026-11-24). The phone trims and uppercases the VIN before looking it up, so the backend doesn't clean it again: a VIN that fails the VIN rule, lowercase included, gets 422 and no lookup is made.
  - **An unknown VIN isn't an error** (owner's decision, 2026-11-24). vPIC answers it with blank fields, so the route answers 200 with year, make and model all null, and the phone fills nothing.
  - **[Proposal]** The lookup goes through the backend with a short timeout. It fills only fields that are still empty, so it never overwrites what the tech typed.
- **Submit:** one small request that references the uploaded photos, after which reviewers are emailed.
  - **Copy now, delete later** (owner's decision, 2026-11-20). Submit copies each photo from `uploads/` to `claims/{id}/`, and deletes the `uploads/` originals only after the claim is saved. If submit fails partway, the originals are still there, so the tech's retry works without picking photos again. If the delete fails, submit still succeeds, because `uploads/` expires after 7 days anyway. The worst leftover is an unused copy under `claims/`. Adding photos to a submitted claim works the same way.
  - **The same photo key twice in one submit gets 422** with "Duplicate photo key" (owner's decision, 2026-11-20). Adding photos to a submitted claim follows the same rule (owner's decision, 2026-11-23). Otherwise it would hit the database's unique storage key and come back as an unexplained 500. A clear 422 is easier to debug and audit.
  - **A photo key must have the exact shape the upload route hands out**, `uploads/{the tech's user id}/{32 hex characters}.{jpg or png}`. Anything else gets 422 "Photo upload not found" before storage is asked about it (owner's decision, 2026-11-23).
    - Why: checking only that the key starts with the tech's own folder let `uploads/{id}/../{other id}/…` through to storage. Nothing leaked, but SeaweedFS answers 400 to such a key, and that came back as a 500.
    - Rejected: treating every storage error as "not found". It would report a storage outage as a missing photo.
  - **Where the photo rules are checked: split by what each rule needs** (owner's decision, 2026-11-23).
    - **Rules about one photo** live on the photo schema, which submit and add-photos share: a damage photo needs a label, and a VIN or mileage photo can't have one.
    - **Rules about the whole request** live on that request's schema: how many photos of each kind, and no repeated key.
    - **Rules that need the saved claim** live in a function the route calls after loading it: Closed, or already has a mileage photo.
    - Why: a malformed request is refused before the route runs and never touches the database, as submit already works. Rejected: one function holding every add-photo rule. It reads in one place, but works differently from submit and returns a different error shape.

## 9. Review (laptop)

The screens follow the wireframe's Review layout.

- **Claims list:**
  - Search matches customer name, VIN and claim number.
    - **Case-insensitive substring match with `ILIKE '%…%'`** (owner's decision, 2026-11-23), so partial VINs ("042788") and partial names ("smi") match.
    - Postgres full-text search was considered and rejected. It matches whole words only, so it misses partial VINs and names. Its English word-rooting also mangles surnames (Hayes becomes "hay").
    - Without an index, the search scans every row: about 200 ms for 100,000 claims. If that gets slow, a `pg_trgm` trigram index speeds up the same `ILIKE` queries with no code change.
  - A status filter.
  - Pagination, and an unread marker per claim.
  - **Search, status and page live in the URL** (owner's decision, 2026-12-01), as in `/?q=smith&status=approved&page=2`. Back from a claim returns to the same filtered page, and a filtered list can be linked to. Typing in the search box replaces the URL instead of adding a Back step per keystroke. Changing the search or the status goes back to page 1.
    - Considered: component state. It's simpler, but Back from a claim resets the list to page 1 with an empty search.
    - **The search box reads its text straight from the URL** (owner's decision, 2026-12-01), so the URL is the only copy. That needs the router to apply URL changes at once: `useTransitions={false}` on the router. With React Router's default (URL changes as low-priority transitions), typing in the middle of the box sent the cursor to the end. Transitions only help apps that load pages lazily, which this one doesn't.
      - Considered: the box keeps its own text in state, synced with the URL by effects. It keeps the router's default, but two copies can disagree, such as when the nav bar's "Claims" link clears the URL.
  - **On a phone, the list hides some columns** (owner's decision, 2026-12-01). A narrow screen shows the unread dot, customer, the last 8 of the VIN and the status; a laptop shows every column. Techs never see the "Tech" column, since every claim on their list is their own.
    - Considered: every column with sideways scrolling (cramped on an iPhone), and cards on the phone (two layouts to build and test).
  - **Smaller calls** (builder's proposals, accepted 2026-12-01):
    - Dates show in the viewer's time zone, like "Nov 13, 2026".
    - While the next page or search loads, the old rows stay on screen.
    - A failed load shows "Can't reach the server" with Retry. An empty list says "No claims yet", or "No claims match" while searching or filtering.
    - Previous is disabled on page 1 and Next on the last page. With no claims, it shows "Page 1 of 1".
    - The list doesn't poll. It refreshes when the tab regains focus and when the page is opened again, such as Back from a claim.
    - Techs also get a "New claim" button on the list, beside the nav bar's link (§8).
- **Claim detail:**
  - Claim details and status, editable by reviewers.
  - Info photos: the VIN photo with the VIN, and the mileage photo with the mileage.
  - Damage photos with descriptions, which reviewers can change to another label from the same list.
  - A per-photo "exclude from export" toggle; excluded photos are shown greyed out.
  - The chat thread.
  - An export button.
  - **Picking a damage label saves it straight away** (owner's decision, 2026-12-02), like the exclude toggle. A wrong pick is fixed by picking again.
    - Considered: pick, then a "Save description" button. One more click, plus a rule to stop a blank label being saved.
  - **The page keeps the photo links it already shows** (owner's decision, 2026-12-02). The page checks for new photos every 10 seconds, and every photo-list call signs fresh download links: the signature includes the time it was made, so the same photo gets a different URL each time. Taking each check's links would make the browser download every full-size photo again every 10 seconds. So the page uses a check's link only for a photo it isn't showing yet.
    - Links expire after 15 minutes. Photos already on screen stay visible, but opening one in a new tab after that needs a page reload. If that bites, the page can take fresh links every 10 minutes.
    - Considered: checking for photos less often (still downloads them again, and new photos show up later), and stable links by sending photos through our API (the most work, and photo files would pass through our server, which §8 avoids).
  - **Smaller calls** (builder's proposals, accepted 2026-12-02):
    - The reviewer's form reuses the intake rules: the step 1 checks (without the VIN photo) for the errors, which show after the first Save, and the intake's cleanup of values (phone digits, state code, numbers) before comparing.
    - **Save sends only the fields that changed,** so two reviewers editing different fields don't overwrite each other. The `form_data` fields go together, whole, if any of them changed.
      - **Two reviewers editing two different `form_data` fields do overwrite each other** (accepted for v1, owner's decision, 2026-12-03): the later Save sends the whole `form_data`, the other field's old value included. v1 has one reviewer (Kim). The upgrade, if a second reviewer joins, is in §15.
      - Considered: the server merges `form_data` (Save sends only the changed fields inside it; needs a partial schema and changes to the PATCH route), and refusing stale saves (§15).
    - A rejected save (422) shows the server's message in a red alert.
    - When every photo is excluded, the download link is hidden and a line says why: the export would refuse (§12).
    - **The photos panel** (builder's proposals, accepted 2026-12-03):
      - A failed photo change (label or exclude) shows "Couldn't save:" and the server's message under that photo, and the label box goes back to the saved label.
        - **No Retry button** (owner's decision, 2026-12-03): picking the label again, or clicking the toggle again, is the retry, as with a wrong pick. Considered: a Retry button that resends the failed change.
      - **The label box always shows the saved label** (owner's decision, 2026-12-03). Text typed to search the labels lasts only while the box is in use: leaving it without a pick (a cleared box, or "door" typed) puts the saved label back, and nothing is sent. Considered: leaving the typed text until a reload (the box would show a label that isn't saved).
      - Clicking a thumbnail opens the full photo in a new tab.
      - A photo's dropdown and toggle are disabled while its change saves, so two saves can't finish out of order.
      - Keeping the shown links is one function, `keepShownUrls`, plugged into TanStack Query's `structuralSharing` option. TanStack runs it on every new photo list: each fetch (the first load, the 10-second checks, a refetch on window focus) and the list a photo change writes back.
      - If the photos fail to load, the page says "Couldn't load the photos" with a Retry button, like the claim.
    - **The chat** (builder's proposals, accepted 2026-12-03):
      - Send is disabled while the box is blank (spaces only) or a message is sending.
      - A failed send keeps the typed text and shows the server's message.
      - Each message shows the sender's name and role and a local time, like "Dec 3, 2:15 PM", oldest first.
      - The 10-second checks pause while the browser tab is hidden, and resume when it's back (TanStack Query's default).
    - **A failed 10-second check keeps what's on screen** (owner's decision, 2026-12-03): the thread, the photos and a half-typed message stay, and the next check brings in what's new. A new message from a check never clears the box either. "Couldn't load the messages" (or photos) with Retry shows only when nothing has loaded yet.
    - The claim's own fields aren't re-checked while the page is open, so a reviewer's half-typed edits are never overwritten. Messages and photos are checked every 10 seconds, and each check fetches the whole thread.
- **Techs** see their own claims on the same screens, read-only, plus "add photos" (unless Closed) and chat.
  - **Photos picked in "add photos" are kept only in memory** (owner's decision, 2026-12-02). A reload loses the ones not sent yet, and the tech picks them again. Nothing on the server changes.
    - The add, upload, retry and remove steps are shared with intake through one hook, which doesn't decide where the list lives: intake keeps its list in the saved draft (§8), "add photos" in memory. Considered: a separate copy of those steps (about 30 lines repeated), and saving the "add photos" list on the phone like the intake draft (more code for a short task).
      - The hook is `usePhotoList(setPhotos)` (builder's proposal, accepted 2026-12-03): the caller passes a setter that takes an update function, so "add photos" passes React's own `useState` setter, and intake one that writes into its draft.
  - **Who can add photos, and the mileage photo, are worked out with the other page rules** (owner's decision, 2026-12-03): `permissions(me, claim, photos)` gives "add photos" (the owning tech, while the claim isn't Closed) and "add a mileage photo" (also only while the claim has none). Considered: working out the mileage rule inside "add photos", which splits the rules across two files.
  - **Send follows intake's photo rules** (owner's decision, 2026-12-03): every damage photo has a label, and none is uploading or failed, or a photo would be silently left out. Send is disabled until at least one photo is picked, and while it's disabled the problems are listed above it, as in intake (§8). Considered: sending what's uploaded and skipping the rest.
  - **After a send** (owner's decision, 2026-12-03), the "add photos" list empties, "Photos added" shows, and the page fetches the photo list again, so the new photos appear with the others. Considered: going back to the claims list, which hides what was just added.
  - **Smaller calls** (builder's proposals, accepted 2026-12-03):
    - A damage photo's card with its label box is one shared piece, used by intake step 2 and "add photos". So is the way a picked photo is turned into what the API takes, used by Submit and Send.
    - With nothing picked, the "Send photos" button is disabled and no problem is listed.
    - "Add photos" appears only once the claim's photos have loaded, so the mileage rule sees the real list.

## 10. Chat and unread markers

- There is one thread per claim, between the submitting tech and reviewers. The open claim page polls for new activity.
- **For techs:** a claim is unread when a reviewer has posted a message since the tech last opened it. Only new messages count; reviewer edits and status changes don't.
- **For reviewers:** a claim is unread when, since that reviewer last opened it, the tech has either posted a message or added photos. A claim a reviewer has never opened is unread for that reviewer.
- **[Proposal]** Read state is tracked per reviewer, so Kim reading a claim doesn't clear it for another reviewer.
- **[Proposal]** Photos added after submission don't email reviewers; the unread marker is enough.
- **Read state is a bookmark** (owner's decision, 2026-11-24). Opening a claim calls `POST /claims/{id}/read`, and so does each poll that brings in something new. The server saves the claim's newest message ID and newest photo ID at that moment.
  - **The gap:** a message or photo that arrives between the page fetching and calling `/read` is bookmarked before it's on screen. The open page still shows it on its next poll. Only the list's marker is lost, and only if the user leaves within that poll.
  - **Considered:** the page sends the IDs it shows. Not worth the extra moving parts for a gap of milliseconds.
- **Out-of-order saves are accepted for v1** (owner's decision, 2026-11-24). Two messages sent on the same claim within milliseconds, by anyone, can save in the opposite order from their IDs.
  - A poll in between can skip the lower ID until the page reloads.
  - A `/read` in between can bookmark past it, so it never marks the claim unread.
  - **If that matters later,** lock the claim row while adding a message or photo.
- **Every response that returns a whole claim carries a correct `unread`** (owner's decision, 2026-11-24). Opening (`GET`), submitting (`POST /claims`) and editing (`PATCH`) all fill it in with one helper, so it's never a placeholder.

## 11. Reviewer email

- Each new claim emails every reviewer who has set an email address.
- **Content:** last 8 of the VIN, the customer's last name, and a link to the claim.
- **[Proposal]** A send failure is logged and never blocks the tech's submission.
- **In v1,** mail goes to the local mail catcher.
- **For the pilot deployment,** check with IT before relying on company mail. Microsoft has been retiring password-based SMTP for Exchange Online, so this may need Microsoft Graph or a transactional provider.

## 12. Photo export

- **[Proposal]** A claim's photos download together as one zip file. Excluded photos are left out.
- **Only reviewers can download the zip** (owner's decision, 2026-11-23), as §5 lists. A tech still sees their claim's photos, but gets 403 on the export.
- **Filename:** `{WARRANTY COMPANY}.{last 8 of VIN}.{CUSTOMER LAST NAME}.{photo description}.{MM}.{YY}.{ext}`
  - MM and YY are the submission month and year, in the tech's time zone at submission.
  - Reviewers can't edit the submission time zone (owner's decision, 2026-11-23). It records where the phone was at submit, not a claim detail Kim would correct.
  - Example with made-up values: `ASSURANT.KP042788.SMITH.Roof.Rails.11.26.jpg`.
- **Cleanup:**
  - Warranty company and last name are uppercased, with spaces, accents and apostrophes removed: "de la Cruz" → `DELACRUZ`, "Muñoz" → `MUNOZ`, "O'Brien" → `OBRIEN`.
  - A damage description is a label from the fixed list (§8). In the filename (owner's decisions, 2026-12-02):
    - **Anything in parentheses is dropped,** since Kim likely doesn't need it: "Front Fender(s)" → `Front.Fender`, "Cab Corners (Trucks)" → `Cab.Corners`.
    - **A `/` becomes `_`:** "Tailgate/Liftgate/Decklid" → `Tailgate_Liftgate_Decklid`.
    - **Spaces become dots,** as before: "Roof Rails" → `Roof.Rails`.
    - **A label can't hold a `-`** (owner's decision, 2026-12-17). It could be read as the `-2` suffix for repeated labels (below): "Wheel - Bent" would export as `Wheel.-.Bent`. A test checks that every label's filename part is only letters, digits and `_`, joined by single dots, so a new label that breaks this fails CI.
    - Filename length isn't a concern: the longest label part is 25 characters, and a whole name stays far below the usual 255-character limit.
    - Retired labels on older claims still export by the same rule: "Wheel RF" → `Wheel.RF`.
  - Repeated labels get `-2`, `-3`: three `Roof Rails` photos export as `Roof.Rails`, `Roof.Rails-2` and `Roof.Rails-3`.
  - A suffix never reuses a name that's already taken: the count keeps going up until the name is unused (owner's decision, 2026-11-20). Two files in one zip never share a name.
  - **Changed 2026-11-23 (owner's decision), now that descriptions come from the fixed list:**
    - The cleanup of typed descriptions (accents, odd characters, repeated dots) is removed. So is the `Damage` fallback for a description that cleaned up to nothing, and the case-insensitive comparison of descriptions.
    - The filename is protected by the list instead: a test checks that every label is letters and digits separated by single spaces. A `/` would make a folder inside the zip, and a `-` could look like a suffix.
    - **Changed 2026-12-02 with the real list:** the test checks each label's filename part instead, which must be letters, digits and `_`, joined by single dots. Labels themselves may now hold `/` and parentheses, which the rules above remove.
- **[Proposal]** VIN and mileage photos use `VIN` and `Mileage` as their description.
- **A VIN or mileage photo can't carry a description** (owner's decision, 2026-11-23). Submitting, adding photos and the reviewer's photo edit all answer 422. The export always names those photos `VIN` and `Mileage`, so a description on one would show on the review screen but never be used.
- **[Proposal]** Reviewers can change a damage photo's description but can't blank it, so every filename has one.
- The date part, and possibly the whole pattern, may change. Whether each warranty company has its own pattern is pending the owner's follow-up with Kim.
  - **[Proposal]** Until then, one pattern lives in one function that takes the date and the parts as inputs. A change is a small code edit with tests.

## 13. Data sketch [Proposal]

- **User:** name, role (tech/reviewer), notification email (reviewers), external ID (empty until Entra), created time.
- **Session:** user, hashed token, created and expiry times.
- **Claim:**
  - Owner (the tech who submitted it), submission time and submission time zone.
  - Status.
  - The column fields from §7, `form_data` jsonb, and updated time.
- **Photo:**
  - Claim and kind (VIN / mileage / damage).
  - Storage key, description, original filename, and an excluded-from-export flag.
  - Who added it and when, which separates intake photos from later additions and drives reviewer unread markers.
- **Chat message:** claim, sender, contents, time.
- **Claim read state:** user, claim, and the newest message ID and photo ID they'd seen. Anything with a higher ID is unread (§10). IDs, not a time, because two saves can share a timestamp.
- **Warranty company suggestions:** the distinct names already used on claims. No separate table.
  - **Most used first** (owner's decision, 2026-11-23), so the companies on most claims are one tap away before the tech types. Ties go alphabetically, ignoring case. Alphabetical and most-recent-first were considered. Alphabetical can bury the most-used company at the bottom. Most-recent-first reorders after almost every claim.
- **Damage labels:** a fixed list in the backend code, not a table. A photo's description column stays plain text, so a retired label still loads and exports.

## 14. API changes from the wireframe [Proposal]

- All routes live under `/api`, served from the same origin as the frontend.
- `POST /claims` takes references to photos already uploaded, instead of the photos themselves.
- `GET /claims` changes:
  - It replaces `customer` with a general search `q` over customer name, VIN and claim number.
  - It adds a status filter.
  - Each claim carries an unread flag.
- `PATCH /claims/{id}` (reviewer) also sets status.
- **Added:**
  - Create an anonymous user (role picker); get and update the current user (name, email).
  - Get a pre-signed upload URL.
  - Add photos to a submitted claim (owning tech, not when Closed).
  - Edit a photo (reviewer): description, excluded flag.
  - Export photos as a zip.
  - Read a claim's chat thread (`GET /claims/{id}/conversations`).
  - Mark a claim read.
  - Look up year, make and model for a VIN.
  - Get the intake form's options, `GET /options` (owner's decision, 2026-11-23): the damage labels, and every warranty company name used so far. The phone filters the names as the tech types.

## 15. Deferred and next

- **Changed 2026-12-07 (owner's decisions):** the next plan is now a **demo deployment** in test mode with made-up data, designed in `2026-12-07-deployment-design.md`: a DataPasa VPS, deployed by GitHub Actions on every push to `main`, behind one shared site password, with emails kept in Mailpit on the server. Backups and a real email service move to a later "before real data" plan, with Entra ID sign-in. The list below is the original pilot plan, kept for that later plan.
- **Next plan, after the demo to Kim:** deploy for a pilot with Kim and techs. That means:
  - a small VPS running the app containers and Postgres, with backup scripts for the database (§4);
  - Cloudflare R2: one bucket for photos, and a separate private one for the database backups (§17);
  - monitoring with Dozzle (§17);
  - a domain pointing at the VPS, so Caddy can get the HTTPS certificate (§17);
  - a real email service (check with IT).

  v1 prepares for it (§17), so that plan is mostly choosing a VPS provider, setting configuration and writing the backup scripts.
- **Entra ID sign-in.** It must land before any real data. Session length gets decided with IT at that point.
- **Pending Kim:**
  - Whether warranty companies need their own filename patterns.
- **Reviewer photo deletion.** Straightforward to add later: excluded photos are already flagged. Delete adds removing the stored file and deciding who may do it.
- **A tech replaces the mileage photo after submitting** (possible future enhancement, owner, 2026-12-03). Today "add photos" offers a mileage photo only while the claim has none (§9). Replacing one needs photo deletion (above), or the old one excluded.
- **The claims search also matches the warranty company** (future enhancement; owner's decision on its form, 2026-12-01), so "assur" finds the Assurant claims. Small: one more `ILIKE` in the backend's `search_condition`, a test, and the search box's placeholder text.
  - Considered: a Company dropdown beside Status that picks one company exactly. It needs a `company` filter in the API, `listClaims` and the URL, which is more than finding claims needs.
- **Refuse stale claim saves** (future upgrade, owner's decision, 2026-12-03), if a second reviewer joins. Save sends the `updated_at` the form was loaded from, and the PATCH answers 409 "Someone else changed this claim. Reload to see their changes." when the claim has moved on. It protects every field, `form_data` included (§9). About 1–2 hours: the check in the PATCH route, the 409 alert on the page, and tests.
- Invoices, email to techs on replies, shrinking photos before upload.

## 16. Left to the builder

- Libraries within the chosen stack: routing, data fetching, test helpers.
- Layout details beyond the wireframe.
- Polling interval, page size, photo size and type limits, and the status filter's default.
- Migration tooling, and exact route names and payload shapes, consistent with §14.

## 17. Deployment readiness

v1 still runs only on the laptop (§2). This section makes sure the code it produces can later be deployed by choosing a host and setting configuration, without restructuring. Hosting, the domain and the email provider stay in the next plan.

**Production shape (owner's decision: option B in §4)**
- Two app containers, plus the database and object storage:
  - **`frontend`:** Caddy serving the built frontend (`npm run build` output). Any path that isn't a file falls back to `index.html` so client-side routes work. `/api/` is reverse-proxied to the backend. It's the only container the outside world reaches.
  - **`backend`:** FastAPI under uvicorn. It's reachable only from Caddy, on the internal network, never published on a host port.
- Photos never pass through Caddy: they upload and download straight to object storage through pre-signed URLs. The photo zip export does pass through Caddy.
- Development is unchanged: Vite's dev server with its `/api` proxy, plus `uvicorn --reload`.

**[Proposal] Details of the production shape**
- **Images are built in multiple stages.** The frontend image is Node for the build, then the official `caddy` image with only the built files and the `Caddyfile`. The backend image is `python:3.14-slim` installing from the lockfile.
- **Caddy handles HTTPS** (owner's decision, 2026-12-02). The Caddyfile takes its site address from a setting, so the image is the same everywhere:
  - On the laptop the address is `:80`, so Caddy serves plain HTTP, as the iPhone over Wi-Fi needs.
  - On the VPS it's the domain. Caddy gets a Let's Encrypt certificate, renews it, and redirects HTTP to HTTPS. That needs the domain's DNS pointing at the VPS, ports 80 and 443 open, and a persistent volume for Caddy's data, so certificates survive restarts.
  - Rejected: plain HTTP in the container with certbot or a load balancer in front, which gives up Caddy's main advantage on a single VPS.
- **Caddy settings:** long-lived caching only on Vite's content-hashed `assets/` files, never on `index.html`. The zip export needs nothing special. Caddy passes on a response of unknown length as it arrives, and has no write timeout by default (Caddy's docs, checked 2026-12-02).
- **Proxy headers:** uvicorn runs with `--proxy-headers`, trusting forwarded headers. That's safe because only Caddy can reach the backend. Caddy passes `Host` through and sets `X-Forwarded-For` and `X-Forwarded-Proto` itself.
- **One uvicorn worker.** Reviewer email runs as an in-process background task (§11), which is fine for a single instance at pilot scale.
- **Migrations run before the server starts,** in the backend container's entrypoint (`alembic upgrade head`, then uvicorn). That's safe with one instance. Running several instances would need a separate migration step.
- **A Compose profile runs the production setup locally.** `docker compose --profile app up --build` builds and runs both app containers against the local Postgres, SeaweedFS and Mailpit, so the production setup is exercised before any host is involved. The plain `docker compose up -d` still starts only the dev services.

**[Proposal] Configuration that is safe in production**
- **An `APP_ENV` setting,** `development` by default or `production`.
- **When `APP_ENV=production`, the backend refuses to start** if any of these is true:
  - `SESSION_COOKIE_SECURE` is false;
  - `APP_BASE_URL` or any entry in `ALLOWED_ORIGINS` isn't `https://`;
  - the S3 keys or the database password are still the development defaults (`dev-access-key` / `dev-secret-key`, `warranty`).

  A missing variable fails loudly instead of quietly using dev values.
- `.env.example` documents every setting and marks the ones production must set.

**[Proposal] Bucket setup in code**
- **A backend command, `python -m app.setup_bucket`,** makes the bucket match what the app needs:
  - creates it if it's missing;
  - applies the 7-day expiry on `uploads/`;
  - applies a CORS rule allowing `ALLOWED_ORIGINS` to PUT uploads and GET downloads.
- It's safe to run repeatedly. Dev runs it against SeaweedFS, and the deployment plan runs it once against Cloudflare R2. R2's docs list both rule calls as supported, and the deployment plan checks that they took effect.
- If a store doesn't support per-bucket CORS rules, the command logs that and carries on.

**[Proposal] Reproducible builds**
- **The backend uses `uv`,** with dependencies in `pyproject.toml` and exact versions locked in a committed `uv.lock`. The Docker image installs from that lock.
  - `uv` is already on the laptop, and it fetches the right Python itself. The laptop's default `python3` is 3.9, so the plan's `python -m venv` would have built a venv on an unsupported Python.
  - Dev commands become `uv sync` and `uv run pytest`.
- **The frontend's `package-lock.json` is committed,** and the image installs with `npm ci`.

**[Proposal] Migrations are what the tests run against**
- The test database is built with `alembic upgrade head`, not `create_all`, so a broken migration fails the tests instead of failing the deploy.
- A test checks that the migrations and the models match (Alembic's autogenerate comparison finds no differences).

**Tests throw away what a request didn't commit, as production does** (owner's decision, 2026-11-23)
- In production, `get_db` closes each request's session, which discards anything the route didn't commit. In tests, every request shares the test's one session. So each request gets its own savepoint, rolled back when the request ends unless the route committed.
- Before this, deleting `db.commit()` from the create-claim route left every claim test passing. With it, 8 tests fail. It also stops a rejected submit's claim from lingering in later checks.
- Considered and rejected:
  - The route rolling back itself. It adds app code for something production already does, and a forgotten commit still goes unnoticed.
  - Changing the test's final check. It weakens a correct test, and the blind spot stays.
  - A plain rollback on error, without the savepoint. It also discards the users and sign-ins the test set up, which broke 2 other tests.

**[Proposal] Health checks**
- `GET /api/health` also checks the database connection. It returns 503 if the database is unreachable, so a host or load balancer can tell when the app is down.

**Not in v1 (deployment plan)**
- Choosing the VPS provider, the domain (Caddy then handles HTTPS), the production email provider, and monitoring.
- **Backup scripts for Postgres** (§4, "Database hosting"). A restore must be tested.
  - **Copies go to a separate private R2 bucket with its own keys** (owner's decision, 2026-12-02), so the app's keys can't read them. Once real claims come in, the backups hold customer data. Rejected: copies on the VPS, which are lost with it; the photo bucket, which the app's keys can read.
- **Monitoring with Dozzle** (owner's decision, 2026-12-02), a web viewer for the containers' logs that can also send alerts. It reads what the containers print, so v1 needs nothing new. Still keep phone numbers and addresses out of logs, because Dozzle shows them in a browser. For the deployment plan (Dozzle's docs, checked 2026-12-02):
  - **Dozzle has no login by default,** and it reads the Docker socket, which controls every container on the VPS. It must not be reachable from the internet without a login. How it's reached is the owner's call there: for example, an SSH tunnel, or behind Caddy with Dozzle's own login.
  - **Its alerts** (a container stopping, a log line matching a pattern) go out through webhooks, so they need a destination.
- Entra ID sign-in, which must land before the pilot takes real claims (§6).
