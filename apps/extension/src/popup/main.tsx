import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Bot, CheckCircle2, ExternalLink, FileEdit, Pause, Play, Search, Unplug } from 'lucide-react';
import type { ExtensionStoredState } from '../types/messages';
import './index.css';

export function PopupApp() {
  const [state, setState] = useState<ExtensionStoredState | null>(null);
  const [tokenInput, setTokenInput] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadState = () => {
    chrome.runtime.sendMessage({ type: 'GET_STATE' }, (res: ExtensionStoredState) => {
      if (res) setState(res);
    });
  };

  useEffect(() => {
    loadState();
  }, []);

  if (!state) {
    return <div className="p-4 text-xs text-slate-500">Loading Sambo...</div>;
  }

  const remaining = Math.max(0, state.dailyLimit - state.applicationsSubmittedToday);

  const handleConnect = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tokenInput.trim()) return;
    setBusy(true);
    setStatusMessage(null);
    chrome.runtime.sendMessage(
      { type: 'CONNECT_ACCOUNT', token: tokenInput.trim() },
      (res: { ok?: boolean; state?: ExtensionStoredState; error?: string }) => {
        setBusy(false);
        if (res?.ok && res.state) {
          setState(res.state);
          setTokenInput('');
          setStatusMessage('Connected and verified with jobs$11:11.');
        } else {
          setStatusMessage(res?.error || 'Connection failed.');
        }
      },
    );
  };

  const handleStartDiscovery = () => {
    setBusy(true);
    setStatusMessage(null);
    chrome.runtime.sendMessage({ type: 'START_JOB_DISCOVERY' }, (res) => {
      setBusy(false);
      if (res?.ok && res.state) {
        setState(res.state);
        const count = res.evaluated?.length ?? 1;
        setStatusMessage(`Synced & scored ${count} visible LinkedIn job(s).`);
      } else {
        setStatusMessage(res?.error || 'Open a LinkedIn job page first.');
      }
    });
  };

  const handleFillEasyApply = () => {
    setBusy(true);
    setStatusMessage(null);
    chrome.runtime.sendMessage({ type: 'FILL_EASY_APPLY_FORM' }, (res) => {
      setBusy(false);
      setStatusMessage(res?.message || res?.error || 'Check Easy Apply modal.');
    });
  };

  const handleRecordApplied = (discoveredJobId: string) => {
    setBusy(true);
    setStatusMessage(null);
    chrome.runtime.sendMessage(
      { type: 'CONFIRM_RECORD_APPLICATION', discoveredJobId },
      (res) => {
        setBusy(false);
        if (res?.ok && res.state) {
          setState(res.state);
          setStatusMessage('Confirmed application recorded against daily limit.');
        } else {
          setStatusMessage(res?.error || 'Could not record application.');
        }
      },
    );
  };

  return (
    <div className="min-h-[460px] space-y-3.5 bg-[#F8FAFC] p-4 font-sans text-[#172033]">
      <header className="flex items-center justify-between border-b border-slate-200 pb-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#635BFF] text-white">
            <Bot className="h-4 w-4" />
          </div>
          <div>
            <h1 className="text-sm font-bold tracking-tight">SAMBO</h1>
            <p className="text-[11px] text-[#64748B]">jobs$11:11 Assistant</p>
          </div>
        </div>
        <span
          className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
            state.connectionStatus === 'LinkedIn Session Available' || state.connectionStatus === 'Connected'
              ? 'bg-emerald-50 text-[#16A34A]'
              : state.connectionStatus === 'Needs Attention'
                ? 'bg-amber-50 text-[#F59E0B]'
                : 'bg-slate-200 text-slate-700'
          }`}
        >
          {state.connectionStatus}
        </span>
      </header>

      <section className="rounded-xl border border-slate-200 bg-white p-3">
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#64748B]">
          Today&apos;s Activity
        </h2>
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-lg bg-slate-50 p-2">
            <div className="text-[#64748B]">Jobs Discovered</div>
            <div className="text-base font-bold">{state.jobsDiscoveredToday}</div>
          </div>
          <div className="rounded-lg bg-slate-50 p-2">
            <div className="text-[#64748B]">Jobs Evaluated</div>
            <div className="text-base font-bold">{state.jobsEvaluatedToday}</div>
          </div>
          <div className="rounded-lg bg-slate-50 p-2">
            <div className="text-[#64748B]">Submitted</div>
            <div className="text-base font-bold">{state.applicationsSubmittedToday}</div>
          </div>
          <div className="rounded-lg bg-slate-50 p-2">
            <div className="text-[#64748B]">Remaining</div>
            <div className="text-base font-bold text-[#635BFF]">{remaining}</div>
          </div>
        </div>
      </section>

      {!state.connected ? (
        <form onSubmit={handleConnect} className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
          <label className="block text-xs font-medium">Authorize Extension Session</label>
          <input
            type="password"
            placeholder="Paste token from jobs$11:11 Settings"
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
          />
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-[#635BFF] py-2 text-xs font-medium text-white hover:bg-[#5249F5] disabled:opacity-60 cursor-pointer"
          >
            {busy ? 'Verifying...' : 'Connect to jobs$11:11'}
          </button>
        </form>
      ) : (
        <div className="space-y-2">
          <button
            type="button"
            disabled={busy}
            onClick={handleStartDiscovery}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#635BFF] py-2 text-xs font-medium text-white hover:bg-[#5249F5] disabled:opacity-60 cursor-pointer"
          >
            <Search className="h-3.5 w-3.5" /> Start Job Discovery
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={handleFillEasyApply}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#635BFF] bg-white py-2 text-xs font-medium text-[#635BFF] hover:bg-[#635BFF]/5 disabled:opacity-60 cursor-pointer"
          >
            <FileEdit className="h-3.5 w-3.5" /> Fill Visible Easy Apply Form
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() =>
                chrome.runtime.sendMessage(
                  {
                    type: 'SET_SAMBO_STATUS',
                    status: state.samboStatus === 'active' ? 'paused' : 'active',
                  },
                  (next: ExtensionStoredState) => setState(next),
                )
              }
              className="flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white py-2 text-xs font-medium hover:bg-slate-50 cursor-pointer"
            >
              {state.samboStatus === 'active' ? (
                <>
                  <Pause className="h-3.5 w-3.5" /> Pause Sambo
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" /> Resume Sambo
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() =>
                chrome.runtime.sendMessage(
                  { type: 'DISCONNECT_ACCOUNT' },
                  (next: ExtensionStoredState) => setState(next),
                )
              }
              className="flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white py-2 text-xs font-medium text-[#DC2626] hover:bg-red-50 cursor-pointer"
            >
              <Unplug className="h-3.5 w-3.5" /> Disconnect
            </button>
          </div>
        </div>
      )}

      {state.connected && state.recentMatches.length > 0 && (
        <section className="space-y-1.5 rounded-xl border border-slate-200 bg-white p-3">
          <h3 className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
            Recently Evaluated
          </h3>
          <div className="max-h-36 space-y-2 overflow-y-auto">
            {state.recentMatches.slice(0, 4).map((m) => (
              <div key={m.discoveredJobId} className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1.5 last:border-0 last:pb-0">
                <div className="min-w-0">
                  <div className="truncate text-xs font-medium">{m.title}</div>
                  <div className="truncate text-[11px] text-[#64748B]">
                    {m.company} • {m.matchScore}% ({m.classification})
                  </div>
                </div>
                {m.applied ? (
                  <span className="shrink-0 text-[11px] font-medium text-[#16A34A]">Applied</span>
                ) : (
                  <button
                    type="button"
                    disabled={busy || remaining <= 0}
                    onClick={() => handleRecordApplied(m.discoveredJobId)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md bg-emerald-50 px-2 py-1 text-[11px] font-medium text-[#16A34A] hover:bg-emerald-100 disabled:opacity-50 cursor-pointer"
                  >
                    <CheckCircle2 className="h-3 w-3" /> Confirm
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      <button
        type="button"
        onClick={() => chrome.tabs.create({ url: state.webAppUrl })}
        className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white py-2 text-xs font-medium hover:bg-slate-50 cursor-pointer"
      >
        <ExternalLink className="h-3.5 w-3.5" /> Open jobs$11:11
      </button>

      {statusMessage && (
        <p className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-[11px] text-[#172033]">
          {statusMessage}
        </p>
      )}
    </div>
  );
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(<PopupApp />);
}
