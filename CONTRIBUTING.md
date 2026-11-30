# Contributing

The live site is on Vercel's free (Hobby) plan, which blocks Git deploys of commits not made
by the account owner. So deploys run from the **Deploy** GitHub Action instead, using the
owner's token. Anyone with write access can ship; no owner approval is needed.

- **Push or merge to `main`** → deploys to production automatically.
- **Open a Pull Request** → a preview deploys and its link is posted as a PR comment.
- Any merge style works (merge commit, squash, rebase).

Branch + PR is still recommended for bigger changes, so you can check the preview first:

```bash
git checkout main && git pull
git checkout -b feat/short-description
# ...commit...
git push -u origin feat/short-description   # then open a PR, merge it yourself when ready
```

Watch deploys under the repo's **Actions** tab → "Deploy". If one fails, fix and push again,
or re-run it from there (Run workflow).

## Local setup

1. `npm install`
2. Ask the owner for the values in `.env.example` and put them in `.env.local`
   (never commit that file).
3. `npm run dev` → http://localhost:3000
4. Before opening a PR: `npx tsc --noEmit && npm run lint`

## Database changes

Never edit the database by hand in Supabase. Add a new numbered file in
`supabase/migrations/` (e.g. `0003_add_x.sql`). When it reaches `main`, the
"Supabase migrations" GitHub Action applies it automatically.
