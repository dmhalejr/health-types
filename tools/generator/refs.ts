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

/** The resource a name belongs to: `Patient` for `Patient_Contact`. */
const familyOf = (name: string): string => name.split('_')[0];

/**
 * Names of the types no resource owns and that refer to no resource: the
 * datatypes (`HumanName`, `Extension`, `Timing_Repeat`). They can be one file
 * that the rest of a release imports and that imports nothing. Sorted; empty
 * without a resource union.
 */
export const sharedNames = (
  models: DefinitionModel[],
  resourceUnion?: string,
): string[] => {
  const union = models.find(
    (model: DefinitionModel) => model.name === resourceUnion,
  );

  if (!union) return [];

  const owners = new Set([union.name, ...(union.unionOf ?? [])]);
  const refs = new Map(
    models.map((model: DefinitionModel): [string, string[]] => [
      model.name,
      collectRefs(model),
    ]),
  );
  // Drops what refers outside the set until nothing does (STU3 `DomainResource`).
  const settle = (names: string[]): string[] => {
    const kept = new Set(names);
    const next = names.filter((name: string) =>
      (refs.get(name) ?? []).every((ref: string) => kept.has(ref)),
    );

    return next.length === names.length ? names : settle(next);
  };

  return settle(
    models
      .map((model: DefinitionModel) => model.name)
      .filter((name: string) => !owners.has(familyOf(name))),
  ).sort();
};
