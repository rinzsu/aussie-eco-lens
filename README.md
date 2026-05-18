# AussieEcoLens — Frontend

Australian biodiversity field observation platform built with React, Vite, and Tailwind CSS v4.

## Prerequisites

- Node.js v18+
- npm v9+

## Getting Started

```bash
# Install dependencies
npm install

# Start development server
npm run dev
```

App runs at **http://localhost:5173**

## Other Commands

```bash
npm run build    # Production build (outputs to /dist)
npm run preview  # Preview the production build locally
npm run lint     # Run ESLint
```

## Project Structure

```
src/
├── components/
│   ├── Sidebar.jsx       # Left nav (desktop only)
│   └── Footer.jsx        # Shared footer
├── pages/
│   ├── LoginPage.jsx         # /login
│   ├── SignUpPage.jsx         # /signup
│   ├── SearchPage.jsx        # / (Biodiversity Portal)
│   ├── ResultsPage.jsx       # /results
│   ├── NotificationsPage.jsx # /notifications
│   └── ManageTagsPage.jsx    # /manage-tags
├── App.jsx       # Router setup
├── main.jsx      # Entry point
└── index.css     # Global styles + Tailwind theme tokens
```

## Routes

| Path | Page |
|---|---|
| `/login` | Login |
| `/signup` | Sign Up |
| `/` | Biodiversity Portal (Search) |
| `/results` | Wildlife Observations |
| `/notifications` | Observation Alerts |
| `/manage-tags` | Manage Taxonomy Tags |

## Tech Stack

- [React 19](https://react.dev)
- [Vite 8](https://vite.dev)
- [Tailwind CSS v4](https://tailwindcss.com)
- [React Router v7](https://reactrouter.com)
