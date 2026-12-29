import { Alignment, alignProperties } from './alignment';
import { flattenDefinition } from './inherit';
import { DefinitionModel, PropertyModel, TypeModel } from './types';

/** The subset of JSON Schema keywords used by the HL7 R4+ schemas. */
export interface SchemaNode {
  description?: string;
  type?: string;
  enum?: string[];
  const?: unknown;
  $ref?: string;
  items?: SchemaNode;
  properties?: Record<string, SchemaNode>;
  required?: string[];
  oneOf?: SchemaNode[];
  allOf?: SchemaNode[];
}

export type Definitions = Record<string, SchemaNode>;

const PRIMITIVE_TYPES: Record<string, 'string' | 'number' | 'boolean'> = {
  string: 'string',
  number: 'number',
  integer: 'number',
  boolean: 'boolean',
};

/**
 * FHIR primitives the schema gives no JSON type: `xhtml` is just a
 * description, but its value is a string of escaped XHTML.
 */
const UNTYPED_PRIMITIVES: Record<string, 'string'> = { xhtml: 'string' };

/**
 * FHIR primitives such as `date` or `code` are plain JSON types plus a
 * pattern. Returns the TypeScript primitive, or undefined for object types.
 */
export const primitiveOf = (
  name: string,
  node: SchemaNode,
): 'string' | 'number' | 'boolean' | undefined =>
  name in UNTYPED_PRIMITIVES
    ? UNTYPED_PRIMITIVES[name]
    : !node.properties && node.type !== undefined
    ? PRIMITIVE_TYPES[node.type]
    : undefined;

/** `_birthDate` style properties carry the id and extensions of a primitive. */
const isPrimitiveExtension = (propertyName: string): boolean =>
  propertyName.startsWith('_');

/** Primitives that carry no extensions: element ids, and the XHTML of a narrative. */
const isExtensible = (definition: string, propertyName: string): boolean =>
  propertyName !== 'id' && `${definition}.${propertyName}` !== 'Narrative.div';

/** The required `resourceType` of a base such as `Resource`: JSON's discriminator, not an element. */
const isOpenDiscriminator = (property: PropertyModel): boolean =>
  property.name === 'resourceType' &&
  property.required &&
  property.type.kind === 'primitive';

const isPrimitiveType = (type: TypeModel): boolean =>
  type.kind === 'primitive' ||
  (type.kind === 'array' && isPrimitiveType(type.item));

/**
 * HL7's schemas define a `_name` for most primitives but leave it out for
 * others (every `canonical`: `StructureDefinition.baseDefinition`,
 * `Meta.profile`, ...), although the specification allows extensions on them
 * and official examples use them. Adds the missing ones, in the same shape.
 */
const withMissingPrimitiveExtensions = (
  properties: PropertyModel[],
  definition: string,
  definitions: Definitions,
): PropertyModel[] => {
  if (!definitions.Element) return properties;

  const names = new Set(
    properties.map((property: PropertyModel) => property.name),
  );

  return properties.flatMap((property: PropertyModel) => {
    if (
      isPrimitiveExtension(property.name) ||
      names.has(`_${property.name}`) ||
      !isPrimitiveType(property.type) ||
      !isExtensible(definition, property.name) ||
      isOpenDiscriminator(property)
    ) {
      return [property];
    }

    const element: TypeModel = { kind: 'ref', name: 'Element' };

    return [
      property,
      {
        name: `_${property.name}`,
        description: `Extensions for ${property.name}`,
        required: false,
        type:
          property.type.kind === 'array'
            ? { kind: 'array', item: element, nullableItems: true }
            : element,
      },
    ];
  });
};

