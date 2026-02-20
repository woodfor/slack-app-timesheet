import type { Trigger } from "deno-slack-sdk/types.ts";
import { TriggerTypes } from "deno-slack-api/mod.ts";
import ScheduledHuddleSyncWorkflow from "../workflows/scheduled_huddle_sync_workflow.ts";

/**
 * Runs daily at 4:45 PM in the configured timezone.
 * Collects huddles from channels in StandupChannelConfig and logs to ClickUp.
 * Edit timezone and start_time below to match your workspace (start_time = first run, then daily).
 */
const trigger: Trigger<typeof ScheduledHuddleSyncWorkflow.definition> = {
  type: TriggerTypes.Scheduled,
  name: "Daily huddle sync (4:45 PM)",
  description: "Collect huddles in selected channels and log joiners + duration to ClickUp",
  workflow: `#/workflows/${ScheduledHuddleSyncWorkflow.definition.callback_id}`,
  inputs: {},
  schedule: {
    start_time: "2025-02-20T16:45:00",
    end_time: "2037-12-31T23:59:59Z",
    timezone: "America/Los_Angeles",
    frequency: { type: "daily", repeats_every: 1 },
  },
};

export default trigger;
