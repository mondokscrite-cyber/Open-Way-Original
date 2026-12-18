/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

// Held strictly in JS memory (never persisted to localStorage/sessionStorage).
let inMemoryAccessToken: string | null = null;

export interface StudioSecurityStatus {
  geminiConfigured: boolean;
  ownerProtectionMode: 'env_passcode' | 'claimed_passcode' | 'claim_required' | 'local_dev_open';
  authenticated: boolean;
  dailyTtsCharsUsed: number;
  dailyTtsCharsLimit: number;
  ttsWindowRemaining: number;
  ttsWindowLimit: number;
  preferredModel: 'gemini-3.8-flash-tts';
  costEfficientModel: 'gemini-3.8-flash-lite-tts';
}

export function getInMemoryAuthToken(): string | null {
  return inMemoryAccessToken;
}

export function clearInMemoryAuthToken(): void {
  inMemoryAccessToken = null;
}

export function getAuthHeaders(): Record<string, string> {
  return inMemoryAccessToken ? { Authorization: `Bearer ${inMemoryAccessToken}` } : {};
}

export async function fetchStudioStatus(): Promise<StudioSecurityStatus> {
  const res = await fetch('/api/studio/status', {
    headers: { ...getAuthHeaders() },
  });
  if (!res.ok) {
    throw new Error('Unable to fetch studio security and quota status.');
  }
  return res.json() as Promise<StudioSecurityStatus>;
}

export async function ensureStudioSession(): Promise<{
  authenticated: boolean;
  requiresPasscode: boolean;
  mode: StudioSecurityStatus['ownerProtectionMode'];
}> {
  if (inMemoryAccessToken) {
    const status = await fetchStudioStatus();
    if (status.authenticated) {
      return {
        authenticated: true,
        requiresPasscode: false,
        mode: status.ownerProtectionMode,
      };
    }
    inMemoryAccessToken = null;
  }

  const res = await fetch('/api/auth/session', { method: 'POST' });
  const data = (await res.json().catch(() => ({}))) as {
    token?: string;
    requiresPasscode?: boolean;
    mode?: StudioSecurityStatus['ownerProtectionMode'];
  };

  if (res.ok && data.token) {
    inMemoryAccessToken = data.token;
    return {
      authenticated: true,
      requiresPasscode: false,
      mode: data.mode || 'local_dev_open',
    };
  }

  return {
    authenticated: false,
    requiresPasscode: Boolean(data.requiresPasscode ?? true),
    mode: data.mode || 'env_passcode',
  };
}

export async function unlockWithOwnerPasscode(passcode: string): Promise<void> {
  const res = await fetch('/api/auth/unlock', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passcode }),
  });
  const data = (await res.json().catch(() => ({}))) as { token?: string; error?: string };
  if (!res.ok || !data.token) {
    throw new Error(data.error || 'Invalid owner passcode.');
  }
  inMemoryAccessToken = data.token;
}

export async function claimOwnerPasscode(passcode: string): Promise<void> {
  const res = await fetch('/api/auth/claim', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passcode }),
  });
  const data = (await res.json().catch(() => ({}))) as { token?: string; error?: string };
  if (!res.ok || !data.token) {
    throw new Error(data.error || 'Could not claim owner passcode.');
  }
  inMemoryAccessToken = data.token;
}
