# Jira Column Story Points

Chrome extension that displays total story points in each column header on Jira Cloud boards.

## Install

1. Clone or download this repo
2. Open `chrome://extensions/`
3. Enable **Developer mode** (top-right toggle)
4. Click **Load unpacked** and select this folder

## How it works

- Shows a blue **`X pts`** badge inline with each column header
- Instantly renders from visible cards on page load, then fetches accurate totals via the Jira REST API (including off-screen/virtualized cards)
- Automatically scopes to the **active sprint** on Scrum boards; falls back to all board issues on Kanban boards
- Detects SPA navigation — switching boards re-fetches without needing a page refresh
- Refreshes data every 10 seconds

## Requirements

- Jira Cloud (`*.atlassian.net`)
- Story points configured as `customfield_10020` (Jira's default)

## Troubleshooting

**Badges not appearing?** The extension relies on specific `data-testid` selectors from Jira's current UI. If Atlassian ships a major UI update, these may need updating. Inspect a column header in DevTools and compare against the selectors in `content.js`.

**Wrong totals?** Verify that your story points field is `customfield_10020`. You can check by inspecting a card and looking for the `data-issuefieldid` attribute on the story points element.
