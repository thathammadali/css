# SEMS Frontend Handoff: Review Fixes (Dec 2026)

Last updated: 25 Dec 2026 (B7 seats and B8 resources/tasks/discussion are READY)
Branch: `fix/errors-review`
Repo: https://github.com/thathammadali/css

Read this whole file before changing anything. If anything here disagrees with what the running backend returns, the backend's live `/docs` page wins. Tell Areeha when you find a mismatch; do not guess.

---

## 1. Who does what

| Person | Owns |
|---|---|
| Areeha | Backend (FastAPI + PostgreSQL), everything under `backend/` |
| Zainab | Frontend, everything under `frontend/` |
| President (repo owner) | Reviews and merges PRs |

Rules of ownership:
- Zainab does not edit `backend/`. If the API must change, send Areeha the exact endpoint and what you need.
- Areeha does not edit `frontend/` except for the integration glue she already added.

---

## 2. How we got here

1. The frontend was first built in Google AI Studio as a Vite + React 19 + TypeScript + Tailwind SPA, on mock data and localStorage.
2. After that submission, Areeha integrated it with the real backend on branch `feature/frontend-integration`. The API layer lives in `frontend/src/services/apiClient.ts`. Recent commits on that branch: delete and finish events, full-width certificate view, per-event certificate templates, rate limits on login/signup/verify, a super-admin "reopen" route for finished events, and a certificates page that loads its own events with empty states.
3. The project was submitted to the president, who reviewed it and listed the problems fixed in this round.
4. The backend half of the fixes is done on `fix/errors-review` (section 6). The frontend half is this document.

Stack history, so nobody is confused: Next.js was planned at the start, the team moved to Vite in October 2026, and the president now requires **Next.js**. Docker was dropped and its files are removed from the repo.

---

## 3. The president's list and its status

| # | Issue | Backend | Frontend task |
|---|---|---|---|
| R1 | Remove Docker files | DONE | none |
| R2 | Frontend must be Next.js, not Vite | n/a | F4 |
| R3 | `apiClient.ts` is ~700 lines, split it | n/a | F3 |
| A1 | Super admin login is "detected as student"; remove the detection (security) | DONE (role only from `/auth/me`) | F1 |
| A2 | Toast after login never disappears | n/a | F2 |
| A3 | Tab key lands on the password eye button | n/a | F2 |
| G1 | Guests: opening the site must go straight into the app, with a Sign in button top right | n/a | F5 |
| G2 | Landing flow (section 8) | n/a | F5 |
| G3 | Logged-in users still see Get started / Sign in / Explore as guest | n/a | F5 |
| E1 | Session type (Workshop, Seminar, Webinar + custom) | DONE | F6 |
| E2 | "Hosting Society" defaults to Computer Science Society | DONE | F6 |
| E3 | Admin page to edit/delete Category and Type options | DONE | F6 |
| E4 | "Created by 1" must show the name | DONE | F6 |
| E5 | Standalone events as well as multi-session events | DONE | F6 |
| E6 | "Capacity Full 0/60" seats glitch | DONE (B7) | F7 |
| E7 | Waitlist says "registration deadline has passed" | DONE (B7, waitlist removed) | F7 |
| E8 | Resources, tasks, discussions can't be managed or seen | DONE (B8) | F8 |

F7 and F8 are READY: the backend parts are finished (sections 6 and 7).

---

## 4. Ground rules (non-negotiable)

1. **The role comes only from `GET /auth/me`.** The frontend never detects, guesses, defaults or switches roles. Hiding a button is only UX; the backend enforces everything.
2. **No mock mode in production builds.** If the backend is unreachable, show an error. Never fall back to mock data or fake login.
3. **No dev tools in production UI:** no "Tunnel & Origin" button, no "Backend Live / Offline" badge, no way for a user to change the API origin.
4. **Compute nothing the backend already computes** (seat counts, "full", "closed", session status, role).
5. Do not edit `backend/`. Do not commit `.env`, `.env.local`, tokens, passwords or test credentials.
6. No Docker files. No new heavy dependencies without asking Areeha.
7. Do not redesign the UI. Change visuals only where a task says so.
8. One task per branch, small commits, `npm run build` and the type check must pass before you hand back.
9. Never push to `main`. Never force-push.

