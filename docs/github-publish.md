# GitHub project handoff

Public repository: https://github.com/MysteryMindz/pakka

`main` is the shared branch. As verified on 29 November 2026, GitHub reported the repository as public and its `main` head matched local commit `5a97e1b`. [GitHub Actions run 46228362736](https://github.com/MysteryMindz/pakka/actions/runs/46228362736) passed both the app and container jobs, including browser journeys and keyless Docker startup. The separate local `research/` directory was not reviewed or published.

## Teammate setup

```sh
git clone https://github.com/MysteryMindz/pakka.git
cd pakka
docker compose up --build
```

Open `http://localhost:3000`. GitHub Actions verified keyless Docker startup on Linux; Docker was unavailable on the development machine. For development without Docker, follow `product/README.md`.

The public repository gives anyone read access. A teammate needs a GitHub collaborator invitation for write access. They can also fork the repository and send pull requests. Do not commit real patient records, API keys, or local `product/data/` files.

## Checks before each push

From `product/`, run `npm test`, `npm run typecheck`, `npm run build`, and `npm run test:e2e`. Run root `npm test` for the preserved demo. Review `git status` before staging; the local `research/` folder is intentionally excluded pending review. GitHub Actions repeats these checks and performs a Docker Compose smoke test. A push is not verified until those jobs complete successfully.
