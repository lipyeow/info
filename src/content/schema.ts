// The fields of every component, as written in the content files (content/*.yaml).
// See wiki/content-format.md.
//
// This is the single source of truth: the A2UI types in src/a2ui/types.ts are derived
// from these schemas with `import type`, so Zod itself never reaches the page's bundle.
// The loader (src/content/load.ts) validates content against them.
import { z } from 'zod';

/** Text: a string, or a number turned into one. Surrounding whitespace is removed. */
const text = z.union([z.string(), z.number()]).transform((v) => String(v).trim());

/** CSS properties, e.g. { minWidth: 100px }. */
const styleMap = z.record(z.string(), text);

export const ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const id = z
  .string()
  .regex(ID_PATTERN, 'must be lowercase letters, digits and hyphens, e.g. "swe-projects"');

export const colSpecSchema = z.strictObject({
  title: text,
  field: text,
  cellStyle: styleMap.optional(),
  defaultSort: z.enum(['asc', 'desc']).optional(),
  defaultGroupOrder: z.number().optional(),
  link: z.strictObject({ prefix: text.optional(), text: text.optional() }).optional(),
});

export const tableOptionsSchema = z.strictObject({
  search: z.boolean().optional(),
  // Accepted but not implemented (see wiki/components.md).
  paging: z.boolean().optional(),
  filtering: z.boolean().optional(),
  exportButton: z.boolean().optional(),
  maxBodyHeight: text.optional(),
  padding: z.enum(['dense', 'normal']).optional(),
  grouping: z.boolean().optional(),
  // Accepted but not implemented (see wiki/components.md).
  headerStyle: styleMap.optional(),
  tableLayout: text.optional(),
});

/** Components without children. */
export const leafSchemas = {
  Heading: z.strictObject({
    component: z.literal('Heading'),
    id: id.optional(),
    level: z.union(
      [z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6)],
      { error: 'must be a number from 1 to 6' },
    ),
    text,
  }),
  Markdown: z.strictObject({
    component: z.literal('Markdown'),
    id: id.optional(),
    content: text,
  }),
  RichContent: z.strictObject({
    component: z.literal('RichContent'),
    id: id.optional(),
    htmlContent: text,
  }),
  Image: z.strictObject({
    component: z.literal('Image'),
    id: id.optional(),
    src: text,
    alt: text.optional(),
    caption: text.optional(),
    float: z.enum(['left', 'right']).optional(),
    width: text.optional(),
    height: text.optional(),
    margin: text.optional(),
    border: text.optional(),
  }),
  DataTable: z.strictObject({
    component: z.literal('DataTable'),
    id,
    data: z
      .string()
      .regex(
        /^[\w.-]+\.json$/,
        'must be the name of a .json file in public/data/, e.g. "pubs.json"',
      ),
    label: text,
    colspecs: z.array(colSpecSchema).min(1),
    options: tableOptionsSchema,
  }),
  Chat: z.strictObject({
    component: z.literal('Chat'),
    id: id.optional(),
    model: text.optional(),
    storageKeyPrefix: text.optional(),
  }),
};

/** Components whose `children` are written in place. The loader checks each child. */
export const containerSchemas = {
  Column: z.strictObject({
    component: z.literal('Column'),
    id: id.optional(),
    children: z.array(z.unknown()).min(1),
  }),
  Section: z.strictObject({
    component: z.literal('Section'),
    id: id.optional(),
    children: z.array(z.unknown()).min(1),
  }),
};

export type LeafType = keyof typeof leafSchemas;
export type ContainerType = keyof typeof containerSchemas;
