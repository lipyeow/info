// The site's content, as A2UI's flat component list.
//
// The content is written in YAML under content/ (see wiki/content-format.md). The Vite
// plugin in vite.config.ts loads and checks it, and serves it as virtual:site-content.
export { default as appSpec } from 'virtual:site-content';
