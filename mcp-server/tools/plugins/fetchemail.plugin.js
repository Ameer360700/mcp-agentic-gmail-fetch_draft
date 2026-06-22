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
  return "(No body found)";
}

async function handler({ query = "in:inbox", maxResults = 5, account = "institute" }) {
  const auth = getAuthClient(account);
  const gmail = google.gmail({ version: "v1", auth });

  const listRes = await gmail.users.messages.list({
    userId: "me",
    q: query,
    maxResults: parseInt(maxResults),
  });

  const messages = listRes.data.messages;
  if (!messages || messages.length === 0) {
    return { emails: [], summary: "No emails found." };
  }

  const emails = await Promise.all(
    messages.map(async (msg) => {
      const detail = await gmail.users.messages.get({
        userId: "me",
        id: msg.id,
        format: "full",
      });

      const headers = detail.data.payload.headers;
      const get = (name) =>
        headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || "";

      return {
       id: msg.id,
       threadId: detail.data.threadId,
       from: get("From"),
       to: get("To"),
       subject: get("Subject"),
       date: get("Date"),
       messageId: get("Message-ID"),
       snippet: detail.data.snippet,
       body: decodeBody(detail.data.payload),
      };
    })
  );

  return { emails, total: emails.length };
}

export default {
  name: "fetch_email",
  category: "gmail",
  description: "Fetches emails from Gmail. Supports queries like 'is:unread', 'from:someone@example.com', 'subject:invoice'.",
  params: {
    query: "string",
    maxResults: "number",
    account: "string",
  },
  handler,
};