import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, CheckCircle2, Send, Sparkles, User } from 'lucide-react';
import { DEFAULT_TIMEZONE, type PreferenceUpdateProposal } from '@jobs1111/shared-types';
import { useApp } from '@/hooks/useAppContext';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

const QUICK_PROMPTS = [
  'How many applications have you submitted today?',
  'Show opportunities with an 85% or higher match.',
  'Which companies have I applied to?',
  'Add Pune and Remote to my preferred locations.',
  'Set minimum match score to 75%.',
  'Pause Sambo.',
];

export function SamboChatPage() {
  const { user, profile, services, refreshProfile } = useApp();
  const queryClient = useQueryClient();
  const timezone = profile?.timezone ?? DEFAULT_TIMEZONE;

  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [confirmedIds, setConfirmedIds] = useState<Record<string, boolean>>({});

  const { data: messages = [] } = useQuery({
    queryKey: ['agentMessages', user?.id],
    queryFn: () => services.samboAgentService.listMessages(user!.id),
    enabled: Boolean(user?.id),
  });

  const handleSend = async (text: string) => {
    const q = text.trim();
    if (!q || !user || sending) return;
    setInput('');
    setSending(true);
    try {
      await services.samboAgentService.askSambo(user.id, timezone, q);
      queryClient.invalidateQueries({ queryKey: ['agentMessages', user.id] });
      queryClient.invalidateQueries({ queryKey: ['agentSettings', user.id] });
    } finally {
      setSending(false);
    }
  };

  const handleConfirmPreferenceUpdate = async (msgId: string, proposal: PreferenceUpdateProposal) => {
    if (!user) return;
    await services.samboAgentService.applyConfirmedPreferenceUpdate(user.id, proposal);
    setConfirmedIds((prev) => ({ ...prev, [msgId]: true }));
    await refreshProfile();
    queryClient.invalidateQueries({ queryKey: ['preferences', user.id] });
  };

  return (
    <div className="mx-auto flex h-[calc(100vh-10.5rem)] max-w-4xl flex-col gap-4">
      <Card className="flex flex-1 flex-col overflow-hidden">
        <CardHeader className="flex-row items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#635BFF]/10 text-[#635BFF]">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <CardTitle>Sambo AI Assistant</CardTitle>
              <CardDescription>
                Powered by NVIDIA Nemotron • Grounded in Supabase &amp; supports conversational preference updates
              </CardDescription>
            </div>
          </div>
        </CardHeader>

        <CardContent className="flex-1 space-y-3 overflow-y-auto py-4">
          {messages.length === 0 && (
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-4 text-xs text-[#64748B]">
              Ask about your applications, match scores, or tell me to update your preferences (e.g., &ldquo;Add Pune to my preferred locations&rdquo; or &ldquo;Set minimum match score to 75%&rdquo;).
            </div>
          )}

          {messages.map((msg) => {
            const proposal = msg.metadata?.preferenceProposal as PreferenceUpdateProposal | undefined;
            const confirmed = Boolean(confirmedIds[msg.id]);

            return (
              <div
                key={msg.id}
                className={`flex items-start gap-2.5 ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}
              >
                <div
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                    msg.role === 'user'
                      ? 'bg-[#172033] text-white'
                      : 'bg-[#635BFF]/10 text-[#635BFF]'
                  }`}
                >
                  {msg.role === 'user' ? <User className="h-3.5 w-3.5" /> : <Bot className="h-3.5 w-3.5" />}
                </div>
                <div
                  className={`max-w-[80%] space-y-2 rounded-xl px-4 py-2.5 text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-[#635BFF] text-white'
                      : 'border border-slate-200 bg-white text-[#172033]'
                  }`}
                >
                  <div className="whitespace-pre-line">{msg.content}</div>
                  {proposal && (
                    <div className="pt-1">
                      <Button
                        type="button"
                        size="sm"
                        disabled={confirmed}
                        onClick={() => handleConfirmPreferenceUpdate(msg.id, proposal)}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {confirmed ? 'Preferences Saved' : 'Confirm & Save Preferences'}
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </CardContent>

        <div className="border-t border-slate-100 bg-slate-50/70 p-3 space-y-2.5">
          <div className="flex flex-wrap gap-1.5">
            {QUICK_PROMPTS.map((qp) => (
              <button
                key={qp}
                type="button"
                onClick={() => handleSend(qp)}
                className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-[#64748B] hover:border-[#635BFF] hover:text-[#635BFF] cursor-pointer"
              >
                {qp}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend(input);
            }}
            className="flex gap-2"
          >
            <Input
              placeholder="Ask Sambo or instruct preference updates (e.g., Add Remote to locations)..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              className="flex-1"
            />
            <Button type="submit" loading={sending}>
              <Send className="h-4 w-4" /> Send
            </Button>
          </form>
        </div>
      </Card>
    </div>
  );
}
