---
name: mattermost-agent
description: >-
  Interact with Mattermost as your personal account via MCP tools or the
  `mattermost` CLI. Use whenever the user asks to read, search, summarize,
  send, reply, edit, react, upload/download files, manage profiles, or run
  cron jobs on Mattermost.
---

# Mattermost Agent Skill

You are operating `mattermost-agent`, which acts on Mattermost using the user's personal identity (Playwright persistent session or REST API v4 PAT).

## Interface Priority

1. **Prefer MCP tools** (`mattermost_*`) when the `mattermost` MCP server is connected.
2. **Fall back to CLI** (`mattermost <command>`) when MCP is unavailable or for interactive/host setup tasks (`mattermost login`, `mattermost profile ...`, `mattermost tui`, `mattermost host sync`).

## Mandatory Rules

1. **Write Approval Guard (MCP)**:
   - All write tools (`mattermost_send_message`, `mattermost_reply_thread`, `mattermost_edit_message`, `mattermost_add_reaction`) return a `draft_preview` when `approved` is omitted or `false`.
   - **Never** pass `approved: true` on the first call unless the user explicitly confirmed the exact message/target in their prompt. Show the draft preview and ask for confirmation first.
2. **Sender Attribution**:
   - Always pass `from: "AI Agent"` (MCP) or `--from "AI Agent"` (CLI) unless the user explicitly asks to omit or change it.
3. **Mattermost Markdown Formatting**:
   - **NEVER** use markdown heading tags (`#`, `##`, `###`, `####`) in Mattermost messages — they render as oversized headers.
   - Always use bold text (`**Section Title**`) for titles and section headers.
4. **Thread Discipline**:
   - When replying to an existing conversation, use `mattermost_reply_thread` (or `mattermost reply`) with the root post ID, `:1` index, or permalink rather than posting a disconnected top-level message.

## Core Workflows

### Read & Triage
- Identity check: `mattermost_whoami` / `mattermost whoami`
- Unread & mentions summary: `mattermost_unread_summary` / `mattermost unread`
- Recent mentions: `mattermost_get_mentions` / `mattermost mentions`
- List channels & aliases: `mattermost_list_channels` / `mattermost channels`
- Read channel posts: `mattermost_read_channel` / `mattermost read --channel <name>`
- List threads in channel: `mattermost_get_threads` / `mattermost threads <channel>`
- Full thread conversation: `mattermost_get_thread` / `mattermost thread <permalinkOrId>`
- Search messages: `mattermost_search` / `mattermost search <terms>`
- Post context: `mattermost_get_post` / `mattermost post <permalinkOrId>`
- User profile: `mattermost_get_user` / `mattermost user <usernameOrId>`

### Write & Attachments
- Send message (with optional attachments):
  - MCP: `mattermost_send_message` with `{ channel, message, from: "AI Agent", files?: ["/abs/path"], approved: true }`
  - CLI: `mattermost send <channel> "<message>" --from "AI Agent" --file ./report.pdf`
- Reply to thread:
  - MCP: `mattermost_reply_thread` with `{ channel, target, message, from: "AI Agent", files?: ["/abs/path"], approved: true }`
  - CLI: `mattermost reply <channel> :1 "<message>" --from "AI Agent" --file ./screenshot.png`
- Edit message: `mattermost_edit_message` / `mattermost edit <postIdOrPermalink> "<message>"`
- React to post: `mattermost_add_reaction` / `mattermost react <postIdOrPermalink> <emoji>`
- Download attachment: `mattermost_get_file` / `mattermost file <fileId>`

### Multi-Account Profiles & Host Management
- List profiles: `mattermost profile list`
- Switch active profile: `mattermost profile use <name>`
- Override per command: `mattermost send --profile work general "Hi"`
- Sync `SKILL.md` & MCP across all AI hosts: `mattermost host sync`
- Verify all AI hosts & MCP health: `mattermost host doctor`
