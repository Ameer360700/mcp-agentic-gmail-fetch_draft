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

  let running = true;
  while (running) {
    const userPrompt = await askUser("\n📧 What do you want to do? ");
    if (!userPrompt.trim()) continue;

    try {
      const decision = await ai.getToolDecision(userPrompt, tools);
      console.log(`🤖 Calling: ${decision.name} with`, decision.params);

      if (decision.name === "fetch_email") {
        // ── FETCH FLOW ──────────────────────────────
        const rawResult = await mcp.callTool(decision.name, decision.params);
        const emailData = JSON.parse(rawResult);
        const summary = await ai.getSummarizeResult(userPrompt, emailData);
        console.log(`\n✅ ${summary}`);

      } else if (decision.name === "draft_email") {
        // ── DRAFT FLOW ──────────────────────────────
        const rawResult = await mcp.callTool("draft_email", decision.params);
        const resultData = JSON.parse(rawResult);

        let currentDraft = {
          draftId: resultData.draftId,
          to: resultData.to,
          subject: resultData.subject,
          body: resultData.body,
          account: decision.params.account,
        };

        const showPreview = () => {
          console.log(`\n📝 Draft Preview:`);
          console.log(`   To: ${currentDraft.to}`);
          console.log(`   Subject: ${currentDraft.subject}`);
          console.log(`   Body:\n${currentDraft.body}`);
          console.log(`\n💡 Options:`);
          console.log(`   - Type text to append to body`);
          console.log(`   - "change tone to formal"`);
          console.log(`   - "update subject to <new subject>"`);
          console.log(`   - "rewrite: <your own text>" to fully replace body`);
          console.log(`   - "send it" to send`);
          console.log(`   - "discard" to delete draft`);
        };

        showPreview();

        // ── INNER EDIT LOOP ─────────────────────────
        let drafting = true;
        while (drafting) {
          const editPrompt = await askUser("\n✏️  Edit or send: ");
          if (!editPrompt.trim()) continue;

          const lower = editPrompt.toLowerCase().trim();

          if (lower === "send it" || lower === "send" || lower === "looks good" || lower === "looks good, send it") {
            // Send the draft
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
            currentDraft = null;
            drafting = false;

          } else if (lower === "discard") {
            // Just exit without sending
            console.log(`\n🗑️  Draft discarded.`);
            currentDraft = null;
            drafting = false;

          } else if (lower.startsWith("rewrite:")) {
            // User manually rewrites entire body
            const newBody = editPrompt.slice(8).trim();
            currentDraft.body = newBody;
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
            showPreview();

          } else if (lower.startsWith("append:") || (!lower.startsWith("change") && !lower.startsWith("update subject") && !lower.startsWith("send"))) {
            // Check if it's an AI edit request or manual append
            const isAiEdit = lower.startsWith("change") || lower.startsWith("make") || lower.startsWith("update subject") || lower.startsWith("remove") || lower.startsWith("fix");

            if (isAiEdit) {
              // AI handles the edit
              const contextPrompt = `Current draft: ${JSON.stringify(currentDraft)}. User wants: ${editPrompt}`;
              const editDecision = await ai.getToolDecision(contextPrompt, tools);
              editDecision.params.draftId = editDecision.params.draftId || currentDraft.draftId;
              editDecision.params.to = editDecision.params.to || currentDraft.to;
              editDecision.params.subject = editDecision.params.subject || currentDraft.subject;
              editDecision.params.body = editDecision.params.body || currentDraft.body;
              editDecision.params.account = editDecision.params.account || currentDraft.account;

              const updateResult = await mcp.callTool("draft_email", editDecision.params);
              const updated = JSON.parse(updateResult);
              currentDraft = {
                draftId: updated.draftId,
                to: editDecision.params.to,
                subject: editDecision.params.subject,
                body: editDecision.params.body,
                account: currentDraft.account,
              };
              showPreview();

            } else {
              // Manual text append
              currentDraft.body = currentDraft.body + "\n\n" + editPrompt;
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
              showPreview();
            }
          }
        }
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