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

function createReplyRaw({ to, subject, body, threadId, inReplyTo }) {
  const email = [
    `To: ${to}`,
    `Subject: ${subject.startsWith("Re:") ? subject : "Re: " + subject}`,
    `In-Reply-To: ${inReplyTo}`,
    `References: ${inReplyTo}`,
    `MIME-Version: 1.0`,
    `Content-Type: text/plain; charset=utf-8`,
    ``,
    body,
  ].join("\n");

  return Buffer.from(email).toString("base64url");
}

async function handler({ to, subject, body, threadId, inReplyTo, account = "institute", mode = "draft" }) {
  const auth = getAuthClient(account);
  const gmail = google.gmail({ version: "v1", auth });

  const raw = createReplyRaw({ to, subject, body, threadId, inReplyTo });

  if (mode === "send") {
    const result = await gmail.users.messages.send({
      userId: "me",
      requestBody: { raw, threadId },
    });
    return {
      success: true,
      mode: "sent",
      messageId: result.data.id,
      to,
      subject,
      message: "Reply sent successfully!",
    };
  } else {
    const result = await gmail.users.drafts.create({
      userId: "me",
      requestBody: {
        message: { raw, threadId },
      },
    });
    return {
      success: true,
      mode: "draft",
      draftId: result.data.id,
      to,
      subject,
      body,
      message: "Reply draft created!",
    };
  }
}

export default {
  name: "reply_email",
  category: "gmail",
  description: "Replies to an existing email thread. Requires 'to', 'subject', 'body', 'threadId', 'inReplyTo' (Message-ID of original email), 'account' (personal/institute), and 'mode' (draft/send).",
  params: {
    to: "string",
    subject: "string",
    body: "string",
    threadId: "string",
    inReplyTo: "string",
    account: "string",
    mode: "string",
  },
  handler,
};