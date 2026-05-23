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
VITE_API_BASE_URL=https://your-api-gateway-url

# GCP Cloud Run base URL — from Jaslin
VITE_GCP_API_URL=https://your-gcp-cloud-run-url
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

1. Copy `.env.example` to `.env`
2. Fill in `VITE_COGNITO_USER_POOL_ID` and `VITE_COGNITO_CLIENT_ID` with values from the AWS Cognito console

`src/amplifyConfig.js` reads these values automatically — no code changes needed.

### Important — App Client must NOT have a client secret

When creating the Cognito app client, select **Single Page Application (SPA)** and make sure **"Generate client secret" is NOT ticked**. Browser-based apps cannot use client secrets.

### Connecting API Gateway to Cognito

API Gateway uses Cognito as a JWT authoriser. Every protected request from the frontend automatically includes:

```
Authorization: Bearer <cognito-access-token>
```

This is handled by the `authHeaders()` helper in `src/services/api.js`.

**Steps to wire up a new API Gateway endpoint:**

1. In API Gateway, create (or confirm) a **JWT Authorizer** using your Cognito User Pool:
   - Issuer: `https://cognito-idp.ap-southeast-2.amazonaws.com/<your-user-pool-id>`
   - Audience: your App Client ID
2. Attach the authorizer to each route that should be protected
3. Set `VITE_API_BASE_URL` in `.env` to your API Gateway invoke URL (e.g. `https://abc123.execute-api.ap-southeast-2.amazonaws.com/prod`)
4. In `src/services/api.js`, replace the `delay()` simulations with real `fetch` calls using `await authHeaders()`

---

## Architecture

```
Browser (React SPA)
  │
  ├── sign-up / login ──► AWS Cognito (ap-southeast-2)
  │                          JWT issuer / user pool
  │
  └── JWT + request ──────► API Gateway (REST · Cognito JWT authoriser)
                                │
                     ┌──────────┼──────────────┐
                     ▼          ▼               ▼
              Upload handler  Query Lambda   Tag mgmt Lambda
              (checksum·S3)  (search·delete) (bulk add/remove)
                     │
                ┌────┴────┐
                ▼         ▼
           Amazon S3   DynamoDB        Amazon SNS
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

1. Set your API base URL in `.env`
2. Find the relevant service in `api.js`
3. Replace the `delay()` simulation with a real `fetch` call using `await authHeaders()`

### Services and who owns them

| Service | File location | Owner |
|---|---|---|
| `authService` | `api.js` | Talent (AWS Cognito) ✅ Live |
| `uploadService` | `api.js` | Talent (S3) + Ufa (Lambda trigger) |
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

---

## Features Implemented

| Feature | Status | Notes |
|---|---|---|
| Sign up (email, first name, last name, password) | ✅ Done | Cognito live |
| Login | ✅ Done | Cognito live |
| Session persistence on page refresh | ✅ Done | |
| Sign out | ✅ Done | |
| Protected routes | ✅ Done | Redirects to /signup |
| File upload (drag & drop, queue, progress) | ✅ Done | API wiring pending |
| SHA-256 checksum for deduplication | ✅ Done | Computed client-side |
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
