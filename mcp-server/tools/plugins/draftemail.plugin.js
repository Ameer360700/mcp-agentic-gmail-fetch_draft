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

function createRawEmail({ to, subject, body }) {
  const email = [
    `To: ${to}`,
    `Subject: ${subject}`,
    `MIME-Version: 1.0`,
    `Content-Type: text/plain; charset=utf-8`,
    ``,
    body,
  ].join("\n");
  return Buffer.from(email).toString("base64url");
}

async function handler({ to, subject, body, account = "institute", mode = "draft", draftId = null }) {
  const auth = getAuthClient(account);
  const gmail = google.gmail({ version: "v1", auth });

  if (mode === "draft") {
    // Create a new draft
    const raw = createRawEmail({ to, subject, body });
    const result = await gmail.users.drafts.create({
      userId: "me",
      requestBody: { message: { raw } },
    });
    return {
      success: true,
      mode: "draft",
      draftId: result.data.id,
      to,
      subject,
      body,
      message: "Draft created! Review it and say 'update draft' or 'send draft'.",
    };

  } else if (mode === "update") {
    // Update existing draft
    if (!draftId) return { success: false, error: "draftId is required to update." };
    const raw = createRawEmail({ to, subject, body });
    const result = await gmail.users.drafts.update({
      userId: "me",
      id: draftId,
      requestBody: { message: { raw } },
    });
    return {
      success: true,
      mode: "updated",
      draftId: result.data.id,
      to,
      subject,
      body,
      message: "Draft updated! Review and say 'send draft' when ready.",
    };

  } else if (mode === "send_draft") {
    // Send existing draft
    if (!draftId) return { success: false, error: "draftId is required to send." };
    const result = await gmail.users.drafts.send({
      userId: "me",
      requestBody: { id: draftId },
    });
    return {
      success: true,
      mode: "sent",
      messageId: result.data.id,
      message: "Email sent successfully!",
    };

  } else if (mode === "send") {
    // Direct send without draft
    const raw = createRawEmail({ to, subject, body });
    const result = await gmail.users.messages.send({
      userId: "me",
      requestBody: { raw },
    });
    return {
      success: true,
      mode: "sent",
      messageId: result.data.id,
      to,
      subject,
      message: "Email sent successfully!",
    };
  }

  return { success: false, error: "Invalid mode. Use: draft, update, send_draft, or send." };
}

export default {
  name: "draft_email",
  category: "gmail",
  description: "Creates, updates, or sends email drafts via Gmail. Modes: 'draft' (create new), 'update' (edit existing draft), 'send_draft' (send existing draft), 'send' (direct send).",
  params: {
    to: "string",
    subject: "string",
    body: "string",
    account: "string",
    mode: "string",
    draftId: "string",
  },
  handler,
};