---

## 5. Run everything locally

You need PostgreSQL 16, Python 3 and Node (LTS). Each developer has their own local database.

```powershell
# repo root
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r backend/requirements.txt
copy .env.example .env        # fill in the values, JWT_SECRET is required
cd backend
alembic upgrade head
python scripts\create_super_admin.py     # asks for email and a throwaway password
uvicorn main:app --reload     # API at http://127.0.0.1:8000, live docs at /docs
```

The README explains how to create the PostgreSQL user and database for the `POSTGRES_*` values in `.env`.

Frontend:

```powershell
cd frontend
npm install
npm run dev
```

The API base URL is set in `frontend/.env.local` (gitignored). Keep the variable documented in `frontend/.env.example`. After the Next.js migration the prefix becomes `NEXT_PUBLIC_`.

CORS: the backend always allows localhost origins for development. If the Next.js dev server (`http://localhost:3000`) is blocked, tell Areeha; the fix is the `CORS_ORIGINS` value in her `.env`, not a frontend workaround.

Test accounts: sign up through the app or `POST /auth/signup` (always creates a student), then use a super admin to change roles with `PATCH /users/{id}/role`. Use throwaway passwords, never real ones.

`backend/openapi.json` is gitignored and often stale. The live source is `http://127.0.0.1:8000/openapi.json` and `/docs` on your running backend.

---

## 6. What the backend already does (branch `fix/errors-review`)

Commits so far: login hardening (generic errors), draft and private-data hiding for guests, Docker removal, creator name + category/session-type lookups + hosting-society default, standalone events.

### Contract rules (these cause most integration bugs)
- IDs are integers. JSON fields are snake_case.
- `fee_amount` is a **string**. Datetimes are ISO strings with a timezone offset, for example `2026-12-30T10:00:00+05:00`. Sessions carry a `timezone` (default `Asia/Karachi`); display in it.
- Errors come as `{"detail": ...}`. `detail` is a string, or a list of `{loc, msg, type}` objects for 422.
- **Login** is `application/x-www-form-urlencoded` with `username` (the email) and `password`. It returns only `{access_token, token_type}`. Then call `GET /auth/me`.
- `GET /auth/me` returns `id`, `full_name`, `primary_email`, `secondary_email`, `position_title`, `role`. `role` is a plain string: `super_admin`, `admin` or `student`.
- **Signup** is JSON, always creates a `student`, and password minimum is 8 (the old UI said 6).
- **Guest means no token.** Guests may only call public endpoints. "Guest" is not a role.
- Event statuses: `DRAFT`, `PUBLISHED`, `FINISHED`. Registration statuses include `CONFIRMED`, `PAYMENT_PENDING`, `PAYMENT_REJECTED`, `CANCELLED`. Treat them as plain strings; read the live `/docs` for the full list.

### Status codes and how the UI must react
| Code | Meaning | UI |
|---|---|---|
| 401 | No or invalid token | Clear the session, go to `/login` with a return URL |
| 403 | Role not allowed | Message "You don't have access"; the UI should rarely reach this |
| 404 | Not found **or not allowed to see it** (the backend hides existence on purpose) | Show a not-found state. Do not treat it as a bug |
| 409 | Conflict (duplicate, in use, standalone rules) | Show `detail` |
| 422 | Validation | Show per-field messages from the `detail` list |
| 429 | Rate limited (login, signup, verify) | "Too many attempts, please wait a few minutes" |
| network error | Backend unreachable | Error banner. **Never** mock fallback |

