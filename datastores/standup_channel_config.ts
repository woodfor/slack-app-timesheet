import { DefineDatastore, Schema } from "deno-slack-sdk/mod.ts";

/**
 * Maps Slack channels to ClickUp standup tasks for the scheduled huddle collector.
 * Each row = one channel to collect huddles from and the task to log time to.
 */
const StandupChannelConfigDatastore = DefineDatastore({
  name: "StandupChannelConfig",
  primary_key: "channel_id",
  attributes: {
    channel_id: {
      type: Schema.types.string,
      description: "Slack channel ID to collect huddles from",
    },
    channel_name: {
      type: Schema.types.string,
      description: "Human-readable channel name (for display)",
    },
    clickup_team_id: {
      type: Schema.types.string,
      description: "ClickUp workspace/team ID",
    },
    clickup_task_id: {
      type: Schema.types.string,
      description: "ClickUp standup task ID to log time to",
    },
  },
});

export default StandupChannelConfigDatastore;
