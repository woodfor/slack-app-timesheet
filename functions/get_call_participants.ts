import { DefineFunction, Schema, SlackFunction } from "deno-slack-sdk/mod.ts";

/**
 * Fetches call participants and start time from Slack Calls API,
 * returns a participants_and_durations string (same duration for all, from start to now).
 * Use this to auto-fill standup sync when you have a call_id (e.g. from Calls API).
 */
export const GetCallParticipantsDefinition = DefineFunction({
  callback_id: "get_call_participants",
  title: "Get call participants from Slack",
  description: "Resolve a Slack call ID to participant list and duration for ClickUp sync",
  source_file: "functions/get_call_participants.ts",
  input_parameters: {
    properties: {
      call_id: {
        type: Schema.types.string,
        description: "Slack call ID from Calls API (e.g. from calls.add or call block)",
      },
    },
    required: ["call_id"],
  },
  output_parameters: {
    properties: {
      participants_and_durations: {
        type: Schema.types.string,
        description: "One per line: @user_id duration_minutes",
      },
      error: {
        type: Schema.types.string,
        description: "Error message if call could not be resolved",
      },
    },
    required: [],
  },
});

export default SlackFunction(
  GetCallParticipantsDefinition,
  async ({ inputs, client }) => {
    const callId = inputs.call_id.trim();
    const res = await client.apiCall("calls.info", { id: callId });

    if (!res.ok) {
      return {
        outputs: {
          error: `Slack calls.info failed: ${(res as { error?: string }).error ?? "unknown"}`,
        },
      };
    }

    const call = (res as { call?: { users?: { slack_id?: string }[]; date_start?: number } }).call;
    if (!call?.users?.length) {
      return {
        outputs: {
          error: "Call has no participants or call not found",
        },
      };
    }

    const dateStart = call.date_start ?? Math.floor(Date.now() / 1000) - 900; // fallback 15 min ago
    const durationMinutes = Math.max(1, Math.floor((Date.now() / 1000 - dateStart) / 60));
    const lines = call.users
      .map((u) => u.slack_id)
      .filter(Boolean)
      .map((slackId) => `@${slackId} ${durationMinutes}`);

    return {
      outputs: {
        participants_and_durations: lines.join("\n"),
      },
    };
  },
);
