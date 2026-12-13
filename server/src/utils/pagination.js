export function parsePagination(query = {}) {
  const page = Math.max(1, Number.parseInt(query.page || '1', 10) || 1);
  const pageSize = Math.min(50, Math.max(1, Number.parseInt(query.pageSize || '10', 10) || 10));
  return { page, pageSize, offset: (page - 1) * pageSize };
}

export function buildMeta(total, page, pageSize) {
  const totalNumber = Number(total || 0);
  return {
    total: totalNumber,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(totalNumber / pageSize))
  };
}
