# Skeud.link

[skeud.link](https://skeud.link): one link for a song or an album, on every
music service. Type a title or paste a link from Spotify, Apple Music, YouTube
or Deezer, and share the page you get.

A page's address never changes: `/song/3135556`, `/album/302127`. It contains
the Deezer ID, so there is no database.

## Deploy to Vercel

1. In Vercel, import this repository as a new project. `vercel.json` has the
   build settings. The site works after this step.
2. In the project's settings, open **Domains** and add `skeud.link`.
3. Optional: in the project's settings, add the environment variables below.
4. Redeploy, so the site uses the domain in its preview, and the variables.

| Variable                                     | Without it                                                                                               |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET` | Spotify links open a search. [Create an app][spotify]; its owner needs Spotify Premium                   |
| `YOUTUBE_API_KEY`                            | YouTube links open a search. [Enable the YouTube Data API][youtube]; a key has a daily limit of searches |
| `APPLE_MUSIC_COUNTRY`                        | Apple Music links open the US store. Use a two-letter country, such as `fr`                              |

[spotify]: https://developer.spotify.com/dashboard
[youtube]: https://console.cloud.google.com/apis/library/youtube.googleapis.com

If a page asks for a Vercel login, use the production address, or turn off
**Deployment Protection** in the project's settings.

## Develop

Requires Node.js 24 and pnpm. Keys go in `.env`: see `.env.example`.

```sh
pnpm install
pnpm dev
```

Open <http://localhost:5173>.

| Command          | What it does                         |
| ---------------- | ------------------------------------ |
| `pnpm fix`       | Formats and lints, with fixes        |
| `pnpm typecheck` | Checks types                         |
| `pnpm test`      | Runs the tests                       |
| `pnpm build`     | Builds the site in `.vercel/output/` |
