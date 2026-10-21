(function(root) {
  function parseSqliteDate(value) {
    if (value instanceof Date) return new Date(value.getTime());
    if (typeof value !== 'string' || !value.trim()) return new Date(NaN);
    let text=value.trim().replace(' ','T');
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) text+='T00:00:00';
    if (!/(?:Z|[+-]\d{2}:?\d{2})$/i.test(text)) text+='Z';
    return new Date(text);
  }
  root.parseSqliteDate=parseSqliteDate;
})(globalThis);
