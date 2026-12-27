import "dotenv/config";
import { closeDb } from "../src/server/db";
import { sendReminderEmails } from "../src/server/email";

sendReminderEmails()
  .then(({ sent, due }) => console.log(due ? `${due} reminders sent to ${sent} people.` : "Nothing is due."))
  .catch((e) => { console.error("Sending failed:", e.message); process.exitCode = 1; })
  .finally(closeDb);
