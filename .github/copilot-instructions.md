# Repository workflow

- Keep this repository independent from the reference project.
- After completing and validating requested code changes, commit and push them
  to this repository unless the user requests otherwise.
- The user requests GitHub Pages publication after each completed and validated
  application change. After pushing it, manually dispatch the Pages workflow
  and verify the published version. Do not publish intermediate edits or
  documentation-only changes unless explicitly requested.
- Keep the Pages workflow limited to `workflow_dispatch`. Do not add automatic
  deployment triggers such as `push`, `schedule`, or `workflow_run`.
- Follow the browser test instructions in README.md before committing
  application behavior changes.
