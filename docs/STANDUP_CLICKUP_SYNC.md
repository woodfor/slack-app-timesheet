# Stand-up → ClickUp Time Sync – Guide

This app syncs stand-up meeting attendance to a **ClickUp stand-up ticket** by logging one time entry per participant with that person’s duration.

## Flow (manual)

1. **Stand-up ends** (in Slack or elsewhere).
2. Someone runs the **“Log standup to ClickUp”** shortcut (e.g. from a channel or bookmark).
3. They fill the form:
   - **ClickUp Standup Task ID** – the task that represents the stand-up (e.g. `abc123xyz` from the task URL).
   - **Participants and durations** – one line per person: `@slack_username minutes` (e.g. `@alice 15`, `@bob 12`).
4. The workflow calls the **ClickUp API** and creates one time entry per participant on that task, with the given duration and a description like `Standup - @alice`.

## Flow (scheduled 4:45 PM – huddles in selected channels)

1. **Add channels** to the collector: run the **“Manage standup channels (4:45 PM sync)”** shortcut, pick a channel and the ClickUp task/team to log to. Repeat for each channel where stand-up huddles happen.
2. **Daily at 4:45 PM** (timezone set in the trigger file), the app runs automatically:
   - For each configured channel, it fetches **conversation history** (last 24 hours) and finds **ended huddles** (messages with `subtype: huddle_thread` and `room.call_family: huddle`).
   - For each huddle it reads **participants** (`room.participant_history`) and **duration** (`room.date_start` / `room.date_end`).
   - It creates one **ClickUp time entry per joiner** on that channel’s standup task, with the same duration for everyone (length of the huddle).
3. No manual step after stand-up; joiners and duration are logged from Slack huddle data.

## Prerequisites

- **Slack**: Workspace with the app installed (paid plan for workflows).
- **ClickUp**: 
  - A **Stand-up task** (or any task) to log time to.
  - **Time tracking** enabled for the workspace/list.
  - **API token** (Personal → Apps → API Token in ClickUp).
- **Slack app**: `CLICKUP_API_KEY` set as an **environment variable** for the app (see below).

## Getting ClickUp IDs

**Task ID** – From the task URL in ClickUp:

`https://app.clickup.com/12345/v/li/67890/t/abc123xyz`

The **Task ID** is the part after `/t/` → `abc123xyz`.

