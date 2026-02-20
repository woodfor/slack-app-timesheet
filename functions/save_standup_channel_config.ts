import { DefineFunction, Schema, SlackFunction } from "deno-slack-sdk/mod.ts";
import type StandupChannelConfigDatastore from "../datastores/standup_channel_config.ts";

/**
 * Saves one channel → ClickUp task mapping to the StandupChannelConfig datastore.
 */
export const SaveStandupChannelConfigDefinition = DefineFunction({
  callback_id: "save_standup_channel_config",
  title: "Save standup channel config",
  description: "Add or update a channel for the scheduled huddle sync",
  source_file: "functions/save_standup_channel_config.ts",
  input_parameters: {
    properties: {
      channel_id: { type: Schema.types.string },
      clickup_team_id: { type: Schema.types.string },
      clickup_task_id: { type: Schema.types.string },
    },
    required: ["channel_id", "clickup_team_id", "clickup_task_id"],
  },
  output_parameters: {
    properties: { error: { type: Schema.types.string } },
    required: [],
  },
});

export default SlackFunction(
  SaveStandupChannelConfigDefinition,
  async ({ inputs, client }) => {
    const channelId = inputs.channel_id.trim();
    let channelName = channelId;
    const info = await client.apiCall("conversations.info", { channel: channelId }) as { channel?: { name?: string }; ok?: boolean };
    if (info.ok && info.channel?.name) channelName = info.channel.name;
    const res = await client.apps.datastore.put<
      typeof StandupChannelConfigDatastore.definition
    >({
      datastore: "StandupChannelConfig",
      item: {
        channel_id: channelId,
        channel_name: `#${channelName}`,
        clickup_team_id: inputs.clickup_team_id.trim(),
        clickup_task_id: inputs.clickup_task_id.trim(),
      },
    });
    if (!res.ok) {
      return { outputs: { error: res.error ?? "Failed to save" } };
    }
    return {};
  },
);
