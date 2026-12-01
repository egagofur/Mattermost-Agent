# GitHub Actions Integration Recipe

Send automated deployment success or failure alerts (including build log or screenshot attachments) to Mattermost.

## `.github/workflows/notify.yml`

```yaml
name: Notify Mattermost

on:
  workflow_run:
    workflows: ["CI"]
    types: [completed]

jobs:
  notify:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: "20"

      - name: Install mattermost-agent
        run: npm install -g mattermost-agent

      - name: Send Mattermost Status
        if: always()
        env:
          MATTERMOST_URL: ${{ secrets.MATTERMOST_URL }}
          MATTERMOST_TOKEN: ${{ secrets.MATTERMOST_TOKEN }}
          MATTERMOST_PROVIDER: api
        run: |
          STATUS="${{ github.event.workflow_run.conclusion }}"
          mattermost send engineering \
            "**CI Workflow $STATUS** — ${{ github.repository }} (${{ github.ref_name }})\nRun: ${{ github.event.workflow_run.html_url }}" \
            --from "GitHub Actions"
```
