import { google } from "googleapis";
import fs from "fs";

const creds = JSON.parse(fs.readFileSync("credentials.json"));
const { client_id, client_secret, redirect_uris } = creds.installed;
const auth = new google.auth.OAuth2(client_id, client_secret, redirect_uris[0]);
auth.setCredentials(JSON.parse(fs.readFileSync("token.json")));

const gmail = google.gmail({ version: "v1", auth });
const profile = await gmail.users.getProfile({ userId: "me" });
console.log("📧 Logged in as:", profile.data.emailAddress);