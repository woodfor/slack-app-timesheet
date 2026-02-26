import { DefineFunction, Schema, SlackFunction } from "deno-slack-sdk/mod.ts";

/**
 * Syncs stand-up participants and durations to a ClickUp task by creating
 * one time entry per person.
 *
 * Behaviour:
 * - If `participants_and_durations` is provided (non-empty), parses lines like
 *   "@alice 15" or "@alice 15 12345" (optional ClickUp user id) – used by the
 *   auto-sync workflow that gets data from Slack calls.
 * - If `participants_and_durations` is empty or omitted (e.g. from the manual
 *   shortcut), this function will read the latest ended huddle in the
 *   #autobots channel and use its participants and duration.
 * - ClickUp workspace/team id is taken from input if provided, otherwise from
 *   the WORKSPACE_ID environment variable.
 * - If no ClickUp task id is provided, it falls back to the default
 *   standup ticket id "86d1zeg4d".
 */
export const SyncStandupToClickupDefinition = DefineFunction({
  callback_id: "sync_standup_to_clickup",
  title: "Sync standup to ClickUp",
  description:
    "Create time entries on a ClickUp standup task for each participant and duration",
  source_file: "functions/sync_standup_to_clickup.ts",
  input_parameters: {
    properties: {
      clickup_task_id: {
        type: Schema.types.string,
        description:
          "ClickUp task ID (standup ticket), e.g. from URL .../t/abc123",
      },
      clickup_team_id: {
        type: Schema.types.string,
        description: "ClickUp team/workspace ID (required for time entry API)",
      },
      participants_and_durations: {
        type: Schema.types.string,
        description: "One per line: @slack_username minutes (e.g. @alice 15)",
      },
    },
    required: [
      "clickup_task_id",
      "clickup_team_id",
      "participants_and_durations",
    ],
  },
  output_parameters: {
    properties: {
      summary: {
        type: Schema.types.string,
        description: "Summary message of what was logged",
      },
      error: {
        type: Schema.types.string,
        description: "Error message if any request failed",
      },
    },
    required: [],
  },
});

const CLICKUP_API_BASE = "https://api.clickup.com/api/v2";

type ParticipantEntry = {
  mention: string;
  durationMinutes: number;
  clickupUserId?: number;
};

type Room = {
  id?: string;
  call_family?: string;
  has_ended?: boolean;
  date_start?: number;
  date_end?: number;
  participant_history?: string[];
};

type Message = { subtype?: string; room?: Room; ts?: string };

/** Parse "@username 15" or "@username 15 12345" (optional ClickUp user id) into participant entries */
function parseParticipantsInput(text: string): ParticipantEntry[] {
  const lines = text.trim().split(/\n/).map((l) => l.trim()).filter(Boolean);
  const result: ParticipantEntry[] = [];
  for (const line of lines) {
    const match = line.match(/^(\s*@?[\w.-]+)\s+(\d+)(?:\s+(\d+))?\s*$/);
    if (match) {
      const mention = match[1].startsWith("@") ? match[1] : `@${match[1]}`;
      const clickupUserId = match[3] ? parseInt(match[3], 10) : undefined;
      result.push({
        mention,
        durationMinutes: parseInt(match[2], 10),
        clickupUserId,
      });
    }
  }
  return result;
}

async function getParticipantsFromAutobotsHuddle(
  client: {
    apiCall: (
      method: string,
      params: Record<string, unknown>,
    ) => Promise<unknown>;
  },
): Promise<
  { participants: ParticipantEntry[]; summary?: string; error?: string }
