import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Bot, ExternalLink, Pause, Play, Search, Unplug } from 'lucide-react';
import type { ExtensionStoredState } from '../types/messages';
import './index.css';

export function PopupApp() {
  const [state, setState] = useState<ExtensionStoredState | null>(null);
  const [tokenInput, setTokenInput] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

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
    chrome.runtime.sendMessage(
      { type: 'CONNECT_ACCOUNT', token: tokenInput.trim() },
      (next: ExtensionStoredState) => {
        setState(next);
        setTokenInput('');
        setStatusMessage('Connected to jobs$11:11.');
      },
    );
  };

  const handleStartDiscovery = () => {
    setStatusMessage(null);
    chrome.runtime.sendMessage({ type: 'START_JOB_DISCOVERY' }, (res) => {
      if (res?.ok) {
        setState(res.state);
        setStatusMessage('Synced visible LinkedIn job to jobs$11:11.');
      } else {
        setStatusMessage(res?.error || 'Open a LinkedIn job page first.');
      }
    });
  };

  return (
    <div className="min-h-[420px] space-y-4 bg-[#F8FAFC] p-4 font-sans text-[#172033]">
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
            placeholder="Paste authorization token from Settings"
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
          />
          <button
            type="submit"
            className="w-full rounded-lg bg-[#635BFF] py-2 text-xs font-medium text-white hover:bg-[#5249F5] cursor-pointer"
          >
            Connect to jobs$11:11
          </button>
        </form>
      ) : (
        <div className="space-y-2">
          <button
            type="button"
            onClick={handleStartDiscovery}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#635BFF] py-2 text-xs font-medium text-white hover:bg-[#5249F5] cursor-pointer"
          >
            <Search className="h-3.5 w-3.5" /> Start Job Discovery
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

      <button
        type="button"
        onClick={() => chrome.tabs.create({ url: state.webAppUrl })}
        className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white py-2 text-xs font-medium hover:bg-slate-50 cursor-pointer"
      >
        <ExternalLink className="h-3.5 w-3.5" /> Open jobs$11:11
      </button>

      {statusMessage && <p className="text-[11px] text-[#64748B]">{statusMessage}</p>}
    </div>
  );
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(<PopupApp />);
}
