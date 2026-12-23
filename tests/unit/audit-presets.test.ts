import { describe, expect, it } from 'vitest';
import { auditConfigInputSchema } from 'audit-engine';
import { configToSchema, getUseCasePresets, schemaToConfig } from '../../apps/web/src/components/AuditBuilder';
import type { AuditConfigInput } from '../../apps/web/src/types';

describe('audit use-case presets', () => {
  for (const preset of getUseCasePresets()) {
    it(`${preset.id} builds a valid engine config and round-trips through the form`, () => {
      const built = schemaToConfig(preset.schema);
      expect(built.error).toBeUndefined();
      const parsed = auditConfigInputSchema.safeParse(built.config);
      expect(parsed.success, JSON.stringify(parsed.error?.issues)).toBe(true);

      const back = configToSchema(built.config as AuditConfigInput);
      expect(back).not.toBeNull();
      expect(schemaToConfig(back!).config).toEqual(built.config);
    });
  }

  it('reports undefined fields in cross-checks', () => {
    const built = schemaToConfig({ fields: [{ name: 'a', type: 'number' }], crossChecks: [{ left: 'a', op: '>', right: 'b' }] });
    expect(built.error).toMatch(/"b" is not defined/);
  });
});
