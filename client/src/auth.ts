import * as fs from 'fs';
import * as path from 'path';
import { config } from './config';
import { ApiClient } from './api-client';
import { ApiError, NetworkError } from './types/errors';

const TOKENS_FILE = path.resolve(__dirname, '../../.tokens.json');
const JWT_ACCESS_EXPIRY = parseInt(process.env['JWT_ACCESS_EXPIRY'] ?? '3600', 10);

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface TokenData {
  accessToken: string;
  refreshToken: string;
  /** ISO-8601 — access token expiry */
  expiresAt: string;
  /** ISO-8601 — when this file was written */
  savedAt: string;
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export class AuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthError';
  }
}

// ---------------------------------------------------------------------------
// Token file I/O
// ---------------------------------------------------------------------------

/** Read .tokens.json from disk. Returns null if missing or malformed. */
export function loadTokens(): TokenData | null {
  try {
    const raw = fs.readFileSync(TOKENS_FILE, 'utf8');
    return JSON.parse(raw) as TokenData;
  } catch {
    return null;
  }
}

/** Write tokens to .tokens.json with mode 600. Returns the saved TokenData. */
export function saveTokens(accessToken: string, refreshToken: string): TokenData {
  const now = new Date();
  const data: TokenData = {
    accessToken,
    refreshToken,
    expiresAt: new Date(now.getTime() + JWT_ACCESS_EXPIRY * 1000).toISOString(),
    savedAt: now.toISOString(),
  };
  fs.writeFileSync(TOKENS_FILE, JSON.stringify(data, null, 2), {
    encoding: 'utf8',
    mode: 0o600,
  });
  return data;
}

// ---------------------------------------------------------------------------
// Token state helpers
// ---------------------------------------------------------------------------

/**
 * Returns true if the access token is expired (or within 60 seconds of
 * expiring). The 60-second buffer prevents edge cases where the token expires
 * between our check and the server's validation.
 */
export function isAccessTokenExpired(tokens: TokenData): boolean {
  const expiresAt = new Date(tokens.expiresAt);
  return Date.now() >= expiresAt.getTime() - 60_000;
}

// ---------------------------------------------------------------------------
// Auth operations
// ---------------------------------------------------------------------------

/**
 * Exchange the refresh token for a new token pair. Saves to disk and returns
 * the new TokenData. Throws AuthError if the refresh token is expired (401).
 * Rethrows NetworkError so the caller can decide whether to retry.
 */
export async function refresh(client: ApiClient, tokens: TokenData): Promise<TokenData> {
  try {
    const pair = await client.refresh(tokens.refreshToken);
    return saveTokens(pair.accessToken, pair.refreshToken);
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      throw new AuthError('Refresh token expired — re-login required');
    }
    if (err instanceof NetworkError) {
      throw err;
    }
    throw err;
  }
}

/**
 * Perform a full login using credentials from config. Saves tokens to disk
 * and returns the resulting TokenData.
 */
export async function login(client: ApiClient): Promise<TokenData> {
  const pair = await client.login(config.username, config.password);
  return saveTokens(pair.accessToken, pair.refreshToken);
}

/**
 * Return a valid access token, refreshing or re-logging in as needed.
 * This is the function every script passes as `tokenProvider` to ApiClient.
 *
 * Flow:
 *   - No token file → full login
 *   - Token file exists but access token expired → try refresh; fall back to login
 *   - Token file exists and access token valid → return immediately (no network call)
 */
export async function ensureAuthenticated(client: ApiClient): Promise<string> {
  let tokens = loadTokens();

  if (tokens === null) {
    console.log(`[AUTH] No token file found — logging in as ${config.username}`);
    tokens = await login(client);
    const secondsLeft = Math.round((new Date(tokens.expiresAt).getTime() - Date.now()) / 1000);
    console.log(`[AUTH] Login successful — token expires in ${secondsLeft}s`);
    return tokens.accessToken;
  }

  if (isAccessTokenExpired(tokens)) {
    try {
      tokens = await refresh(client, tokens);
      return tokens.accessToken;
    } catch (err) {
      if (err instanceof AuthError) {
        // Refresh token also expired — full re-login
        tokens = await login(client);
        return tokens.accessToken;
      }
      throw err;
    }
  }

  return tokens.accessToken;
}
