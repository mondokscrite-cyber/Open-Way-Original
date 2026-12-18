/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { Lock, ShieldCheck, Unlock } from 'lucide-react';
import {
  claimOwnerPasscode,
  unlockWithOwnerPasscode,
  type StudioSecurityStatus,
} from '../services/studioAuthClient';

interface OwnerAccessPanelProps {
  status: StudioSecurityStatus | null;
  estimatedProjectChars?: number;
  selectedModel?: string;
  onStatusUpdated: () => Promise<void> | void;
}

export function OwnerAccessPanel({
  status,
  estimatedProjectChars = 0,
  selectedModel = 'gemini-3.8-flash-tts',
  onStatusUpdated,
}: OwnerAccessPanelProps) {
  const [passcode, setPasscode] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const needsClaim = status?.ownerProtectionMode === 'local_dev_open' && !status.authenticated;
  const needsUnlock =
    Boolean(status) &&
    !status?.authenticated &&
    (status?.ownerProtectionMode === 'env_passcode' ||
      status?.ownerProtectionMode === 'claimed_passcode');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passcode.trim()) return;
    setBusy(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      if (needsClaim) {
        await claimOwnerPasscode(passcode.trim());
        setFeedback('Owner passcode claimed and session unlocked for this studio.');
      } else {
        await unlockWithOwnerPasscode(passcode.trim());
        setFeedback('Owner session unlocked in memory.');
      }
      setPasscode('');
      await onStatusUpdated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to verify owner passcode.');
    } finally {
      setBusy(false);
    }
  };

  const quotaPct =
    status && status.dailyTtsCharsLimit > 0
      ? Math.min(100, Math.round((status.dailyTtsCharsUsed / status.dailyTtsCharsLimit) * 100))
      : 0;

  return (
    <div className="rounded-xl border border-zinc-800 bg-[#101216] p-5 space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {status?.authenticated ? (
            <ShieldCheck className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          ) : (
            <Lock className="h-4 w-4 text-amber-300" aria-hidden="true" />
          )}
          <h2 className="text-sm font-semibold text-white">
            API Security, Access & Quota
          </h2>
        </div>
        <span
          className={`rounded border px-2 py-0.5 text-[11px] font-medium ${
            status?.authenticated
              ? 'border-emerald-700/60 bg-emerald-950/40 text-emerald-300'
              : 'border-amber-700/60 bg-amber-950/40 text-amber-200'
          }`}
        >
          {status?.authenticated ? 'Authorized' : 'Passcode Required'}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2.5 text-xs">
        <div className="rounded-lg border border-zinc-800/80 bg-[#0A0B0E] p-2.5">
          <p className="text-[11px] text-zinc-400">Daily Speech Quota</p>
          <p className="mt-0.5 font-mono-tabular font-semibold text-zinc-100">
            {status ? `${status.dailyTtsCharsUsed.toLocaleString()} / ${status.dailyTtsCharsLimit.toLocaleString()} chars` : '—'}
          </p>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
            <div
              className={`h-full ${quotaPct > 85 ? 'bg-amber-400' : 'bg-emerald-400'}`}
              style={{ width: `${quotaPct}%` }}
            />
          </div>
        </div>

        <div className="rounded-lg border border-zinc-800/80 bg-[#0A0B0E] p-2.5">
          <p className="text-[11px] text-zinc-400">Rate Window (15 min)</p>
          <p className="mt-0.5 font-mono-tabular font-semibold text-zinc-100">
            {status ? `${status.ttsWindowRemaining} / ${status.ttsWindowLimit} reqs left` : '—'}
          </p>
          <p className="mt-1 text-[11px] text-zinc-500">
            Project est: ~{estimatedProjectChars.toLocaleString()} chars
          </p>
        </div>
      </div>

      <p className="text-[11px] leading-relaxed text-zinc-400">
        Speech calls run exclusively on the server using the Gemini Developer API ({selectedModel}).
        {selectedModel === 'gemini-3.8-flash-lite-tts'
          ? ' Flash-Lite minimizes billable quota for drafts.'
          : ' Flash TTS uses higher-tier expressive speech quota; cached scenes reuse existing audio.'}
      </p>

      {(needsClaim || needsUnlock) && (
        <form onSubmit={handleSubmit} className="space-y-2 border-t border-zinc-800/80 pt-3">
          <label htmlFor="owner-passcode-input" className="block text-xs font-medium text-amber-200">
            {needsClaim
              ? 'Protect Public Studio: Set Owner Passcode (min 6 chars)'
              : 'Enter Owner Passcode to Unlock Speech & AI Generation'}
          </label>
          <div className="flex gap-2">
            <input
              id="owner-passcode-input"
              type="password"
              value={passcode}
              minLength={6}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder={needsClaim ? 'Create owner passcode...' : 'Owner passcode...'}
              className="flex-1 rounded-md border border-zinc-700 bg-[#0A0B0E] px-3 py-1.5 text-xs text-white"
            />
            <button
              type="submit"
              disabled={busy || passcode.trim().length < 6}
              className="inline-flex items-center gap-1.5 rounded-md bg-amber-300 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-amber-200 disabled:opacity-50"
            >
              <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
              {needsClaim ? 'Claim & Unlock' : 'Unlock'}
            </button>
          </div>
        </form>
      )}

      {feedback && (
        <p className="text-xs text-emerald-300">{feedback}</p>
      )}
      {errorMsg && (
        <p role="alert" className="text-xs text-red-300">{errorMsg}</p>
      )}
    </div>
  );
}
