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

Create a `.env` file in the root of this folder. Use these exact values (already configured for our team):

```env
# AWS Cognito (ap-southeast-2) — set up by Talent
VITE_COGNITO_USER_POOL_ID=ap-southeast-2_s93XnTgLw
VITE_COGNITO_CLIENT_ID=76aks8uho2fcejc6a3p3k7iusf

# AWS API Gateway base URL — set up by Talent
VITE_API_BASE_URL=https://5lsi8lw8ni.execute-api.ap-southeast-2.amazonaws.com/prod

# Optional external ML endpoint (currently not used in deployed flow)
VITE_GCP_API_URL=
```

> `.env` is gitignored — never commit real credentials. Use `.env.example` as the template.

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
├── amplifyConfig.js          # AWS Cognito / Amplify configuration (reads from .env)
│
├── context/
│   └── AuthContext.jsx       # Global auth state (sign in, sign up, sign out, session)
│
├── components/
│   ├── ProtectedRoute.jsx    # Blocks unauthenticated access, redirects to /signup
│   ├── Sidebar.jsx           # Left navigation (authenticated pages)
│   ├── Footer.jsx            # Shared footer
│   └── Toast.jsx             # Toast notification system
│
├── pages/
│   ├── LoginPage.jsx         # /login
│   ├── SignUpPage.jsx        # /signup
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
├── main.jsx                  # App entry point
└── index.css                 # Global styles + Tailwind theme
```

---

## Routes

| Path | Page | Protected |
|---|---|---|
| `/signup` | Sign Up | No |
| `/login` | Login | No |
| `/` | Search / Home | Yes |
| `/upload` | Upload Files | Yes |
| `/results` | Search Results | Yes |
| `/manage-tags` | Manage Tags | Yes |
| `/notifications` | Notifications | Yes |

All protected routes redirect unauthenticated users to `/signup`.

---

## Authentication (AWS Cognito)

Authentication is handled by AWS Cognito (ap-southeast-2) via AWS Amplify v6. Cognito is **live** — no mock auth.

### Setup

1. Copy the `.env` values above (already filled in with real values)
2. Run `npm install` then `npm run dev`

`src/amplifyConfig.js` reads these values automatically — no code changes needed.

### Important — API Gateway uses ID Token

The REST API Gateway Cognito Authorizer validates **ID tokens**, not access tokens. The `getToken()` function in `api.js` has been updated to send the ID token:

```js
// api.js — getToken()
return session.tokens?.idToken?.toString() ?? session.tokens?.accessToken?.toString() ?? null;
```

> ⚠️ This is already fixed — do not revert this change or uploads will return 401 and log you out.

### Important — App Client must NOT have a client secret

When creating the Cognito app client, select **Single Page Application (SPA)** and make sure **"Generate client secret" is NOT ticked**. Browser-based apps cannot use client secrets.

---

## Architecture

```
Browser (React SPA)
  │
  ├── sign-up / login ──► AWS Cognito (ap-southeast-2)
  │                          JWT issuer / user pool
  │
  └── ID token + request ──► API Gateway (REST · Cognito JWT authoriser)
                                │
                     ┌──────────┼──────────────┬─────────────┐
                     ▼          ▼               ▼             ▼
              Upload handler  Query Lambda   Tag mgmt    Delete Lambda
              (checksum·S3)  (search)       (bulk tags)
                     │
                ┌────┴────┐
                ▼         ▼
           Amazon S3   Firebase Firestore (GCP)    Amazon SNS
           (files·     (URLs·tags·checksums)       (email alerts)
           thumbnails)
                              │
                    S3 ObjectCreated (uploads/)
                              ▼
                 EventBridge → ecolens-tag-species (P2-02 tagging)
                 ecolens-ml = P2-03 model load only (invoked via testLoad / search-by-file)
                              ▼
                     Firebase Firestore (database)
