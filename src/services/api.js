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
  signOut as cognitoSignOut,
  confirmSignIn as cognitoConfirmSignIn,
  fetchAuthSession,
  fetchUserAttributes,
} from 'aws-amplify/auth';

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '';
const GCP_BASE = import.meta.env.VITE_GCP_API_URL  ?? '';

async function getToken() {
  try {
    const session = await fetchAuthSession();
    return session.tokens?.idToken?.toString() ?? null;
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

  async signUp({ email, firstName, lastName }) {
    // Backend Lambda calls adminCreateUser — Cognito emails the temporary password.
    // TODO: implement POST /sign-up Lambda (adminCreateUser with email, given_name, family_name)
    try {
      const res = await fetch(`${API_BASE}/sign-up`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, given_name: firstName, family_name: lastName }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        const msg = body.message ?? body.error ?? `HTTP ${res.status}`;
        if (msg.includes('already exists') || msg.includes('UsernameExistsException'))
          return { success: false, error: 'An account with that email already exists.' };
        return { success: false, error: msg };
      }
      return { success: true };
    } catch (err) {
      return { success: false, error: err.message ?? 'Sign up failed.' };
    }
  },

  async signIn(email, password) {
    try {
      const result = await cognitoSignIn({ username: email, password });
      if (result.nextStep?.signInStep === 'CONFIRM_SIGN_IN_WITH_NEW_PASSWORD_REQUIRED') {
        return { success: false, needsNewPassword: true };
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

  async completeNewPassword(newPassword) {
    try {
      const result = await cognitoConfirmSignIn({ challengeResponse: newPassword });
      if (!result.isSignedIn) return { success: false, error: 'Could not complete sign in.' };
      const attrs = await fetchUserAttributes();
      return {
        success: true,
        user: { email: attrs.email, firstName: attrs.given_name ?? '', lastName: attrs.family_name ?? '' },
      };
    } catch (err) {
      return { success: false, error: err.message ?? 'Failed to set new password.' };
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

function apiBaseUrl() {
  return (API_BASE ?? '').trim().replace(/\/$/, '');
}

/** Step 3 — PUT the file directly to S3 (progress via XHR upload events). */
function putFileToPresignedUrl(presignedUrl, file, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.upload.addEventListener('progress', (e) => {
      if (e.lengthComputable) {
        onProgress?.(Math.min(100, Math.max(0, Math.round((e.loaded / e.total) * 100))));
      }
    });
    xhr.addEventListener('load', () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new Error(`Storage upload failed (HTTP ${xhr.status}).`));
    });
    xhr.addEventListener('error', () => reject(new Error('Network error while uploading to storage.')));
    xhr.addEventListener('abort', () => reject(new Error('Upload cancelled.')));
    xhr.open('PUT', presignedUrl);
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    xhr.send(file);
  });
}

export const uploadService = {
  /**
   * Upload a media file to S3.
   * Steps (backend):
   *   1. Generate file checksum for deduplication (client-side in UploadPage.jsx)
   *   2. Request a pre-signed S3 URL from API Gateway — POST /files/upload + JWT
   *   3. PUT the file directly to S3
   *   4. Lambda trigger fires: thumbnail generation + ML tagging
   *
   * @param {File} file
   * @param {string|null} checksum  SHA-256 hex from UploadPage
   * @param {function} onProgress  called with (percent: number) during S3 PUT
   *
   * BE contract — POST {API_BASE}/files/upload (Cognito JWT via authHeaders / apiFetch)
   * Request:  { checksum, filename, contentType }
   * 409:      { existingUrl } (or fileUrl) → { duplicate: true, existingUrl }
   * 200:      { presignedUrl, fileUrl, thumbnailUrl?, tags? }
   */
  async uploadFile(file, checksum, onProgress) {
    // ── Previously SIMULATED (replaced by live flow below) ─────────────────
    // for (let p = 0; p <= 100; p += 20) {
    //   await delay(300);
    //   onProgress?.(p);
    // }
    // const isDuplicate = false;
    // if (isDuplicate) return { success: false, duplicate: true, existingUrl: null };
    // return {
    //   success: true,
    //   data: {
    //     fileUrl: `https://s3.amazonaws.com/ecolens-bucket/${file.name}`,
    //     thumbnailUrl: `https://s3.amazonaws.com/ecolens-bucket/thumbnails/${file.name}`,
    //     tags: ['koala', 'eucalyptus'],
    //     fileType: file.type,
    //   },
    // };

    const base = apiBaseUrl();
    if (!base || !/^https?:\/\//i.test(base)) {
      return { success: false, error: 'Upload API is not configured. Set VITE_API_BASE_URL in .env.' };
    }

    try {
      onProgress?.(0);

      // Step 2 — checksum is already computed client-side and passed in as parameter
      // TODO (Talent/BE): ensure POST /files/upload Lambda returns presignedUrl + fileUrl
      // Example 409 response shape: { existingUrl: 'https://...' }
      const initRes = await apiFetch(`${base}/files/upload`, {
        method: 'POST',
        body: JSON.stringify({
          checksum: checksum ?? '',
          filename: file.name,
          contentType: file.type || 'application/octet-stream',
        }),
      });

      if (!initRes) {
        return { success: false, error: 'Session expired. Please sign in again.' };
      }

      if (initRes.status === 409) {
        const body = await initRes.json().catch(() => ({}));
        return {
          success: false,
          duplicate: true,
          existingUrl: body.existingUrl ?? body.fileUrl ?? null,
        };
      }

      if (!initRes.ok) {
        const body = await initRes.json().catch(() => ({}));
        const msg = body.message ?? body.error ?? `Upload failed (HTTP ${initRes.status}).`;
        return { success: false, error: msg };
      }

      const body = await initRes.json();
      const presignedUrl = body.presignedUrl ?? body.uploadUrl;
      if (!presignedUrl) {
        return { success: false, error: 'Server did not return a presigned upload URL.' };
      }

      // Step 3 — await fetch(presignedUrl, { method: 'PUT', body: file }); (XHR for progress %)
      await putFileToPresignedUrl(presignedUrl, file, onProgress);
      onProgress?.(100);

      // Step 4 — Poll or subscribe to completion event if tags not in init response
      const tags = Array.isArray(body.tags)
        ? body.tags
        : body.tags && typeof body.tags === 'object'
          ? Object.keys(body.tags)
          : [];

      return {
        success: true,
        data: {
          fileUrl: body.fileUrl ?? presignedUrl.split('?')[0],
          thumbnailUrl: body.thumbnailUrl ?? null,
          tags,
          fileType: file.type,
        },
      };
    } catch (err) {
      return { success: false, error: err.message ?? 'Upload failed.' };
    }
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
   * Search by species name (no count): "dingo"
   * Returns all files containing at least one of that species.
   * Backend: POST /files/search/tags { tags: { "<species>": 1 } }
   */
  async searchBySpecies(species) {
    const base = (API_BASE ?? '').trim().replace(/\/$/, '');
    if (!base || !/^https?:\/\//i.test(base)) {
      return { success: false, error: 'API is not configured. Set VITE_API_BASE_URL in .env.' };
    }
    try {
      const url = `${base}/files/search/species?species=${encodeURIComponent(species)}`;
      const res = await apiFetch(url, { method: 'GET' });
      if (!res) return { success: false, error: 'Session expired. Please sign in again.' };
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        return { success: false, error: body.error ?? `Search failed (HTTP ${res.status}).` };
      }
      const body = await res.json();
      return { success: true, data: body.results ?? [] };
    } catch (err) {
      return { success: false, error: err.message ?? 'Search failed.' };
    }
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
  async subscribe(email, tags) {
    const base = (API_BASE ?? '').trim().replace(/\/$/, '');
    if (!base || !/^https?:\/\//i.test(base)) {
      return { success: false, error: 'API is not configured. Set VITE_API_BASE_URL in .env.' };
    }
    try {
      const res = await apiFetch(`${base}/notifications/subscribe`, {
        method: 'POST',
        body: JSON.stringify({ email, tags: Array.isArray(tags) ? tags : [tags] }),
      });
      if (!res) return { success: false, error: 'Session expired. Please sign in again.' };
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        return { success: false, error: body.error ?? `Subscribe failed (HTTP ${res.status}).` };
      }
      const body = await res.json();
      return { success: true, data: body };
    } catch (err) {
      return { success: false, error: err.message ?? 'Subscribe failed.' };
    }
  },

  async unsubscribe(subscriptionArn) {
    const base = (API_BASE ?? '').trim().replace(/\/$/, '');
    if (!base || !/^https?:\/\//i.test(base)) {
      return { success: false, error: 'API is not configured. Set VITE_API_BASE_URL in .env.' };
    }
    try {
      const res = await apiFetch(`${base}/notifications/unsubscribe`, {
        method: 'DELETE',
        body: JSON.stringify({ subscriptionArn }),
      });
      if (!res) return { success: false, error: 'Session expired. Please sign in again.' };
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        return { success: false, error: body.error ?? `Unsubscribe failed (HTTP ${res.status}).` };
      }
      return { success: true };
    } catch (err) {
      return { success: false, error: err.message ?? 'Unsubscribe failed.' };
    }
  },
};

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────
function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
