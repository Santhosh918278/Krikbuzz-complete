# Submission worksheet

The supplied assignment closes 27 December 2026 at 11:59 PM IST. The form says links lock at submission. Verify each link before submitting. The site needs to stay available until 31 January 2027.

## Checklist

- [ ] Confirm the public GitHub repository was created after the stated 21 December cutoff. Keep actual commits across the requested five days. Preserve your existing Git history.
- [ ] Check staged files and prior commits for secrets. Never commit .env, real API keys, database URLs with passwords or privileged logins. If a secret ever reached Git, rotate it and clean the history before publishing.
- [ ] Review the [README](../README.md), [architecture](../ARCHITECTURE.md), [AI usage record](../AI_USAGE.md), [API](API.md) and [usage walkthrough](SCALING.md). Add real provider test evidence and the production link.
- [ ] Deploy to a long-running host with persistent PostgreSQL, WebSocket upgrades, HTTPS and a working model. Verify the public home page without signing in. Enable the second process with Redis if possible.
- [ ] Run the public 50-client check, record the result, test recovery after going offline and review the 3-second maximum demo interval.
- [ ] Try a prediction during an active over, a duplicate prediction and a late submission. Confirm the correct over settles exactly once.
- [ ] Confirm AI-backed commentary, abuse handling, fact-based answers, refusal of an unrelated question and exactly three innings highlights.
- [ ] Test at least one bonus live. The offline scorecard is easy to demonstrate. Push and speech depend on browser capabilities.
- [ ] Submit the repository root, public HTTPS site root and a three-line description. Do not submit a localhost URL or your admin password.

## Three-line project description

Krikbuzz Live streams a continuous T20 demo and human-scored matches with live scorecards, predictions, chat and match questions.  
React, Express, PostgreSQL, Redis and WebSockets provide ordered replay, while background jobs validate AI commentary against the scorecard.  
Next I would measure reconnect bursts at larger scale and reduce repeated snapshot data for mobile fans.

## Keep your existing GitHub history

Use the cloned repository folder that contains .git. Copy this project's contents, including .github and .gitignore, into a clean working branch there. Keep a backup of changes in your current folder. Do not copy node_modules, dist or private environment files. Avoid nesting the project inside a second project directory. If you previously copied a hand-edited version, check for old source files such as the retired Scorer.tsx.

From the repository root inspect the remote and local changes.

```powershell
git remote -v
git status --short
git log --oneline --all -15
git check-ignore backend/.env
```

Review the differences before staging. If this is an empty repository, the log will not show any commits yet. Stage the intended project files only. Check the staged names and diff, especially .env.example files.

```powershell
git add README.md ARCHITECTURE.md AI_USAGE.md backend frontend scripts docs .github .gitignore .dockerignore .prettierignore .prettierrc Dockerfile Start-Krikbuzz.cmd package.json package-lock.json compose.yaml compose.public.yaml Caddyfile
git diff --cached --name-only
git diff --cached
```

After checking the diff, commit with a message describing your actual changes and push to your intended branch. Review GitHub Actions. Keep genuine work on separate days and avoid backdating commits. If the remote contains existing changes, reconcile them before pushing. Never force-push just to upload this folder.
