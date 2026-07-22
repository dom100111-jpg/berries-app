"""Wire RideStateEngine into useRideStore and TripService."""

def update_store():
    with open('src/store/useRideStore.ts', 'r') as f:
        content = f.read()

    changes = 0

    # 1. Update header and add engine import
    old = '// src/store/useRideStore.ts\n// ENTERPRISE EDITION v1.0 - Zustand State Machine with Strict Transitions\n// Production-ready. No invalid states. Full history. Rollback support.\n\nimport { create } from "zustand";\nimport { persist, createJSONStorage } from "zustand/middleware";\nimport AsyncStorage from "@react-native-async-storage/async-storage";\nimport { BerriesLatLng } from "../BerriesNavigation/NavigationTypes";'
    new = '// src/store/useRideStore.ts\n// ENTERPRISE EDITION v2.0 - Zustand State Machine powered by RideStateEngine\n// All transition validation delegates to the single-source-of-truth engine.\n\nimport { create } from "zustand";\nimport { persist, createJSONStorage } from "zustand/middleware";\nimport AsyncStorage from "@react-native-async-storage/async-storage";\nimport { BerriesLatLng } from "../BerriesNavigation/NavigationTypes";\nimport {\n  isValidTransition,\n  normalizeRidePhase,\n  isActive,\n} from "../services/RideStateEngine";'
    if old in content:
        content = content.replace(old, new)
        changes += 1
        print('[Store 1/5] Header + engine import updated')
    else:
        print('[Store 1/5] SKIP - not found')

    # 2. Update RideStatus type
    old = 'export type RideStatus =\n  | "idle"\n  | "searching"\n  | "accepted"\n  | "driver_to_pickup"\n  | "arrived"\n  | "picked_up"\n  | "driver_to_dropoff"\n  | "in_progress"\n  | "completed"\n  | "cancelled";'
    new = '// RideStatus mirrors RidePhase with legacy aliases preserved for persisted-state compatibility.\n// normalizeRidePhase() converts legacy values to canonical phases on load.\nexport type RideStatus =\n  | "idle"\n  | "searching"\n  | "accepted"\n  | "driver_to_pickup"\n  | "arrived"\n  | "picked_up"\n  | "driver_to_dropoff"\n  | "completed"\n  | "cancelled"\n  // Legacy aliases - normalized to canonical phases via normalizeRidePhase():\n  | "in_progress"\n  | "to_dropoff"\n  | "on_trip";'
    if old in content:
        content = content.replace(old, new)
        changes += 1
        print('[Store 2/5] RideStatus type updated')
    else:
        print('[Store 2/5] SKIP - not found')

    # 3. Replace ALLOWED_TRANSITIONS + isValidTransition with imports
    old = '// --- STATUS TRANSITION RULES ---\n\nconst ALLOWED_TRANSITIONS: Record<RideStatus, RideStatus[]> = {\n  idle: ["searching", "accepted"],\n  searching: ["idle", "accepted"],\n  accepted: ["driver_to_pickup", "cancelled"],\n  driver_to_pickup: ["arrived", "cancelled"],\n  arrived: ["picked_up", "cancelled"],\n  picked_up: ["driver_to_dropoff", "in_progress", "completed", "cancelled"],\n  driver_to_dropoff: ["completed", "cancelled"],\n  in_progress: ["driver_to_dropoff", "completed", "cancelled"],\n  completed: [],\n  cancelled: [],\n};\n\n// --- VALIDATION ---\n\nfunction isValidTransition(from: RideStatus, to: RideStatus): boolean {\n  const allowed = ALLOWED_TRANSITIONS[from] || [];\n  return allowed.includes(to);\n}'
    new = '// --- STATUS TRANSITION RULES ---\n// All transition rules are defined in RideStateEngine and imported above.\n// isValidTransition() and normalizeRidePhase() are the single source of truth.'
    if old in content:
        content = content.replace(old, new)
        changes += 1
        print('[Store 3/5] Removed local ALLOWED_TRANSITIONS + isValidTransition')
    else:
        print('[Store 3/5] SKIP - not found')

    # 4. Update setStatus to normalize + validate via engine
    old = '      setStatus: (status: RideStatus, note?: string) => {\n        const current = get();\n        const from = current.status;\n\n        // Validate transition\n        if (!isValidTransition(from, status)) {\n          console.warn(`Invalid state transition: ${from} → ${status}`);\n          return;\n        }'
    new = '      setStatus: (rawStatus: RideStatus, note?: string) => {\n        const current = get();\n        const from = current.status;\n        // Normalize legacy aliases (e.g. "in_progress" -> "driver_to_dropoff") before validation\n        const status = normalizeRidePhase(rawStatus) as RideStatus;\n\n        // Validate transition via engine (single source of truth)\n        if (!isValidTransition(from as any, status as any)) {\n          console.warn(`[RideStore] Invalid transition: ${from} -> ${status} (raw: ${rawStatus})`);\n          return;\n        }'
    if old in content:
        content = content.replace(old, new)
        changes += 1
        print('[Store 4/5] setStatus normalizes + validates via engine')
    else:
        print('[Store 4/5] SKIP - not found')

    # 5. Update setTrip to normalize on restore
    old = '      setTrip: (trip: RideTrip) => {\n        set((state) => ({\n          currentTrip: trip,\n          status: trip.status,\n          lastStatusUpdate: new Date().toISOString(),\n        }));\n      },'
    new = '      setTrip: (trip: RideTrip) => {\n        // Normalize status on restore (handles persisted legacy values)\n        const normalizedStatus = normalizeRidePhase(trip.status) as RideStatus;\n        set((state) => ({\n          currentTrip: { ...trip, status: normalizedStatus },\n          status: normalizedStatus,\n          lastStatusUpdate: new Date().toISOString(),\n        }));\n      },'
    if old in content:
        content = content.replace(old, new)
        changes += 1
        print('[Store 5/5] setTrip normalizes status on restore')
    else:
        print('[Store 5/5] SKIP - not found')

    if changes:
        with open('src/store/useRideStore.ts', 'w') as f:
            f.write(content)
        print(f'  Store done: {changes}/5 changes.\n')
    else:
        print('  Store: NO changes applied.\n')


