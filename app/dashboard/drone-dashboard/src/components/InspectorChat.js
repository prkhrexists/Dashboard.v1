import React, { useEffect, useRef, useState } from 'react';

const QUICK_PROMPTS = [
  'Which pylons need immediate repair?',
  'Summarize all CRITICAL defects',
  'What is the most structurally urgent issue?',
  'Generate an inspection report summary',
  'Estimate repair priority order',
];

export function InspectorChat() {
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      content: `**AEGIS-Inspector online.**\n\nI have loaded today's defect log (${new Date().toLocaleDateString()}). Ask me about specific pylons, triage priority, or request a full inspection summary.`,
    },
  ]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const sendMessage = async (text) => {
    const query = (text ?? input).trim();
    if (!query || streaming) return;

    setInput('');
    const userMsg = { role: 'user', content: query };
    setMessages((prev) => [...prev, userMsg]);

    setMessages((prev) => [...prev, { role: 'assistant', content: '' }]);
    setStreaming(true);

    const res = await fetch('/api/chat/inspector', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: query }),
    });

    const reader = res.body?.getReader();
    if (!reader) {
      setStreaming(false);
      return;
    }

    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        if (!line.startsWith('data: ')) continue;
        const payload = line.slice(6);
        if (payload === '[DONE]') break;

        try {
          const { token } = JSON.parse(payload);
          setMessages((prev) => {
            const next = [...prev];
            next[next.length - 1] = {
              role: 'assistant',
              content: next[next.length - 1].content + token,
            };
            return next;
          });
        } catch {}
      }
    }

    setStreaming(false);
  };

  return (
    <div className="flex h-full bg-surface">
      <aside className="w-64 flex-shrink-0 gcs-panel border-r border-border p-4 flex flex-col gap-3">
        <div className="gcs-label">QUICK QUERIES</div>
        {QUICK_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            onClick={() => sendMessage(prompt)}
            disabled={streaming}
            className="text-left text-xs text-muted p-2.5 rounded border border-border hover:border-accent/50 hover:text-text hover:bg-accent/5 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {prompt}
          </button>
        ))}

        <div className="mt-auto border-t border-border pt-4">
          <div className="gcs-label mb-2">AI MODEL</div>
          <div className="text-xs font-mono text-muted">phi3:mini @ localhost</div>
          <div className="flex items-center gap-1.5 mt-2">
            <div className={`w-1.5 h-1.5 rounded-full ${streaming ? 'bg-warn status-live' : 'bg-ok'}`} />
            <span className="gcs-label">{streaming ? 'GENERATING...' : 'READY'}</span>
          </div>
        </div>
      </aside>

      <div className="flex-1 flex flex-col">
        <div className="flex-1 overflow-y-auto p-6 flex flex-col gap-4">
          {messages.map((msg, index) => (
            <ChatBubble key={`${msg.role}-${index}`} message={msg} streaming={streaming && index === messages.length - 1} />
          ))}
          <div ref={bottomRef} />
        </div>

        <div className="flex-shrink-0 border-t border-border p-4">
          <div className="flex items-center gap-3">
            <span className="font-hud text-accent text-xs">></span>
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && sendMessage()}
              placeholder="Ask the inspector... e.g. 'Which pylon is most at risk?'"
              disabled={streaming}
              className="flex-1 bg-surface border border-border rounded px-3 py-2.5 text-sm text-text placeholder:text-muted focus:border-accent focus:outline-none font-ui disabled:opacity-40"
            />
            <button
              onClick={() => sendMessage()}
              disabled={streaming || !input.trim()}
              className="px-4 py-2.5 rounded font-mono text-sm bg-accent text-surface hover:bg-accent/90 transition disabled:opacity-40 disabled:cursor-not-allowed"
            >
              SEND
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ChatBubble({ message, streaming }) {
  const isUser = message.role === 'user';

  const renderContent = (text) =>
    text.split('\n').map((line, index) => {
      if (line.startsWith('**') && line.endsWith('**')) {
        return (
          <div key={index} className="font-bold text-text mb-1">
            {line.slice(2, -2)}
          </div>
        );
      }
      if (line.startsWith('- ') || line.startsWith('* ')) {
        return (
          <div key={index} className="flex gap-2 mb-0.5">
            <span className="text-accent">*</span>
            <span>{line.slice(2)}</span>
          </div>
        );
      }
      if (line.trim() === '') return <div key={index} className="h-2" />;
      return (
        <div key={index} className="mb-0.5">
          {line}
        </div>
      );
    });

  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
      {!isUser && (
        <div className="w-7 h-7 rounded flex items-center justify-center bg-accent/10 border border-accent/30 text-accent text-xs font-hud flex-shrink-0 mr-2 mt-0.5">
          AI
        </div>
      )}
      <div
        className={`max-w-2xl text-sm leading-relaxed rounded p-3 ${
          isUser ? 'bg-accent/10 border border-accent/20 text-text' : 'gcs-panel text-text'
        }`}
      >
        {renderContent(message.content)}
        {streaming && <span className="inline-block w-2 h-3.5 bg-accent ml-0.5 animate-pulse" />}
      </div>
    </div>
  );
}
