# Windows GitHub synchronization

GitHub is the source repository. Cloudflare Pages serves a verified build artifact, not a second Git checkout. Local changes are not pushed by this job. A push to GitHub main can trigger CI and production publication, so only reviewed release changes belong there.

The Windows task runs every 15 minutes while the owner is signed in, including on battery. It can start after a missed occurrence, does not wake the machine, skips overlapping invocations and has a four-minute time limit. Its only configured target is the verified primary checkout. Add another checkout only after verifying its location, origin and purpose. Git worktrees share objects and references, but their independent branches and unfinished changes must not be automatically switched or merged into main.

What it does:

- Requires the exact approved GitHub origin and the main tracking branch.
- Skips dirty working trees and indexes, detached or feature branches, local-only commits, divergence, index overrides and in-progress Git operations. It refuses to overwrite an ignored file even if a future commit starts tracking that name.
- Reads the advertised main commit from GitHub, fetches only that object if missing and refuses a remote rewind. The working tree may advance only by an ordinary fast-forward, without a stash, reset or clean.
- Records only result, phase, UTC timestamp and Git commit IDs in the most recent local state file. It does not record file contents, status filenames or remote errors.
- Does not delete or publish anything, change Cloudflare, or modify the preview and D1 jobs.

## Install after review

Use Windows PowerShell 5.1 for the installer. It invokes powershell.exe from its own installation directory. Review both PowerShell files and run the synthetic Windows tests from this repository.

    node --test tools/git-safe-sync.test.mjs

Record the reviewed SHA-256 from Get-FileHash. Run the installer with the reviewed checksum and first use the InspectOnly flag to validate the current account and checkout without creating the task. Re-run without that flag to install. It pins the reviewed script outside the checkout under LOCALAPPDATA, refuses duplicates, and does not replace a previously installed script. Recheck the task in Windows Task Scheduler and verify last-run.json in LOCALAPPDATA/NikaOps/git-sync. Disable only this task if needed; that does not change the checkout. Do not schedule destructive cleanup.

## Keep local work out of Cloudflare

Use the verified CI build, not a manual upload of the working directory. Git ignores dependencies, builds, caches, temporary assets, local credentials and work outputs. Some source-only inputs are intentionally tracked for design or tooling while excluded from the build. For example, an explicitly allowed public logo must not be mistaken for an ad work-file duplicate. Archive or delete only known regenerable outputs after checking their purpose; do not treat D1 archives, unknown work or ignored credentials as junk. Never use force-add of work files, blanket deletion or a recursive cleanup on the whole project.
