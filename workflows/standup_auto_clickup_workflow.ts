import { DefineWorkflow, Schema } from "deno-slack-sdk/mod.ts";
import { GetCallParticipantsDefinition } from "../functions/get_call_participants.ts";
import { SyncStandupToClickupDefinition } from "../functions/sync_standup_to_clickup.ts";

/**
 * Workflow: triggered by webhook (e.g. when a call ends). Uses Slack call_id
 * to fetch participants and duration, then logs time to ClickUp.
 * Use this for automatic sync after a Calls API call (not native Huddles).
 */
const StandupAutoClickupWorkflow = DefineWorkflow({
  callback_id: "standup_auto_clickup_workflow",
  title: "Auto-sync call to ClickUp",
  description: "Resolve call_id to participants and log to ClickUp (webhook-triggered)",
  input_parameters: {
    properties: {
      clickup_team_id: { type: Schema.types.string },
      clickup_task_id: { type: Schema.types.string },
      call_id: { type: Schema.types.string },
      channel_id: { type: Schema.types.string, description: "Channel to post result to (e.g. standup channel)" },
    },
    required: ["clickup_team_id", "clickup_task_id", "call_id", "channel_id"],
  },
});

const getParticipantsStep = StandupAutoClickupWorkflow.addStep(
  GetCallParticipantsDefinition,
  { call_id: StandupAutoClickupWorkflow.inputs.call_id },
);

const syncStep = StandupAutoClickupWorkflow.addStep(SyncStandupToClickupDefinition, {
  clickup_team_id: StandupAutoClickupWorkflow.inputs.clickup_team_id,
  clickup_task_id: StandupAutoClickupWorkflow.inputs.clickup_task_id,
  participants_and_durations: getParticipantsStep.outputs.participants_and_durations ?? "",
});

StandupAutoClickupWorkflow.addStep(Schema.slack.functions.SendMessage, {
  channel_id: StandupAutoClickupWorkflow.inputs.channel_id,
  message:
    getParticipantsStep.outputs.error != null
      ? `Auto-sync: Could not get call participants. ${getParticipantsStep.outputs.error}`
      : syncStep.outputs.error != null
        ? `Auto-sync: ${syncStep.outputs.summary ?? "—"} Error: ${syncStep.outputs.error}`
        : `Auto-sync to ClickUp: ${syncStep.outputs.summary ?? "Done."}`,
});

export default StandupAutoClickupWorkflow;
