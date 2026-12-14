# GudForm

Open-source conversational form builder (Typeform alternative) built with Next.js, Prisma, and Postgres.

Website: [gudform.com](https://gudform.com) · OSS repo: [gudlab/gudform-core](https://github.com/gudlab/gudform-core)

If this is useful, **[star the public repo](https://github.com/gudlab/gudform-core)** — that's the open-source edition. Issues and OSS PRs belong there, not on the private SaaS copy.

<p align="center">
  <a href="https://www.gudform.com">
    <img src="docs/assets/gudform-hero.svg" alt="GudForm homepage" width="800" />
  </a>
</p>

<p align="center">
  <a href="https://www.gudform.com">
    <img src="docs/assets/gudform-tour.svg" alt="GudForm product tour" width="800" />
  </a>
</p>

<p align="center">
  <a href="https://www.gudform.com">Watch the full reel on gudform.com</a>
</p>

## Born West changes

`bw-main` is Born West's fork of GudForm. It branches from upstream at [`a44ca31`](https://github.com/bornwest/gudform-core/commit/a44ca31) ("Add product stills to the README"). Everything below was added on top of that.

### Teams, collections and ownership

- **Collections shared with teams** ([#5](https://github.com/bornwest/gudform-core/pull/5)): forms reach a team through the collections assigned to it. The dashboard has a "Shared with me" section for forms from your teams. The access rules live in `lib/form-access.ts`.
- **Owner-only settings** ([#5](https://github.com/bornwest/gudform-core/pull/5)): team members can edit shared forms, but only the owner can change the redirect URL, notifications, webhooks, auto-responder and payments.
- **Admins can file forms into shared collections** ([#7](https://github.com/bornwest/gudform-core/pull/7)): team owners and admins can create forms in, and move forms into, collections shared with their team. The same applies through the REST API and MCP.
- **Shared collections in the Collections tab** ([#8](https://github.com/bornwest/gudform-core/pull/8)): collections shared with your teams now show up alongside your own.
- **Team admins as form co-owners** ([#11](https://github.com/bornwest/gudform-core/pull/11)): owners and admins of a team a form is shared with get the same rights as the form's creator, including owner-only settings, moving forms, and the API and MCP. Only the creator can delete a form. See `isFormOwner` in `lib/form-ownership.ts`.
- **Groups**: reusable lists of names, such as a company's employees, under Groups in the dashboard sidebar (`/dashboard/groups`). A group belongs to the user who made it. Like a collection, its owner can share it with teams they own or admin, from the group's page; members of those teams see it under "Shared with you" and can use it on their forms. Names can be pasted in one per line, edited, removed and sorted A–Z; changes are saved with the Save button. Names must be unique within a group (ignoring case), at most 200 characters, and a group holds up to 2,000. Renaming a name keeps it the same entry. A group can't be deleted while a form's question uses it, and can't be unshared from a team while forms shared with that team, or made by its members, rely on it. The migrations `20261211000000_add_groups` and `20261213000000_add_group_teams` add the `groups`, `group_members` and `group_teams` tables; see `actions/group-actions.ts` and `lib/groups.ts`.
- **Teams that can edit a group**: when sharing a group, choose "Can use" or "Can edit" for each team, and change it later from the group's Teams card. Every member of a team with edit access can change the group's names, rename it, and share it with teams they own or admin. They see a "Can edit" badge on it under "Shared with you", and "Edit group" in the form builder. Only the owner can delete the group. The owner can change or remove any team's access; others with edit access only for teams they own or admin. Existing shares stay "Can use". The migration `20261215000000_group_team_can_edit` adds `group_teams.can_edit`; see `editableGroupsWhere` in `lib/group-choices.ts`.

### Form builder and renderer

- **Dropdowns from a group, one pick per name**: a Dropdown question's Options can be "From a group" instead of a typed list. Respondents see the group's names, looked up each time the form loads, so editing the group changes the form straight away. With "Each name can be picked only once" on, names are first come, first served: taken names drop out of the list, and if two people submit the same name at once, the second gets "Sorry, … was just picked by someone else", is taken back to that question with the name cleared, and keeps their other answers. A database unique key (`option_claims`) enforces this, so it holds for the REST API and the public submit endpoint too (which return 400 and 409). Only finished submissions take a name; drafts don't. Deleting a response frees its name. When a required one-per-name question has no names left, the form shows its closed page. Anyone who can edit the form can choose a group, from the groups the form can use: the form creator's own groups, groups shared with a team the form is shared with (directly or through its collection), and groups shared with a team the form's creator is on, so a new form can use a group shared with your team straight away. If the creator leaves that team, the form loses the group. Any other group is ignored on the live form, so a form can't show a list its team wasn't given. Answers store the name as text. The migration `20261212000000_add_option_claims` adds the `option_claims` table; see `lib/group-choices.ts` and `components/group-source-editor.tsx` in the builder.

- **Welcome screen image** ([#9](https://github.com/bornwest/gudform-core/pull/9)): welcome screens can show an image on the left or right, set by URL or upload. Uploads for welcome images and choice images share one helper, `lib/upload-client.ts`.
- **Default welcome image** ([#10](https://github.com/bornwest/gudform-core/pull/10)): welcome screens without an image use `public/_static/images/welcome-default.png`.
- **No GudForm branding** ([#12](https://github.com/bornwest/gudform-core/pull/12)): removed the "Create your own form" link from thank-you screens, along with the `removeBranding` setting. The migration `20261118000000_remove_form_branding` drops the `removeBranding` column.
- **Color fields open the picker** ([#13](https://github.com/bornwest/gudform-core/pull/13)): the hex field next to the title and body color swatches is read-only, and clicking it opens the color picker.
- **Custom form URLs** ([#14](https://github.com/bornwest/gudform-core/pull/14)): owners and admins can set the slug in `/f/<slug>` from the builder's Settings sidebar, e.g. `/f/join-born-west-ios`. Slugs use lowercase letters, numbers and hyphens, 3–60 characters, and must be unique. Changing a slug breaks old links.
- **Closing forms**: a published form can be closed and reopened from the builder header. It also closes automatically after a close date and time, or once it reaches a response limit; both are set in the Closing section of the Settings sidebar. Visitors to a closed form see a "closed" page instead of "not found". Owners and admins can write their own message for that page; blank lines start paragraphs and `**bold**` / `*italics*` work. Closed forms keep unpublished edits as drafts, the same as published forms. The migration `20261120000000_add_form_closed_message` adds the `closedMessage` column.
- **Redirect after submission**: the "After submission" section of the Settings sidebar chooses between showing the success (thank-you) page and redirecting to a URL. Redirecting shows the thank-you screen first, then goes to the URL a few seconds later. URLs must be `http` or `https` and not point to a private address; `https://` is added if left off, and the server checks them when they're saved from the builder. Only owners and admins can change this. Before this, the redirect URL could only be set through the REST API.
- **Pasted NUL characters**: the server strips NUL characters (`\u0000`) from answers before saving them, so pasted text with NULs (e.g. copied from a PDF or binary file) no longer makes a submission fail with a 500. This covers submissions, drafts, paid forms, the REST API and MCP. See `stripNulFromAnswers` in `lib/form-response.ts`.
- **Uploaded file names stay visible**: a file upload question keeps showing the uploaded file's name after the respondent moves to another question and comes back, and after a reload in the same browser. Before, it showed "File uploaded" instead. Answers still only store the file's URL; the names are kept in the form's local draft, so a draft resumed on another device still shows "File uploaded".

### Sharing and embeds

- **Share dialog and embed fixes**: the Share dialog keeps the same height on every tab, so the tab bar no longer moves when you switch tabs. In the Embed tab, the iFrame height is either Auto or a fixed 400, 600 or 800px. Auto adds a script that resizes the iframe to fit the form; a fixed height leaves the script out, so the iframe keeps its size and the form scrolls inside it. Before, every option added the script, so all three heights ended up the same. The resize script in the iFrame snippet and in `public/embed.js` only acts on messages from the GudForm site's origin, and only resizes the iframe that sent them.

### Responses

- **Partial responses in the list**: a form's responses page and CSV export now include partial responses: answers saved as someone fills in a form they haven't submitted. They're marked "Partial". They still don't count towards a form's response limit. Upstream hid them, though the response count on the same page included them.
- **No payments on the responses page**: a form's responses page no longer has the Payments stats card or the Payment column, and the Response ID column shows the full ID instead of cutting it off. The CSV export still has the "Payment Status" and "Payment Amount" columns.
- **Collect IP addresses**: a per-form switch in the Privacy section of the builder's Settings sidebar, off by default. Only owners and admins can change it; it can also be set as `collectIpAddress` through the REST API. When it's on, responses and partial responses store the submitter's IP address, which appears in the response details and in an "IP Address" column of the CSV export. The server reads the IP from the first `x-forwarded-for` entry (or `x-real-ip`), so it's only reliable behind a proxy that sets those headers; any IP the browser sends is ignored. Responses created through the REST API or MCP with an API key don't store an IP. Form views still record an IP whatever the setting. The migration `20261124000000_add_form_collect_ip_address` adds the `collectIpAddress` column; see `lib/request-ip.ts`.
- **Anonymous forms**: an "Anonymous responses" switch in the Privacy section of the builder's Settings sidebar, off by default. Only owners and admins can change it; it can also be set as `anonymous` through the REST API. When it's on, responses, partial responses and form views store no IP address, user agent or referrer, Google Tag Manager doesn't load on the form, and IP collection is switched off. Views are still counted. Submission times are still stored. Duplicating a form keeps the setting. The migration `20261210000000_form_anonymous` adds the `anonymous` column; see `storedRequestDetails` in `lib/form-response.ts`.
- **One response per browser**: a per-form switch in the Privacy section of the builder's Settings sidebar, off by default. Only owners and admins can change it; it can also be set as `oneResponsePerBrowser` through the REST API. When it's on, a successful submission sets a cookie for that form in the respondent's browser, through `/api/forms/<id>/responded`, which the form calls once the response is saved (a server action that sets a cookie would re-render the page and replace the thank-you screen). Opening the form again in that browser shows "You've already responded to this form" instead of the form, on a page laid out like the form's welcome screen: its image (on the opposite side), background colour, theme and title and description formatting, without the Start button (`app/f/[slug]/already-responded.tsx`), and the submit action and the public submit endpoint (`/api/forms/<id>/responses`, which returns 409) refuse another response from it. The cookie holds no identifier, so it works with anonymous forms. It's a light check: a private window, another browser or device, or clearing cookies gets past it. On embedded forms it relies on third-party cookies, which some browsers block. Responses added from the REST API, MCP or the "By name" view aren't affected. Duplicating a form keeps the setting. The migration `20261214000000_form_one_response_per_browser` adds the `oneResponsePerBrowser` column; see `lib/responded-cookie.ts`.
- **Private forms (Require sign-in)**: a "Require sign-in" switch in the Privacy section of the builder's Settings sidebar, off by default, so existing forms stay public. Only owners and admins can change it; it can also be set as `requireSignIn` through the REST API. When it's on, visitors see a sign-in screen (laid out like the form's welcome screen) instead of the form, with a "Sign in with Google" button that brings them back to the form. Respondents use the same accounts as form creators, so signing in for the first time creates a user, who can then also open the dashboard. Anyone already signed in, with Google or a password, gets straight through. The Google button shows whenever `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set, even if `NEXT_PUBLIC_GOOGLE_AUTH` (which controls the creators' login page) isn't; without the keys, the screen links to the normal login page instead. "Allowed email domains" (e.g. `bornwest.com`, several separated by commas; `allowedEmailDomains` in the REST API) limits who can respond: the domain must match exactly, so `bornwest.com` doesn't let in `mail.bornwest.com`. Someone signed in with another domain is told so and can sign out to use another account. With one domain set, Google's account picker is also limited to it, but the server checks either way. Responses store the respondent's email, shown in an Email column on the responses page and in the CSV export, unless the form is anonymous. On a private form, "One response per browser" becomes "One response per person": it's checked against the signed-in account on any browser, using a `form_respondents` table that records who responded but not which response is theirs or when, so it works with anonymous forms. As with the cookie, a paid form counts as responded once checkout starts, and deleting a response doesn't let that person respond again. The submit action checks all of this on the server; the public submit endpoint (`/api/forms/<id>/responses`) refuses private forms with 403. Embedded private forms show an "Open form in a new tab" button, because Google sign-in doesn't work inside an iframe. Previews skip the sign-in screen. Duplicating a form keeps both settings. The migration `20261215000000_form_require_sign_in` adds the `requireSignIn`, `allowedEmailDomains` and `respondentEmail` columns and the `form_respondents` table; see `lib/form-sign-in.ts`, `lib/form-respondents.ts` and `app/f/[slug]/sign-in-buttons.tsx`.
- **Clickable file upload links**: file upload answers on the responses page are links that open the file in a new tab, instead of plain text.
- **Responses by name**: on a form with a one-per-name group dropdown, the responses page has a "By name" view next to "All responses", and opens on it. It lists every name in the group in the group's order, marked Picked (with that response's other answers and when it came in) or Pending, with a count such as "28 of 40 picked" and an All / Picked / Pending filter. A form with several such questions has a picker for which one to show. Responses naming someone no longer in the group, or sent before one pick per name was turned on, are listed under "No longer in the group". Anyone who can see the responses sees this view. The form's admins (its creator, and owners and admins of a team the form or its collection is shared with) can also type answers for pending names and save them all at once, even while the form is closed or at its response limit. Each one is saved as its own response and takes its name the usual way, so a name someone picks on the live form meanwhile fails on its own and keeps what was typed. Filling in only works for text, long text, email, number and phone questions; if the form has another required question, or more than one one-per-name question, the view says why it can't be filled in. These responses look like any other and send the usual notifications and webhooks. See `actions/name-view-actions.ts`.

### Tracking

- **Google Tag Manager**: admins set one GTM container ID for the whole site under Site settings (`/admin/settings`). Every published form loads it with `GoogleTagManager` from `@next/third-parties`; previews don't. Forms push `form_view`, `form_start`, `form_question_submit` and `form_submit` to the data layer. Each event has `form_id` and `form_title`, and question events also have `question_id`, `question_number`, `question_type` and `question_title`. Answers are never sent. On classic (one-page) forms a question counts as submitted the first time it's answered. GA4 and any other tags are set up in Tag Manager, triggered by these events. There's no cookie-consent prompt for GTM. The migration `20261123000000_add_site_settings` adds the `site_settings` table; see `lib/gtm.ts`, `lib/gtm-events.ts` and `lib/site-settings.ts`.

### Storage

- **AWS S3 uploads** ([#6](https://github.com/bornwest/gudform-core/pull/6)): when all four of `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` and `S3_BUCKET_NAME` are set, uploads go to S3 and the other storage settings are ignored for new files. `S3_PUBLIC_URL` and `S3_KEY_PREFIX` are optional; see `.env.example`. Uploaded files no longer expire, and the cleanup cron job (`/api/cron/cleanup-files`) was removed.
- **Private S3 bucket with signed URLs**: S3 uploads are saved as app URLs (`<NEXT_PUBLIC_APP_URL>/api/files/<key>`) instead of direct bucket URLs. Opening one redirects to a signed S3 URL that lasts 5 minutes, so the bucket can block public access and saved links (in responses, the CSV export, webhooks and emails) keep working. Only files with a `FileUpload` record are signed, and downloads keep their original filename. Anyone with the link can still open the file, which is how welcome and choice images load for visitors. The bucket's IAM user needs `s3:PutObject` and `s3:GetObject`. To fix URLs saved before this change, run `npx tsx --env-file=.env scripts/rewrite-s3-file-urls.ts` to count them, then again with `--apply` to rewrite them. `S3_PUBLIC_URL` is now only used by that script to find the old URLs. See `getSignedS3FileUrl` in `lib/storage.ts`.

### Admin and navigation

These were committed straight to `bw-main`, not through PRs.

- **Admin users page**: shows each user's role and drops the plan and billing-period columns and the "Gift" plan button.
- **Sidebar**: "Users" moved into the main options. Admin Panel, Review Templates, Templates, Storage and Homepage are hidden outside the hosted SaaS edition.

### Deployment

- **Deploy on push** (committed straight to `bw-main`): pushing to `bw-main` runs `.github/workflows/deploy.yml`, which connects to the server over SSH and runs its `deploy` script. Settings: `HOST`, `USERNAME` and `PORT` as repository variables, `SSH_KEY` as a secret.

## Hosted vs self-host

| | Hosted SaaS | OSS / self-host |
|---|---|---|
| Builder, renderer, responses, teams | Yes | Yes (unlocked) |
| Unlimited forms and submissions | Yes (Free) | Yes |
| API + webhooks | Plan-gated | Unlocked |
| Billing, Stripe payments, integrations marketplace | Yes | Not in the public tree |

Self-host is **core only**. There is no env flag that turns a clone into GudForm Cloud. Details: [docs/oss-edition.md](docs/oss-edition.md) · [Self-hosting](docs/self-hosting.md)

## Quick start with Docker

```bash
git clone https://github.com/gudlab/gudform-core.git
cd gudform-core
docker compose up --build
```

Open [http://localhost:3080](http://localhost:3080), register with email and password, and create a form.

Health check: `GET /api/health`

## Local development without Docker

```bash
git clone https://github.com/gudlab/gudform-core.git
cd gudform-core
pnpm install
cp .env.example .env.local
pnpm db:push
pnpm dev
```

Minimum: `NEXT_PUBLIC_APP_URL`, `AUTH_SECRET`, `DATABASE_URL`. Google, Resend, and R2 are optional.

## Scripts

- `pnpm dev` — development server
- `pnpm build` / `pnpm start` — production
- `pnpm lint` — ESLint
- `pnpm test` — Vitest
- `pnpm db:push` — push Prisma schema

## API and SDK

- REST API: `/api/v1`
- MCP: `POST /api/mcp` — docs at `/docs/mcp` (same page in this repo and on [gudform.com/docs/mcp](https://gudform.com/docs/mcp))
- TypeScript SDK: `npm install @gudlab/gudform` (source: `sdk/`)
- Python SDK: `pip install gudform` (source: `sdk/python/`)
- Docs: `/docs`, `/docs/api`, `/docs/mcp`, `/docs/webhooks`
- Agent index: `/llms.txt` · OpenAPI: `/openapi.yaml`

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Security reports: [SECURITY.md](SECURITY.md).

## Also from GudLab

Need scheduling next? Pair GudForm with [GudCal](https://www.gudcal.com) — open-source, agent-first booking (MCP + REST), self-hostable: [github.com/gudlab/gudcal-core](https://github.com/gudlab/gudcal-core)

## License

MIT — see [LICENSE.md](LICENSE.md).
