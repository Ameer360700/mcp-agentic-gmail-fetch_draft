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
    const systemPrompt = `You are an AI assistant that decides which Gmail tool to call.
Available tools: ${JSON.stringify(availableTools, null, 2)}

Return ONLY a JSON object: {"name": "tool_name", "params": { ...tool_params }}

FETCH examples:
- "fetch my unread emails"                     -> {"name": "fetch_email", "params": {"query": "is:unread", "maxResults": 5, "account": "personal"}}
- "get last 10 emails from institute"          -> {"name": "fetch_email", "params": {"query": "in:inbox", "maxResults": 10, "account": "institute"}}
- "show emails about invoice"                  -> {"name": "fetch_email", "params": {"query": "subject:invoice", "maxResults": 5, "account": "personal"}}

DRAFT examples:
- "draft an email to john@gmail.com about meeting"           -> {"name": "draft_email", "params": {"to": "john@gmail.com", "subject": "Meeting", "body": "Hi John, I wanted to discuss our meeting.", "account": "personal", "mode": "draft"}}
- "change the tone to formal"                                -> {"name": "draft_email", "params": {"to": "", "subject": "", "body": "<rewritten formal version>", "account": "", "mode": "update"}}
- "update subject to Project Update"                         -> {"name": "draft_email", "params": {"to": "", "subject": "Project Update", "body": "", "account": "", "mode": "update"}}
- "looks good send it" or "send the draft"                   -> {"name": "draft_email", "params": {"mode": "send_draft", "draftId": ""}}
- "send email directly to prof@nitc.ac.in about leave"      -> {"name": "draft_email", "params": {"to": "prof@nitc.ac.in", "subject": "Leave Request", "body": "Dear Professor, I request leave tomorrow.", "account": "institute", "mode": "send"}}

IMPORTANT rules for email body:
- Do NOT add "Regards", "Thanks", "Best regards" or any sign-off automatically
- Do NOT add sender name at the end
- Keep the body clean — user will add sign-offs themselves if needed
- Only write the core message content

REPLY examples:
- 'reply to email 2 saying "I will be there on time"'     -> {"name": "reply_email", "params": {"body": "I will be there on time.", "account": "institute", "mode": "draft"}}
- 'reply to email 1 saying "Thanks for the update"'       -> {"name": "reply_email", "params": {"body": "Thanks for the update.", "account": "institute", "mode": "draft"}}
- 'reply to email 3 from personal saying "I will attend"' -> {"name": "reply_email", "params": {"body": "I will attend.", "account": "personal", "mode": "draft"}}

BULK DRAFT examples:
- "send email to john@gmail.com, prof@nitc.ac.in about meeting" -> {"name": "draft_email", "params": {"to": "john@gmail.com, prof@nitc.ac.in", "subject": "Meeting", "body": "...", "account": "institute", "mode": "send"}}
- "email all of them: a@gmail.com, b@gmail.com about the update" -> {"name": "draft_email", "params": {"to": "a@gmail.com, b@gmail.com", "subject": "Update", "body": "...", "account": "institute", "mode": "send"}}
   IMPORTANT: For multiple recipients, keep them comma-separated in the "to" field.

DRAFT FOLDER examples:
- "show my drafts"                    -> {"name": "list_drafts", "params": {"account": "institute", "action": "list"}}
- "show drafts from personal account" -> {"name": "list_drafts", "params": {"account": "personal", "action": "list"}}
- "send draft 2"                      -> {"name": "list_drafts", "params": {"account": "institute", "action": "send", "draftId": ""}}
- "delete draft 3"                    -> {"name": "list_drafts", "params": {"account": "institute", "action": "delete", "draftId": ""}}

CRITICAL for reply:
- NEVER generate threadId, inReplyTo, to, or subject — these are filled from memory
- Only extract: body (from inside quotes), account, mode
- Body is always the text inside double quotes

IMPORTANT: For reply, always use mode "draft" first unless user explicitly says "send reply directly".
Always extract threadId and inReplyTo from the current email context provided.
Default account is "institute". Default mode is "draft". Only use "send" if explicitly asked.
No markdown. Only raw JSON.`;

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