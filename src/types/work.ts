export type WorkRole = "ceo" | "director" | "manager" | "staff" | null;

export type WorkMembership = {
  companyId: string | null;
  departmentId: string | null;
  role: WorkRole;
};
