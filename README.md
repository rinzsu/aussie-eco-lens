# AussieEcoLens — Frontend

React single-page application for the Aussie EcoLens multi-cloud wildlife observation platform.
Built for FIT5225 Cloud Computing and Security — Assignment 2, S1 2026.

---

## Tech Stack

| Tool | Version | Purpose |
|---|---|---|
| React | 19 | UI framework |
| Vite | 8 | Build tool / dev server |
| React Router | 7 | Client-side routing |
| Tailwind CSS | 4 | Styling |
| AWS Amplify | 6 | Cognito authentication |

---

## Prerequisites

- Node.js v18 or higher
- npm v9 or higher

---

## Getting Started

```bash
# 1. Install dependencies
npm install

# 2. Set up environment variables (see below)
cp .env.example .env
# then fill in your values in .env

# 3. Start development server
npm run dev
```

App runs at **http://localhost:5173**

---

## Environment Variables

Create a `.env` file in the root of this folder (copy from `.env.example`):

```env
# AWS Cognito (ap-southeast-2) — from Talent
VITE_COGNITO_USER_POOL_ID=ap-southeast-2_XXXXXXXXX
VITE_COGNITO_CLIENT_ID=XXXXXXXXXXXXXXXXXXXXXXXXXX

# AWS API Gateway base URL — from Ufa
VITE_API_BASE_URL=https://your-api-gateway-url/prod

# GCP Cloud Run base URL — from Jaslin
VITE_GCP_API_URL=https://your-gcp-cloud-run-url
```

> `.env` is gitignored — never commit real credentials. Use `.env.example` as the template.
>
> For AWS Amplify Hosting: add these variables under **App → Environment variables** and redeploy.

---

## Other Commands

```bash
npm run build      # Production build (outputs to /dist)
npm run preview    # Preview the production build locally
npm run lint       # Run ESLint
```

---

## Project Structure

```
src/
├── context/
│   └── AuthContext.jsx       # Global auth state (sign in, sign up, complete password, sign out)
│
├── components/
│   ├── ProtectedRoute.jsx    # Blocks unauthenticated access, redirects to /sign-up
│   ├── Sidebar.jsx           # Left navigation (authenticated pages)
│   ├── Footer.jsx            # Shared footer
│   └── Toast.jsx             # Toast notification system
│
├── pages/
│   ├── LoginPage.jsx         # /login — sign in + set new password step
│   ├── SignUpPage.jsx        # /sign-up
│   ├── SearchPage.jsx        # / (home — all 4 query modes)
│   ├── ResultsPage.jsx       # /results
│   ├── UploadPage.jsx        # /upload
│   ├── ManageTagsPage.jsx    # /manage-tags
│   └── NotificationsPage.jsx # /notifications
│
├── services/
│   └── api.js                # Central API service layer (all backend calls go here)
│
├── App.jsx                   # Route definitions
├── main.jsx                  # App entry point + Amplify configuration
└── index.css                 # Global styles + Tailwind theme
```

---

## Routes

| Path | Page | Protected |
|---|---|---|
| `/sign-up` | Sign Up | No |
| `/login` | Login | No |
| `/` | Search / Home | Yes |
| `/upload` | Upload Files | Yes |
| `/results` | Search Results | Yes |
| `/manage-tags` | Manage Tags | Yes |
| `/notifications` | Notifications | Yes |

All protected routes redirect unauthenticated users to `/sign-up`.

---

## Authentication — Finalised Flow

Authentication uses **AWS Cognito (ap-southeast-2)** via AWS Amplify v6 with admin-created users and forced password change on first login.

### Sign Up (`/sign-up`)

```
User enters: firstName, lastName, email  (no password)
      │
      ▼
POST /sign-up  →  API Gateway  →  Lambda (ecolabs-signup)
                                      │
                                      │  adminCreateUser(username, email,
                                      │                  given_name, family_name)
                                      ▼
                                AWS Cognito
                                      │
                                      │  generates temp password
                                      ▼
                               Email → user's inbox
      │
      ▼
Frontend shows "Check your email" screen
```

- Sign-up goes through **API Gateway → Lambda**, not directly to Cognito
- The Lambda calls `adminCreateUser` — Cognito emails the temporary password automatically
- `DesiredDeliveryMediums: ['EMAIL']` instructs Cognito to deliver via email
- Username stored internally as `talent_at_gmail_com` (email alias — user always signs in with email)

### First Login — Forced Password Change

```
User enters: email + temporary password
      │
      ▼
Amplify signIn()  ──────────────────────►  Cognito
                  ◄── NEW_PASSWORD_REQUIRED ┘
      │
      ▼
Frontend shows "Set New Password" form
Password must contain:
  • At least 8 characters
  • At least 1 uppercase letter
  • At least 1 lowercase letter
  • At least 1 number
  • At least 1 special character
      │
      ▼
Amplify confirmSignIn(newPassword)  ─────►  Cognito
                          ◄── JWT issued ──┘
      │
      ▼
JWT stored in localStorage by Amplify
User redirected to app (/)
```