### Endpoints available now (public = no token)
| Area | Endpoint | Who |
|---|---|---|
| Auth | `POST /auth/signup`, `POST /auth/login` | public |
| Auth | `GET` and `PATCH /auth/me`, `PATCH /auth/me/password` | any logged-in user |
| Events | `GET /events` (filters: `category`, `category_id`, `mode`, and the existing ones) | public (PUBLISHED only); admins see all |
| Events | `GET /events/{id}`, `GET /events/{id}/sessions`, `GET /events/{id}/form` | public if PUBLISHED, else 404 |
| Events | `POST /events`, `POST /events/standalone`, `PATCH /events/{id}`, `PUT /events/{id}/form` | admin, super_admin |
| Events | `POST /events/{id}/publish`, `PATCH /events/{id}/finish`, `/reopen`, `DELETE /events/{id}` | **super_admin only** |
| Sessions | `POST /events/{id}/sessions`, `PATCH /events/{id}/sessions/{sid}` | admin, super_admin |
| Sessions | `DELETE /sessions/{id}` | super_admin |
| Lookups | `GET /lookups/categories`, `GET /lookups/session-types` | public |
| Lookups | `POST`, `PATCH /{id}`, `DELETE /{id}` on both | admin, super_admin |
| Registrations | `POST /registrations/sessions/{sid}`, `GET /registrations/me`, `GET /registrations/{id}`, cancel, answers, receipt upload and download | logged-in owner (admin can read all) |
| Admin ops | approve/reject payments, attendance, `GET /registrations/sessions/{sid}/all` | admin, super_admin |
| Tasks | `GET /sessions/{sid}/assignments`, `GET /assignments/{id}` | session members |
| Tasks | `POST /sessions/{sid}/assignments`, `PATCH /assignments/{id}`, `DELETE /assignments/{id}` | admin, super_admin |
| Tasks | `POST /assignments/{id}/submit`, submissions list and file download | see `/docs` |
| Resources | `GET /sessions/{sid}/resources`, `GET /resources/{id}/file` | session members |
| Resources | `POST /sessions/{sid}/resources`, `DELETE /resources/{id}` | admin, super_admin |
| Discussion | `GET /sessions/{sid}/posts` (`?kind=`, `limit`, `offset`), `POST /sessions/{sid}/comments` | session members |
| Discussion | `POST /sessions/{sid}/announcements` | admin, super_admin |
| Discussion | `DELETE /posts/{id}` | the author, or admin / super_admin |
| Certificates | issue, bulk, revoke, reinstate, template, settings | admin, super_admin |
| Certificates | `GET /certificates/me`, `GET /certificates/verify/{code}` | owner; verify is public |
| Users | `GET /users`, `PATCH /users/{id}/status` | admin, super_admin |
| Users | `PATCH /users/{id}/role` | super_admin |

### New fields and behaviours (use them, don't rebuild them)
- **Lookups:** `GET /lookups/categories` and `/lookups/session-types` return the option lists. Send `category_id` and `session_type_id`. An unknown category name or id returns 400, so a "custom category" must first `POST /lookups/categories`, then send the new `category_id`. `DELETE` returns 409 `"In use by N events/sessions"` when the option is in use. Duplicates return 409.
- **Event responses** now include `category` (name), `category_id`, `mode` (`standalone` | `multi_session`) and `created_by_name`. Sessions include `session_type {id, name}`.
- **`created_by_name` is only returned to admin and super_admin.** For everyone else it is `null`. Never render "Created by null".
- **Hosting society** is the event's `organizer`. It defaults to "Computer Science Society", stays editable, is trimmed, and blank returns 422. Prefill the field with that default.
- **Event modes.** Multi-session: `POST /events`, then `POST /events/{id}/sessions` for each session. Standalone: one call to `POST /events/standalone` with a **nested** body:

```json
{
  "event":   {"title": "Python Workshop"},
  "session": {"title": "Python Workshop",
              "starts_at": "2026-12-30T10:00:00+05:00",
              "ends_at":   "2026-12-30T12:00:00+05:00",
              "capacity": 50, "location": "Room 5"}
}
```
  It creates both or nothing. A standalone event cannot get more sessions (409), and its only session cannot be deleted (409). Delete the event instead.
