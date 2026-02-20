import { Manifest } from "deno-slack-sdk/mod.ts";
import SampleWorkflow from "./workflows/sample_workflow.ts";
import StandupToClickupWorkflow from "./workflows/standup_to_clickup_workflow.ts";
import StandupAutoClickupWorkflow from "./workflows/standup_auto_clickup_workflow.ts";
import ScheduledHuddleSyncWorkflow from "./workflows/scheduled_huddle_sync_workflow.ts";
import ManageStandupChannelsWorkflow from "./workflows/manage_standup_channels_workflow.ts";
import SampleObjectDatastore from "./datastores/sample_datastore.ts";
import StandupChannelConfigDatastore from "./datastores/standup_channel_config.ts";

/**
 * The app manifest contains the app's configuration. This
 * file defines attributes like app name and description.
 * https://api.slack.com/automation/manifest
 */
export default Manifest({
  name: "timesheet",
  description: "Sync stand-up meetings to ClickUp time tracking",
  icon: "assets/default_new_app_icon.png",
  workflows: [
    SampleWorkflow,
    StandupToClickupWorkflow,
    StandupAutoClickupWorkflow,
    ScheduledHuddleSyncWorkflow,
    ManageStandupChannelsWorkflow,
  ],
  outgoingDomains: ["api.clickup.com"],
  datastores: [SampleObjectDatastore, StandupChannelConfigDatastore],
  botScopes: [
    "commands",
    "chat:write",
    "chat:write.public",
    "datastore:read",
    "datastore:write",
    "calls:read",
    "channels:history",
    "channels:read",
    "groups:history",
    "groups:read",
  ],
});
