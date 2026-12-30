import {
  type ClipboardEvent,
  type SubmitEvent,
  useEffect,
  useRef,
  useState,
} from 'react';

import { QUERY_LIMIT } from '@/shared/api';
import { Record } from '@/ui/components/record';

/** Props of `SearchForm`. */
export type SearchFormProps = {
  /** The search on screen. Empty when there is none. */
  query: string;
  /** Whether results are on their way. */
  loading: boolean;
  /** Called with the text to search for. Never empty. */
  onSearch: (query: string) => void;
};

/** The search field. Pasting a link searches at once. */
export function SearchForm({ query, loading, onSearch }: SearchFormProps) {
  const [text, setText] = useState(query);
  const ref = useRef<HTMLInputElement>(null);

  // There is nothing else to do on the empty page.
  useEffect(() => {
    if (query === '') {
      ref.current?.focus();
    }
  }, [query]);

  const search = (value: string) => {
    if (value.trim() !== '') {
      ref.current?.blur();
      onSearch(value.trim());
    }
  };

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    search(text);
  };

  const paste = (event: ClipboardEvent) => {
    const pasted = event.clipboardData.getData('text').trim();
    if (/^https?:\/\/\S+$/.test(pasted)) {
      event.preventDefault();
      setText(pasted);
      search(pasted);
    }
  };

  return (
    <form
      onSubmit={submit}
      className="flex items-center rounded-full bg-card p-2 pl-6 shadow-[0_6px_0_0_var(--ink)] inset-ring-3 inset-ring-ink sm:pl-8"
    >
      <input
        ref={ref}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onPaste={paste}
        maxLength={QUERY_LIMIT}
        aria-label="Paste any music link or search"
        placeholder="Paste any music link or search"
        enterKeyHint="search"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        className="min-w-0 flex-1 bg-transparent py-2 text-lg font-medium outline-none placeholder:text-soft sm:text-2xl"
      />
      <button
        type="submit"
        aria-label="Search"
        aria-busy={loading}
        className="shrink-0 rounded-full transition-transform duration-500 hover:rotate-90 active:scale-90"
      >
        <Record
          className={`size-13 sm:size-15 ${loading ? 'animate-spin-record' : ''}`}
        />
      </button>
    </form>
  );
}
