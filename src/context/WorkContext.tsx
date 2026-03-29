import React, { createContext, useContext, useMemo, useState } from "react";

type WorkContextValue = {
  companyId: string | null;
  setCompanyId: (value: string | null) => void;
};

const WorkContext = createContext<WorkContextValue | undefined>(undefined);

export function WorkProvider({ children }: { children: React.ReactNode }) {
  const [companyId, setCompanyId] = useState<string | null>(null);

  const value = useMemo(() => ({ companyId, setCompanyId }), [companyId]);

  return <WorkContext.Provider value={value}>{children}</WorkContext.Provider>;
}

export function useWorkContext() {
  const context = useContext(WorkContext);
  if (!context) {
    throw new Error("useWorkContext must be used inside WorkProvider");
  }
  return context;
}
