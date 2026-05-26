/**
 * api.js — Central API service layer
 *
 * ╔══════════════════════════════════════════════════════════════╗
 * ║  TEAM INTEGRATION GUIDE                                      ║
 * ║  • authService  → Talent (AWS Cognito)                       ║
 * ║  • uploadService → Talent (S3) + Ufa (trigger endpoints)     ║
 * ║  • queryService  → Ufa (BE REST API) + Jaslin (GCP)          ║
 * ║  • tagService    → Ufa (BE REST API)                         ║
 * ║  • notifyService → Talent (AWS SNS) / Jaslin (GCP equivalent)║
 * ╚══════════════════════════════════════════════════════════════╝
 *
 * Each function returns { success: bool, data?, error?: string }
 * Replace the simulated bodies with real fetch/axios calls.
 *
 * Base URL — set once via environment variable:
 *   VITE_API_BASE_URL=https://your-api-gateway-url
 *   VITE_GCP_API_URL=https://your-gcp-cloud-run-url
 */

import {
  signIn as cognitoSignIn,
  signUp as cognitoSignUp,
  signOut as cognitoSignOut,
  confirmSignUp as cognitoConfirmSignUp,
  resendSignUpCode,
  fetchAuthSession,
  fetchUserAttributes,
} from 'aws-amplify/auth';

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '';
const GCP_BASE = import.meta.env.VITE_GCP_API_URL  ?? '';

async function getToken() {
  try {
    const session = await fetchAuthSession();
    return session.tokens?.accessToken?.toString() ?? null;
  } catch {
    return null;
  }
}

async function authHeaders() {
  const t = await getToken();
  return t ? { Authorization: `Bearer ${t}` } : {};
}

/**
 * Wrapper around fetch that handles expired/invalid tokens.
 * If the API returns 401, signs the user out and redirects to /signup.
 */
async function apiFetch(url, options = {}) {
  const headers = await authHeaders();
  const response = await fetch(url, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...headers, ...(options.headers ?? {}) },
  });
  if (response.status === 401) {
    // Token expired or invalid — sign out and redirect to login
    await cognitoSignOut().catch(() => {});
    window.location.href = '/signup';
    return null;
  }
  return response;
}

// ─────────────────────────────────────────────────────────────────────────────
// AUTH SERVICE  — AWS Cognito via Amplify v6
// ─────────────────────────────────────────────────────────────────────────────
export const authService = {

  async signIn(email, password) {
    try {
      const result = await cognitoSignIn({ username: email, password });
      if (result.nextStep?.signInStep === 'CONFIRM_SIGN_UP') {
        return { success: false, error: 'Please verify your email before signing in.' };
      }
      if (!result.isSignedIn) {
        return { success: false, error: 'Sign in incomplete. Please try again.' };
      }
      const attrs = await fetchUserAttributes();
      return {
        success: true,
        user: { email: attrs.email, firstName: attrs.given_name ?? '', lastName: attrs.family_name ?? '' },
      };
    } catch (err) {
      return { success: false, error: err.message ?? 'Login failed.' };
    }
  },

  async signUp({ email, password, firstName, lastName }) {
    try {
      // User pool uses email as alias — username must not be in email format.
      // We generate a unique username from the email; users still sign in with their email.
      const username = email.replace('@', '_at_').replace(/\./g, '_').toLowerCase();
      const result = await cognitoSignUp({
        username,
        password,
        options: { userAttributes: { email, given_name: firstName, family_name: lastName } },
      });
      return {
        success: true,
        needsVerification: result.nextStep?.signUpStep === 'CONFIRM_SIGN_UP',
      };
    } catch (err) {
      const msg = err.message ?? 'Sign up failed.';
      if (msg.includes('already exists') || msg.includes('UsernameExistsException'))
        return { success: false, error: 'An account with that email already exists.' };
      if (msg.includes('InvalidPasswordException'))
        return { success: false, error: 'Password must be at least 8 characters with uppercase, number, and symbol.' };
      return { success: false, error: msg };
    }
  },

  async confirmSignUp(email, code) {
    try {
      await cognitoConfirmSignUp({ username: email, confirmationCode: code });
      return { success: true };
    } catch (err) {
      return { success: false, error: err.message ?? 'Verification failed.' };
    }
  },

  async signOut() {
    try {
      await cognitoSignOut();
      return { success: true };
    } catch (err) {
      return { success: false, error: err.message };
    }
  },

  async resendVerification(email) {
    try {
      await resendSignUpCode({ username: email });
      return { success: true };
    } catch (err) {
      return { success: false, error: err.message ?? 'Could not resend code.' };
    }
  },

  async getSession() {
    try {
      const session = await fetchAuthSession();
      if (!session.tokens) return { success: false, user: null };
      const attrs = await fetchUserAttributes();
      return {
        success: true,
        user: { email: attrs.email, firstName: attrs.given_name ?? '', lastName: attrs.family_name ?? '' },
      };
    } catch {
      return { success: false, user: null };
    }
  },
};