- **Paid sessions** need payment details (method, account title, account number, instructions) or the API returns 422.
- **Publishing:** only a super admin publishes. When an admin creates an event, show "Awaiting super admin approval". Do not show an enabled publish button to admins.
- **Guests** get payment details blanked and only public meeting links. Meeting links that are not public appear only for confirmed students and admins.
- **Finished events stay hidden from guests** (decision: no public archive for now).
- **Receipts and submissions** are uploaded as multipart (PDF, JPG or PNG, max 5 MB) and downloaded only through authenticated endpoints.

### Seats, registration and session status (B7) [READY]

Every session object (from `GET /events/{id}/sessions`, create, update) now carries these read-only fields. They are the same for guests, students and admins. **Never compute them in the frontend.**

| Field | Type | Meaning |
|---|---|---|
| `registered_count` | int | Seats taken. CONFIRMED, PAYMENT_PENDING and PAYMENT_REJECTED hold a seat; CANCELLED does not. |
| `capacity` | int or null | The session's own capacity, or null. |
| `seats_remaining` | int or null | `null` means unlimited. Never negative. |
| `is_full` | bool | Always false when unlimited. |
| `registration_open` | bool | Can a new registration be made right now? |
| `registration_closed_reason` | null or string | `event_not_published`, `event_finished`, `session_ended`, `deadline_passed`, `full`. Use it for the message under a disabled button. |
| `status` | `"upcoming"` \| `"live"` \| `"concluded"` | From the session's own start and end time only. It has nothing to do with the deadline or the seats. Not the same as the event's `status`. |

Wording to use (one message per reason, no waitlist wording anywhere):
- `full` -> "This session is full."
- `deadline_passed` -> "The registration deadline has passed."
- `session_ended` -> "This session has ended."
- `event_finished` / `event_not_published` -> "Registration is closed."

Registration rules the UI must reflect (`POST /registrations/sessions/{sid}`):
- Check order on the server: event finished (400), not published (400), already registered (409), session ended (400), deadline passed (400), full (409), then the form. Show the server's `detail` text; do not guess which one it was.
- The last seat is decided atomically on the server. Two people can click at once; one gets 409 "full". Handle it: refresh the session and show the message.
- **Cancelled users can register again.** The same registration row is reused and returns 201. Do not hide the Register button just because the user once cancelled.
- A registration that is not cancelled returns 409 "already registered".
- **Cancel** (`POST /registrations/{id}/cancel`) returns 400 if attendance is already marked, or if the session has ended. Hide or disable Cancel in those cases and show the server message if it still happens.
- The registration `status` values are unchanged (CONFIRMED, PAYMENT_PENDING, PAYMENT_REJECTED, CANCELLED, and so on).

### Resources, tasks and discussion (B8) [READY]

**Who can see these ("session members").** Admins and super admins, plus students whose registration on that session is **CONFIRMED**. Everyone else gets **404** (not 403, not an empty list): guests, students who are not registered, and students still on PAYMENT_PENDING or PAYMENT_REJECTED. A student sees the tabs' content only after an admin approves their payment. For a guest with no token the answer is 401, as everywhere else. In the UI, show the Resources / Tasks / Discussion tabs only to members; a 404 on these calls means "you may not see this", not "something is broken".

**Resources**
- `GET /sessions/{sid}/resources` returns a list, newest first:
```json
{"id": 4, "session_id": 7, "title": "Week 1 slides", "kind": "file",
 "url": null, "original_filename": "week1.pdf", "created_by": 2,
 "created_at": "2026-12-25T10:00:00+05:00"}
```
  For `kind: "link"`, `url` is set and `original_filename` is null.
- Add a **link** (admin): `POST /sessions/{sid}/resources` with `Content-Type: application/json` and `{"title": "Slides", "url": "https://example.com"}`. Title is 3 to 120 characters. Only `http` and `https` URLs are accepted (anything else is 422).
- Add a **file** (admin): the same endpoint as `multipart/form-data` with fields `title` and `file`. Allowed: pdf, png, jpg, pptx, docx, zip. Max 10 MB. The server checks the file's real content, so renaming a file does not work (400). Do not set the `Content-Type` header yourself for multipart; let the browser add the boundary.
- **Download** `GET /resources/{id}/file` needs the token, so a plain `<a href>` does not work. `fetch` it with the `Authorization` header, turn the response into a blob, then trigger the download (same way receipts work). Use `original_filename` as the file name.
- Delete (admin): `DELETE /resources/{id}`. It also removes the file from the server.