const buildType = (
  node: SchemaNode,
  path: string,
  definitions: Definitions,
): TypeModel => {
  if (node.$ref) {
    const name = node.$ref.split('/').pop() as string;
    const target = definitions[name];

    if (!target) {
      throw new Error(`Unresolved $ref "${node.$ref}" at ${path}`);
    }

    const primitive = primitiveOf(name, target);

    return primitive
      ? { kind: 'primitive', name: primitive }
      : { kind: 'ref', name };
  }

  if (node.type === 'array') {
    if (!node.items) {
      throw new Error(`Array without items at ${path}`);
    }

    // STU3 sometimes puts the enum on the array node: it constrains the items.
    if (node.enum && (node.items.enum || node.items.$ref)) {
      throw new Error(
        `Unsupported enum on an array of constrained items at ${path}`,
      );
    }

    const items = node.enum ? { ...node.items, enum: node.enum } : node.items;

    return { kind: 'array', item: buildType(items, `${path}[]`, definitions) };
  }

  if (node.const !== undefined) {
    if (typeof node.const !== 'string') {
      throw new Error(`Unsupported non-string const at ${path}`);
    }

    return { kind: 'literal', values: [node.const] };
  }

  if (node.enum) {
    return { kind: 'literal', values: node.enum };
  }

  if (node.properties) {
    return {
      kind: 'object',
      properties: buildProperties(node, path, definitions),
    };
  }

  if (node.type && node.type in PRIMITIVE_TYPES) {
    return { kind: 'primitive', name: PRIMITIVE_TYPES[node.type] };
  }

  throw new Error(`Unsupported schema at ${path}`);
};

const buildProperties = (
  node: SchemaNode,
  path: string,
  definitions: Definitions,
): PropertyModel[] => {
  const required = new Set(node.required ?? []);

  return Object.entries(node.properties ?? {}).map(
    ([name, property]: [string, SchemaNode]) => {
      const type = buildType(property, `${path}.${name}`, definitions);

      return {
        name,
        description: property.description,
        required: required.has(name),
        // In an array of primitives an entry with a value but no extension has
        // a null in the matching `_name` array, which HL7's schema forbids.
        type:
          isPrimitiveExtension(name) && type.kind === 'array'
            ? { ...type, nullableItems: true }
            : type,
      };
    },
  );
};

const refName = (ref: string): string => ref.split('/').pop() as string;

interface UnionRoles {
  /** Definitions another definition inherits from (`allOf` with a `$ref`). */
  bases: ReadonlySet<string>;
  /** Definitions a `oneOf` union such as `ResourceList` lists. */
  members: ReadonlySet<string>;
}

const rolesCache = new WeakMap<Definitions, UnionRoles>();

const unionRoles = (definitions: Definitions): UnionRoles => {
  let roles = rolesCache.get(definitions);

  if (!roles) {
    const refsOf = (nodes: SchemaNode[] | undefined): string[] =>
      (nodes ?? [])
        .filter((node: SchemaNode) => node.$ref)
        .map((node: SchemaNode) => refName(node.$ref as string));
    const all = Object.values(definitions);

    roles = {
      bases: new Set(all.flatMap((node: SchemaNode) => refsOf(node.allOf))),
      members: new Set(all.flatMap((node: SchemaNode) => refsOf(node.oneOf))),
    };
    rolesCache.set(definitions, roles);
  }

  return roles;
};

/**
 * STU3's schema lists the abstract `Resource` and `DomainResource` in
 * `ResourceList`: no instance has those types, and a member without a
 * `resourceType` stops TypeScript from narrowing the union.
 */
const isAbstractBase = (name: string, definitions: Definitions): boolean =>
  unionRoles(definitions).bases.has(name);

/**
 * STU3's schema forgets `resourceType` on `Parameters`. A concrete member of
 * the resource union gets the discriminator every other resource has.
 */
const withDiscriminator = (
  name: string,
  flat: { properties: Record<string, SchemaNode>; required: string[] },
  definitions: Definitions,
): { properties: Record<string, SchemaNode>; required: string[] } =>
  flat.properties.resourceType ||
  !unionRoles(definitions).members.has(name) ||
  isAbstractBase(name, definitions)
    ? flat
    : {
        properties: {
          resourceType: {
            description: `This is a ${name} resource`,
            type: 'string',
            enum: [name],
          },
          ...flat.properties,
        },
        required: ['resourceType', ...flat.required],
      };

/**
 * Only unions of other generated types are supported (HL7's `ResourceList`).
 * Each member is listed once, and abstract bases are left out.
 */
