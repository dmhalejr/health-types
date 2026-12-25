import { collectRefs } from './refs';
import { DefinitionModel, PropertyModel, TypeModel } from './types';

const INDENT = '  ';

/** Name of the symbol a branded type parameter is declared under. */
const BRAND = 'target';

/** A union whose one-line form is longer than this is written one member per line. */
export const DEFAULT_LINE_WIDTH = 80;

export interface EmitOptions {
  /** Pass `Infinity` to keep every union on one line. */
  lineWidth?: number;
}

const quote = (value: string): string =>
  `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

/** JSDoc block for a description; `*\/` inside it must not end the comment. */
const renderDoc = (
  description: string | undefined,
  indent: string,
): string[] => {
  if (!description) {
    return [];
  }

  const text = description.replace(/\*\//g, '*\\/').trim();

  if (!text.includes('\n')) {
    return [`${indent}/** ${text} */`];
  }

  return [
    `${indent}/**`,
    ...text.split('\n').map((line: string) => `${indent} * ${line}`.trimEnd()),
    `${indent} */`,
  ];
};

const renderType = (type: TypeModel, indent: string, width: number): string => {
  switch (type.kind) {
    case 'primitive':
      return type.name;
    case 'ref':
      return (
        type.asParameter ??
        (type.typeArgument
          ? `${type.name}<${type.typeArgument}>`
          : type.targets
          ? `${type.name}<${type.targets.map(quote).join(' | ')}>`
          : type.name)
      );
    case 'literal':
      return type.values.map(quote).join(' | ');
    case 'array': {
      const item = renderType(type.item, indent, width);

      if (type.nullableItems) {
        return `(${item} | null)[]`;
      }

      return type.item.kind === 'literal' && type.item.values.length > 1
        ? `(${item})[]`
        : `${item}[]`;
    }
    case 'object':
      return type.properties.length === 0
        ? 'Record<string, unknown>'
        : `{\n${renderProperties(
            type.properties,
            indent + INDENT,
            width,
          )}\n${indent}}`;
  }
};

/** The union of a property typed as a union or as an array of one, if it has several members. */
const unionOf = (type: TypeModel): string[] | undefined => {
  const literal =
    type.kind === 'literal'
      ? type
      : type.kind === 'array' && type.item.kind === 'literal'
      ? type.item
      : undefined;

  return literal && literal.values.length > 1 ? literal.values : undefined;
};

/** A reference with named targets, or an array of one. */
const targetsOf = (
  type: TypeModel,
): { name: string; targets: string[] } | undefined => {
  const ref = type.kind === 'array' ? type.item : type;

  return ref.kind === 'ref' && ref.targets
    ? { name: ref.name, targets: ref.targets }
    : undefined;
};

/** Prettier layout: one `| 'member'` per line, an array of the union in parentheses. */
const renderWrappedUnion = (
  head: string,
  values: string[],
  isArray: boolean,
  indent: string,
): string[] => {
  const members = values.map(
    (value: string) => `${indent}${INDENT}| ${quote(value)}`,
  );

  return isArray
    ? [`${head} (`, ...members, `${indent})[];`]
    : [
        head,
        ...members.map((member: string, index: number) =>
          index === members.length - 1 ? `${member};` : member,
        ),
      ];
};

const renderProperty = (
  property: PropertyModel,
  indent: string,
  width: number,
): string => {
  const head = `${indent}${property.name}${property.required ? '' : '?'}:`;
  const single = `${head} ${renderType(property.type, indent, width)};`;
  const values = unionOf(property.type);
  const targeted = targetsOf(property.type);

  return [
    ...renderDoc(property.description, indent),
    ...(values && single.length > width
      ? renderWrappedUnion(head, values, property.type.kind === 'array', indent)
      : targeted && single.length > width
      ? [
          `${head} ${targeted.name}<`,
          ...targeted.targets.map(
            (target: string) => `${indent}${INDENT}| ${quote(target)}`,
          ),
          `${indent}>${property.type.kind === 'array' ? '[]' : ''};`,
        ]
      : [single]),
  ].join('\n');
};

const renderProperties = (
  properties: PropertyModel[],
  indent: string,
  width: number,
): string =>
  properties
    .map((property: PropertyModel) => renderProperty(property, indent, width))
    .join('\n\n');

/**
 * Type-only imports keep mutually recursive types (Reference <-> Identifier)
 * from creating a runtime cycle.
 */
const renderImports = (names: string[]): string[] =>
  names.length === 0
    ? []
    : [
        ...names.map(
          (name: string) => `import type { ${name} } from './${name}';`,
        ),
        '',
      ];

const renderBody = (model: DefinitionModel, width: number): string[] =>
  !model.unionOf && model.properties.length === 0
    ? // An empty interface would accept any non-null value; this is "no keys".
      [`export type ${model.name} = Record<string, never>;`]
    : model.unionOf && model.unionOf.length === 0
    ? [`export type ${model.name} = never;`]
    : model.unionOf
    ? [
        `export type ${model.name} =`,
        ...model.unionOf.map(
          (member: string, index: number, members: string[]) =>
            `${INDENT}| ${member}${index === members.length - 1 ? ';' : ''}`,
        ),
      ]
    : [
        `export interface ${model.name}${
          model.typeParameter
            ? `<${model.typeParameter.name} extends ${
                model.typeParameter.bound
              } = ${model.typeParameter.fallback ?? model.typeParameter.bound}>`
            : ''
        } {`,
        ...(model.typeParameter?.brand
          ? [
              `${INDENT}/** Not in the JSON and never set: it only carries the allowed targets in the type. */`,
              `${INDENT}[${BRAND}]?: ${model.typeParameter.name};`,
              '',
            ]
          : []),
        renderProperties(model.properties, INDENT, width),
        '}',
      ];

/** Renders the TypeScript source for one definition. Pure; no I/O. */
export const emitDefinition = (
  model: DefinitionModel,
  { lineWidth = DEFAULT_LINE_WIDTH }: EmitOptions = {},
): string =>
  [
    ...renderImports(collectRefs(model)),
    ...(model.typeParameter?.brand
      ? [`declare const ${BRAND}: unique symbol;`, '']
      : []),
    ...renderDoc(model.description, ''),
    ...renderBody(model, lineWidth),
    '',
  ].join('\n');

/** File name, without extension, of the entry point of a release. */
export const INDEX_NAME = 'index';

/** File name, without extension, of the datatypes of a bundled release. */
export const DATATYPES_NAME = 'datatypes';

/** File name, without extension, of the entry point that also has `@types/fhir`'s names. */
export const COMPAT_NAME = 'compat';

/** Names the entry point declares itself, which no generated type may have. */
export const INDEX_HELPERS = ['ResourceType', 'ExtractResource'];

/**
 * Renders the entry point of a release: every type under its own name, so one
 * import can name several (`import type { Patient, Observation } from
 * 'health-types/R4'`), and two helpers built on the resource union.
 * `export type { X } from` keeps it within TypeScript 4.9.
 */
export const emitIndex = (names: string[], resourceUnion?: string): string =>
  [
    ...(resourceUnion
      ? [`import type { ${resourceUnion} } from './${resourceUnion}';`, '']
      : []),
    ...names.map((name: string) => `export type { ${name} } from './${name}';`),
    ...(resourceUnion
      ? [
          '',
          "/** The name of every resource: `'Account' | 'ActivityDefinition' | ...`. */",
          `export type ResourceType = ${resourceUnion}['resourceType'];`,
          '',
          "/** The resource with the given name: `ExtractResource<'Patient'>` is `Patient`. */",
          `export type ExtractResource<K extends ResourceType> = Extract<`,
          `${INDENT}${resourceUnion},`,
          `${INDENT}{ resourceType: K }`,
          '>;',
        ]
      : []),
    '',
  ].join('\n');

/**
 * Renders the entry point for code written against `@types/fhir`: everything
 * the release's own entry point has, and each type that package names
 * differently under that name too (`ClaimItemDetailSubDetail` for
 * `Claim_SubDetail`). `import type * as fhir4 from 'health-types/R4/compat'`
 * then stands in for the `fhir4` namespace.
 */
export const emitCompat = (
  names: string[],
  aliases: Record<string, string>,
  resourceUnion?: string,
): string =>
  [
    emitIndex(names, resourceUnion),
    ...Object.entries(aliases).map(
      ([alias, target]: [string, string]) =>
        `export type { ${target} as ${alias} } from './${target}';`,
    ),
    '',
  ].join('\n');

/**
 * Renders a whole release as one file: every definition in `models`, without
 * imports, and the helpers of the entry point. The compiler then reads one
 * file for a release, not one per type, which is most of what a release costs
 * it. Pure; no I/O.
 */
export const emitBundle = (
  models: DefinitionModel[],
  resourceUnion?: string,
  { lineWidth = DEFAULT_LINE_WIDTH }: EmitOptions = {},
  shared: string[] = [],
): string =>
  [
    ...(shared.length > 0
      ? [
          'import type {',
          ...shared.map((name: string) => `${INDENT}${name},`),
          `} from './${DATATYPES_NAME}';`,
          '',
          `export * from './${DATATYPES_NAME}';`,
          '',
        ]
      : []),
    ...(models.some((model: DefinitionModel) => model.typeParameter?.brand)
      ? [`declare const ${BRAND}: unique symbol;`, '']
      : []),
    ...models.flatMap((model: DefinitionModel) => [
      ...renderDoc(model.description, ''),
      ...renderBody(model, lineWidth),
      '',
    ]),
    ...(resourceUnion
      ? [
          "/** The name of every resource: `'Account' | 'ActivityDefinition' | ...`. */",
          `export type ResourceType = ${resourceUnion}['resourceType'];`,
          '',
          "/** The resource with the given name: `ExtractResource<'Patient'>` is `Patient`. */",
          `export type ExtractResource<K extends ResourceType> = Extract<`,
          `${INDENT}${resourceUnion},`,
          `${INDENT}{ resourceType: K }`,
          '>;',
          '',
        ]
      : []),
  ].join('\n');

/** Renders the file of one type of a bundled release: its name, from the bundle. */
export const emitReexport = (name: string, from: string = INDEX_NAME): string =>
  `export type { ${name} } from './${from}';\n`;

/** Renders the `compat` entry point of a bundled release: the bundle, and each alias from it. */
export const emitBundleCompat = (aliases: Record<string, string>): string =>
  [
    `export * from './${INDEX_NAME}';`,
    ...Object.entries(aliases).map(
      ([alias, target]: [string, string]) =>
        `export type { ${target} as ${alias} } from './${INDEX_NAME}';`,
    ),
    '',
  ].join('\n');