**Tasks**
- `GET /sessions/{sid}/assignments` (members) and `GET /assignments/{id}` (members) return:
```json
{"id": 3, "session_id": 7, "title": "Build a REST API", "description": "...",
 "deadline": "2026-12-30T23:59:00+05:00", "created_at": "2026-12-25T10:00:00+05:00"}
```
- Create `POST /sessions/{sid}/assignments` with `{title, description?, deadline}` (admin).
- **Edit** `PATCH /assignments/{id}` with any of `title`, `description`, `deadline` (admin). A blank title or a null deadline is rejected (422).
- **Delete** `DELETE /assignments/{id}` (admin). If students already submitted, it returns **409** "This task has submissions and cannot be deleted." Show that text; do not offer a force delete.
- Submitting and the submission list are unchanged.

**Discussion and announcements** (one list, two kinds)
- `GET /sessions/{sid}/posts` returns newest first. Optional `?kind=announcement` or `?kind=comment`, `limit` (default 50, max 100) and `offset`:
```json
{"id": 12, "session_id": 7, "user_id": 5, "kind": "comment",
 "body": "Will the recording be shared?", "author_full_name": "Ayesha Khan",
 "author_role": "student", "created_at": "2026-12-25T11:00:00+05:00", "edited_at": null}
```
- Post a comment (members): `POST /sessions/{sid}/comments` with `{"body": "..."}`. Post an announcement (admin only): `POST /sessions/{sid}/announcements`, same body. Body is 1 to 2000 characters.
- Show announcements pinned or visually distinct from comments.
- `DELETE /posts/{id}`: the author or an admin. Anyone else gets 404. Show the delete button only on your own posts, and on every post for admins. There is no edit.
- Posting is limited to 10 per minute per user. The 11th returns **429**: show "You're posting too fast, try again in a minute."
- **Post bodies are plain text.** Render them as text. Never use `dangerouslySetInnerHTML` or turn them into HTML. React escaping is the protection; do not bypass it.

### Backend status
Everything the president listed on the backend side is done. If you hit a case this file does not cover, post the request and response and stop.

---

## 7. Tasks (do them in this order)

Make one branch per task from `fix/errors-review`, named `frontend/f1-auth-ux` and so on. Open a PR into `fix/errors-review`. Areeha reviews. Only Areeha opens the final PR to `main`.

Locations found so far (search to confirm, do not assume): `frontend/src/services/apiClient.ts`, mock files in `frontend/src/data/mock*.ts`, `EventCreatePage.tsx` (8 hard-coded event categories plus a custom toggle), `SessionCreatePage.tsx` (10 hard-coded "session categories" plus custom), `SessionDetailModal.tsx` (falls back to the text "Workshop"), `TemplateComboBox.tsx` (certificate templates, leave alone), `server.ts` (Express/ws WebRTC prototype).

### F1. Remove role detection and mock mode (security) [READY]
- Delete the role label that appears next to the email field on the sign-in form while typing.
- Remove all client-side role logic: default-to-student, role switchers, the "Active Role" box (or show a role only from `/auth/me` after login).
- Production builds contain no mock mode and no offline fallback. Mock code is allowed only behind the dev flag and must be excluded from production. Backend down means an error message.
- Remove the "Tunnel & Origin" button and the Backend Live/Offline badge from production builds.
- Done when: typing any email shows no role anywhere; logging in as a super admin shows `super_admin` in the UI; a production build with the backend off shows an error, not a login.