const buildUnionMembers = (
  members: SchemaNode[],
  name: string,
  definitions: Definitions,
): string[] => [
  ...new Set(
    members
      .map((member: SchemaNode, index: number) => {
        const type = buildType(member, `${name}.oneOf[${index}]`, definitions);

        if (type.kind !== 'ref') {
          throw new Error(
            `Unsupported oneOf member at ${name}.oneOf[${index}]`,
          );
        }

        return type.name;
      })
      .filter((member: string) => !isAbstractBase(member, definitions))
      .sort(),
  ),
];

/** Allowed codes per `Definition.property` (see bindings.ts). */
export type CodeBindings = ReadonlyMap<string, string[]>;

/**
 * Turns a plain string (or array of strings) into a union of the allowed
 * codes. A property that already is a union keeps it: the schema's own enum
 * wins, and the derived list only fills gaps.
 */
const applyBinding = (
  property: PropertyModel,
  codes: string[],
): PropertyModel => {
  const { type } = property;

  if (type.kind === 'primitive' && type.name === 'string') {
    return { ...property, type: { kind: 'literal', values: codes } };
  }

  if (
    type.kind === 'array' &&
    type.item.kind === 'primitive' &&
    type.item.name === 'string'
  ) {
    return {
      ...property,
      type: { kind: 'array', item: { kind: 'literal', values: codes } },
    };
  }

  return property;
};

/**
 * Back to a plain string (or array of strings): the schema lists codes for a
 * field whose binding the specification leaves open to other codes. A single
 * constant, such as the `resourceType` discriminator, is not a code list.
 */
const widen = (type: TypeModel): TypeModel =>
  type.kind === 'literal' && type.values.length > 1
    ? { kind: 'primitive', name: 'string' }
    : type.kind === 'array'
    ? { ...type, item: widen(type.item) }
    : type;

/**
 * The discriminator is a single constant ('Patient'). A field that merely is
 * called `resourceType` and allows many values (ExampleScenario instances use
 * one that names any resource) is an ordinary field.
 */
const isDiscriminator = (property: PropertyModel): boolean =>
  property.name === 'resourceType' &&
  property.type.kind === 'literal' &&
  property.type.values.length === 1;

/**
 * Keeps the `resourceType` discriminator (a literal such as 'Patient')
 * leading whatever order inheritance produced. A plain string field that
 * happens to be called `resourceType` stays where the schema put it.
 */
const resourceTypeFirst = (properties: PropertyModel[]): PropertyModel[] => [
  ...properties.filter(isDiscriminator),
  ...properties.filter((property: PropertyModel) => !isDiscriminator(property)),
];

const alignedProperties = (
  properties: PropertyModel[],
  definition: string,
  alignment?: Alignment,
): PropertyModel[] =>
  alignment
    ? alignProperties(definition, properties, alignment).properties
    : properties;

const RESOURCE_PARAMETER = 'T';

/** The resource union a `Bundle_Entry.resource` refers to, if the release has both. */
export const entryResourceUnion = (
  definitions: Definitions,
): string | undefined => {
  const entry = definitions.Bundle_Entry;
  const node = entry && flattenDefinition('Bundle_Entry', definitions);
  const ref = node?.properties.resource?.$ref;
  const union = ref && refName(ref);

  return union && definitions[union]?.oneOf ? union : undefined;
};

/**
 * `Bundle<T>` and `Bundle_Entry<T>`: a search for patients returns a
 * `Bundle<Patient>`, whose entries need no narrowing. `T` defaults to the
 * whole resource union, so the plain names keep their meaning.
 */
