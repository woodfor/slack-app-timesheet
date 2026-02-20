import { DefineFunction, Schema, SlackFunction } from "deno-slack-sdk/mod.ts";
import type StandupChannelConfigDatastore from "../datastores/standup_channel_config.ts";

const CLICKUP_API_BASE = "https://api.clickup.com/api/v2";

type Room = {
  id?: string;
  call_family?: string;
  has_ended?: boolean;
  date_start?: number;
  date_end?: number;
  participant_history?: string[];
};
type Message = { subtype?: string; room?: Room; ts?: string };

/**
 * Scheduled job: for each channel in StandupChannelConfig, fetch conversations.history
 * (last 24h), find ended huddles (subtype huddle_thread, room.call_family huddle),
 * then log each participant and duration to the channel's ClickUp task.
 */
export const CollectHuddlesAndSyncDefinition = DefineFunction({
  callback_id: "collect_huddles_and_sync",
  title: "Collect huddles and sync to ClickUp",
  description: "Fetch huddle history from selected channels and log joiners + duration to ClickUp",
  source_file: "functions/collect_huddles_and_sync.ts",
  input_parameters: {
    properties: {},
    required: [],
  },
  output_parameters: {
    properties: {
      summary: { type: Schema.types.string },
      error: { type: Schema.types.string },
    },
    required: [],
  },
});

export default SlackFunction(
  CollectHuddlesAndSyncDefinition,
  async ({ client }) => {
    const apiKey = Deno.env.get("CLICKUP_API_KEY");
    if (!apiKey) {
      return {
        outputs: {
          error: "CLICKUP_API_KEY is not set.",
        },
      };
    }

    const configsRes = await client.apps.datastore.query<
      typeof StandupChannelConfigDatastore.definition
    >({
      datastore: "StandupChannelConfig",
    });
    if (!configsRes.ok || !configsRes.items?.length) {
      return {
        outputs: {
          summary: "No channels configured. Add channels via “Manage standup channels”.",
        },
      };
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const oldest = nowSec - 86400; // last 24 hours
    const lines: string[] = [];
    let lastError = "";

    for (const item of configsRes.items) {
      const channelId = item.channel_id as string;
      const clickupTeamId = (item.clickup_team_id as string).trim();
      const clickupTaskId = (item.clickup_task_id as string).trim();
      const channelName = (item.channel_name as string) || channelId;

      const historyRes = await client.apiCall("conversations.history", {
        channel: channelId,
        oldest: String(oldest),
        latest: String(nowSec),
        limit: 200,
      }) as { ok?: boolean; messages?: Message[]; error?: string };

      if (!historyRes.ok || !historyRes.messages?.length) {
        if (historyRes.error) lastError = historyRes.error;
        continue;
      }

      const huddles = historyRes.messages.filter(
        (m: Message) =>
          m.subtype === "huddle_thread" &&
          (m.room?.call_family === "huddle" || m.room?.call_family === undefined) &&
          (m.room?.has_ended === true || (m.room?.date_end ?? 0) > 0),
      ) as Message[];

      for (const msg of huddles) {
        const room = msg.room as Room | undefined;
        if (!room?.participant_history?.length) continue;

        const start = room.date_start ?? nowSec - 900;
        const end = room.date_end && room.date_end > 0 ? room.date_end : nowSec;
        const durationMinutes = Math.max(1, Math.floor((end - start) / 60));

        const participantsLine = room.participant_history
          .map((uid) => `@${uid} ${durationMinutes}`)
          .join("\n");

        // Create time entries in ClickUp (same logic as sync_standup_to_clickup)
        const startMs = start * 1000;
        const durationMs = durationMinutes * 60 * 1000;
        for (const uid of room.participant_history) {
          const body = {
            task_id: clickupTaskId,
            duration: durationMs,
            start: startMs,
            billable: false,
            description: `Standup (${channelName}) - @${uid} (${durationMinutes} min)`,
          };
          const res = await fetch(
            `${CLICKUP_API_BASE}/team/${clickupTeamId}/time_entries`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json", "Authorization": apiKey },
              body: JSON.stringify(body),
            },
          );
          if (!res.ok) {
            const errText = await res.text();
            lastError = `ClickUp ${res.status}: ${errText}`;
          }
        }
        lines.push(`#${channelName}: ${room.participant_history.length} participants, ${durationMinutes} min → task ${clickupTaskId}`);
      }
    }

    const summary = lines.length > 0
      ? lines.join("\n")
      : "No ended huddles in the last 24h in configured channels.";
    return {
      outputs: {
        summary,
        ...(lastError ? { error: lastError } : {}),
      },
    };
  },
);
