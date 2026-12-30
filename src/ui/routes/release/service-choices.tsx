import { ListMagnifyingGlassIcon } from '@phosphor-icons/react';
import { useState } from 'react';

import {
  type Preview,
  type PreviewLink,
  type Service,
  SERVICE_NAMES,
} from '@/shared/api';

import { applyEdit, type Edit, type Edits } from './edits';
import { LinkPicker } from './link-picker';
import { ServiceRow } from './service-row';

type ChoiceProps = {
  link: PreviewLink;
  edit: Edit | undefined;
  // A page needs at least one service.
  last: boolean;
  onEdit: (edit: Edit) => void;
  onOpen: () => void;
};

function Choice({ link, edit, last, onEdit, onOpen }: ChoiceProps) {
  const edited = applyEdit(link, edit);
  const { service, enabled, missing } = edited;
  const name = SERVICE_NAMES[service];
  return (
    <li className="flex items-center gap-2">
      <label className="grid size-11 shrink-0 cursor-pointer place-items-center">
        <input
          type="checkbox"
          role="switch"
          checked={enabled}
          aria-checked={enabled}
          disabled={last}
          onChange={(event) =>
            onEdit({ ...edit, enabled: event.target.checked })
          }
          aria-label={`Include ${name}`}
          className="peer sr-only"
        />
        <span className="flex h-7 w-11 items-center rounded-full p-1.5 inset-ring-3 inset-ring-ink transition peer-checked:bg-ink peer-focus-visible:outline-3 peer-focus-visible:outline-offset-3 peer-focus-visible:outline-ink peer-disabled:opacity-50">
          <span
            className={`size-4 rounded-full transition ${enabled ? 'translate-x-4 bg-page' : 'bg-ink'}`}
          />
        </span>
      </label>
      <ServiceRow service={service} link={edited} faded={!enabled}>
        {missing && (
          <span className="block text-sm/tight text-soft">Not found</span>
        )}
      </ServiceRow>
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Other results on ${name}`}
        className="-mr-2 grid size-11 shrink-0 place-items-center rounded-full transition-transform hover:scale-110 active:scale-90"
      >
        <ListMagnifyingGlassIcon
          weight="bold"
          aria-hidden="true"
          className="size-6"
        />
      </button>
    </li>
  );
}

/** Props of `ServiceChoices`. */
export type ServiceChoicesProps = {
  /** What was found. */
  preview: Preview;
  /** What was changed since. */
  edits: Edits;
  /** Called with what is changed about a service. */
  onEdit: (service: Service, edit: Edit) => void;
};

/** The services to put on the page, and what each one opens. */
export function ServiceChoices({
  preview,
  edits,
  onEdit,
}: ServiceChoicesProps) {
  const [open, setOpen] = useState<Service | null>(null);
  const { links } = preview;
  const enabled = links
    .filter((item) => applyEdit(item, edits[item.service]).enabled)
    .map(({ service }) => service);
  const link = links.find(({ service }) => service === open);
  return (
    <>
      <ul className="flex flex-col gap-2.5">
        {links.map((item) => (
          <Choice
            key={item.service}
            link={item}
            edit={edits[item.service]}
            last={enabled.length === 1 && enabled[0] === item.service}
            onEdit={(edit) => onEdit(item.service, edit)}
            onOpen={() => setOpen(item.service)}
          />
        ))}
      </ul>
      {link !== undefined && (
        <LinkPicker
          release={preview}
          link={link}
          chosen={applyEdit(link, edits[link.service])}
          onClose={() => setOpen(null)}
          onChoose={(url) => {
            onEdit(link.service, { url, enabled: true });
            setOpen(null);
          }}
        />
      )}
    </>
  );
}