> {
  const channelName = "autobots";

  const convsRes = await client.apiCall("conversations.list", {
    limit: 1000,
    exclude_archived: true,
  }) as {
    ok?: boolean;
    channels?: { id: string; name?: string; name_normalized?: string }[];
    error?: string;
  };

  if (!convsRes.ok || !convsRes.channels?.length) {
    return {
      participants: [],
      error: convsRes.error ??
        "Unable to list channels while looking for #autobots.",
    };
  }

  const channel = convsRes.channels.find((c) =>
    c.name === channelName || c.name_normalized === channelName
  );
  if (!channel) {
    return {
      participants: [],
      error:
        "Channel #autobots not found. Ensure the app is installed in that channel.",
    };
  }

  console.log("channel", channel);

  try {
    await client.apiCall("conversations.join", { channel: channel.id });
  } catch (err) {
    console.log("conversations.join failed for #autobots", err);
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const oldest = nowSec - 86400; // last 24 hours

  const historyRes = await client.apiCall("conversations.history", {
    channel: channel.id,
    oldest: String(oldest),
    latest: String(nowSec),
    limit: 200,
  }) as { ok?: boolean; messages?: Message[]; error?: string };

  console.log("historyRes", historyRes);

  if (!historyRes.ok || !historyRes.messages?.length) {
    let errorMessage: string;
    if (historyRes.error === "not_in_channel") {
      errorMessage =
        "The app is not a member of #autobots. Invite this app to the channel (for example with /invite @YourApp) and try again.";
    } else {
      errorMessage = historyRes.error ??
        "No recent messages found in #autobots to infer huddles from.";
    }
    return {
      participants: [],
      error: errorMessage,
    };
  }

  const huddles = historyRes.messages.filter(
    (m: Message) =>
      m.subtype === "huddle_thread" &&
      (m.room?.call_family === "huddle" || m.room?.call_family === undefined) &&
      (m.room?.has_ended === true || (m.room?.date_end ?? 0) > 0),
  ) as Message[];

  if (!huddles.length) {
    return {
      participants: [],
      error: "No ended huddles found in #autobots in the last 24 hours.",
    };
  }

  const sorted = [...huddles].sort((a, b) => {
    const ra = a.room as Room | undefined;
    const rb = b.room as Room | undefined;
    const ea = ra?.date_end ?? 0;
    const eb = rb?.date_end ?? 0;
    return eb - ea;
  });

  const latest = sorted[0];
  const room = latest.room as Room | undefined;
  if (!room?.participant_history?.length) {
    return {
      participants: [],
      error:
        "Latest huddle in #autobots has no participant history. Cannot infer attendees.",
    };
  }

  const start = room.date_start ?? nowSec - 900;
  const end = room.date_end && room.date_end > 0 ? room.date_end : nowSec;
  const durationMinutes = Math.max(1, Math.floor((end - start) / 60));

  const participants: ParticipantEntry[] = room.participant_history.map(
    (uid) => ({
      mention: `@${uid}`,
      durationMinutes,
    }),
  );

  return {
    participants,
    summary:
      `Using latest huddle in #${channelName}: ${participants.length} participants, ${durationMinutes} min`,
  };
}

export default SlackFunction(
  SyncStandupToClickupDefinition,
  async ({ inputs, env, client }) => {
    const apiKey = env["CLICKUP_API_KEY"];
    if (!apiKey) {
      return {
        outputs: {
          error:
            "CLICKUP_API_KEY is not set. Add it in app settings or .env for local run.",
        },
      };
    }

    let teamId = (inputs.clickup_team_id ?? "").trim();
    if (!teamId) {
      teamId = env["WORKSPACE_ID"] ?? Deno.env.get("WORKSPACE_ID") ?? "";
    }
    if (!teamId) {
      return {
        outputs: {
          error:
            "ClickUp team/workspace ID is not set. Provide clickup_team_id or set WORKSPACE_ID in the environment.",
        },
      };
    }

    const taskId = (inputs.clickup_task_id ?? "86d1zeg4d").trim();
    const startMs = Date.now() - 60 * 60 * 1000; // 1 hour ago as default start so duration fits

    let participants: ParticipantEntry[] = [];
    let sourceSummary = "";

    const rawLines = (inputs.participants_and_durations ?? "").trim();
    if (rawLines) {
      participants = parseParticipantsInput(rawLines);
      if (participants.length === 0) {
        return {
          outputs: {
            error:
              "No valid lines. Use one per line: @username minutes (e.g. @alice 15)",
          },
        };
      }
    } else {
      const huddleResult = await getParticipantsFromAutobotsHuddle(client);
      console.log("huddleResult", huddleResult);
      if (huddleResult.error) {
        return {
          outputs: {
            error: huddleResult.error,
          },
        };
      }
      participants = huddleResult.participants;
      sourceSummary = huddleResult.summary ?? "";
      if (!participants.length) {
        return {
          outputs: {
            error: "No participants found from the latest huddle in #autobots.",
          },
        };
      }
    }

    const created: string[] = [];
    let lastError = "";

    for (const { mention, durationMinutes, clickupUserId } of participants) {
      const durationMs = durationMinutes * 60 * 1000;
      const body: Record<string, unknown> = {
        tid: taskId,
        duration: durationMs,
        start: startMs,
        billable: true,
        description: `Standup - ${mention} (${durationMinutes} min)`,
      };
      if (clickupUserId != null) {
        body.assignee = clickupUserId;
      }

      console.log("ClickUp time-entry body:", JSON.stringify(body));

      const res = await fetch(
        `${CLICKUP_API_BASE}/team/${teamId}/time_entries`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": apiKey,
          },
          body: JSON.stringify(body),
        },
      );

      if (res.ok) {
        console.log("ClickUp time-entry created successfully");
        created.push(`${mention} ${durationMinutes} min`);
      } else {
        const errText = await res.text();
        lastError = `ClickUp API ${res.status}: ${errText}`;
      }
    }

    if (created.length === participants.length) {
      return {
        outputs: {
          summary: `${
            sourceSummary ? `${sourceSummary}. ` : ""
          }Logged ${created.length} time entries to standup task: ${
            created.join(", ")
          }`,
        },
      };
    }
    if (created.length > 0) {
      return {
        outputs: {
          summary: `${
            sourceSummary ? `${sourceSummary}. ` : ""
          }Logged ${created.length}/${participants.length}: ${
            created.join(", ")
          }`,
          error: lastError,
        },
      };
    }
    return {
      outputs: {
        error: lastError || "Failed to create any time entries",
      },
    };
  },
);
