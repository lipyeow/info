# Chat UI

The **Chat UI** tab (`tab-panel-4`, component `Chat`, element `<a2ui-chat>` in
`src/components/chat.ts`) lets visitors ask an LLM questions about the site owner.

## Bring your own key

There is no server proxy. The visitor enters:

| Field | Example |
|---|---|
| Endpoint URL | `https://api.openai.com/v1/chat/completions` or any OpenAI-compatible `/chat/completions` URL |
| Model | `gpt-4o-mini` (the default comes from the spec's `model` field) |
| API key | Sent as `Authorization: Bearer <key>` |

The endpoint, key, model and message history are saved in `sessionStorage` under keys prefixed
with `storageKeyPrefix` (default `a2ui-chat`). They are cleared when the visitor disconnects or
closes the browser tab. The key never goes anywhere except the endpoint the visitor chose.

## Request flow

For each user message:

1. `_extractSiteContent()` walks `appSpec` and collects:
   - the instruction text (the first string in that method),
   - `Heading` text (as `## …`), `Markdown` content, and `RichContent` as plain text,
   - the `dataUrl` of every `DataTable`.
2. `_buildSystemPrompt()` fetches every data URL with `Promise.allSettled`. It adds each JSON file
   it gets back as a fenced block and silently skips any that fail.
3. `_streamResponse()` POSTs `{ model, messages: [system, …history], stream: true }` and reads the
   SSE stream (`data: …` lines, ending with `[DONE]`). It appends each token to the assistant
   message as it arrives.
4. Assistant messages are rendered as Markdown with `marked`.

The system prompt is rebuilt, and the data re-fetched, on every message.

## Changing the bot's behavior

- **Tone and instructions:** edit the first string pushed in `_extractSiteContent()`.
- **What it knows:** it knows exactly what is in the spec and the data files. To add facts, add
  content to those. If you add a new component type that holds text, add a `case` for it in
  `_extractSiteContent()`.

## Constraints

- The endpoint must allow cross-origin browser requests (CORS), because the request is made from
  the visitor's browser.
- The whole site content goes into every request, so the model's context window and token cost
  grow as the content grows.
