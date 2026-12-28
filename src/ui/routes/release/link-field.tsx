import { type ClipboardEvent, type SubmitEvent, useState } from 'react';

import { QUERY_LIMIT, type Service, SERVICE_NAMES } from '@/shared/api';
import { ApiError, fetchLink } from '@/ui/api';

/** Props of `LinkField`. */
export type LinkFieldProps = {
  /** The service that the link must be from. */
  service: Service;
  /** Called with the address of a song or an album on the service. */
  onLink: (url: string) => void;
};

/** A field to paste a link into. Pasting is enough. */
export function LinkField({ service, onLink }: LinkFieldProps) {
  const [text, setText] = useState('');
  const [reading, setReading] = useState(false);
  const [problem, setProblem] = useState('');
  const unknown = `That’s not music on ${SERVICE_NAMES[service]}.`;

  const read = async (address: string) => {
    if (address.trim() === '') {
      return;
    }
    setReading(true);
    setProblem('');
    try {
      const link = await fetchLink(address.trim());
      if (link.service === service) {
        onLink(link.url);
        return;
      }
      setProblem(unknown);
    } catch (error) {
      const missing = error instanceof ApiError && error.status === 404;
      setProblem(missing ? unknown : 'That didn’t work.');
    }
    setReading(false);
  };

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    void read(text);
  };

  const paste = (event: ClipboardEvent) => {
    const pasted = event.clipboardData.getData('text').trim();
    event.preventDefault();
    setText(pasted);
    void read(pasted);
  };

  return (
    <form onSubmit={submit}>
      <input
        value={text}
        onChange={(event) => setText(event.target.value)}
        onPaste={paste}
        readOnly={reading}
        aria-busy={reading}
        maxLength={QUERY_LIMIT}
        aria-label="Paste a link"
        placeholder="Paste a link"
        enterKeyHint="done"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        className="w-full rounded-full bg-card px-5 py-3 text-lg font-medium inset-ring-3 inset-ring-ink outline-none placeholder:text-soft aria-busy:animate-pulse"
      />
      <output className="block px-5 pt-2 font-medium empty:hidden">
        {problem}
      </output>
    </form>
  );
}
