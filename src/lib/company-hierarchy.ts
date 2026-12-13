import { Company } from "./types";

/**
 * Mengembalikan seluruh ID anak/cucu perusahaan dari sebuah perusahaan induk.
 */
export function getDescendantCompanyIds(
  companies: Company[],
  rootCompanyId: string
): string[] {
  const result: string[] = [];
  const visited = new Set<string>([rootCompanyId]);
  const queue: string[] = [rootCompanyId];

  while (queue.length > 0) {
    const currentId = queue.shift()!;
    for (const co of companies) {
      if (co.deleted_at) continue;
      if (co.parent_company_id === currentId && !visited.has(co.id)) {
        visited.add(co.id);
        result.push(co.id);
        queue.push(co.id);
      }
    }
  }

  return result;
}

/**
 * Mengembalikan Set ID perusahaan itu sendiri ditambah seluruh sub-perusahaannya.
 */
export function getCompanyScopeIds(
  companies: Company[],
  companyId: string
): Set<string> {
  return new Set([companyId, ...getDescendantCompanyIds(companies, companyId)]);
}

/**
 * Mencegah relasi induk-anak membentuk siklus (A -> B -> A).
 */
export function wouldCreateHierarchyCycle(
  companies: Company[],
  companyId: string,
  candidateParentId: string | null | undefined
): boolean {
  if (!candidateParentId) return false;
  if (candidateParentId === companyId) return true;
  const descendants = getDescendantCompanyIds(companies, companyId);
  return descendants.includes(candidateParentId);
}

export function getChildCompanies(
  companies: Company[],
  parentId: string
): Company[] {
  return companies.filter(
    (c) => !c.deleted_at && c.parent_company_id === parentId
  );
}

export function getParentCompany(
  companies: Company[],
  company: Company
): Company | null {
  if (!company.parent_company_id) return null;
  return (
    companies.find(
      (c) => !c.deleted_at && c.id === company.parent_company_id
    ) ?? null
  );
}
