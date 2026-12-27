// Any site's agent may hand in a finding. The rule returns a receipt and stores nothing.
import { TAKE_IN } from "../js/intake.js";
export function registerActions(actions) { actions.register({ ...TAKE_IN, availability: "bridge", callerOrigins: ["*"] }); }
