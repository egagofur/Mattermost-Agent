# Git Hooks Integration Recipe

Automatically notify your team channel when pushing or committing code using `husky` or standard `.git/hooks`.

## Husky (`post-commit` / `post-push`)

```bash
#!/usr/bin/env sh
. "$(dirname -- "$0")/_/husky.sh"

BRANCH=$(git rev-parse --abbrev-ref HEAD)
MSG=$(git log -1 --pretty=%s)

npx mattermost send engineering \
  "**New Commit on \`$BRANCH\`**: $MSG" \
  --from "Git Hook" || true
```

## Standard Bash Hook (`.git/hooks/post-commit`)

```bash
#!/usr/bin/env bash
chmod +x .git/hooks/post-commit

BRANCH=$(git rev-parse --abbrev-ref HEAD)
HASH=$(git rev-parse --short HEAD)
SUBJECT=$(git log -1 --pretty=%s)

mattermost send engineering "Committed \`$HASH\` on \`$BRANCH\`: $SUBJECT" --from "Git Hook" || true
```
