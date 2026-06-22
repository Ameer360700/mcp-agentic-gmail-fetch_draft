import { google } from "googleapis";
import fs from "fs";
import readline from "readline";

const creds = JSON.parse(fs.readFileSync("credentials.json"));
const { client_id, client_secret, redirect_uris } = creds.installed;
const oAuth2 = new google.auth.OAuth2(client_id, client_secret, redirect_uris[0]);

const url = oAuth2.generateAuthUrl({
  access_type: "offline",
  scope: [
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.compose"
  ],
});

console.log("Visit this URL:\n", url);

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
rl.question("\nPaste the code here: ", async (code) => {
  const { tokens } = await oAuth2.getToken(code);
  fs.writeFileSync("token.json", JSON.stringify(tokens));
  console.log("✅ token.json saved!");
  rl.close();
});