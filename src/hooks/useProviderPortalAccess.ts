import { useCallback, useEffect, useState } from "react";
import { berriesManagementService } from "../services/BerriesManagementService";
import { checkBerriesProviderAccess } from "../lib/berriesProviderAccess";

export function useRideProviderPortalAccess() {
  const [state, setState] = useState<any>({ loading: true, approved: false, provider: null, access: null, error: null });
  const refresh = useCallback(async () => {
    try {
      setState((s:any) => ({...s, loading:true, error:null}));
      const provider = await berriesManagementService.getCurrentRideProvider();
      if (!provider) return setState({ loading:false, approved:false, provider:null, access:null, error:null });
      const approved = String(provider.verification_status || provider.status || "").toLowerCase() === "approved" && provider.can_receive_jobs !== false;
      const access = await checkBerriesProviderAccess({ providerId: provider.id, serviceType: "ride" });
      setState({ loading:false, approved, provider, access, error:null });
    } catch (error:any) { setState({ loading:false, approved:false, provider:null, access:null, error:error?.message || "Access check failed" }); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  return {...state, refresh};
}

export function useTeacherPortalAccess() {
  const [state, setState] = useState<any>({ loading:true, approved:false, status:"loading", profile:null, error:null });
  const refresh = useCallback(async () => {
    try { setState((s:any)=>({...s,loading:true,error:null})); const next = await berriesManagementService.getTeacherApproval(); setState({loading:false,...next,error:null}); }
    catch(error:any){ setState({loading:false,approved:false,status:"error",profile:null,error:error?.message || "Access check failed"}); }
  },[]);
  useEffect(()=>{refresh();},[refresh]);
  return {...state,refresh};
}
