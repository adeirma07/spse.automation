/** Explicit business codes required by auto-create; keep SBU and KBLI distinct. */
export function loadRequiredClassifications(environment = process.env) {
  const parse = (key, source, pattern) => {
    const raw = environment[key]?.trim();
    if (!raw) return [];
    const codes = [...new Set(raw.split(',').map(code => code.trim().toUpperCase()).filter(Boolean))];
    return codes.map(code => {
      if (!pattern.test(code)) throw new Error(`${key}: kode ${code} tidak valid.`);
      return {
        source,
        query: code,
        classification: new RegExp(`\\b${code}\\b`, 'i'),
        code
      };
    });
  };
  return [
    ...parse('SPSE_FLOW3_KBLI_CODES', 'KBLI', /^\d{5}$/),
    ...parse('SPSE_FLOW3_SBU_CODES', 'SBU', /^[A-Z]{2}\d{3}$/),
  ];
}
