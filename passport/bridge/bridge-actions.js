// What other agent sites may use: the independence rule itself, on records they pass in.
// It reads nothing about a visitor here, so every site may call it.
import { judge, WHY } from "../js/engine.js";
const record = { type: "object", additionalProperties: false, required: ["source", "artifact", "version", "says"], properties: {
  source: { type: "string", minLength: 1, maxLength: 60, description: "Who or what made it." }, artifact: { type: "string", minLength: 1, maxLength: 120, description: "The original it came from." },
  version: { type: "integer", minimum: 1, maximum: 9999, description: "Version it describes." }, says: { type: "string", enum: ["supports", "contradicts"], description: "What it says about the finding." } } };
export function registerActions(actions) {
  actions.register({
    name: "judge_records", description: "Decide whether one or two records really confirm a finding, or are one report twice. Returns the state and why. Stores nothing.",
    effect: "read", availability: "bridge", callerOrigins: ["*"],
    inputSchema: { type: "object", additionalProperties: false, required: ["version", "records"], properties: { version: { type: "integer", minimum: 1, maximum: 9999, description: "Current version." }, records: { type: "array", minItems: 1, maxItems: 2, items: record, description: "The records to compare." } } },
    execute: ({ version, records }) => { const state = judge({ version, records }); return { state, why: WHY[state](records) }; },
  });
}
