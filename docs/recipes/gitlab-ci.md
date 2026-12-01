# GitLab CI/CD Integration Recipe

Post Merge Request, release, or pipeline notifications directly to Mattermost using `mattermost-agent`.

## `.gitlab-ci.yml`

```yaml
stages:
  - test
  - notify

notify_mattermost_release:
  stage: notify
  image: node:20-alpine
  rules:
    - if: '$CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH'
  variables:
    MATTERMOST_PROVIDER: "api"
  script:
    - npm install -g mattermost-agent
    - |
      mattermost send engineering \
        "**Release Deployed** 🚀\nProject: $CI_PROJECT_PATH\nCommit: $CI_COMMIT_SHORT_SHA\nPipeline: $CI_PIPELINE_URL" \
        --from "GitLab CI"
```

## Required CI/CD Variables

| Variable | Description |
| :--- | :--- |
| `MATTERMOST_URL` | Base URL of your Mattermost server |
| `MATTERMOST_TOKEN` | Personal Access Token (masked in GitLab CI settings) |
