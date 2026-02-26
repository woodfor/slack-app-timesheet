import { DefineWorkflow, Schema } from "deno-slack-sdk/mod.ts";
import { SyncStandupToClickupDefinition } from "../functions/sync_standup_to_clickup.ts";

/**
 * Workflow: after a stand-up, log each participant and their duration
 * to a ClickUp stand-up task as time entries.
 */
const StandupToClickupWorkflow = DefineWorkflow({
  callback_id: "standup_to_clickup_workflow",
  title: "Log standup to ClickUp",
  description: "Log stand-up participants and durations to a ClickUp stand-up ticket",
  input_parameters: {
    properties: {
      interactivity: { type: Schema.slack.types.interactivity },
      user: { type: Schema.slack.types.user_id },
      channel: { type: Schema.slack.types.channel_id },
    },
    required: ["interactivity", "user", "channel"],
  },
});

const formStep = StandupToClickupWorkflow.addStep(
  Schema.slack.functions.OpenForm,
  {
    title: "Log standup to ClickUp",
    submit_label: "Log from huddle",
    interactivity: StandupToClickupWorkflow.inputs.interactivity,
    fields: {
      elements: [
        {
          name: "clickup_task_id",
          title: "ClickUp Standup Task ID",
          type: Schema.types.string,
          description:
            "Optional override. If left blank, the default standup ticket ID will be used.",
        },
      ],
      required: [],
    },
  },
);

const syncStep = StandupToClickupWorkflow.addStep(SyncStandupToClickupDefinition, {
  clickup_team_id: "",
  clickup_task_id: formStep.outputs.fields.clickup_task_id,
  participants_and_durations: "",
});

StandupToClickupWorkflow.addStep(Schema.slack.functions.SendMessage, {
  channel_id: StandupToClickupWorkflow.inputs.channel,
  message:
    syncStep.outputs.error != null
      ? `Standup sync completed with issues.\nSummary: ${syncStep.outputs.summary ?? "—"}\nError: ${syncStep.outputs.error}`
      : `Standup synced to ClickUp: ${syncStep.outputs.summary ?? "Done."}`,
});

export default StandupToClickupWorkflow;
