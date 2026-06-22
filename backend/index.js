import readline from "readline";
import { GmailMCPClient } from "./mcp.client.js";
import { DeepSeekClient } from "./ai.client.js";
import dotenv from "dotenv";
dotenv.config({ path: "../.env" });

async function main() {
  console.log("=== Gmail MCP Assistant ===\n");

  const mcp = new GmailMCPClient();
  const ai = new DeepSeekClient(process.env.DEEPSEEK_API_KEY);

  await mcp.connect();

  const tools = await mcp.listTools();
  console.log("Available tools:", tools.map((t) => t.name).join(", "));

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  const askUser = (q) => new Promise((resolve) => rl.question(q, resolve));

  // Context memory — persists across prompts until new fetch
  let lastFetchedEmails = [];

  const showEmailList = () => {
    console.log(`\n📬 Fetched ${lastFetchedEmails.length} emails:\n`);
    lastFetchedEmails.forEach((email, index) => {
      console.log(`  ${index + 1}. From:    ${email.from}`);
      console.log(`     Subject: ${email.subject}`);
      console.log(`     Date:    ${email.date}`);
      console.log(`     Preview: ${email.snippet?.slice(0, 80)}...`);
      console.log();
    });
    console.log(`💡 You can say:`);
    console.log(`   - "read email 3" → full content`);
    console.log(`   - "summarize email 3" → AI summary`);
    console.log(`   - "reply to email 3 saying \\"<your message>\\""`);
  };

  const getEmailByNumber = (prompt) => {
    const match = prompt.match(/email\s+(\d+)|#(\d+)|number\s+(\d+)/i);
    if (match) {
      const index = parseInt(match[1] || match[2] || match[3]) - 1;
      return { email: lastFetchedEmails[index], index };
    }
    return { email: null, index: -1 };
  };

  const showDraftPreview = (draft, type = "Draft") => {
    console.log(`\n📝 ${type} Preview:`);
    console.log(`   To:      ${draft.to}`);
    console.log(`   Subject: ${draft.subject}`);
    console.log(`   Body:\n${draft.body}`);
    console.log(`\n💡 Options:`);
    console.log(`   - Type text to append to body`);
    console.log(`   - "rewrite: <your text>" to fully replace body`);
    console.log(`   - "change tone to formal"`);
    console.log(`   - "update subject to <new subject>"`);
    console.log(`   - "send it" to send`);
    console.log(`   - "discard" to delete`);
  };

  const draftEditLoop = async (currentDraft, isReply = false) => {
    let drafting = true;
    while (drafting) {
      const editPrompt = await askUser("\n✏️  Edit or send: ");
      if (!editPrompt.trim()) continue;

      const lower = editPrompt.toLowerCase().trim();

      if (["send it", "send", "looks good", "looks good, send it"].includes(lower)) {
        if (isReply) {
          const sendResult = await mcp.callTool("reply_email", {
            to: currentDraft.to,
            subject: currentDraft.subject,
            body: currentDraft.body,
            threadId: currentDraft.threadId,
            inReplyTo: currentDraft.inReplyTo,
            account: currentDraft.account,
            mode: "send",
          });
          const sent = JSON.parse(sendResult);
          console.log(`\n✅ ${sent.message}`);
        } else {
          const sendResult = await mcp.callTool("draft_email", {
            mode: "send_draft",
            draftId: currentDraft.draftId,
            account: currentDraft.account,
            to: currentDraft.to,
            subject: currentDraft.subject,
            body: currentDraft.body,
          });
          const sent = JSON.parse(sendResult);
          console.log(`\n✅ ${sent.message}`);
        }
        drafting = false;

      } else if (lower === "discard") {
        console.log(`\n🗑️  Discarded.`);
        drafting = false;

      } else if (lower.startsWith("rewrite:")) {
        currentDraft.body = editPrompt.slice(8).trim();
        if (!isReply) {
          const updateResult = await mcp.callTool("draft_email", {
            to: currentDraft.to,
            subject: currentDraft.subject,
            body: currentDraft.body,
            account: currentDraft.account,
            mode: "update",
            draftId: currentDraft.draftId,
          });
          const updated = JSON.parse(updateResult);
          currentDraft.draftId = updated.draftId;
        }
        showDraftPreview(currentDraft, isReply ? "Reply" : "Draft");

      } else {
        const isAiEdit = lower.startsWith("change") || lower.startsWith("make") ||
          lower.startsWith("update subject") || lower.startsWith("remove") || lower.startsWith("fix");

        if (isAiEdit) {
          const contextPrompt = `Current draft: ${JSON.stringify(currentDraft)}. User wants: ${editPrompt}`;
          const editDecision = await ai.getToolDecision(contextPrompt, tools);
          currentDraft.body = editDecision.params.body || currentDraft.body;
          currentDraft.subject = editDecision.params.subject || currentDraft.subject;

          if (!isReply) {
            const updateResult = await mcp.callTool("draft_email", {
              to: currentDraft.to,
              subject: currentDraft.subject,
              body: currentDraft.body,
              account: currentDraft.account,
              mode: "update",
              draftId: currentDraft.draftId,
            });
            const updated = JSON.parse(updateResult);
            currentDraft.draftId = updated.draftId;
          }
          showDraftPreview(currentDraft, isReply ? "Reply" : "Draft");

        } else {
          // Manual append
          currentDraft.body = currentDraft.body + "\n\n" + editPrompt;
          if (!isReply) {
            const updateResult = await mcp.callTool("draft_email", {
              to: currentDraft.to,
              subject: currentDraft.subject,
              body: currentDraft.body,
              account: currentDraft.account,
              mode: "update",
              draftId: currentDraft.draftId,
            });
            const updated = JSON.parse(updateResult);
            currentDraft.draftId = updated.draftId;
          }
          showDraftPreview(currentDraft, isReply ? "Reply" : "Draft");
        }
      }
    }
  };

  let running = true;
  while (running) {
    const userPrompt = await askUser("\n📧 What do you want to do? ");
    if (!userPrompt.trim()) continue;

    try {
      const lower = userPrompt.toLowerCase();

      // ── READ EMAIL N ──────────────────────────────
      if ((lower.includes("read email") || lower.includes("open email")) && !lower.includes("fetch")) {
        const { email, index } = getEmailByNumber(userPrompt);
        if (email) {
          console.log(`\n📨 Email ${index + 1} — Full Content:`);
          console.log(`   From:    ${email.from}`);
          console.log(`   To:      ${email.to}`);
          console.log(`   Subject: ${email.subject}`);
          console.log(`   Date:    ${email.date}`);
          console.log(`\n📄 Body:\n${email.body}`);
        } else {
          console.log(`❌ Email not found. Fetch emails first.`);
        }
        const again = await askUser("\nContinue? (yes/no): ");
        if (again.toLowerCase() !== "yes") running = false;
        continue;
      }

      // ── SUMMARIZE EMAIL N ─────────────────────────
      if (lower.includes("summarize email")) {
        const { email, index } = getEmailByNumber(userPrompt);
        if (email) {
          console.log(`\n🤖 Summarizing email ${index + 1}...`);
          const summary = await ai.getSummarizeResult(userPrompt, email);
          console.log(`\n✅ ${summary}`);
        } else {
          console.log(`❌ Email not found. Fetch emails first.`);
        }
        const again = await askUser("\nContinue? (yes/no): ");
        if (again.toLowerCase() !== "yes") running = false;
        continue;
      }

      // ── AI TOOL DECISION ─────────────────────────
      const decision = await ai.getToolDecision(userPrompt, tools);
      console.log(`🤖 Calling: ${decision.name} with`, decision.params);

      // ── FETCH FLOW ───────────────────────────────
      if (decision.name === "fetch_email") {
        const rawResult = await mcp.callTool(decision.name, decision.params);
        const emailData = JSON.parse(rawResult);
        lastFetchedEmails = emailData.emails || [];
        showEmailList();
        continue; // ✅ skip Continue? prompt after fetch

      // ── DRAFT FLOW ───────────────────────────────
      } else if (decision.name === "draft_email") {
        const rawResult = await mcp.callTool("draft_email", decision.params);
        const resultData = JSON.parse(rawResult);

        const currentDraft = {
          draftId: resultData.draftId,
          to: resultData.to,
          subject: resultData.subject,
          body: resultData.body,
          account: decision.params.account,
        };

        showDraftPreview(currentDraft, "Draft");
        await draftEditLoop(currentDraft, false);

      // ── REPLY FLOW ───────────────────────────────
      } else if (decision.name === "reply_email") {
        let targetEmail = null;
        let targetIndex = -1;

        // Always get from memory first
        const { email, index } = getEmailByNumber(userPrompt);
        if (email) {
          targetEmail = email;
          targetIndex = index;
        } else if (lastFetchedEmails.length > 0) {
          // No number mentioned — show list and ask
          showEmailList();
          const pick = await askUser("\nWhich email number to reply to? ");
          const pickedIndex = parseInt(pick) - 1;
          if (lastFetchedEmails[pickedIndex]) {
            targetEmail = lastFetchedEmails[pickedIndex];
            targetIndex = pickedIndex;
          } else {
            console.log(`❌ Invalid selection.`);
            continue;
          }
        } else {
          console.log(`❌ No emails in memory. Fetch emails first.`);
          continue;
        }

        // Always override AI params with real memory data
        decision.params.to = targetEmail.from;
        decision.params.subject = targetEmail.subject;
        decision.params.threadId = targetEmail.threadId;
        decision.params.inReplyTo = targetEmail.messageId;
        decision.params.account = decision.params.account || "institute";

        console.log(`📧 Replying to email ${targetIndex + 1}: "${targetEmail.subject}"`);

        const rawResult = await mcp.callTool("reply_email", decision.params);
        const resultData = JSON.parse(rawResult);

        const currentDraft = {
          to: decision.params.to,
          subject: decision.params.subject,
          body: resultData.body || decision.params.body,
          account: decision.params.account,
          threadId: decision.params.threadId,
          inReplyTo: decision.params.inReplyTo,
        };

        showDraftPreview(currentDraft, "Reply");
        await draftEditLoop(currentDraft, true);
      }

    } catch (err) {
      console.error("❌ Error:", err.message);
    }

    const again = await askUser("\nContinue? (yes/no): ");
    if (again.toLowerCase() !== "yes") running = false;
  }

  rl.close();
  await mcp.close();
  console.log("👋 Goodbye!");
}

main().catch(console.error);