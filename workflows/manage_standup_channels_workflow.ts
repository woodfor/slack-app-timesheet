import { DefineWorkflow, Schema } from "deno-slack-sdk/mod.ts";
import { SaveStandupChannelConfigDefinition } from "../functions/save_standup_channel_config.ts";

/**
 * Add a channel to the list that the 4:45 PM job collects huddles from.
 * You choose the channel and the ClickUp task to log time to.
 */
const ManageStandupChannelsWorkflow = DefineWorkflow({
  callback_id: "manage_standup_channels_workflow",
  title: "Manage standup channels (4:45 PM sync)",
  description: "Add a channel so its huddles are collected and logged to ClickUp daily at 4:45 PM",
  input_parameters: {
    properties: {
      interactivity: { type: Schema.slack.types.interactivity },
      user: { type: Schema.slack.types.user_id },
      channel: { type: Schema.slack.types.channel_id },
    },
    required: ["interactivity", "user", "channel"],
  },
});

const formStep = ManageStandupChannelsWorkflow.addStep(
  Schema.slack.functions.OpenForm,
  {
    title: "Add huddle channel",
    submit_label: "Save",
    interactivity: ManageStandupChannelsWorkflow.inputs.interactivity,
    fields: {
      elements: [
        {
          name: "channel_id",
          title: "Channel to collect huddles from",
          type: Schema.slack.types.channel_id,
          description: "The channel where stand-up huddles happen (e.g. #standup)",
          default: ManageStandupChannelsWorkflow.inputs.channel,
        },
        {
          name: "clickup_team_id",
          title: "ClickUp Team/Workspace ID",
          type: Schema.types.string,
        },
        {
          name: "clickup_task_id",
          title: "ClickUp Standup Task ID",
          type: Schema.types.string,
          description: "Task to log time to (from the task URL .../t/xxx)",
        },
      ],
      required: ["channel_id", "clickup_team_id", "clickup_task_id"],
    },
  },
);

const saveStep = ManageStandupChannelsWorkflow.addStep(
  SaveStandupChannelConfigDefinition,
  {
    channel_id: formStep.outputs.fields.channel_id,
    clickup_team_id: formStep.outputs.fields.clickup_team_id,
    clickup_task_id: formStep.outputs.fields.clickup_task_id,
  },
);

ManageStandupChannelsWorkflow.addStep(Schema.slack.functions.SendMessage, {
  channel_id: ManageStandupChannelsWorkflow.inputs.channel,
  message:
    saveStep.outputs.error != null
      ? `Could not save: ${saveStep.outputs.error}`
      : `Saved. Huddles in <#${formStep.outputs.fields.channel_id}> will be synced to ClickUp daily at 4:45 PM.`,
});

export default ManageStandupChannelsWorkflow;
