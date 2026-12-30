import { Dialog } from '@base-ui/react/dialog';
import {
  ArrowUpRightIcon,
  CheckIcon,
  MagnifyingGlassIcon,
  XIcon,
} from '@phosphor-icons/react';
import { type ReactNode } from 'react';
import useSWR from 'swr';

import {
  type Candidate,
  type PreviewLink,
  type Release,
  SERVICE_NAMES,
  type ServiceLink,
} from '@/shared/api';
import { fetchCandidates } from '@/ui/api';
import { Cover } from '@/ui/components/cover';
import { Record } from '@/ui/components/record';

import { LinkField } from './link-field';
import { ServiceLogo } from './service-logo';

const formatDuration = (seconds: number) => {
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};

type OptionProps = {
  url: string;
  label: string;
  chosen: boolean;
  onChoose: () => void;
  children: ReactNode;
};

function Option({ url, label, chosen, onChoose, children }: OptionProps) {
  return (
    <li className="flex items-center">
      <button
        type="button"
        onClick={onChoose}
        aria-pressed={chosen}
        className="flex min-h-15 min-w-0 flex-1 items-center gap-3 rounded-2xl p-2 text-left transition-colors hover:bg-card aria-pressed:bg-card"
      >
        {children}
        {chosen && (
          <CheckIcon
            weight="bold"
            aria-hidden="true"
            className="ml-auto size-5 shrink-0"
          />
        )}
      </button>
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        aria-label={`Open ${label}`}
        className="grid size-11 shrink-0 place-items-center rounded-full text-soft"
      >
        <ArrowUpRightIcon weight="bold" aria-hidden="true" className="size-5" />
      </a>
    </li>
  );
}

function CandidateText({ title, artist, duration }: Candidate) {
  const details = [artist, duration === null ? '' : formatDuration(duration)];
  return (
    <span className="min-w-0">
      <span className="line-clamp-2 leading-snug font-semibold">{title}</span>
      <span className="block truncate text-sm text-soft">
        {details.filter((detail) => detail !== '').join(' · ')}
      </span>
    </span>
  );
}

/** Props of `LinkPicker`. */
export type LinkPickerProps = {
  /** What to look for. */
  release: Release;
  /** What was found on the service. */
  link: PreviewLink;
  /** Where the service's link goes now. */
  chosen: ServiceLink;
  /** Called to close the picker without choosing. */
  onClose: () => void;
  /** Called with the address to link to. `null` for a search. */
  onChoose: (url: string | null) => void;
};

/** Everything a service found, to choose another version or paste a link. */
export function LinkPicker({
  release,
  link,
  chosen,
  onClose,
  onChoose,
}: LinkPickerProps) {
  const { service, searchURL } = link;
  const { kind, title, artist } = release;
  const { data, error } = useSWR<Candidate[], unknown>(
    link.candidates === null
      ? ['candidates', service, kind, title, artist]
      : null,
    async () => fetchCandidates({ service, kind, title, artist }),
    { shouldRetryOnError: false, revalidateIfStale: false },
  );
  const candidates = link.candidates ?? data;
  const loading = candidates === undefined && error === undefined;
  const name = SERVICE_NAMES[service];

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 bg-black/45" />
        <Dialog.Popup className="fixed inset-x-0 bottom-0 mx-auto flex max-h-[85dvh] max-w-md flex-col gap-4 rounded-t-3xl bg-page p-5 text-ink md:top-1/2 md:bottom-auto md:-translate-y-1/2 md:rounded-3xl">
          <div className="flex items-center gap-3">
            <ServiceLogo service={service} className="size-7" />
            <Dialog.Title className="flex-1 text-2xl font-bold">
              {name}
            </Dialog.Title>
            <Dialog.Close
              aria-label="Close"
              className="-mr-2 grid size-11 place-items-center rounded-full"
            >
              <XIcon weight="bold" aria-hidden="true" className="size-6" />
            </Dialog.Close>
          </div>
          <LinkField service={service} onLink={onChoose} />
          <ul
            aria-busy={loading}
            className="-mx-2 min-h-0 overflow-y-auto overscroll-contain"
          >
            {loading && (
              <li className="flex min-h-15 items-center gap-3 p-2 font-medium">
                <Record className="size-12 shrink-0 animate-spin-record" />
                Searching {name}…
              </li>
            )}
            {candidates?.length === 0 && (
              <li className="flex flex-col items-center gap-3 px-2 py-6 text-center">
                <span className="text-lg font-medium">No results to show.</span>
                <a
                  href={searchURL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-12 items-center gap-2 rounded-full bg-ink px-5 text-lg font-semibold text-page transition-transform active:scale-95"
                >
                  Search on {name}
                  <ArrowUpRightIcon
                    weight="bold"
                    aria-hidden="true"
                    className="size-5"
                  />
                </a>
              </li>
            )}
            {error !== undefined && (
              <li className="p-2 font-medium">That didn’t work.</li>
            )}
            {candidates?.map((candidate) => (
              <Option
                key={candidate.url}
                url={candidate.url}
                label={candidate.title}
                chosen={chosen.exact && chosen.url === candidate.url}
                onChoose={() => onChoose(candidate.url)}
              >
                <Cover src={candidate.cover} className="size-12 shrink-0" />
                <CandidateText {...candidate} />
              </Option>
            ))}
            <Option
              url={searchURL}
              label={`a search on ${name}`}
              chosen={!chosen.exact}
              onChoose={() => onChoose(null)}
            >
              <span className="grid size-12 shrink-0 place-items-center rounded-md bg-card">
                <MagnifyingGlassIcon
                  weight="bold"
                  aria-hidden="true"
                  className="size-5"
                />
              </span>
              <span className="font-semibold">Link to a search</span>
            </Option>
          </ul>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