def update_tripservice():
    with open('src/services/TripService.ts', 'r') as f:
        content = f.read()

    changes = 0

    # 1. Add engine imports
    old = 'import { BerriesLatLng } from "../BerriesNavigation/NavigationTypes";\nimport { getSocketInstance } from "./SocketService";\nimport { supabase } from "../lib/supabase";\nimport { useRideStore, RideStatus, RidePaymentMethod } from "../store/useRideStore";'
    new = 'import { BerriesLatLng } from "../BerriesNavigation/NavigationTypes";\nimport { getSocketInstance } from "./SocketService";\nimport { supabase } from "../lib/supabase";\nimport { useRideStore, RideStatus, RidePaymentMethod } from "../store/useRideStore";\nimport {\n  isValidTransition,\n  normalizeRidePhase,\n  getRideStateEngine,\n  getNextAction,\n  isTerminal,\n} from "./RideStateEngine";'
    if old in content:
        content = content.replace(old, new)
        changes += 1
        print('[TripService 1/6] Engine imports added')
    else:
        print('[TripService 1/6] SKIP - not found')

    # 2. Replace normalizeTripStatus helper
    old = 'function normalizeTripStatus(status?: string | null): TripStatus {\n  return String(status || "").toLowerCase().trim() as TripStatus;\n}'
    new = 'function normalizeTripStatus(status?: string | null): TripStatus {\n  // Delegate to engine normalizeRidePhase, then cast to TripStatus\n  return normalizeRidePhase(status) as TripStatus;\n}'
    if old in content:
        content = content.replace(old, new)
        changes += 1
        print('[TripService 2/6] normalizeTripStatus delegates to engine')
    else:
        print('[TripService 2/6] SKIP - not found')

    # 3. Replace updateTripStatus validation
    old = '    // Validate transition\n    const currentStatus = normalizeTripStatus(this.currentTrip.status);\n    const allowedTransitions: Record<TripStatus, TripStatus[]> = {\n      accepted: ["driver_to_pickup", "cancelled"],\n      driver_to_pickup: ["arrived", "cancelled"],\n      arrived: ["picked_up", "cancelled"],\n      picked_up: ["in_progress", "driver_to_dropoff", "completed", "cancelled"],\n      in_progress: ["driver_to_dropoff", "completed", "cancelled"],\n      driver_to_dropoff: ["completed", "cancelled"],\n      completed: [],\n      cancelled: [],\n    };\n\n    const allowed = allowedTransitions[currentStatus] || [];\n    if (!allowed.includes(status)) {\n      throw new Error(`Invalid transition: ${currentStatus} -> ${status}`);\n    }'
    new = '    // Validate transition via engine (single source of truth)\n    const currentStatus = normalizeTripStatus(this.currentTrip.status);\n\n    if (!isValidTransition(currentStatus, status)) {\n      throw new Error(`Invalid transition: ${currentStatus} -> ${status}`);\n    }\n\n    // Run the engine transition (notifies all subscribers)\n    const engine = getRideStateEngine();\n    if (!engine.transition(status as any, note)) {\n      throw new Error(`Engine rejected transition: ${currentStatus} -> ${status}`);\n    }'
    if old in content:
        content = content.replace(old, new)
        changes += 1
        print('[TripService 3/6] updateTripStatus validates via engine + calls engine.transition()')
    else:
        print('[TripService 3/6] SKIP - not found')

    # 4. Replace isActiveTripStatus
    old = 'function isActiveTripStatus(status: TripStatus): boolean {\n  return status !== "completed" && status !== "cancelled";\n}'
    new = 'function isActiveTripStatus(status: TripStatus): boolean {\n  return !isTerminal(status);\n}'
    if old in content:
        content = content.replace(old, new)
        changes += 1
        print('[TripService 4/6] isActiveTripStatus delegates to engine')
    else:
        print('[TripService 4/6] SKIP - not found')

    # 5. Update recalculateETA destination logic
    old = '      const destination = this.currentTrip.status === "picked_up" || \n                          this.currentTrip.status === "in_progress" ||\n                          this.currentTrip.status === "driver_to_dropoff"\n                          ? this.currentTrip.dropoffLocation \n                          : this.currentTrip.pickupLocation;'
    new = '      const phase = normalizeRidePhase(this.currentTrip.status);\n      const destination = (phase === "picked_up" || phase === "driver_to_dropoff")\n                          ? this.currentTrip.dropoffLocation \n                          : this.currentTrip.pickupLocation;'
    if old in content:
        content = content.replace(old, new)
        changes += 1
        print('[TripService 5/6] recalculateETA uses normalizeRidePhase')
    else:
        print('[TripService 5/6] SKIP - not found')

    # 6. Replace mapTripStatusToRideRequestStatus
    old = 'function mapTripStatusToRideRequestStatus(status: TripStatus): string {\n  const map: Record<TripStatus, string> = {\n    accepted: "accepted",\n    driver_to_pickup: "driver_to_pickup",\n    arrived: "arrived",\n    picked_up: "picked_up",\n    in_progress: "in_progress",\n    driver_to_dropoff: "to_dropoff",\n    completed: "completed",\n    cancelled: "cancelled",\n  };\n  return map[status] || "open";\n}'
    new = 'function mapTripStatusToRideRequestStatus(status: TripStatus): string {\n  // Delegate to engine: returns canonical phase string for ride_requests table\n  return normalizeRidePhase(status);\n}'
    if old in content:
        content = content.replace(old, new)
        changes += 1
        print('[TripService 6/6] mapTripStatusToRideRequestStatus delegates to engine')
    else:
        print('[TripService 6/6] SKIP - not found')

    if changes:
        with open('src/services/TripService.ts', 'w') as f:
            f.write(content)
        print(f'  TripService done: {changes}/6 changes.')
    else:
        print('  TripService: NO changes applied.')


if __name__ == '__main__':
    update_store()
    update_tripservice()
    print()
    print('Wiring complete.')