### Returning Login

```
User enters: email + password
      │
      ▼
Amplify signIn()  ──────────────────────►  Cognito
                          ◄── JWT issued ──┘
      │
      ▼
JWT stored in localStorage by Amplify
User redirected to app (/)
```

### Session Restore (page refresh)

```
App loads → AuthContext useEffect fires
      │
      ▼
Amplify fetchAuthSession()
      │
      ├── JWT valid   →  user restored, app loads normally
      └── no JWT / expired  →  redirect to /sign-up
```

### Protected API Calls

```
authHeaders()  reads JWT from Amplify session
      │
      ▼
fetch(url, { Authorization: Bearer <JWT> })
      │
      ▼
API Gateway — Cognito JWT Authorizer validates token
      │
      ├── valid    →  Lambda runs  →  response
      └── invalid  →  401 Unauthorized (blocked before Lambda)
```

- `authHeaders()` in `api.js` handles token injection automatically
- All protected routes use `await authHeaders()` — no manual token management needed

### Protected Routes (React Router)

```
User navigates to /, /upload, /results, /manage-tags, /notifications
      │
      ▼
ProtectedRoute checks isAuthenticated
      │
      ├── true   →  page renders
      └── false  →  redirect to /sign-up
```

### Sign Out

```
User clicks Sign Out
      │
      ▼
Amplify signOut()  →  clears localStorage tokens
      │
      ▼
user = null  →  ProtectedRoute redirects to /sign-up
```

### Username Convention

| Field | Value | Used for |
|---|---|---|
| Email | `talent@gmail.com` | What the user types to sign in |
| Username | `talent_at_gmail_com` | Internal Cognito identifier |

Cognito resolves the email alias to the username automatically — users never see or need the internal username.

### Cognito Setup Summary

| Setting | Value |
|---|---|
| Region | ap-southeast-2 |
| App client type | Single Page Application (no client secret) |
| Sign-in method | Email alias |
| User creation | Admin only (`adminCreateUser` via Lambda) |
| Self-registration | Disabled |
| Email provider | Send email with Cognito |
| Password policy | Min 8 chars, uppercase, lowercase, number, special char |
| First login | Forced password change (`NEW_PASSWORD_REQUIRED`) |

---

## Architecture

```
Browser (React SPA)
  │
  ├── sign-up ──► API Gateway ──► Lambda (ecolabs-signup) ──► adminCreateUser
  │                                                               │
  │                                                         AWS Cognito
  │                                                               │ temp password email
  │                                                               ▼
  │                                                          User inbox
  │
  ├── login / set password ──► Amplify ──► Cognito directly (no API Gateway)
  │
  └── JWT + request ──► API Gateway (Cognito JWT authoriser)
                            │
               ┌────────────┼───────────────┐
               ▼            ▼               ▼
        Upload handler  Query Lambda   Tag mgmt Lambda
        (checksum·S3)  (search·delete) (bulk add/remove)
               │
          ┌────┴────┐
          ▼         ▼
     Amazon S3   Firestore       Amazon SNS
     (files·     (URLs·tags·     (tag topics·
     thumbnails) checksums)      email alerts)
                        │
              Cognito JWT forwarded
                        ▼
               GCP (australia-southeast1)
               Cloud Run · Cloud Functions · Pub/Sub
```

---

## Backend Integration Guide (for Ufa & Jaslin)

All API calls are centralised in **`src/services/api.js`**. Each service has clearly marked `TODO` comments showing exactly what needs to be replaced.

### How to integrate

1. Set your API base URL in `.env` (include the stage, e.g. `/prod`)
2. Find the relevant service in `api.js`
3. Replace the `delay()` simulation with a real `fetch` call using `await authHeaders()`

### Services and who owns them

| Service | File location | Owner |
|---|---|---|
| `authService` | `api.js` | Talent (AWS Cognito) ✅ Live |
| `uploadService` | `api.js` | Talent (S3) + Ufa (Lambda trigger) ✅ Live |
| `queryService` | `api.js` | Ufa (API Gateway) + Jaslin (GCP) |
| `tagService` | `api.js` | Ufa (API Gateway) |
| `notifyService` | `api.js` | Talent (SNS) / Jaslin (GCP) |

### Expected response shape

Every function in `api.js` returns:

```js
{ success: true, data: { ... } }   // on success
{ success: false, error: 'msg' }   // on failure
```

### Auth token

Every protected API request needs the Cognito JWT attached as a header. This is already handled automatically by the `authHeaders()` helper in `api.js`:

```
Authorization: Bearer <cognito-access-token>
```

Your Lambda / Cloud Run endpoint needs to validate this token. For API Gateway, attach a Cognito JWT Authorizer — it validates the token automatically before invoking your Lambda.

### API routes that need to be created

| Method | Path | Lambda | Auth required |
|---|---|---|---|
| `POST` | `/sign-up` | ecolabs-signup | No |
| `POST` | `/upload/presign` | upload-handler | Yes |
| `POST` | `/query/tags` | query-lambda | Yes |
| `GET` | `/query/species` | query-lambda | Yes |
| `GET` | `/query/thumbnail` | query-lambda | Yes |
| `POST` | `/query/file` | query-lambda | Yes |
| `POST` | `/tags` | tag-mgmt-lambda | Yes |
| `DELETE` | `/files` | tag-mgmt-lambda | Yes |
| `POST` | `/notifications/subscribe` | notify-lambda | Yes |
| `DELETE` | `/notifications/subscribe` | notify-lambda | Yes |

---

## Upload Feature

The upload flow is fully wired end-to-end: client → API Gateway → S3 → Lambda.

### Supported file types & limits

| Type | Formats | Max size |
|---|---|---|
| Images | JPEG, PNG, WebP, GIF | 200 MB |
| Videos | MP4, MOV (QuickTime), AVI, WebM | 200 MB |

### Upload flow

```
User selects / drops file(s)
      │
      ▼
Client computes SHA-256 checksum  (Web Crypto API, client-side)
      │
      ▼
POST {API_BASE}/files/upload
  body: { checksum, filename, contentType }
  header: Authorization: Bearer <Cognito ID token>
      │
      ├── 409 Conflict  →  file already exists → show "Duplicate" in queue
      │                    body: { existingUrl }
      │
      └── 200 OK  →  body: { presignedUrl, fileUrl, thumbnailUrl?, tags? }
                │
                ▼
      XHR PUT <presignedUrl>  (Content-Type: file.type)
        • onprogress fires → progress bar updates in real time
                │
                ▼
      Lambda trigger (S3 event)
        • ML tagging (species detection)
        • Thumbnail generation (images: aspect-ratio preserved)
        • Video sampling (1 frame/sec)
        • Firestore record written (URLs, tags, checksum)
```

### Queue states

| State | Meaning |
|---|---|
| Pending | File added, not yet uploaded |
| Uploading | XHR PUT in progress — shows live % bar |
| Complete | Upload + Lambda processing finished; tags + URLs shown |
| Duplicate | Checksum matched an existing record — link to existing file shown |
| Failed | Network or server error — retry button available |

### Key implementation details

- **Deduplication** — SHA-256 is computed in the browser via `crypto.subtle.digest` before the presign request; the Lambda rejects duplicates with HTTP 409.
- **Progress** — XHR `upload.onprogress` events drive the per-file percentage bar (not a fake timer).
- **Batch uploads** — multiple files are processed sequentially through a shared queue.
- **Session expiry** — any 401 response automatically signs the user out and redirects to `/sign-up`.
- **API endpoint** — `POST /files/upload` (configured via `VITE_API_BASE_URL`).

---

## Features Implemented

| Feature | Status | Notes |
|---|---|---|
| Sign up (first name, last name, email) | ✅ Done | Via Lambda → adminCreateUser |
| Temp password email on sign-up | ✅ Done | Cognito sends automatically |
| First login forced password change | ✅ Done | NEW_PASSWORD_REQUIRED flow |
| Returning login | ✅ Done | Cognito live |
| Session persistence on page refresh | ✅ Done | Amplify localStorage |
| Sign out | ✅ Done | |
| Protected routes | ✅ Done | Redirects to /sign-up |
| File upload (drag & drop, queue, progress) | ✅ Done | Fully wired — presign → S3 PUT |
| SHA-256 checksum for deduplication | ✅ Done | Computed client-side, sent to Lambda |
| Search by tags + counts | ✅ Done | API wiring pending |
| Search by species name | ✅ Done | API wiring pending |
| Search by thumbnail URL | ✅ Done | API wiring pending |
| Search by file (query only, not stored) | ✅ Done | API wiring pending |
| View thumbnail results, click for full size | ✅ Done | |
| Bulk add / remove tags | ✅ Done | API wiring pending |
| Delete files | ✅ Done | API wiring pending |
| Species notifications (subscribe / unsubscribe) | ✅ Done | API wiring pending |

---

## Team

| Name | Student ID | Role |
|---|---|---|
| Orin Rizky Amelia | 34255206 | Frontend + Documentation |
| [Ufa] | [ID] | Backend (REST API + Lambda) |
| [Talent] | [ID] | AWS Infrastructure |
| [Jaslin] | [ID] | GCP Infrastructure |