### F2. Toast timeout and tab order [READY]
- Toasts auto-dismiss: 4 s for success/info, 6 s for errors, with a close button. Clear timers on unmount. At most 3 toasts at once. This covers the login toast and the theme toast.
- The password eye button gets `tabIndex={-1}` and keeps an `aria-label`. Do the same on Confirm Password.
- Done when: Tab goes email, password, confirm password, submit, and every toast disappears by itself.

### F3. Split `apiClient.ts` (do this before F4) [READY]
- Create `frontend/src/lib/api/` with `client.ts` (fetch wrapper, base URL, auth header, error normalisation to `{detail}`), `types.ts`, and one file per domain: `auth`, `events`, `sessions`, `registrations`, `payments`, `assignments`, `resources`, `comments`, `lookups`, `certificates`, `forms`, `users`.
- Move each backend-to-frontend mapper (such as `mapBackendSession`) into its domain file.
- Add `index.ts` re-exporting everything, then update imports. Behaviour must not change. No file over about 200 lines.
- This is a client-side API layer for the FastAPI backend. It is **not** Next.js route handlers.
- Done when: type check and build pass and every existing screen still works against the live backend.

### F4. Migrate to Next.js [READY, after F3]
- Next.js (latest stable), App Router, TypeScript, Tailwind. UI unchanged.
- Replace the router with `app/` folders. Replace `main.tsx` and `App.tsx` with `app/layout.tsx` plus a providers component. Add `'use client'` where needed.
- Rename `VITE_*` variables to `NEXT_PUBLIC_*` and update `frontend/.env.example`, the npm scripts and `frontend/.gitignore`. Remove the Vite config and `index.html`.
- `localStorage` is touched only inside effects or client-side initialisers, so there are no hydration errors. Route guards are client-side (the token lives in localStorage).
- Delete `server.ts` and the WebRTC prototype. Sessions use external meeting links instead (Zoom, Meet, YouTube, several at once).
- Commit in steps: scaffold, routes, providers/env, cleanup.
- Done when: `npm run build` passes, every existing page loads, login works against the live backend.

### F5. Landing page, guest mode, sidebar [READY, after F4]
Spec in section 8.

### F6. Events and sessions UI [READY, after F4]
- Event creation has two buttons: **Standalone event** (one form with event and session fields, calls `POST /events/standalone`) and **Multi-session event** (create the event, then "Add session" on its page).
- Session form: Type dropdown from `GET /lookups/session-types` with a "+ Add custom type". Category dropdown from `GET /lookups/categories` with a "+ Add custom category". Send ids.
- **Delete** the hard-coded event category list in `EventCreatePage` and the 10 "session categories" in `SessionCreatePage` (session types replace them). Remove the "Workshop" fallback in `SessionDetailModal`.
- "Hosting Society" prefilled with "Computer Science Society".
- The approval banner uses `created_by_name`. Hide the "created by" text when it is null.
- New admin page **Manage Categories & Types** (admin and super_admin only): list, add, rename, delete with confirmation. A 409 shows "In use by N events/sessions".
- Done when: an admin can create both event kinds, add a custom category and type, rename and delete them, and sees the creator's name; students and guests never see admin pages.

### F7. Seats and registration UI [READY, after F4]
- Use the backend fields from "Seats, registration and session status (B7)" exactly: `registered_count`, `capacity`, `seats_remaining`, `is_full`, `registration_open`, `registration_closed_reason`, `status`. Do not compute any of them.
- Show "X / Y seats" when there is a capacity, and "Unlimited" or just the registered count when `seats_remaining` is null. Never show "Full" unless `is_full` is true. This fixes the "Capacity Full 0/60" bug.
- The "Upcoming / Live / Concluded" badge comes from `status` only. This fixes the future session showing "Concluded".
- When `registration_open` is false: hide or disable Register and show the message for `registration_closed_reason`.
- Remove the Priority Waitlist button, modal and every waitlist string. There is no waitlist.
- Allow registering again after a cancel. Handle 409 "full" on click by refreshing the session and showing the message.
- Cancel is hidden or disabled once attendance is marked or the session has ended.
- Done when: a full session shows Full and "This session is full."; a past-deadline session shows the deadline message and not Full; a future session never says Concluded; nothing mentions a waitlist.

