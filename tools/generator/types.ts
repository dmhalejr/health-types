/** Version-independent description of one FHIR type, read by the emitter. */
export interface DefinitionModel {
  name: string;
  description?: string;
  properties: PropertyModel[];
  /**
   * Set for union definitions such as `ResourceList` (a schema `oneOf`): the
   * names of the member types. Such a definition has no properties.
   */
  unionOf?: string[];
  /**
   * Makes the interface generic: `Bundle<T extends ResourceList = ResourceList>`.
   * The default keeps the plain name meaning what it meant without the parameter.
   */
  typeParameter?: {
    name: string;
    bound: string;
    /** What the plain name means; the bound when left out. */
    fallback?: string;
    /**
     * Declares an optional property under a symbol nobody can name, typed as
     * the parameter. No JSON has it; it is what makes `Reference<'Patient'>`
     * and `Reference<'Group'>` different types.
     */
    brand?: boolean;
  };
}

export interface PropertyModel {
  name: string;
  description?: string;
  /** True only when the schema lists the property in `required`. */
  required: boolean;
  type: TypeModel;
}

export type TypeModel =
  | { kind: 'primitive'; name: 'string' | 'number' | 'boolean' }
  /** A union of string literals; a single value is a constant. */
  | { kind: 'literal'; values: string[] }
  /** `nullableItems`: entries may be null, as FHIR JSON writes placeholders in primitive arrays. */
  | { kind: 'array'; item: TypeModel; nullableItems?: boolean }
  | { kind: 'object'; properties: PropertyModel[] }
  /** Reference to another generated type, by definition name. */
  | {
      kind: 'ref';
      name: string;
      /** Written as this type parameter of the owning interface instead of the name. */
      asParameter?: string;
      /** Passed on to the referenced generic type: `Bundle_Entry<T>`. */
      typeArgument?: string;
      /** Resource names passed on as a union of literals: `Reference<'Patient' | 'Group'>`. */
      targets?: string[];
    };