```

---

## Infrastructure Status

| Service | Provider | Status |
|---|---|---|
| Cognito User Pool | AWS | ✅ Live |
| API Gateway | AWS | ✅ Live |
| S3 Bucket (`ecolens-upload`) | AWS | ✅ Live |
| Upload Lambda (`ecolens-upload`) | AWS | ✅ Live |
| Firebase Firestore (`ecolens` db) | GCP | ✅ Live |
| Query Lambda (`ecolens-search-by-file`) | AWS | ✅ Live |
| Tag Mgmt Lambda | AWS | ⏳ Pending |
| Delete Lambda | AWS | ⏳ Pending |
| Notify Lambda + SNS | AWS | ⏳ Pending |
| ML model Lambda (`ecolens-ml`, P2-03 container) | AWS | ✅ Live |
| Species tagging (`ecolens-tag-species`, P2-02) | AWS | ✅ Live (teammate) |

---

## Backend Integration Guide

All API calls are centralised in **`src/services/api.js`**. Each service has clearly marked `TODO` comments showing exactly what needs to be replaced.

### How to integrate

1. Set your API base URL in `.env` (already set — `VITE_API_BASE_URL`)
2. Find the relevant service in `api.js`
3. Replace the `delay()` simulation with a real `fetch` call using `await apiFetch()`

### Services and who owns them

| Service | File location | Status |
|---|---|---|
| `authService` | `api.js` | ✅ Live |
| `uploadService` | `api.js` | ✅ Live |
| `queryService` | `api.js` | ✅ Partially Live |
| `tagService` | `api.js` | ⏳ Pending |
| `notifyService` | `api.js` | ⏳ Pending |

### Expected response shape

Every function in `api.js` returns:

```js
{ success: true, data: { ... } }   // on success
{ success: false, error: 'msg' }   // on failure
```

### Auth token

Every protected API request needs the Cognito **ID token** attached as a header. This is already handled automatically by the `authHeaders()` helper in `api.js`:

```
Authorization: Bearer <cognito-id-token>
```

Your API Gateway endpoint uses a Cognito Authorizer — it validates the token before invoking Lambda.

### Firestore structure

Database: `ecolens` | Collection: `files`

Each document contains:
- `checksum` — SHA-256 hash of the file (used for deduplication)
- `filename` — original file name
- `contentType` — MIME type (e.g. `image/jpeg`)
- `fileUrl` — full S3 URL to the original file
- `s3Key` — S3 object key (e.g. `uploads/{checksum}/{filename}`)
- `status` — `pending` (set on upload, update to `tagged` after ML tagging)
- `uploadedAt` — ISO timestamp

---

## Features Implemented

| Feature | Status | Notes |
|---|---|---|
| Sign up (email, first name, last name, password) | ✅ Done | Cognito live |
| Login | ✅ Done | Cognito live |
| Session persistence on page refresh | ✅ Done | |
| Sign out | ✅ Done | |
| Protected routes | ✅ Done | Redirects to /signup |
| File upload (drag & drop, queue, progress) | ✅ Live | S3 + Firebase working |
| SHA-256 checksum for deduplication | ✅ Done | Computed client-side |
| Duplicate file detection (409) | ✅ Live | Firebase checksum check working |
| Search by tags + counts | ✅ UI Done | Query Lambda for this mode still pending |
| Search by species name | ✅ UI Done | Query Lambda for this mode still pending |
| Search by thumbnail URL | ✅ UI Done | Query Lambda for this mode still pending |
| Search by file (query only, not stored) | ✅ Live | `POST /files/search/by-file` via `ecolens-search-by-file` + `ecolens-ml` (includes temp S3 fallback for larger files) |
| View thumbnail results, click for full size | ✅ UI Done | |
| Bulk add / remove tags | ✅ UI Done | Waiting for Tag Mgmt Lambda (Ufa) |
| Delete files | ✅ UI Done | Waiting for Delete Lambda (Ufa) |
| Species notifications (subscribe / unsubscribe) | ✅ UI Done | Waiting for SNS setup |

---

## Team

| Name | Student ID | Role |
|---|---|---|
| Orin Rizky Amelia | 34255206 | Frontend + Documentation |
| [Ufa] | [ID] | Backend (REST API + Lambda) |
| [Talent] | [ID] | AWS Infrastructure + Firebase |
| [Jaslin] | [ID] | GCP Infrastructure (Cloud Run) |
