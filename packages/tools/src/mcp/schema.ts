import { z } from 'zod';

/** Convert an MCP/JSON-Schema input schema into a Zod schema (nested objects/arrays supported). */
export function jsonSchemaToZod(schema: Record<string, unknown>): z.ZodType<unknown> {
  const type = typeof schema['type'] === 'string' ? schema['type'] : 'object';
  const enums = Array.isArray(schema['enum']) ? (schema['enum'] as unknown[]) : undefined;
  let result: z.ZodType<unknown>;
  if (enums !== undefined && enums.length > 0) {
    result = z.enum(enums.map(String) as [string, ...string[]]);
  } else if (type === 'object') {
    const properties = (
      typeof schema['properties'] === 'object' && schema['properties'] !== null
        ? schema['properties']
        : {}
    ) as Record<string, Record<string, unknown>>;
    const required = Array.isArray(schema['required']) ? (schema['required'] as string[]) : [];
    const shape: Record<string, z.ZodType<unknown>> = {};
    for (const [key, value] of Object.entries(properties)) {
      shape[key] = required.includes(key)
        ? jsonSchemaToZod(value)
        : jsonSchemaToZod(value).optional();
    }
    result = z.object(shape).passthrough();
  } else if (type === 'array') {
    const items =
      typeof schema['items'] === 'object' && schema['items'] !== null
        ? (schema['items'] as Record<string, unknown>)
        : {};
    result = z.array(jsonSchemaToZod(items));
  } else if (type === 'number' || type === 'integer') {
    result = z.number();
  } else if (type === 'boolean') {
    result = z.boolean();
  } else {
    result = z.string();
  }
  const description = typeof schema['description'] === 'string' ? schema['description'] : undefined;
  return description === undefined ? result : result.describe(description);
}