const withResourceParameter = (
  model: DefinitionModel,
  definitions: Definitions,
): DefinitionModel => {
  const union = entryResourceUnion(definitions);

  if (!union || (model.name !== 'Bundle' && model.name !== 'Bundle_Entry')) {
    return model;
  }

  return {
    ...model,
    typeParameter: { name: RESOURCE_PARAMETER, bound: union },
    properties: model.properties.map((property: PropertyModel) => {
      const { type } = property;

      if (
        model.name === 'Bundle_Entry' &&
        property.name === 'resource' &&
        type.kind === 'ref'
      ) {
        return {
          ...property,
          type: { ...type, asParameter: RESOURCE_PARAMETER },
        };
      }

      if (
        model.name === 'Bundle' &&
        property.name === 'entry' &&
        type.kind === 'array' &&
        type.item.kind === 'ref' &&
        type.item.name === 'Bundle_Entry'
      ) {
        return {
          ...property,
          type: {
            ...type,
            item: { ...type.item, typeArgument: RESOURCE_PARAMETER },
          },
        };
      }

      return property;
    }),
  };
};

const REFERENCE = 'Reference';

/** Names the targets on a `Reference`, or on an array of them. */
const withTargets = (type: TypeModel, targets: string[]): TypeModel =>
  type.kind === 'ref' && type.name === REFERENCE
    ? { ...type, targets }
    : type.kind === 'array'
    ? { ...type, item: withTargets(type.item, targets) }
    : type;

/** Converts one named schema definition into the model the emitter reads. */
export interface ModelOptions {
  /** Turns string properties with a required value set into unions of its codes. */
  bindings?: CodeBindings;
  /**
   * `Definition.property` keys whose schema enum is dropped, because the
   * specification's binding allows codes outside it.
   */
  open?: ReadonlySet<string>;
  /**
   * Resource names per `Definition.property` that holds a reference: the
   * property becomes `Reference<'Patient' | 'Group'>`, and `Reference` takes
   * the names as a type parameter.
   */
  references?: ReadonlyMap<string, string[]>;
  /**
   * `Definition.property` keys the specification requires. A property is
   * required when this or the schema's own `required` list says so.
   */
  required?: ReadonlySet<string>;
  /** Keeps the properties the specification lists and renames HL7's profile-named keys. */
  alignment?: Alignment;
}

export const buildDefinitionModel = (
  name: string,
  definitions: Definitions,
  { bindings, open, references, required, alignment }: ModelOptions = {},
): DefinitionModel => {
  const node = definitions[name];

  if (!node) {
    throw new Error(`Unknown definition "${name}"`);
  }

  if (node.oneOf) {
    return {
      name,
      description: node.description,
      properties: [],
      unionOf: buildUnionMembers(node.oneOf, name, definitions),
    };
  }

  if (!node.properties && !node.allOf) {
    // Emitting an empty interface would silently accept any value.
    throw new Error(`Definition "${name}" has no properties, type or oneOf`);
  }

  const inherited = flattenDefinition(name, definitions);
  const flat = {
    ...inherited,
    ...withDiscriminator(name, inherited, definitions),
  };

  return withResourceParameter(
    {
      name,
      ...(references && name === REFERENCE
        ? {
            typeParameter: {
              name: RESOURCE_PARAMETER,
              bound: 'string',
              // `any`, so a plain `Reference` goes wherever a typed one is expected, and back.
              fallback: 'any',
              brand: true,
            },
          }
        : {}),
      description: flat.description,
      properties: resourceTypeFirst(
        alignedProperties(
          withMissingPrimitiveExtensions(
            buildProperties(
              { properties: flat.properties, required: flat.required },
              name,
              definitions,
            ),
            name,
            definitions,
          ),
          name,
          alignment,
        ).map((property: PropertyModel) => {
          const key = `${name}.${property.name}`;
          const codes = bindings?.get(key);
          const bound = open?.has(key)
            ? { ...property, type: widen(property.type) }
            : codes
            ? applyBinding(property, codes)
            : property;

          const targets = references?.get(key);
          const typed = targets
            ? { ...bound, type: withTargets(bound.type, targets) }
            : bound;

          return required?.has(key) ? { ...typed, required: true } : typed;
        }),
      ),
    },
    definitions,
  );
};

/** Names of the definitions that become their own generated file. */
export const objectDefinitionNames = (definitions: Definitions): string[] =>
  Object.keys(definitions).filter(
    (name: string) => !primitiveOf(name, definitions[name]),
  );
