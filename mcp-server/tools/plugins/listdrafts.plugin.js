import { google } from "googleapis";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function getAuthClient(account = "institute") {
  const credentials = JSON.parse(
    fs.readFileSync(path.join(__dirname, "../../../credentials.json"), "utf8")
  );
  const { client_secret, client_id, redirect_uris } = credentials.installed;
  const oAuth2Client = new google.auth.OAuth2(client_id, client_secret, redirect_uris[0]);

  const tokenFile = account === "personal" ? "token.personal.json" : "token.institute.json";
  const token = JSON.parse(
    fs.readFileSync(path.join(__dirname, `../../../${tokenFile}`), "utf8")
  );
  oAuth2Client.setCredentials(token);
  return oAuth2Client;
}

function decodeBody(payload) {
  if (!payload) return "(No body)";
  if (payload.body?.data) {
    return Buffer.from(payload.body.data, "base64url").toString("utf8");
  }
  if (payload.parts) {
    for (const part of payload.parts) {
      if (part.mimeType === "text/plain" && part.body?.data) {
        return Buffer.from(part.body.data, "base64url").toString("utf8");
      }
    }
  }
  return "(No body)";
}

async function handler({ account = "institute", action = "list", draftId = null }) {
  const auth = getAuthClient(account);
  const gmail = google.gmail({ version: "v1", auth });

  if (action === "list") {
    const res = await gmail.users.drafts.list({ userId: "me" });
    const drafts = res.data.drafts;

    if (!drafts || drafts.length === 0) {
      return { drafts: [], total: 0, message: "No drafts found." };
    }

    const draftDetails = await Promise.all(
      drafts.map(async (d) => {
        const detail = await gmail.users.drafts.get({
          userId: "me",
          id: d.id,
          format: "full",
        });

        const headers = detail.data.message?.payload?.headers || [];
        const get = (name) =>
          headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || "";

        return {
          draftId: d.id,
          to: get("To"),
          subject: get("Subject"),
          date: get("Date"),
          body: decodeBody(detail.data.message?.payload),
          snippet: detail.data.message?.snippet || "",
        };
      })
    );

    return { drafts: draftDetails, total: draftDetails.length };

  } else if (action === "send") {
    if (!draftId) return { success: false, error: "draftId required to send." };
    const result = await gmail.users.drafts.send({
      userId: "me",
      requestBody: { id: draftId },
    });
    return { success: true, mode: "sent", messageId: result.data.id, message: "Draft sent successfully!" };

  } else if (action === "delete") {
    if (!draftId) return { success: false, error: "draftId required to delete." };
    await gmail.users.drafts.delete({ userId: "me", id: draftId });
    return { success: true, message: "Draft deleted successfully!" };
  }

  return { success: false, error: "Invalid action. Use: list, send, delete." };
}

export default {
  name: "list_drafts",
  category: "gmail",
  description: "Lists, sends, or deletes drafts from Gmail draft folder. Actions: 'list' (show all drafts), 'send' (send a draft by draftId), 'delete' (delete a draft by draftId).",
  params: {
    account: "string",
    action: "string",
    draftId: "string",
  },
  handler,
};