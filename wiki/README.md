# Wiki

Specs, design notes and reference material for the site. The repo-level
[README](../README.md) covers setup, everyday tasks and the rules for working in the repo. These
pages go deeper.

| Page | What it covers |
|---|---|
| [architecture.md](architecture.md) | How the page is built: entry point, renderer, custom elements, styling, build and deploy |
| [content-format.md](content-format.md) | The YAML content files in `content/` (one per tab), what the checks catch, and the contract with the content author |
| [components.md](components.md) | Reference for the A2UI component types and their fields, and how to add a new type |
| [data.md](data.md) | The JSON data files: their keys and which tables use them |
| [chat.md](chat.md) | The Chat UI tab: how it connects to an LLM and how it builds the prompt |
| [agents.md](agents.md) | How search engines and AI agents read the site: the static copy of the content, `<head>` tags, structured data, `llms.txt` |
| [testing.md](testing.md) | How the tests are organized, how they avoid the network, and how to add one |

## Conventions for wiki pages

- Write for both people and coding agents. Use real file paths and identifiers, and state
  constraints directly.
- Describe how the code behaves now. Mark planned or proposed behavior with a **Proposed** label.
- When the code and a page disagree, the code is right. Fix the page in the same change.