// ─────────────────────────────────────────────────────────────────────────────
// UPLOAD SERVICE  (Talent — S3 + Ufa — Lambda trigger)
// ─────────────────────────────────────────────────────────────────────────────
export const uploadService = {
  /**
   * Upload a media file to S3.
   * Steps (backend):
   *   1. Generate file checksum for deduplication
   *   2. Request a pre-signed S3 URL from API Gateway
   *   3. PUT the file directly to S3
   *   4. Lambda trigger fires: thumbnail generation + ML tagging
   *
   * @param {File} file
   * @param {function} onProgress  called with (percent: number)
   */
  async uploadFile(file, checksum, onProgress) {
    // ── SIMULATED ──────────────────────────────────────────
    for (let p = 0; p <= 100; p += 20) {
      await delay(300);
      onProgress?.(p);
    }
    // The checksum is sent to the API; if it returns 409 the response includes existingUrl
    // TODO (Talent): send checksum in upload request header or body
    // Example 409 response shape: { success: false, duplicate: true, existingUrl: 'https://...' }
    const isDuplicate = false;
    if (isDuplicate) return { success: false, duplicate: true, existingUrl: null };
    return {
      success: true,
      data: {
        fileUrl: `https://s3.amazonaws.com/ecolens-bucket/${file.name}`,
        thumbnailUrl: `https://s3.amazonaws.com/ecolens-bucket/thumbnails/${file.name}`,
        tags: ['koala', 'eucalyptus'],
        fileType: file.type,
      },
    };
    // ── REPLACE WITH: ──────────────────────────────────────
    // 1. checksum is already computed client-side and passed in as parameter
    // 2. const { presignedUrl } = await fetch(`${API_BASE}/upload/presign`, {
    //      method: 'POST',
    //      headers: { 'Content-Type': 'application/json', ...authHeaders() },
    //      body: JSON.stringify({ filename: file.name, contentType: file.type, checksum }),
    //    }).then(r => r.json());
    // 3. await fetch(presignedUrl, { method: 'PUT', body: file });
    // 4. Poll or subscribe to completion event, return tags & URLs
  },
};

// ─────────────────────────────────────────────────────────────────────────────
// QUERY SERVICE  (Ufa — BE API + Jaslin — GCP endpoint)
// ─────────────────────────────────────────────────────────────────────────────
export const queryService = {
  /**
   * Search by tag counts: { "koala": 3, "wombat": 2 }
   * Returns thumbnail URLs for images, full URLs for videos.
   * Backend: logical AND between all requested tags.
   */
  async searchByTags(tagCounts) {
    await delay(1000);
    // TODO (Ufa): POST /query/tags  body: { tags: tagCounts }
    return {
      success: true,
      data: [
        { type: 'image', name: 'obs_koala_blue_mountains.jpg', thumbnailUrl: 'https://lh3.googleusercontent.com/aida-public/AB6AXuDL3D4fHdwaX_qJLSvM9h1JryQMVNXBYyNKp7ML8uGdKwsmu1oDVzguIG1A2M5LgSJSCCn-PcFpV4vezy8hwGHMQ-7FuNl4RDKqMfWH8i9eEpvLEoVATgT2Itm0FmuQxjgToOEUz4nLNc5cjLE2U2qorT1r2-UD7V_9R_3cUbjQevEFE925CUJWEz93ewzr3D-Ho61TzjlJAon8yHEUIXFZq5XOzckoL2lXBzjTGFI8tMXNuA81X883jbsvXpT8qBBjzjmBm9EEINM', fileUrl: 'https://...', tags: { koala: 4 } },
      ],
    };
  },

  /**
   * Search by species name (no count): { "dingo" }
   * Returns all files containing at least one of that species.
   */
  async searchBySpecies(species) {
    await delay(1000);
    // TODO (Ufa): GET /query/species?name={species}
    return { success: true, data: [] };
  },

  /**
   * Lookup the full-size image from a thumbnail URL.
   */
  async searchByThumbnailUrl(thumbnailUrl) {
    await delay(600);
    // TODO (Ufa): GET /query/thumbnail?url={thumbnailUrl}
    return { success: true, data: { fileUrl: thumbnailUrl.replace('/thumbnails/', '/') } };
  },

  /**
   * Upload a file for query-only identification (NOT stored in DB).
   * Discovers tags in the file, then finds matching DB records.
   */
  async searchByFile(file) {
    await delay(1500);
    // TODO (Ufa + Jaslin): POST /query/file  multipart, ephemeral
    return { success: true, data: [] };
  },
};

// ─────────────────────────────────────────────────────────────────────────────
// TAG SERVICE  (Ufa — BE REST API)
// ─────────────────────────────────────────────────────────────────────────────
export const tagService = {
  /**
   * Bulk add or remove tags from a list of file URLs.
   * @param {string[]} urls
   * @param {string[]} tags
   * @param {1|0} operation  1 = add, 0 = remove
   */
  async bulkUpdateTags(urls, tags, operation) {
    await delay(800);
    // TODO (Ufa): POST /tags  body: { urls, tags, operation }
    return { success: true, data: { updated: urls.length } };
  },

  /**
   * Delete files (and thumbnails) plus their DB records.
   * @param {string[]} urls
   */
  async deleteFiles(urls) {
    await delay(900);
    // TODO (Ufa): DELETE /files  body: { urls }
    return { success: true, data: { deleted: urls.length } };
  },
};

// ─────────────────────────────────────────────────────────────────────────────
// NOTIFICATION SERVICE  (Talent — AWS SNS / Jaslin — GCP equivalent)
// ─────────────────────────────────────────────────────────────────────────────
export const notifyService = {
  async subscribe(email, species) {
    await delay(700);
    // TODO (Talent/Jaslin): POST /notifications/subscribe  body: { email, species }
    return { success: true };
  },

  async unsubscribe(email, species) {
    await delay(700);
    // TODO (Talent/Jaslin): DELETE /notifications/subscribe  body: { email, species }
    return { success: true };
  },
};

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────
function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
