// The site's content, served by the Vite plugin in vite.config.ts from content/*.yaml.
declare module 'virtual:site-content' {
  import type { UpdateComponentsMessage } from '../a2ui/types.js';
  const spec: UpdateComponentsMessage;
  export default spec;
}
