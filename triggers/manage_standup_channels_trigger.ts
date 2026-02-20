import type { Trigger } from "deno-slack-sdk/types.ts";
import { TriggerContextData, TriggerTypes } from "deno-slack-api/mod.ts";
import ManageStandupChannelsWorkflow from "../workflows/manage_standup_channels_workflow.ts";

const trigger: Trigger<typeof ManageStandupChannelsWorkflow.definition> = {
  type: TriggerTypes.Shortcut,
  name: "Manage standup channels (4:45 PM sync)",
  description: "Add a channel so its huddles are collected and logged to ClickUp daily at 4:45 PM",
  workflow: `#/workflows/${ManageStandupChannelsWorkflow.definition.callback_id}`,
  inputs: {
    interactivity: { value: TriggerContextData.Shortcut.interactivity },
    user: { value: TriggerContextData.Shortcut.user_id },
    channel: { value: TriggerContextData.Shortcut.channel_id },
  },
};

export default trigger;
