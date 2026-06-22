import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import express from "express";
import cors from "cors";
import { z } from "zod";
import { loadAllPlugins, getAllCategories } from "./tools/index.js";

const app = express();
app.use(cors());

const transports = new Map();

async function startServer() {
  console.log("\n🚀 Loading plugins...\n");
  const plugins = await loadAllPlugins();
  console.log(`\n✅ Loaded ${plugins.length} plugins\n`);

  const mcpServer = new McpServer({
    name: "gmail-mcp-server",
    version: "1.0.0",
  });

  for (const plugin of plugins) {
    const schemaObj = {};
    for (const [paramName, paramType] of Object.entries(plugin.params)) {
  if (paramType === "number") schemaObj[paramName] = z.number().optional();
  else if (paramType === "string") schemaObj[paramName] = z.string().optional();
  else if (paramType === "boolean") schemaObj[paramName] = z.boolean().optional();
   }

    mcpServer.registerTool(
      plugin.name,
      {
        title: plugin.name,
        description: plugin.description,
        inputSchema: schemaObj,
      },
      async (args) => {
        try {
          const result = await plugin.handler(args);  // ✅ await added
          return { content: [{ type: "text", text: JSON.stringify(result) }] };  // ✅ JSON.stringify
        } catch (error) {
          return {
            content: [{ type: "text", text: `Error: ${error.message}` }],
            isError: true,
          };
        }
      }
    );
    console.log(`  🔧 Registered tool: ${plugin.name}`);
  }

  app.get("/sse", async (req, res) => {
    console.log("📡 New SSE connection");
    const transport = new SSEServerTransport("/messages", res);
    transports.set(transport.sessionId, transport);
    transport.onclose = () => transports.delete(transport.sessionId);
    await mcpServer.connect(transport);
  });

  app.post("/messages", async (req, res) => {
    const sessionId = req.query.sessionId;
    const transport = transports.get(sessionId);
    if (transport) {
      await transport.handlePostMessage(req, res);
    } else {
      res.status(404).send("Session not found");
    }
  });

  app.get("/health", (req, res) => {
    res.json({
      status: "ok",
      server: "gmail-mcp-server",
      plugins: plugins.length,
      categories: getAllCategories(plugins),
    });
  });

  const PORT = 4000;
  app.listen(PORT, () => {
    console.log(`\n🚀 Server running on http://localhost:${PORT}`);
    console.log(`📡 SSE endpoint: http://localhost:${PORT}/sse`);
    console.log(`🔌 Total plugins: ${plugins.length}\n`);
  });
}

startServer().catch(console.error);