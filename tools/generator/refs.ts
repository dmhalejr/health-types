import { DefinitionModel, TypeModel } from './types';

const typeRefs = (type: TypeModel): string[] => {
  switch (type.kind) {
    case 'ref':
      return [type.name];
    case 'array':
      return typeRefs(type.item);
    case 'object':
      return type.properties.flatMap((property) => typeRefs(property.type));
    default:
      return [];
  }
};

/**
 * Names of the other generated types a definition refers to: unique, sorted,
 * and never the definition itself (a self-reference needs no import).
 */
export const collectRefs = (model: DefinitionModel): string[] =>
  [
    ...new Set([
      ...(model.unionOf ?? []),
      // A branded parameter is bound by a built-in type (`string`), not a generated one.
      ...(model.typeParameter && !model.typeParameter.brand
        ? [model.typeParameter.bound]
        : []),
      ...model.properties.flatMap((property) => typeRefs(property.type)),
    ]),
  ]
    .filter((name: string) => name !== model.name)
    .sort();
