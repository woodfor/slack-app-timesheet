import type { Trigger } from "deno-slack-sdk/types.ts";
import { TriggerContextData, TriggerTypes } from "deno-slack-api/mod.ts";
import StandupToClickupWorkflow from "../workflows/standup_to_clickup_workflow.ts";

const standupToClickupTrigger: Trigger<
  typeof StandupToClickupWorkflow.definition
> = {
  type: TriggerTypes.Shortcut,
  name: "Log standup to ClickUp",
  description: "Log stand-up participants and durations to a ClickUp stand-up ticket",
  workflow: `#/workflows/${StandupToClickupWorkflow.definition.callback_id}`,
  inputs: {
    interactivity: { value: TriggerContextData.Shortcut.interactivity },
    user: { value: TriggerContextData.Shortcut.user_id },
    channel: { value: TriggerContextData.Shortcut.channel_id },
  },
};

export default standupToClickupTrigger;
