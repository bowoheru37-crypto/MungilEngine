# MungilEngine API token generation

Generate a server-only gateway token locally in either of these ways. For a browser-based copy interface, open `/mungil-api-token.html` on the deployed MungilEngine HTTPS site. The page uses Web Crypto in the current browser tab and provides separate **Copy Key**, **Copy Value**, and **Copy Key + Value** actions. It does not send or persist the generated secret.\n\nFor a terminal workflow, use Node.js 24 or newer:

```bash
node scripts/mungil-api-token.mjs
```

The command prints only the token value, ready to copy into the Vercel environment-variable **Value** field.

For a labeled Vercel form:

```bash
node scripts/mungil-api-token.mjs --vercel
```

Set **Key** to `MUNGIL_API_TOKEN` and paste the generated value into **Value**. The generator uses Node's cryptographic random source to create 48 bytes (384 bits) and encodes them as 64 URL-safe characters. It does not write the secret to a file, commit it, transmit it, or configure Vercel.

In Vercel, open the canonical `mungil-engine` project → Settings → Environment Variables. Add the variable to Production, Preview and Development as required, using the **Sensitive** type when available. Save, then redeploy the relevant environment. Do not add a `VITE_` prefix or expose the value to browser code.

Verify the integration with an authorized server-to-server request using `Authorization: Bearer <token>`. A missing/invalid production token should be rejected. Never paste the token into GitHub, source files, logs, issues, or chat. If lost, generate a replacement and update Vercel; rotating the token invalidates callers still using the old value.

Run the generator tests with:

```bash
node --test scripts/mungil-api-token.test.mjs
```
