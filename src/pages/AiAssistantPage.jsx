import React, { useState, useRef, useEffect } from 'react';
import { Sparkles, FileText, Mail, BarChart2, Send, Copy, Check, Loader2, AlertCircle } from 'lucide-react';
import { api } from '../services/api';

const QUICK_PROMPTS = [
  {
    id: 'summary',
    title: 'Summarize workspace overview',
    subtitle: 'KPIs, leads, deals & recent activity',
    icon: FileText,
    prompt: 'Summarize our current business overview, including customers, leads, active pipeline deals, and recent activities from this workspace.',
  },
  {
    id: 'email',
    title: 'Draft follow-up email',
    subtitle: 'Based on overdue & upcoming tasks',
    icon: Mail,
    prompt: 'Review my overdue and today follow-ups and draft a concise, ready-to-send follow-up email for the highest priority contact.',
  },
  {
    id: 'lead',
    title: 'Analyze pipeline & leads',
    subtitle: 'Conversion rate & top opportunities',
    icon: BarChart2,
    prompt: 'Analyze our current lead conversion rate, active pipeline deals, and suggest practical next steps based only on workspace records.',
  },
];

export function AiAssistantPage() {
  const [messages, setMessages] = useState([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Ask me to summarize customer accounts, draft tailored follow-up emails, or analyze leads using your live workspace CRM data.',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copiedId, setCopiedId] = useState(null);
  const [aiConfigured, setAiConfigured] = useState(true);
  const endRef = useRef(null);

  useEffect(() => {
    api
      .get('/api/ai/status')
      .then((res) => {
        if (typeof res?.configured === 'boolean') {
          setAiConfigured(res.configured);
        }
      })
      .catch(() => {
        // Leave default true; real errors surface cleanly on submit.
      });
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const sendPrompt = async (promptText) => {
    const trimmed = String(promptText || '').trim();
    if (!trimmed || loading) return;

    setError('');
    const userMsg = { id: `u-${Date.now()}`, role: 'user', text: trimmed };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const res = await api.post('/api/ai/assist', { message: trimmed });
      setMessages((prev) => [
        ...prev,
        { id: `a-${Date.now()}`, role: 'assistant', text: res.reply },
      ]);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async (id, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // Ignore clipboard permission errors cleanly
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    sendPrompt(input);
  };

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="font-headline text-[28px] leading-9 font-semibold text-on-surface">
          AI assistant
        </h1>
        <p className="text-sm text-on-surface-variant">
          Summarize customer interactions, draft follow-up emails, and analyze leads grounded in your workspace records.
        </p>
      </header>

      <section aria-label="AI assistant workspace" className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Quick CRM Prompts */}
        <aside className="lg:col-span-4 flex flex-col gap-4">
          <article className="bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-6 shadow-sm flex flex-col gap-4">
            <header>
              <h2 className="font-headline text-lg font-semibold text-on-surface">Quick CRM prompts</h2>
              <p className="text-xs text-on-surface-variant mt-0.5">
                Start with a ready-made workflow using live customer and lead data.
              </p>
            </header>

            <div className="flex flex-col gap-2">
              {QUICK_PROMPTS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={loading}
                    onClick={() => sendPrompt(item.prompt)}
                    className="text-left p-3 rounded-lg bg-surface-container-low hover:bg-surface-variant/50 border border-outline-variant/50 transition-colors flex items-start gap-2.5 disabled:opacity-60"
                  >
                    <Icon className="w-[18px] h-[18px] text-primary mt-0.5 shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-on-surface">{item.title}</p>
                      <p className="text-xs text-on-surface-variant truncate">{item.subtitle}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </article>
        </aside>

        {/* Right Column: Chat Interface */}
        <article className="lg:col-span-8 bg-surface-container-lowest border border-outline-variant/60 rounded-xl shadow-sm flex flex-col justify-between min-h-[540px]">
          <header className="px-6 py-4 border-b border-outline-variant/60 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-lg bg-primary-container text-on-primary-container inline-flex items-center justify-center shrink-0">
                <Sparkles className="w-5 h-5" aria-hidden="true" />
              </span>
              <div>
                <h2 className="font-headline text-base font-semibold text-on-surface">SmartFlow Copilot</h2>
                <p className="text-xs text-on-surface-variant">Grounded in your workspace SQL data</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setError('');
                setMessages([]);
              }}
              className="px-3 py-1.5 rounded-lg text-on-surface-variant hover:bg-surface-container-low text-xs font-medium transition-colors whitespace-nowrap"
            >
              Clear chat
            </button>
          </header>

          {/* Messages */}
          <div className="flex-1 p-6 flex flex-col gap-4 overflow-y-auto max-h-[460px]">
            {messages.length === 0 ? (
              <div className="py-12 text-center text-sm text-on-surface-variant">
                Select a quick CRM prompt or type a message to start chatting with SmartFlow Copilot.
              </div>
            ) : (
              messages.map((m) =>
                m.role === 'user' ? (
                  <div key={m.id} className="flex justify-end">
                    <div className="max-w-lg rounded-xl bg-primary text-on-primary px-4 py-3 text-sm whitespace-pre-wrap">
                      {m.text}
                    </div>
                  </div>
                ) : (
                  <div key={m.id} className="flex justify-start">
                    <div className="max-w-xl rounded-xl bg-surface-container-low border border-outline-variant/60 p-4 flex flex-col gap-2">
                      <div className="flex items-center justify-between gap-4">
                        <span className="text-xs font-medium text-primary">SmartFlow Copilot</span>
                        {m.id !== 'welcome' && (
                          <button
                            type="button"
                            onClick={() => handleCopy(m.id, m.text)}
                            className="inline-flex items-center gap-1 text-primary hover:underline text-xs font-medium"
                          >
                            {copiedId === m.id ? (
                              <>
                                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Copy draft</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>
                      <p className="text-sm text-on-surface whitespace-pre-wrap leading-relaxed">{m.text}</p>
                    </div>
                  </div>
                )
              )
            )}

            {loading && (
              <div className="px-4 py-2.5 rounded-lg bg-surface-container-low border border-outline-variant/60 inline-flex items-center gap-2 self-start text-xs text-on-surface-variant">
                <Loader2 className="w-4 h-4 text-primary animate-spin" aria-hidden="true" />
                <span>Generating response...</span>
              </div>
            )}

            {!aiConfigured && !error && (
              <div role="alert" className="p-3 rounded-lg bg-error-container text-on-error-container flex items-start gap-2 text-xs">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
                <p>
                  Live AI responses are currently unavailable because the AI integration is not configured on the server.
                </p>
              </div>
            )}

            {error && (
              <div role="alert" className="p-3 rounded-lg bg-error-container text-on-error-container flex items-start gap-2 text-xs">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
                <p>{error}</p>
              </div>
            )}

            <div ref={endRef} />
          </div>

          <form onSubmit={handleSubmit} className="p-4 border-t border-outline-variant/60 flex items-center gap-2">
            <input
              type="text"
              required
              maxLength={2000}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              aria-label="Ask SmartFlow AI Assistant"
              placeholder="Ask to summarize a customer call, draft an email, or analyze a lead..."
              className="flex-1 px-3.5 py-2.5 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface placeholder:text-outline text-sm focus:border-primary"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-primary text-on-primary hover:bg-primary-container text-sm font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <span>Send</span>
              <Send className="w-4 h-4" aria-hidden="true" />
            </button>
          </form>
        </article>
      </section>
    </div>
  );
}
