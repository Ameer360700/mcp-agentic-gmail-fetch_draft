import axios from "axios";

export class DeepSeekClient {
  constructor(apiKey, model = "deepseek-chat") {
    this.apiKey = apiKey;
    this.model = model;
    this.url = "https://api.deepseek.com/chat/completions";
  }

  async ask(systemPrompt, userPrompt) {
    const response = await axios.post(
      this.url,
      {
        model: this.model,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        stream: false,
      },
      {
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
        },
      }
    );
    return response.data.choices[0].message.content;
  }

  async getToolDecision(userPrompt, availableTools) {
    const systemPrompt = `You are an AI assistant that decides which tool to call based on the user's request.
Available tools: ${JSON.stringify(availableTools, null, 2)}

Return ONLY a JSON object with this format:
{"name": "tool_name", "params": { ...tool_params }}

Gmail query examples:
- "fetch my unread emails"                    -> {"name": "fetch_email", "params": {"query": "is:unread", "maxResults": 5, "account": "personal"}}
- "get last 10 emails from my institute mail" -> {"name": "fetch_email", "params": {"query": "in:inbox", "maxResults": 10, "account": "institute"}}
- "show unread emails from institute account" -> {"name": "fetch_email", "params": {"query": "is:unread", "maxResults": 5, "account": "institute"}}
- "fetch emails about invoice from personal"  -> {"name": "fetch_email", "params": {"query": "subject:invoice", "maxResults": 5, "account": "personal"}}
- "get emails from google"                    -> {"name": "fetch_email", "params": {"query": "from:google", "maxResults": 5, "account": "personal"}}

Default account is "institute" if not specified.
No markdown, no extra text. Only raw JSON.`;

    const response = await this.ask(systemPrompt, userPrompt);
    console.log("🤖 AI Decision:", response);
    const cleaned = response.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();
    return JSON.parse(cleaned);
  }

  async getSummarizeResult(userPrompt, emailData) {
    const systemPrompt = `You are a helpful email assistant. Summarize the email results clearly in plain English.
Mention sender, subject, and a brief snippet for each email. If no emails found, say so politely.`;

    const response = await this.ask(
      systemPrompt,
      `User asked: "${userPrompt}"\nEmail data: ${JSON.stringify(emailData, null, 2)}`
    );
    return response;
  }
}