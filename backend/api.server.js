import express from "express";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";
import { GmailMCPClient } from "./mcp.client.js";
import { DeepSeekClient } from "./ai.client.js";
import dotenv from "dotenv";
dotenv.config({ path: "../.env" });

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(cors());
app.use(express.json());

// Serve frontend
app.use(express.static(path.join(__dirname, "../frontend")));

// ── SESSION STATE ─────────────────────────────
const session = {
  lastFetchedEmails: [],
  lastFetchedDrafts: [],
  currentDraft: null,
  draftMode: null, // "single" | "bulk" | "reply"
  bulkRecipients: [],
  awaitingEditLoop: false,
  awaitingBulkConfirm: false,
};

// ── MCP + AI CLIENTS ─────────────────────────
const mcp = new GmailMCPClient();
const ai = new DeepSeekClient(process.env.DEEPSEEK_API_KEY);

await mcp.connect();
const tools = await mcp.listTools();
console.log("✅ MCP Connected. Tools:", tools.map(t => t.name).join(", "));

// ── HELPERS ──────────────────────────────────
const getEmailByNumber = (prompt) => {
  const match = prompt.match(/email\s+(\d+)|#(\d+)|number\s+(\d+)/i);
  if (match) {
    const index = parseInt(match[1] || match[2] || match[3]) - 1;
    return { email: session.lastFetchedEmails[index], index };
  }
  return { email: null, index: -1 };
};

const getDraftByNumber = (prompt) => {
  const match = prompt.match(/draft\s+(\d+)|#(\d+)/i);
  if (match) {
    const index = parseInt(match[1] || match[2]) - 1;
    return { email: session.lastFetchedDrafts[index], index };
  }
  return { email: null, index: -1 };
};

// ── MAIN CHAT ENDPOINT ────────────────────────
app.post("/api/chat", async (req, res) => {
  const { prompt } = req.body;
  if (!prompt?.trim()) return res.json({ type: "error", message: "Empty prompt" });

  const lower = prompt.toLowerCase();

  try {

    // ── EDIT LOOP (draft/reply in progress) ──
    if (session.awaitingEditLoop && session.currentDraft) {

      if (["send it", "send", "looks good", "looks good, send it"].includes(lower)) {

        if (session.awaitingBulkConfirm) {
          // Send to all bulk recipients
          for (const recipient of session.bulkRecipients) {
            await mcp.callTool("draft_email", {
              to: recipient,
              subject: session.currentDraft.subject,
              body: session.currentDraft.body,
              account: session.currentDraft.account,
              mode: "send",
            });
          }
          const recipients = session.bulkRecipients;
          session.currentDraft = null;
          session.awaitingEditLoop = false;
          session.awaitingBulkConfirm = false;
          session.bulkRecipients = [];
          return res.json({
            type: "sent",
            message: `✅ Sent to all ${recipients.length} recipients!`,
            recipients,
          });
        }

        if (session.draftMode === "reply") {
          await mcp.callTool("reply_email", {
            to: session.currentDraft.to,
            subject: session.currentDraft.subject,
            body: session.currentDraft.body,
            threadId: session.currentDraft.threadId,
            inReplyTo: session.currentDraft.inReplyTo,
            account: session.currentDraft.account,
            mode: "send",
          });
        } else {
          await mcp.callTool("draft_email", {
            mode: "send_draft",
            draftId: session.currentDraft.draftId,
            account: session.currentDraft.account,
            to: session.currentDraft.to,
            subject: session.currentDraft.subject,
            body: session.currentDraft.body,
          });
        }

        const draft = session.currentDraft;
        session.currentDraft = null;
        session.awaitingEditLoop = false;
        session.draftMode = null;
        return res.json({
          type: "sent",
          message: `✅ Email sent to ${draft.to}!`,
        });

      } else if (lower === "discard") {
        session.currentDraft = null;
        session.awaitingEditLoop = false;
        session.draftMode = null;
        session.bulkRecipients = [];
        session.awaitingBulkConfirm = false;
        return res.json({ type: "discarded", message: "🗑️ Draft discarded." });

      } else if (lower.startsWith("rewrite:")) {
        session.currentDraft.body = prompt.slice(8).trim();
        if (session.draftMode !== "reply") {
          const updateResult = await mcp.callTool("draft_email", {
            to: session.currentDraft.to,
            subject: session.currentDraft.subject,
            body: session.currentDraft.body,
            account: session.currentDraft.account,
            mode: "update",
            draftId: session.currentDraft.draftId,
          });
          const updated = JSON.parse(updateResult);
          session.currentDraft.draftId = updated.draftId;
        }
        return res.json({ type: "draft_preview", draft: session.currentDraft });

      } else {
        const isAiEdit = lower.startsWith("change") || lower.startsWith("make") ||
          lower.startsWith("update subject") || lower.startsWith("remove") || lower.startsWith("fix");

        if (isAiEdit) {
          const contextPrompt = `Current draft: ${JSON.stringify(session.currentDraft)}. User wants: ${prompt}`;
          const editDecision = await ai.getToolDecision(contextPrompt, tools);
          session.currentDraft.body = editDecision.params.body || session.currentDraft.body;
          session.currentDraft.subject = editDecision.params.subject || session.currentDraft.subject;

          if (session.draftMode !== "reply") {
            const updateResult = await mcp.callTool("draft_email", {
              to: session.currentDraft.to,
              subject: session.currentDraft.subject,
              body: session.currentDraft.body,
              account: session.currentDraft.account,
              mode: "update",
              draftId: session.currentDraft.draftId,
            });
            const updated = JSON.parse(updateResult);
            session.currentDraft.draftId = updated.draftId;
          }
        } else {
          // Manual append
          session.currentDraft.body = session.currentDraft.body + "\n\n" + prompt;
          if (session.draftMode !== "reply") {
            const updateResult = await mcp.callTool("draft_email", {
              to: session.currentDraft.to,
              subject: session.currentDraft.subject,
              body: session.currentDraft.body,
              account: session.currentDraft.account,
              mode: "update",
              draftId: session.currentDraft.draftId,
            });
            const updated = JSON.parse(updateResult);
            session.currentDraft.draftId = updated.draftId;
          }
        }
        return res.json({ type: "draft_preview", draft: session.currentDraft });
      }
    }

    // ── READ EMAIL N ──────────────────────────
    if ((lower.includes("read email") || lower.includes("open email")) && !lower.includes("fetch")) {
      const { email, index } = getEmailByNumber(prompt);
      if (email) {
        return res.json({ type: "email_full", email, index: index + 1 });
      }
      return res.json({ type: "error", message: "Email not found. Fetch emails first." });
    }

    // ── SUMMARIZE EMAIL N ─────────────────────
    if (lower.includes("summarize email")) {
      const { email, index } = getEmailByNumber(prompt);
      if (email) {
        const summary = await ai.getSummarizeResult(prompt, email);
        return res.json({ type: "summary", summary, index: index + 1 });
      }
      return res.json({ type: "error", message: "Email not found. Fetch emails first." });
    }

    // ── OPEN DRAFT N ──────────────────────────
    if (lower.includes("open draft")) {
      const { email: draft, index } = getDraftByNumber(prompt);
      if (draft) {
        return res.json({ type: "draft_full", draft, index: index + 1 });
      }
      return res.json({ type: "error", message: "Draft not found. Say 'show my drafts' first." });
    }

    // ── AI TOOL DECISION ─────────────────────
    const decision = await ai.getToolDecision(prompt, tools);

    // ── FETCH FLOW ────────────────────────────
    if (decision.name === "fetch_email") {
      const rawResult = await mcp.callTool(decision.name, decision.params);
      const emailData = JSON.parse(rawResult);
      session.lastFetchedEmails = emailData.emails || [];
      return res.json({
        type: "email_list",
        emails: session.lastFetchedEmails,
        total: session.lastFetchedEmails.length,
      });

    // ── DRAFT FLOW ────────────────────────────
    } else if (decision.name === "draft_email") {
      const recipients = decision.params.to
        .split(/[,;]+/)
        .map(e => e.trim())
        .filter(e => e.includes("@"));

      if (recipients.length > 1) {
        // Bulk draft
        const previewParams = { ...decision.params, to: recipients[0], mode: "draft" };
        const rawResult = await mcp.callTool("draft_email", previewParams);
        const resultData = JSON.parse(rawResult);

        session.currentDraft = {
          draftId: resultData.draftId,
          to: recipients[0],
          subject: decision.params.subject,
          body: decision.params.body,
          account: decision.params.account,
        };
        session.bulkRecipients = recipients;
        session.awaitingEditLoop = true;
        session.awaitingBulkConfirm = true;
        session.draftMode = "bulk";

        return res.json({
          type: "draft_preview",
          draft: session.currentDraft,
          isBulk: true,
          recipients,
        });

      } else {
        // Single draft
        const rawResult = await mcp.callTool("draft_email", decision.params);
        const resultData = JSON.parse(rawResult);

        session.currentDraft = {
          draftId: resultData.draftId,
          to: decision.params.to,
          subject: decision.params.subject,
          body: decision.params.body,
          account: decision.params.account,
        };
        session.awaitingEditLoop = true;
        session.draftMode = "single";

        return res.json({
          type: "draft_preview",
          draft: session.currentDraft,
        });
      }

    // ── REPLY FLOW ────────────────────────────
    } else if (decision.name === "reply_email") {
      let targetEmail = null;
      let targetIndex = -1;

      const { email, index } = getEmailByNumber(prompt);
      if (email) {
        targetEmail = email;
        console.log("Target email threadId:", targetEmail.threadId);
        console.log("Target email messageId:", targetEmail.messageId);
        console.log("Target email from:", targetEmail.from);
        targetIndex = index;
      } else if (session.lastFetchedEmails.length > 0) {
        return res.json({
          type: "pick_email",
          message: "Which email do you want to reply to?",
          emails: session.lastFetchedEmails,
        });
      } else {
        return res.json({ type: "error", message: "No emails in memory. Fetch emails first." });
      }

      decision.params.to = targetEmail.from;
      decision.params.subject = targetEmail.subject;
      decision.params.threadId = targetEmail.threadId;
      decision.params.inReplyTo = targetEmail.messageId;
      // Auto-detect account from email domain
      if (!decision.params.account || decision.params.account === "institute") {
      const fromEmail = targetEmail.from?.toLowerCase() || "";
      if (fromEmail.includes("nitc") || fromEmail.includes("ac.in")) {
          decision.params.account = "institute";
          } else {
            decision.params.account = "personal";
          }
        }

      const rawResult = await mcp.callTool("reply_email", decision.params);
      const resultData = JSON.parse(rawResult);
      
      session.currentDraft = {
        to: decision.params.to,
        subject: decision.params.subject,
        body: resultData.body || decision.params.body,
        account: decision.params.account,
        threadId: decision.params.threadId,
        inReplyTo: decision.params.inReplyTo,
      };
      session.awaitingEditLoop = true;
      session.draftMode = "reply";

      return res.json({
        type: "draft_preview",
        draft: session.currentDraft,
        isReply: true,
        replyTo: targetEmail.subject,
      });

    // ── LIST DRAFTS FLOW ──────────────────────
    } else if (decision.name === "list_drafts") {
      if (decision.params.action === "list") {
        const rawResult = await mcp.callTool("list_drafts", decision.params);
        const data = JSON.parse(rawResult);
        session.lastFetchedDrafts = data.drafts || [];
        return res.json({
          type: "draft_list",
          drafts: session.lastFetchedDrafts,
          total: session.lastFetchedDrafts.length,
        });

      } else if (decision.params.action === "send" || decision.params.action === "delete") {
        const { email: draft, index } = getDraftByNumber(prompt);
        if (!draft) {
          return res.json({ type: "error", message: "Draft not found. Say 'show my drafts' first." });
        }
        decision.params.draftId = draft.draftId;
        const rawResult = await mcp.callTool("list_drafts", decision.params);
        const result = JSON.parse(rawResult);
        if (decision.params.action === "send") {
          session.lastFetchedDrafts = session.lastFetchedDrafts.filter((_, i) => i !== index);
        }
        return res.json({ type: "action_result", message: result.message });
      }
    }

  } catch (err) {
    console.error("❌ API Error:", err.message);
    return res.json({ type: "error", message: err.message });
  }
});

// ── SESSION STATE ENDPOINT ────────────────────
app.get("/api/session", (req, res) => {
  res.json({
    hasEmails: session.lastFetchedEmails.length > 0,
    hasDrafts: session.lastFetchedDrafts.length > 0,
    awaitingEditLoop: session.awaitingEditLoop,
    draftMode: session.draftMode,
    currentDraft: session.currentDraft,
  });
});

const PORT = 3000;
app.listen(PORT, () => {
  console.log(`\n🚀 Mira API running on http://localhost:${PORT}`);
});