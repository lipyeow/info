// The A2UI component types the renderer uses: a flat list of components linked by id.
//
// Each component's fields come from the content schema (src/content/schema.ts), so the
// types and the content checks can't drift apart. These are type-only imports: Zod is
// not part of the page's bundle.
import type { z } from 'zod';
import type { colSpecSchema, leafSchemas, tableOptionsSchema } from '../content/schema.js';

/** A content-file component as A2UI sees it: the same fields, with a required id. */
type Flat<T> = Omit<T, 'id'> & { id: string };

export type ColSpec = z.output<typeof colSpecSchema>;
export type TableOptions = z.output<typeof tableOptionsSchema>;

export interface ComponentBase {
  id: string;
  component: string;
}

export interface ColumnComponent extends ComponentBase {
  component: 'Column';
  children: string[];
}

/** The header row. Not written in content files: the loader builds it from site.yaml. */
export interface RowComponent extends ComponentBase {
  component: 'Row';
  children: string[];
}

export interface TabItem {
  title: string;
  child: string;
}

/** The tab bar. Not written in content files: the loader builds it from site.yaml. */
export interface TabsComponent extends ComponentBase {
  component: 'Tabs';
  tabs: TabItem[];
}

export interface SectionComponent extends ComponentBase {
  component: 'Section';
  children: string[];
}

export type HeadingComponent = Flat<z.output<typeof leafSchemas.Heading>>;
export type MarkdownComponent = Flat<z.output<typeof leafSchemas.Markdown>>;
export type RichContentComponent = Flat<z.output<typeof leafSchemas.RichContent>>;
export type ImageComponent = Flat<z.output<typeof leafSchemas.Image>>;
export type ChatComponent = Flat<z.output<typeof leafSchemas.Chat>>;

/** In content files a table names its file (`data: pubs.json`); A2UI gets its URL. */
export type DataTableComponent = Omit<z.output<typeof leafSchemas.DataTable>, 'data'> & {
  dataUrl: string;
};

export type A2UIComponent =
  | ColumnComponent
  | RowComponent
  | TabsComponent
  | RichContentComponent
  | DataTableComponent
  | ImageComponent
  | HeadingComponent
  | MarkdownComponent
  | SectionComponent
  | ChatComponent;

export interface UpdateComponentsMessage {
  version: string;
  updateComponents: {
    surfaceId: string;
    components: A2UIComponent[];
  };
}
