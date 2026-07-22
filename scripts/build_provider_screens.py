"#!/usr/bin/env python3
\"\"\"Build all remaining provider registration screens, SQL migration, and wiring."""
import os

base = "app/company-stack/berries-services"

# ── Ensure directories exist ──
services = ["electrician", "cleaning", "mechanic", "gardening", "nursing", "babysitting", "delivery"]
for svc in services:
    d = f"{base}/{svc}/provider"
    os.makedirs(d, exist_ok=True)
    print(f"Created dir: {d}")

print("\\nAll directories ready.")
"
