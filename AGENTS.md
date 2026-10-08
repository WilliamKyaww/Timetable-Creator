# Agent instructions

Instructions for coding agents working on Temporal. See `README.md` for how the app works.

## Building the installer

`npm run dist` builds the Windows installer. If it fails more than once, stop and tell the user they'll need to build it themselves. Don't keep retrying: it often fails with `EPERM: operation not permitted, rename …` while antivirus scans the new files, and the user can rerun it more cheaply.

## After every feature

Finish by giving the user a commit message for the change:

- Write it in British English (colour, organise, behaviour).
- Leave out `Co-authored-by` lines and any other AI attribution.
- Match the existing history: a short imperative subject line, then a bulleted body wrapped at about 72 characters.
