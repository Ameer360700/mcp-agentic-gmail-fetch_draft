markdown# 🤖 MCP Agentic Gmail Assistant

A terminal-based agentic Gmail assistant built using the **Model Context Protocol (MCP)** architecture. It uses **DeepSeek AI** as the brain to understand natural language and execute real Gmail actions via the Gmail API.

---

## 🏗️ Architecture
User Prompt (Natural Language)

│

▼

DeepSeek AI (ai.client.js)

→ Decides which tool to call + extracts params

│

▼

MCP Client (mcp.client.js)

→ Sends tool call to MCP Server over SSE

│

▼

MCP Server (mcp.server.js)

→ Routes to the correct plugin

│

▼

Gmail Plugin (fetchemail / draftemail / replyemail)

→ Executes real Gmail API action

│

▼

Result → AI summarizes → Shown to user

---

## ✨ Features

### 📥 Fetch Emails
- Fetch from **personal or institute** Gmail account
- Supports any Gmail search query (`is:unread`, `from:`, `subject:`, `in:inbox` etc.)
- Displays numbered list with From, Subject, Date, Preview

### 📖 Read & Summarize
- `read email 3` → full email content
- `summarize email 3` → AI-generated summary
- Email context stays in memory across prompts

### ✏️ Draft Emails
- AI generates draft from natural language description
- Manual text append
- Full manual rewrite (`rewrite: <your text>`)
- AI-powered edits (`change tone to formal`, `update subject to ...`)
- Send or discard

### ↩️ Reply to Emails
- Fetch emails → pick by number → AI drafts reply
- threadId and messageId auto-filled from memory
- Same edit loop as draft (append, rewrite, AI edit, send)

### 👥 Dual Account Support
- Switch between **personal** and **institute** Gmail accounts
- Just say "from my personal account" or "from my institute account"

---

## 🛠️ Tech Stack

| Layer | Technology |
|---|---|
| AI Brain | DeepSeek API (`deepseek-chat`) |
| Protocol | Model Context Protocol (MCP) |
| Transport | SSE (Server-Sent Events) |
| Email API | Google Gmail API v1 |
| Auth | OAuth2 (Desktop app flow) |
| Runtime | Node.js (ES Modules) |
| Framework | Express.js |

---

## 📁 Project Structure
MCP-GMAIL-FETCH_DRAFT/

├── backend/

│   ├── ai.client.js          # DeepSeek AI client

│   ├── index.js              # Main orchestrator + CLI loop

│   └── mcp.client.js         # MCP client over SSE

├── mcp-server/

│   ├── mcp.server.js         # MCP server + Express

│   └── tools/

│       ├── index.js          # Plugin loader

│       └── plugins/

│           ├── fetchemail.plugin.js   # Gmail fetch

│           ├── draftemail.plugin.js   # Gmail draft/send

│           └── replyemail.plugin.js   # Gmail reply

├── auth.js                   # One-time OAuth2 token generator

├── credentials.json          # Google OAuth2 credentials (gitignored)

├── token.personal.json       # Personal account token (gitignored)

├── token.institute.json      # Institute account token (gitignored)

└── .env                      # API keys (gitignored)

---

## ⚙️ Setup

### 1. Clone the repo
```bash
git clone https://github.com/Ameer360700/mcp-agentic-gmail-fetch_draft.git
cd mcp-agentic-gmail-fetch_draft
```

### 2. Install dependencies
```bash
# Root
npm install

# Backend
cd backend && npm install

# MCP Server
cd ../mcp-server && npm install
```

### 3. Google Cloud Setup
- Go to [Google Cloud Console](https://console.cloud.google.com)
- Create a project → Enable **Gmail API**
- Create **OAuth2 credentials** → Desktop app → Download as `credentials.json`
- Place `credentials.json` in project root

### 4. Generate Gmail tokens
```bash
node auth.js
```
- Sign in with your Gmail account
- Paste the auth code
- Rename `token.json` to `token.personal.json` or `token.institute.json`
- Repeat for second account if needed

### 5. Add environment variables
Create `.env` in project root:
DEEPSEEK_API_KEY=your_deepseek_api_key_here

---

## 🚀 Running

**Terminal 1 — Start MCP Server:**
```bash
cd mcp-server
node mcp.server.js
```

**Terminal 2 — Start Backend:**
```bash
cd backend
npm start
```

---

## 💬 Example Prompts
fetch my last 5 unread emails

fetch recent 3 emails from my personal account

read email 2

summarize email 3

reply to email 2 saying "I will be there on time"

draft an email to john@gmail.com about the project update

draft an email from my personal account to prof@nitc.ac.in about leave

---

## 🔒 Security

- `credentials.json`, `token.*.json`, and `.env` are **gitignored**
- OAuth2 tokens are stored locally only
- `gmail.readonly` + `gmail.compose` scopes only — no delete access

---

## 🗺️ Roadmap

- [ ] Web UI (React chat interface)
- [ ] Forward email
- [ ] Search across both accounts simultaneously
- [ ] Unified MCP with other tools

---

## 👨‍💻 Author

**Ameer Shadab**
- GitHub: [@Ameer360700](https://github.com/Ameer360700)