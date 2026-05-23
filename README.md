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

# 3. Start development server
npm run dev
```

App runs at **http://localhost:5173**

---

## Environment Variables

Create a `.env` file in the root of this folder with the following values:

```env
# AWS API Gateway base URL (from Ufa)
VITE_API_BASE_URL=https://your-api-gateway-url

# GCP Cloud Run base URL (from Jaslin)
VITE_GCP_API_URL=https://your-gcp-cloud-run-url
```

Cognito credentials are configured separately in `src/amplifyConfig.js` (see Authentication section below).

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
├── amplifyConfig.js          # AWS Cognito / Amplify configuration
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

Authentication is handled by AWS Cognito via AWS Amplify.

### Setup

Open `src/amplifyConfig.js` and fill in the Cognito credentials:

```js
Amplify.configure({
  Auth: {
    Cognito: {
      userPoolId:       'us-east-1_XXXXXXXXX',   // from Talent
      userPoolClientId: 'XXXXXXXXXXXXXXXXXX',     // from Talent (no client secret!)
      loginWith: { email: true },
    },
  },
});
```

Then uncomment the import in `src/main.jsx`:

```js
import './amplifyConfig.js'   // uncomment this line
```

### Important — App Client must NOT have a client secret

When creating the Cognito app client, select **Single Page Application (SPA)** and make sure **"Generate client secret" is NOT ticked**. Browser-based apps cannot use client secrets.

### Current Auth State

> The app is currently running with **mock authentication** (no Cognito) while the AWS infrastructure is being set up. Mock users are stored in browser localStorage.
>
> To switch to real Cognito: update `amplifyConfig.js` with real credentials, uncomment the import in `main.jsx`, and restore the real Cognito `authService` in `src/services/api.js`.

---

## Backend Integration Guide (for Ufa & Jaslin)

All API calls are centralised in **`src/services/api.js`**. Each service has clearly marked `TODO` comments showing exactly what needs to be replaced.

### How to integrate

1. Set your API base URL in the `.env` file
2. Find the relevant service in `api.js`
3. Replace the `delay()` simulation with a real `fetch` call

### Services and who owns them

| Service | File location | Owner |
|---|---|---|
| `authService` | `api.js` | Talent (AWS Cognito) |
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

Your Lambda / Cloud Run endpoint needs to validate this token.

---

## Features Implemented

| Feature | Status | Notes |
|---|---|---|
| Sign up (email, first name, last name, password) | ✅ Done | Cognito wiring pending |
| Login | ✅ Done | Cognito wiring pending |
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
