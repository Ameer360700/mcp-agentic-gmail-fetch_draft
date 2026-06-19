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
    const userPrompt = await askUser("\n📧 What do you want to do with your emails? ");
    if (!userPrompt.trim()) continue;

    try {
      const decision = await ai.getToolDecision(userPrompt, tools);
      console.log(`🤖 Calling: ${decision.name} with`, decision.params);

      const rawResult = await mcp.callTool(decision.name, decision.params);
      const emailData = JSON.parse(rawResult);

      const summary = await ai.getSummarizeResult(userPrompt, emailData);
      console.log(`\n✅ ${summary}`);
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