**Team/Workspace ID** – In ClickUp’s API, “team” = workspace. You can get it by:
- Calling [Get Authorized Teams](https://developer.clickup.com/reference/getauthorizedteams) (GET `https://api.clickup.com/api/v2/team`) with your API token; the response lists workspaces with their `id`.
- Or from the ClickUp app URL when you’re in a workspace (the first numeric ID in the path is often the workspace/team id).

## How time is attributed in ClickUp

- Time entries are created with the **ClickUp API** using a **single API token**.
- In ClickUp, time is usually attributed to the **owner of that token** (the user who created the token). So with one token, all entries may show as that user’s time.
- To have each stand-up participant show as the “owner” of their own time, you would need either:
  - **One API token per person** (and the app to call the API with the right token per participant), or
  - **ClickUp’s team/assignee support** for time entries if your plan supports it.
- For now, the app creates one entry **per participant** with **duration** and **description** (e.g. `Standup - @alice (15 min)`), so you can see who was in the stand-up and for how long, even if all entries are under one ClickUp user.

## Setting the ClickUp API key in the Slack app

- **Local (`slack run`)**: Use a `.env` file in the project root with:
  - `CLICKUP_API_KEY=pk_your_token_here`
- **Deployed app**: In your Slack app’s settings (or your deployment pipeline), add an environment variable / secret named `CLICKUP_API_KEY` with the same value. The Deno code reads it via `Deno.env.get("CLICKUP_API_KEY")`.

**Security:** Never commit `.env` or the token to git. `.env` is in `.gitignore`.

## Architecture (high level)

```
Slack (shortcut) → Workflow → Form (task ID + participants & durations)
                                    ↓
              Custom function: parse input → ClickUp API (one time entry per person)
```

- **Trigger**: Link shortcut “Log standup to ClickUp”.
- **Workflow**: Opens form, then runs the “Sync standup to ClickUp” function.
- **Function**: Parses the participant lines, then for each line calls ClickUp’s “create time entry” API (task_id, duration in ms, start time, description).

## Automatic logging after a call (webhook)

You can log time **automatically** when a call ends by triggering the app via **webhook** with a Slack **call ID**.

### When automatic sync works

- **Slack Calls API calls**: If your stand-up uses a **third-party call** created with Slack’s [Calls API](https://api.slack.com/apis/web-api/using-the-calls-api) (`calls.add`), that call has a `call_id`. When the call ends, any system that has that `call_id` (e.g. your call provider or an Events API receiver) can POST to the **webhook trigger URL** with `call_id`, `clickup_team_id`, `clickup_task_id`, and `channel_id`. The workflow will call `calls.info`, get participants and duration, and create time entries in ClickUp.

- **Native Slack Huddles**: Slack’s built-in **Huddles** do **not** use the Calls API and do **not** expose a `call_id`. So we cannot automatically get participants or duration for a Huddle from Slack. For Huddles, keep using the **manual shortcut** (“Log standup to ClickUp”) and enter participants and durations yourself after the huddle.

### How to use the webhook (auto-sync)

1. Create the webhook trigger (once):
   ```bash
   slack trigger create --trigger-def triggers/standup_auto_webhook_trigger.ts
   ```
2. Copy the **webhook URL** from the command output (e.g. `https://hooks.slack.com/triggers/...`).
3. When a Calls API call ends, send a **POST** request with a **flat JSON body**:
   ```json
   {
     "clickup_team_id": "YOUR_TEAM_ID",
     "clickup_task_id": "YOUR_STANDUP_TASK_ID",
     "call_id": "R0E69JAIF",
     "channel_id": "C0123ABC456"
   }
   ```
   The app will fetch participants and duration from Slack, log time to ClickUp, and post the result to `channel_id`.

To have “call ended” invoke this webhook, you need a system that has the `call_id` (e.g. the app that created the call via `calls.add`, or a Slack Events API subscriber that receives call-related events and forwards them to this URL).

## Files added/changed

- `functions/sync_standup_to_clickup.ts` – calls ClickUp API to create time entries.
- `functions/get_call_participants.ts` – fetches participants and duration from Slack via `calls.info` (for webhook auto-sync).
- `functions/collect_huddles_and_sync.ts` – scheduled: reads `conversations.history` for configured channels, finds ended huddles, logs joiners + duration to ClickUp.
- `functions/save_standup_channel_config.ts` – saves channel → ClickUp task mapping for the 4:45 PM job.
- `workflows/standup_to_clickup_workflow.ts` – form + step that runs the sync (manual).
- `workflows/standup_auto_clickup_workflow.ts` – webhook-triggered; resolves `call_id` to participants then syncs to ClickUp.
- `workflows/scheduled_huddle_sync_workflow.ts` – runs on schedule; calls collect_huddles_and_sync.
- `workflows/manage_standup_channels_workflow.ts` – form to add a channel for the 4:45 PM sync.
- `triggers/standup_to_clickup_trigger.ts` – shortcut trigger (manual).
- `triggers/standup_auto_webhook_trigger.ts` – webhook trigger for auto-sync.
- `triggers/scheduled_huddle_sync_trigger.ts` – scheduled trigger (daily 4:45 PM).
- `triggers/manage_standup_channels_trigger.ts` – shortcut to add channels for 4:45 PM sync.
- `datastores/standup_channel_config.ts` – stores channel_id → clickup_team_id, clickup_task_id.
- `manifest.ts` – workflows, datastores, `outgoingDomains`, and scopes (`calls:read`, `channels:history`, `channels:read`, `groups:history`, `groups:read`).

## Running and deploying

- **Local**: `slack run` (ensure `.env` has `CLICKUP_API_KEY`). Create the shortcut trigger when prompted and use the shortcut to test.
- **Deploy**: `slack deploy`, then create the shortcut for the deployed app and set `CLICKUP_API_KEY` in the app’s environment.

**Scheduled 4:45 PM sync:** After deploy (or when ready), create the scheduled trigger and the “Manage standup channels” shortcut:
```bash
slack trigger create --trigger-def triggers/scheduled_huddle_sync_trigger.ts
slack trigger create --trigger-def triggers/manage_standup_channels_trigger.ts
```
Edit `triggers/scheduled_huddle_sync_trigger.ts` to set `timezone` and `start_time` (first run date at 4:45 PM) for your workspace. Then use **“Manage standup channels (4:45 PM sync)”** to add each channel and its ClickUp task.

After that, run “Log standup to ClickUp” from Slack, enter the stand-up task ID and participants/durations, and the app will log those 5 (or any number of) people with their duration times on the ClickUp stand-up ticket.
