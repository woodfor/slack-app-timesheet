import { DefineFunction, Schema, SlackFunction } from "deno-slack-sdk/mod.ts";

/**
 * Syncs stand-up participants and durations to a ClickUp task by creating
 * one time entry per person. Parses input like "@alice 15\n@bob 12" (one per line).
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

/** Parse "@username 15" or "@username 15 12345" (optional ClickUp user id) into participant entries */
function parseParticipantsInput(
  text: string,
): { mention: string; durationMinutes: number; clickupUserId?: number }[] {
  const lines = text.trim().split(/\n/).map((l) => l.trim()).filter(Boolean);
  const result: {
    mention: string;
    durationMinutes: number;
    clickupUserId?: number;
  }[] = [];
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

export default SlackFunction(
  SyncStandupToClickupDefinition,
  async ({ inputs }) => {
    const apiKey = Deno.env.get("CLICKUP_API_KEY");
    if (!apiKey) {
      return {
        outputs: {
          error:
            "CLICKUP_API_KEY is not set. Add it in app settings or .env for local run.",
        },
      };
    }

    const participants = parseParticipantsInput(
      inputs.participants_and_durations,
    );
    if (participants.length === 0) {
      return {
        outputs: {
          error:
            "No valid lines. Use one per line: @username minutes (e.g. @alice 15)",
        },
      };
    }

    const teamId = inputs.clickup_team_id.trim();
    const taskId = inputs.clickup_task_id.trim();
    const startMs = Date.now() - 60 * 60 * 1000; // 1 hour ago as default start so duration fits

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
          summary: `Logged ${created.length} time entries to standup task: ${
            created.join(", ")
          }`,
        },
      };
    }
    if (created.length > 0) {
      return {
        outputs: {
          summary: `Logged ${created.length}/${participants.length}: ${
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
