import type { Trigger } from "deno-slack-sdk/types.ts";
import { TriggerTypes } from "deno-slack-api/mod.ts";
import StandupAutoClickupWorkflow from "../workflows/standup_auto_clickup_workflow.ts";

/**
 * Webhook trigger: POST to the trigger URL with JSON body:
 *   clickup_team_id, clickup_task_id, call_id, channel_id
 * Use this to auto-sync after a call ends (e.g. from an Events API receiver or Zapier).
 */
const standupAutoWebhookTrigger: Trigger<
  typeof StandupAutoClickupWorkflow.definition
> = {
  type: TriggerTypes.Webhook,
  name: "Auto-sync call to ClickUp (webhook)",
  description: "Invoked when a call ends; send call_id + ClickUp ids to log time",
  workflow: `#/workflows/${StandupAutoClickupWorkflow.definition.callback_id}`,
  inputs: {
    clickup_team_id: { value: "{{data.clickup_team_id}}" },
    clickup_task_id: { value: "{{data.clickup_task_id}}" },
    call_id: { value: "{{data.call_id}}" },
    channel_id: { value: "{{data.channel_id}}" },
  },
};

export default standupAutoWebhookTrigger;
