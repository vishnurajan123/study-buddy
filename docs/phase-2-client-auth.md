# Phase 2 (part 1): login and register in the browser

This is the walkthrough of the client auth code, for review. It assumes you have read [phase-1-auth.md](phase-1-auth.md) (what the API's token is, and that every API route except login, register and health needs `Authorization: Bearer <token>`).

## 1. What you get

- `/login` and `/register`: forms on the left, the navy "index cards" panel on the right. The Figma file has no auth screens, so these reuse its theme: colours, fonts, the Button and Logo components, the input from the "Ask your notes" composer, and the card stack from the Today screen.
- `/` (home): only for logged-in users. Shows "Good evening", your email, a Log out button and the API status.
- Any other page without a login sends you to `/login`, and back to that page after you log in.
- Refresh the page: you stay logged in. Log out: you are back on `/login`.

## 2. Where the token lives, and why

After login the API returns `{ accessToken, expiresIn, user }`. The browser has to keep that token somewhere and send it with every API call. There are two common places to keep it:

| | `localStorage` | httpOnly cookie (what we use) |
| --- | --- | --- |
| Who can read it | Any JavaScript on the page | Only the server; `document.cookie` does not show it |
| If an attacker injects a script (XSS) | They copy the token and use it from their own machine | They cannot read it |
| Sent to the server | Only if your code adds the header | Automatically, by the browser, on every request to our site |
| RN equivalent | AsyncStorage | SecureStore |

**httpOnly** means "JavaScript may not read this cookie". That is why the token must be set by server code: browser code could never put it there, and must never see it.

The catch: our API wants the token in an `Authorization: Bearer` header, not a cookie, and browser code cannot read the cookie to build that header. `proxy.ts` solves that (section 4).

## 3. The pieces, in the order a login runs

```
LoginForm (component)        React Hook Form checks the fields with core's loginSchema
  -> useLogin (hook)          TanStack useMutation: pending / error state
  -> loginUser (service)      turns { ok: false } into a thrown Error
  -> login (Server Action)    runs on the Next.js SERVER:
       POST http://localhost:3001/api/auth/login   (NestJS)
       cookies().set('sb_session', accessToken, { httpOnly, sameSite: 'lax', maxAge })
       returns { ok: true, user }   <- the token is NOT in this answer
  <- useLogin.onSuccess       puts the user in the ['me'] cache, router.replace('/')
```

Then the home page loads, and every API call goes through the proxy:

```
UserGreeting -> useMe -> getMe -> api.get('/auth/me')   browser asks http://localhost:3000/api/auth/me
  -> proxy.ts                reads the sb_session cookie, adds Authorization: Bearer <token>,
                             forwards to http://localhost:3001/api/auth/me
  -> NestJS                  global guard verifies the JWT, returns the user
```

## 4. `proxy.ts`

`proxy.ts` runs on the Next.js server before every request, before any page renders. (Next 16 renamed `middleware.ts` to `proxy.ts`; tutorials online still say middleware.) It has two jobs.

**Forwarding `/api/*` to NestJS.** The browser only ever talks to its own site (`localhost:3000`). For `/api/...` requests the proxy:

1. deletes the browser's `Cookie` header (NestJS needs only the token),
2. deletes any `Authorization` header the browser sent itself, and sets `Authorization: Bearer <cookie value>` if there is a cookie,
3. rewrites the request to `API_URL` + the same path. A **rewrite** fetches another URL but keeps the address the browser sees, unlike a **redirect**, which tells the browser to go elsewhere.

The target URL is built by string concatenation (`${API_URL}${pathname}`), not `new URL(path, base)`, so a crafted path like `//evil.example` cannot send the token to another server.

A side effect: the browser no longer makes cross-origin calls, so CORS (section 4 of [project-files.md](project-files.md)) no longer applies to it. NestJS still allows `localhost:3000`, which does no harm.

**Guarding pages.** No cookie and not on `/login` or `/register`: redirect to `/login?next=<page>`. Cookie and on `/login` or `/register`: redirect to `/`.

The guard only checks that the cookie **exists**. It cannot check that the token is valid, because that needs `JWT_SECRET`, which only NestJS has (and should keep). The Next.js docs call this an "optimistic check": a fast redirect for a better experience, not the security boundary. The real check is the NestJS guard on every API call.

## 5. Server Actions (`actions/auth.ts`)

A file starting with `'use server'` exports **Server Actions**: async functions that always run on the Next.js server, but that browser code can import and call like normal functions. Next turns the call into a POST request behind the scenes.

They are used here because setting an httpOnly cookie needs server code, and the token must not pass through the browser.

Two rules they follow:

- **Validate again on the server.** The browser already checked the form, but anyone can call a Server Action with any data, so `loginSchema.safeParse()` runs again.
- **Return errors, do not throw them.** In production Next.js replaces a thrown error's message with a generic one (so server details never leak), which would turn "Invalid email or password" into "An error occurred". So the action returns `{ ok: false, message }`, and `services/auth.ts` turns that into a thrown `Error` for TanStack Query.

Logout is a Server Action too: browser code cannot delete an httpOnly cookie.

## 6. Forms (`login-form.tsx`, `register-form.tsx`)

- **React Hook Form** keeps the field values and errors, so there is no `useState` per field. `register('email')` connects an input to the form.
- `zodResolver(loginSchema)` checks the fields with the **same schema** the API uses (from `core`). The friendlier messages in `core/src/auth.ts` ("Enter a valid email address", "Use at least 8 characters") now appear both under the fields and in the API's 400 answers.
- `noValidate` turns off the browser's built-in validation popups, so only our messages appear.
- `method="post"`: if you click "Log in" before React has loaded, the browser submits a plain HTML form. The default method is GET, which would put the email and password in the URL (and so in the browser history). The browser test found exactly this; with POST the password never lands in a URL.
- Field errors show in red under the field (`aria-invalid` + `aria-describedby`, so screen readers read them). An API error ("Invalid email or password", "Email is already registered") shows in the red `FormAlert` banner above the fields.

## 7. Logging out and expired sessions

- **Log out:** the logout action deletes the cookie, `queryClient.clear()` drops every cached API answer (the next person on this browser must not see your data), and you go to `/login`.
- **Expired or invalid token:** the cookie's `maxAge` equals the token's lifetime (1 hour), so normally both disappear together. If the API still answers 401 (for example after the database was reset and your user no longer exists), `lib/query-client.ts` catches it for every query, deletes the cookie and reloads `/login`. It must delete the cookie first: otherwise `proxy.ts` would see the cookie and send `/login` straight back to `/`, forever.

## 8. The theme (`globals.css`)

The Figma variables are copied into Tailwind's `@theme`, and each one becomes a class:

| Figma variable | Class | Used for |
| --- | --- | --- |
| `ink/primary` #191f3a | `text-ink`, `bg-ink` | text; the navy panel |
| `ink/secondary` | `text-ink-secondary` | subtitles |
| `pen/blue` #2f45d1 | `bg-pen`, `text-pen` | primary button, links, focus |
| `marker/yellow` | `bg-marker` | citations only (`p.42`); reserved for content from your notes |
| `mark/red` + `mark/red-soft` | `text-mark-red`, `bg-mark-red-soft` | errors |
| `bg/paper` | `bg-paper` | page background |
| `radius/md`, `lg`, `xl` | `rounded-md`, `rounded-lg`, `rounded-xl` | buttons and inputs, cards, hero panels |
| `Heading/H1`, `Body/Default`, `Label`, ... | `text-h1`, `text-body`, `text-label`, ... | size, line height, spacing and weight in one class |

Fonts come from `next/font/google` in `app/layout.tsx`. It downloads them at build time and serves them from our own site, so visitors' browsers never contact Google.

## 9. Two things the build and the browser test caught

- **The clock in a prerendered page.** With `cacheComponents` on, Next renders `/` to static HTML at build time. `new Date()` during that render would freeze the build's date into the page, so `next build` refuses it. The fix: the greeting reads the clock in a child component that only appears after the user has loaded, which only happens in the browser.
- **Clicks before hydration.** **Hydration** is React attaching its event handlers to HTML that the server already sent. Before it finishes, the page looks ready but clicks are plain HTML clicks. That is where the `method="post"` fix in section 6 came from.

## 10. Try it yourself

1. Start Docker Desktop, then `docker compose up -d`, `cd server && bun run dev`, and `cd client && bun run dev`.
2. Open http://localhost:3000. You land on `/login`.
3. Click "Log in" with empty fields: field errors, and no request is sent (DevTools, Network tab).
4. Log in with a wrong password: the red banner.
5. Log in for real. In DevTools, open **Application**, then **Cookies**, then `http://localhost:3000`: `sb_session` with **HttpOnly** ticked. In the Console, `document.cookie` does not include it.
6. In the Network tab, click the `me` request: the browser called `localhost:3000/api/auth/me` and sent no `Authorization` header; the proxy added it.
7. Refresh: still logged in. Click Log out: back to `/login`, and the cookie is gone.

## 11. The app shell (sidebar, Today, Documents)

- **`app/(app)/layout.tsx`** wraps every logged-in page in the sidebar. A layout is not re-rendered when you move between its pages, so the sidebar keeps its state and does not refetch: like a tab navigator in React Navigation, where the tab bar stays while screens change.
- **Server and Client Components.** `sidebar.tsx` is a Server Component (no `'use client'`): its HTML is made on the server and no JavaScript for it is sent. Only the two parts that need the browser are Client Components: `sidebar-nav.tsx` (reads the URL with `usePathname()` to highlight the current page) and `sidebar-user.tsx` (a click handler and `useMe()`). Keep `'use client'` as low in the tree as you can.
- **One request for the user.** The greeting and the sidebar both call `useMe()`. Same query key, so TanStack Query sends one `/api/auth/me` and both read the cached result.
- **`<Link>`** (from `next/link`) changes page without a full reload and prefetches the page when the link is on screen. `aria-current="page"` marks the active link for screen readers.
- **Icons as masks.** The Figma SVGs have their colours baked in (some mix ink and grey strokes). `NavIcon` uses the SVG as a CSS `mask` and paints it with `bg-current` (the text colour), so one file gives grey, blue (active) and faded (Soon).
- **Not built yet:** Ask your notes, Review and Quizzes are shown with a "Soon" badge but are not links. The streak card and the "12" review count are left out until there is data (Phase 5). The upload buttons on Documents are disabled until Phase 3.
- **Narrow screens:** the sidebar becomes a bar on top, with the links in a row you scroll sideways.

## 12. Left for later

- **Refresh tokens:** after 1 hour you log in again. A refresh token would renew the session silently; the API has `refreshToken: false` for now.
- **Uploads through the proxy (Phase 3):** `proxy.ts` buffers request bodies up to 10 MB (`proxyClientMaxBodySize`). The SRS allows 20 MB files, so uploads will need either that limit raised or the upload route excluded from the proxy matcher.
- **Production:** the cookie gets `secure` (HTTPS only) automatically when `NODE_ENV=production`.