### F8. Session tabs: resources, tasks, discussion [READY, after F4]
- Wire the Resources, Tasks and Discussion & Announcements tabs to the endpoints in "Resources, tasks and discussion (B8)". Tab counts come from the list lengths. Add loading, empty and error states to each tab.
- Admins: add link, upload file, delete resource; create, edit and delete tasks (show the 409 text); post announcements; delete any post.
- Confirmed students: read resources and tasks, download files through the authenticated blob flow, submit tasks, post comments, delete their own comments.
- Everyone else does not see the tabs. A 404 from these endpoints is "not allowed", never a crash and never mock data.
- Remove any mock-data fallback behind these tabs (including `eligibilityService` mock returns and `src/data/mock*.ts` for tasks and attendance) once they are wired.
- Done when: an admin can add a link and a PDF, edit and delete a task, post an announcement; a confirmed student sees them and can comment and delete their own comment; a PAYMENT_PENDING student and a guest see none of it.

---

## 8. Landing, guest and sidebar spec (from the president)

Three states:

1. **Not signed in, not exploring.** Opening the site lands directly on the **About** page, never on the login page. No session information in a sidebar. Buttons: **Get started**, **Sign in**, **Explore as guest**. A Sign in button is always visible top right on guest pages.
2. **Explore as guest.** No token, no account. The sidebar shows only **Dashboard** and **Sessions**. Only public endpoints are called. Trying to register for a session sends the guest to sign in. The Sign in button stays visible.
3. **Signed in.** The sidebar shows everything for the user's role (registrations, certificates, profile and so on). On the About page a signed-in user sees "Go to dashboard", **not** Get started, Sign in or Explore as guest.

Rules:
- **Sign in** goes to the sign-in/login page, never to About.
- Protected routes redirect to `/login` with a return URL.
- Sign-up: rename the "Guest Participant" tab to **External / Alumni** (people outside the university, mostly graduates). Send only the fields the backend signup accepts; check `/docs`. Required: name, email, password. Everything else optional.
- About page cleanup: remove the hard-coded stats ("500+ Enrolled Students", "24+ Active Campus Events", "100%") unless they come from real data. Remove "Term 2024-2025". The roles list shows **Super Admin, Admin, Student** only. Guest is not a role.

---

## 9. Common pitfalls (read before you start)

- Sending `fee_amount` as a number. It is a string.
- Sending a date without a timezone offset.
- Treating a 404 as "bug". It also means "not allowed to see".
- Rendering `created_by_name` when null.
- Sending a free-text category the backend doesn't know (400). Create it via `/lookups/categories` first.
- Posting a flat body to `/events/standalone`. It is `{event, session}`.
- Showing a publish button to admins. Only super admin can publish.
- Caching the role. Re-fetch `/auth/me` on app load.
- Showing "Guest" as a role anywhere.
- Silently falling back to mock data when a request fails.
- Calling a protected endpoint as a guest. It returns 401.
- Computing seats, "full" or "concluded" in the UI. Use the session fields from the backend.
- Treating 404 on resources, tasks or posts as an error. It means the user is not a confirmed member.
- Downloading resource files with a plain link. They need the `Authorization` header (fetch, blob, save).
- Setting `Content-Type` by hand on multipart uploads. Let the browser set it.
- Rendering post bodies as HTML. They are plain text.
- Hiding Register forever after a cancel. Re-registering is allowed.

---

## 10. Hand-back checklist (per task)

- [ ] `npm run build` and the type check pass
- [ ] Tested manually against the **live backend** as guest, student, admin and super admin (whichever apply)
- [ ] No console errors, no mock data, no hard-coded URLs
- [ ] No secrets or `.env` files committed
- [ ] PR into `fix/errors-review` with: what changed, how you tested, screenshots of the changed screens, and any backend gap you hit

If the backend behaves differently from this file, post the request, the response and the endpoint, and stop. Do not work around it in the frontend.
