import { DefineWorkflow } from "deno-slack-sdk/mod.ts";
import { CollectHuddlesAndSyncDefinition } from "../functions/collect_huddles_and_sync.ts";

/**
 * Runs on a schedule (e.g. 4:45 PM daily). Collects ended huddles from
 * configured channels and logs participants + duration to ClickUp.
 */
const ScheduledHuddleSyncWorkflow = DefineWorkflow({
  callback_id: "scheduled_huddle_sync_workflow",
  title: "Scheduled huddle → ClickUp sync",
  description: "Collect huddles from selected channels and log time to ClickUp",
  input_parameters: { properties: {}, required: [] },
});

ScheduledHuddleSyncWorkflow.addStep(CollectHuddlesAndSyncDefinition, {});

export default ScheduledHuddleSyncWorkflow;
