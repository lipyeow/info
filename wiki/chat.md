# Chatbot (Chat UI tab)

The **Chat UI** tab (`content/tabs/chat-ui.yaml`, panel id `tab-chat-ui`, component `Chat`, element `<a2ui-chat>` in
`src/components/chat.ts`) holds a chatbot that answers visitors' questions about the site owner.

## Bring your own key

There is no server proxy. The visitor enters:

| Field | Example |
|---|---|
| Endpoint URL | The full chat-completions URL, for example `https://api.openai.com/v1/chat/completions`. A base URL such as `…/v1` won't work. Trailing slashes are removed |
| Model | `gpt-4o-mini` (the default comes from the spec's `model` field) |
| API key | Sent as `Authorization: Bearer <key>` |

The settings and chat history are saved in `sessionStorage` under four keys:
`<prefix>-endpoint`, `<prefix>-apiKey`, `<prefix>-model` and `<prefix>-messages`. The prefix
comes from `storageKeyPrefix` (default `a2ui-chat`). Everything is lost when the browser tab
closes. The key is sent only to the endpoint the visitor chose.

## Using it

- **Enter** sends a message; **Shift+Enter** adds a new line.
- **Stop** cancels a reply in progress and keeps what has arrived so far.
- **Clear** deletes the messages only. **Disconnect** deletes the messages and the endpoint, key
  and model.
- Errors from the endpoint are shown in the chat.

## Request flow

For each user message:

1. `_extractSiteContent()` loops over the spec's flat component list in array order: the
   header, then each tab's content top to bottom, as in the content files. It collects:
   - the instruction text (the first string in that method),
   - `Heading` text (as `## …`), `Markdown` content, and `RichContent` as plain text,
   - the `dataUrl` of every `DataTable`.
2. `_buildSystemPrompt()` fetches every data URL with `Promise.allSettled`. It adds each JSON file
   it gets back as a fenced block and silently skips any that fail.
3. `_streamResponse()` POSTs `{ model, messages: [system, …history], stream: true }`. It reads
   the reply as an OpenAI-style server-sent event (SSE) stream and appends each
   `choices[0].delta.content` as it arrives. It ignores `[DONE]` and stops when the stream
   closes.
4. Replies are rendered as Markdown with `marked`.

The system prompt is rebuilt, and the data re-fetched, on every message.

## Changing the chatbot's behavior

- **Tone and instructions:** edit the first string pushed in `_extractSiteContent()`.
- **What it knows:** exactly what is in the spec and the data files. To add facts, add content to
  those. If you add a new component type that holds text, add a `case` for it in
  `_extractSiteContent()`.

## Constraints

- The endpoint must accept cross-origin requests (CORS), because the visitor's browser calls it
  directly.
- The endpoint must stream in the OpenAI chat-completions format.
- The whole site content goes into every request, so the model's context window and token cost
  grow as the content grows.
- **Security:** replies are converted to HTML by `marked` and inserted without sanitizing. A
  model reply can therefore inject HTML into the page.
