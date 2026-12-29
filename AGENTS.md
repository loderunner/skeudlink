# Skeud.link

"Linktree for music links", to share music between friends. `/` finds a song or
an album; `/:shareId` links to it on every service. The conventions come from
[hometask](https://github.com/loderunner/hometask).

## Product decisions

These are settled. Don't change them without asking.

- The design is dead simple, elegant and slightly playful. No filler: no header,
  no footer, no tagline, no explanation.
- `/` is one text field, for a title or a link. Pasting a link searches at once.
- A link that is recognized without doubt opens its preview directly. Otherwise,
  it shows search results.
- Before it is shared, a page is only a preview, local to the browser.
- **Share** creates the page. Nothing else writes anything. Each share is
  unique: sharing the same song again makes another page. There is no lookup.
- A shared page's links never change, except those that a service forbids
  saving: they are found again when the page is opened, and open the same
  release.
- The preview is where the page is prepared: leave services out, choose another
  version, paste a link. Every service starts included, except where the release
  is missing. The shared page has none of these controls.
- A release that Deezer doesn't have can still get a page, from its link.
- When it isn't certain that a service has the release, the link opens a search
  there, and a magnifying glass says so. Never guess: a wrong song is worse than
  a search. When the service answers that it has nothing at all, it is missing.
- A page takes its color from its cover.

---

# Tech stack

| Concern         | Choice                                                                                   |
| --------------- | ---------------------------------------------------------------------------------------- |
| Shape           | Vite + React 19 + TypeScript SPA, and one Vercel Function running a Hono app             |
| Persistence     | One JSON file per shared page in a private Vercel Blob store. Local files in development |
| API             | `/api/v1`, Zod schemas in `src/shared/api/` as the contract, RFC 9457 errors             |
| API client      | Hono's typed client (`hc`) in `src/shared/client/`                                       |
| SPA routing     | React Router as a client-side library (declarative mode)                                 |
| SPA data        | `useSWR`                                                                                 |
| Styling         | Tailwind CSS v4, tokens in `src/ui/styles.css`, all derived from `--hue`                 |
| UI primitives   | Base UI for dialogs                                                                      |
| Icons and fonts | `@phosphor-icons/react`, `simple-icons` for logos; `@fontsource-variable/gabarito`       |
| Preview images  | Takumi (`@takumi-rs/wasm`), with the site's font and Noto Sans                           |
| Bundling        | `vite build`, `tsdown` and `vercel-output.ts` write `.vercel/output/` (Build Output API) |
| Package manager | pnpm: always `pnpm add`/`pnpm remove`, never edit dependencies by hand. Exact versions   |
| Checks          | Vitest, oxfmt, oxlint (type-aware), `tsc -b` with TypeScript 7                           |

- No TanStack package, no shadcn, no Next.js, no SSR.
- `src/ui/**` never imports `src/server/**`. `src/shared/**` imports nothing
  from either, except `src/shared/client/`, which may `import type` from
  `src/server/api/`. The oxlint config enforces this.
- Packages compiled into the SPA only are `devDependencies`.
- Never exempt a package from pnpm's minimum release age. Take an older version.
- CI calls `package.json` scripts and may only extend them with flags.

---

# Architecture

Deezer is the catalog: its API needs no key, and gives releases their ID. What
it doesn't have is only known by its link, and has a `null` ID.

- `src/server/music/service.ts` turns a pasted link into a title and an artist,
  then finds them on Deezer. For a page, it does the reverse on each service.
- `matching.ts` decides whether two results are the same release. Every service
  goes through it, unless it found an ISRC or a UPC.
- Each service is a `StreamingService`. Only YouTube's `find` needs a key.
- `spotify.ts` uses Spotify's API with a key, whose owner needs Premium. Without
  one, or when the API fails, `find` asks ListenBrainz for song IDs, by title,
  then checks them on Spotify's embedded player. It reaches an album through its
  songs: a song's page names its album. None of these are documented APIs, and
  they may change.
- ListenBrainz knows few songs from the last year or so: in December 2026, it
  found 45 of 48 songs from before 2025, but 1 of 11 from 2026. Test Spotify
  matching with recent songs too.
- `apple.ts` uses the iTunes Search API, which needs no key. Apple often refuses
  it to servers that share an address.
- SoundCloud and Bandcamp links can be read, but not found. SoundCloud's API
  needs a paid plan, its terms forbid scraping, and both sites' `robots.txt`
  exclude their search. Don't search them.
- Apple Music links are on `geo.music.apple.com`, which sends visitors to their
  own country's store. Pages are cached, so the server can't choose for them.
- Odesli (song.link) retired its public API in July 2026. Don't use it.
- `src/server/shared-pages/` keeps the pages, one blob each, written once. A
  blob has everything the page shows, so opening it asks no service, except for
  temporary links.
- A link is `temporary` when a service's terms forbid saving what it finds:
  that's the case of Spotify's API. The blob has a search instead, and the name
  of the service. Links that people paste or pick are saved.
- The preview is at `/new`, and its content is in the browser's history: it
  survives a refresh, but its address leads nobody else anywhere.
- The share menu needs a recent tap, and the page must exist before its address
  is shared. If creating it takes too long, the button asks for another tap.
- `POST /pages` takes the links the preview shows. The server only checks that
  each one opens music on its service, and writes its address again.
- YouTube allows 100 searches a day, so the preview already contains what a
  service found. The picker only searches where `candidates` is `null`.
- Vercel's CDN caches a shared page for a month, or a day with temporary links,
  and a preview for a day, or for five minutes if a service failed. A deployment
  empties the cache.
- `src/server/page/` serves `/:shareId`: the built `index.html` with a title and
  an image, for messaging apps. The development server doesn't.
- That image is the page's card, `/:shareId/card.jpg`. `src/server/card/` draws
  it when it is first asked for, then the CDN keeps it. It is written in JSX,
  but React never renders it: Takumi draws the elements, with its own subset of
  CSS. Its colors and record repeat `src/ui/styles.css`.
- Music is international: a card draws titles in most scripts, with the fonts in
  `src/server/card/fonts.ts`. They are split in many files, and only those that
  a title needs are read. A title in a script without a font is left out.
- `share.png` and `apple-touch-icon.png` in `src/ui/public/` are renders of
  `icon.svg`.

```
src/
  shared/   api/ (schemas and types)  client/  logos/
  server/   api/ (Hono routes)  music/ (services, matching)  page/ (previews)
            card/ (their image)  shared-pages/ (stores)  cache.ts  dev.ts  vercel.ts
  ui/       components/ (shared by routes)
            routes/search/ (`/`)  routes/release/ (`/new`, `/:shareId`)
```

A module with several files exposes its public API through its `index.ts`. Tests
live next to the code: `*.test.ts` mocks its collaborators,
`*.integration.test.ts` uses the real ones and mocks only the outside world.

---

# Coding standards

## Guiding principle

> Clear is better than clever.
>
> — Rob Pike, Go Proverbs

## Naming conventions

### Boolean variables

Use adjective-based names for `boolean` variables, not verb-based.

```ts
// correct
const hidden = true;
const outdated = false;
const closing = true;

// incorrect
const isHidden = true;
const shouldUpdate = false;
const willClose = true;
```

### Acronyms in camelCase and PascalCase

Put acronyms in all uppercase, except when the acronym starts a camelCase name.

```ts
// camelCase
(url, urlError, handleURL, encodeURLComponent, jsonSchema, parseYAML);

// PascalCase
(URL, URLHandler, EncryptedURL, JSONSchema, YAMLParser);

// incorrect
(handleUrl, createUrlHandler, JsonSchema, YamlParser);
```

## Functions

### Closures

When defining a closure inside a function body, prefer assigning an arrow
function to a `const` variable over a nested `function` declaration.

An inline arrow callback is fine when the whole callback is three lines or fewer
(counting the line that contains `=>` and any continuation lines), for example
in `filter`, `map`, `reduce`, or Vitest `expect` helpers. If it grows past that,
assign it to a `const` (or extract a named function) instead of inlining.

```ts
// correct — short enough to inline
function processItems(items: string[]) {
  return items.map((item: string) => item.trim().toLowerCase());
}

// correct — named when you want a stable reference or clearer call site
function processItems(items: string[]) {
  const format = (item: string) => item.trim().toLowerCase();
  return items.map(format);
}

// incorrect — nested function declaration
function processItems(items: string[]) {
  function format(item: string) {
    return item.trim().toLowerCase();
  }
  return items.map(format);
}
```

### Arguments & return types

When a function takes or returns an object, define it as a named type rather
than inlining the shape at the call site. Named types are easier to document,
reuse, and refactor.

```ts
// correct
type CreateUserParams = {
  name: string;
  email: string;
  role: "admin" | "student";
};

type CreateUserResult = {
  id: string;
  createdAt: Date;
};

function createUser(params: CreateUserParams): CreateUserResult { ... }

// incorrect
function createUser(params: {
  name: string;
  email: string;
  role: "admin" | "student";
}): { id: string; createdAt: Date } { ... }
```

Destructure object parameters in the function signature, not the body.

```ts
// correct
function createUser({ name, email, role }: CreateUserParams): CreateUserResult { ... }

// incorrect
function createUser(params: CreateUserParams): CreateUserResult {
  const { name, email, role } = params;
  ...
}
```

## Component composition

When a component accepts content that ends up in the DOM, accept it as
**children** (or as a named-slot subcomponent), not as a string prop. String
props that render into DOM elements are a leaky interface — the parent ends up
reaching across the primitive to customize a grandchild's text, icon, or class.

```tsx
// incorrect — leaky string props
<Button label="Start journey" icon={ArrowRightIcon} onClick={…} />
<Header title="Limits and continuity" />

// correct — children-based composition
<Button onClick={…}>
  <ArrowRightIcon size={15} weight="bold" />
  {t('startJourney')}
</Button>

<ChatPageShell.Header>
  <Title>{chapter.title}</Title>
</ChatPageShell.Header>
```

When composition gets complex enough to warrant explicit slots, use the
**named-slot subcomponent pattern**:

```tsx
<Shell>
  <Shell.Header>…</Shell.Header>
  <Shell.Sidebar>…</Shell.Sidebar>
  <Shell.Content>…</Shell.Content>
</Shell>
```

Slots are exposed as static properties on the parent (e.g.
`Shell.Header = function ShellHeader(…)`), and the parent inspects its children
— or simply renders the subcomponents in fixed positions — to lay them out.

Data-driven props are still fine where the content is intrinsically structured
(e.g. a list of chapters, a table of rows). Rendering each item via `children`
would push every caller into hand-rolling the same item markup, which is the
duplication this rule exists to prevent.

## Reusable components

Every reusable component (anything in `src/ui/components/`) must:

- accept `className` and merge it into the top-level element's classes with
  `twMerge` (from `tailwind-merge`), the caller's classes last so they win;
- accept `ref` and forward it to the top-level element. React 19 passes `ref` as
  a regular prop, so extend `ComponentProps<'tag'>` and spread the rest onto the
  element; no `forwardRef`.

## Type narrowing

Do not cast with `as`. Use type predicates (`value is Foo`) or type assertion
functions (`asserts value is Foo`) instead.

## Types and definitions

Do not create `types.ts` files. Define types close to their point of usage.

## Project structure

Organize files around feature concerns, not code categories. Prefer directories
named after what the code _does_ (`auth/`, `billing/`) over what it _is_
(`components/`, `hooks/`, `adapters/`).

### Source directory boundary

No source files live outside `src/`. Config and setup files (`*.config.ts`,
`vitest.setup.ts`, `oxlint-plugin.ts`, etc.) may remain at the repository root,
but all application source belongs under `src/server/`, `src/shared/` or
`src/ui/`.

## Documentation

Document exported TypeScript symbols with JSDoc. Document properties
individually on object types. Document function parameters. Add examples where
useful. Do not document unexported symbols.

## JSX

Keep JSX clean. Inline JavaScript is fine for simple expressions — string
interpolation, short ternaries, mapping a list to simple elements. When the
logic gets heavy, pull it out.

Two signals that logic belongs outside the JSX:

- It would span more than ~5 lines inside the expression.
- It produces nested component structure (conditionally rendered subtrees, lists
  of lists, etc.).

In those cases, extract a named `const` above the `return`, or a separate
component.

```tsx
// ✅ simple interpolation — fine inline
<p>Hello, {user.name}</p>

// ✅ short ternary — fine inline
<button>{loading ? 'Loading...' : 'Submit'}</button>

// ✅ list of simple elements — fine inline
<ul>
  {items.map((item) => (
    <li key={item.id}>{item.label}</li>
  ))}
</ul>

// ❌ conditional subtree with nesting — extract it
<div>
  {user.role === "admin" ? (
    <div>
      <h2>Admin panel</h2>
      <p>{user.email}</p>
      <button onClick={handleRevoke}>Revoke access</button>
    </div>
  ) : (
    <div>
      <h2>Member</h2>
      <p>{user.email}</p>
    </div>
  )}
</div>

// ✅ extracted — readable
const panel =
  user.role === "admin" ? (
    <AdminPanel email={user.email} onRevoke={handleRevoke} />
  ) : (
    <MemberPanel email={user.email} />
  );

return <div>{panel}</div>;
```

## CSS

Do not use `!important`.

## Icons

Size Phosphor icons with Tailwind `size-*` classes in `className`, never with
the numeric `size` prop.

```tsx
// correct
<TrashIcon className="size-4" aria-hidden="true" />

// incorrect
<TrashIcon size={16} aria-hidden="true" />
```

## Logging

Log levels:

- `error` — something went wrong, the program could not function correctly
- `warning` — functioned as expected, but something warrants attention
- `info` — the program did something as expected
- `debug` — extra detail, or "the program is about to do something"

Never emit an `error`-level log and then rethrow. Either handle the error or
throw it — not both. Logging before rethrowing causes duplicate log lines for
the same error and false positives when errors are caught higher in the stack.

## JSON validation and serialization

Use Zod schemas at every JSON boundary. Parse untrusted input with the schema
after `JSON.parse` or `req.json()`. Run trusted output through the schema before
`JSON.stringify` or `Response.json()` — this validates shape and strips fields
the schema does not allow.

Write each type explicitly with JSDoc and type its schema as `z.ZodType<T>`, so
TypeScript enforces that they match. Use `z.strictObject`.

## Testing

### Test structure

Group tests by exported symbol, then by method or scenario, using nested
`describe` blocks. Each `it` block must be fully independent — no test may rely
on state left behind by a sibling.

```ts
describe('UserService', () => {
  describe('createUser', () => {
    it('creates a user with valid input', async () => { ... });
    it('throws when email is already taken', async () => { ... });
  });

  describe('deleteUser', () => {
    it('deletes an existing user', async () => { ... });
  });
});
```

Use `beforeEach` to produce a fresh instance or mock for every test. Use
`beforeAll`/`afterAll` only for expensive shared resources that are genuinely
read-only within the suite (e.g. a started server).

### Mocking in unit tests

Declare all `vi.mock()` calls at the top of the file, after all imports. Extract
mocked exports into named `const mock*` variables with `vi.mocked()`, then call
mock function methods on those variables. Prefer this over returning a mock
object from the `vi.mock` factory — it keeps setup close to the test and avoids
hidden state.

```ts
import { send } from './mailer';

vi.mock('./mailer');

const mockSend = vi.mocked(send);

describe('UserService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('sends a welcome email on creation', async () => {
    mockSend.mockResolvedValueOnce({ messageId: 'abc' });

    await new UserService().createUser('a@b.com');

    expect(mockSend).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ to: 'a@b.com' }),
    );
  });
});
```

Rules:

- Extract mocked exports into `const mock*` variables with `vi.mocked()`; prefer
  calling mock function methods on those over returning a mock object from the
  `vi.mock` factory.
- Name mock variables with a `mock` prefix: `mockDB`, `mockClient`, `mockUser`.
- Call `vi.clearAllMocks()` in `beforeEach` to prevent state bleed between
  tests.
- Use `vi.useFakeTimers()` / `vi.useRealTimers()` in `beforeAll`/`afterAll` when
  the module under test uses `Date`, `setTimeout`, or `setInterval`.

### Assertions

Use `expect` from Vitest. Prefer the most specific matcher available — it
produces a better failure message than a generic `toBe(true)`.

```ts
// correct
expect(result).toEqual({ id: 1, name: 'Dan' });
expect(fn).toHaveBeenCalledExactlyOnceWith('arg');
await expect(promise).rejects.toThrow('error message');
expect(items).toHaveLength(3);
expect(str).toContain('substring');

// incorrect — prefer specific matchers
expect(result !== null).toBe(true);
expect(fn.mock.calls.length).toBe(1);
```

## Git

Keep commit messages to a single line, maximum 80 characters.
