# GitHub publishing handoff

The local Git repository is on `main` with `origin` set to `https://github.com/MysteryMindz/pakka.git`. The intended repository is **public** for the hackathon. The separate untracked `research/` directory is not part of the project commits and must remain excluded unless its contents are reviewed first.

As checked on 29 November 2026, the connected GitHub app is authenticated as `MysteryMindz` and `MysteryMindz/pakka` returned 404. The app's available tools can work with existing repositories but cannot create one. GitHub CLI had an invalid saved login, the in-app browser opened GitHub's sign-in page, and Git Credential Manager returned no usable credential. The remote repository has **not** been created or pushed. The workflow in `.github/workflows/verify.yml` has not run on GitHub.

After the GitHub account is signed in, from the repository root:

```sh
gh auth status
gh repo view MysteryMindz/pakka --json nameWithOwner,visibility
```

If the repository does not exist, create it without adding a remote README (the local project already has one):

```sh
gh repo create MysteryMindz/pakka --public --description "Pakka: synthetic voice-led hospital visit and claim preparation prototype"
```

Then publish the reviewed local history:

```sh
git push -u origin main
gh repo view MysteryMindz/pakka --web
```

Verify that the repository is public, the latest commit is visible, and both GitHub Actions jobs pass. The `app` job runs legacy and product tests, typecheck, build, and Chrome browser journeys. The `container` job builds the Compose service and requests the keyless home screen and synthetic case. A green local build does not substitute for these remote checks.
