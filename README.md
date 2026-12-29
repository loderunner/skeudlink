# Skeud.link

[skeud.link](https://skeud.link): one link for a song or an album, on every
music service. Type a title or paste a link from Spotify, Apple Music, YouTube,
Deezer, SoundCloud or Bandcamp, choose what each service opens, and share the
page you get.

**Share** creates the page, at a short address such as `skeud.link/k7Rmq6`. Each
share gets its own address, and its links never change.

## Deploy to Vercel

1. In Vercel, import this repository as a new project. `vercel.json` has the
   build settings.
2. In the project, open **Storage**, create a **Blob** store with **Private**
   access, and connect it to the project. Access can't be changed later. This
   sets the credentials as environment variables. Without a store, nothing can
   be shared.
3. In the project's settings, open **Domains** and add `skeud.link`.
4. Optional: in the project's settings, add the environment variables below.
5. Redeploy, so the site gets the domain and the variables.

Preview deployments use the same store but their own pages. To take a page down,
delete its blob, such as `production/k7Rmq6.json`, and redeploy to empty the
cache.

| Variable                                                               | Without it                                                                                                                                                                                                          |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `YOUTUBE_API_KEY`                                                      | YouTube links open a search. [Enable the YouTube Data API][youtube]; a key has a daily limit of searches                                                                                                            |
| `APPLE_MUSIC_TEAM_ID`, `APPLE_MUSIC_KEY_ID`, `APPLE_MUSIC_PRIVATE_KEY` | Apple Music links come from the iTunes API, which allows about 20 requests a minute. [Create a media identifier and a key][apple] with an Apple developer account; the private key is the content of the `.p8` file |
| `APPLE_MUSIC_COUNTRY`                                                  | Releases are looked for in the US store. Use a two-letter country, such as `fr`                                                                                                                                     |

[apple]: https://developer.apple.com/account/resources/authkeys/list
[youtube]: https://console.cloud.google.com/apis/library/youtube.googleapis.com

SoundCloud and Bandcamp links open a search, unless someone pastes the right
link: SoundCloud's API is for paying artists, and Bandcamp has none.

Spotify needs no key: its links come from
[ListenBrainz](https://labs.api.listenbrainz.org), a free and open service.

If a page asks for a Vercel login, use the production address, or turn off
**Deployment Protection** in the project's settings.

## Develop

Requires Node.js 24 and pnpm. Keys go in `.env`: see `.env.example`.

```sh
pnpm install
pnpm dev
```

Open <http://localhost:5173>. Shared pages are saved in `.data/`.

| Command          | What it does                         |
| ---------------- | ------------------------------------ |
| `pnpm fix`       | Formats and lints, with fixes        |
| `pnpm typecheck` | Checks types                         |
| `pnpm test`      | Runs the tests                       |
| `pnpm build`     | Builds the site in `.vercel/output/` |
