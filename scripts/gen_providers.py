"#!/usr/bin/env python3
import os

BASE = \"app/company-stack/berries-services\"

SERVICES = {
    \"electrician\": {\"title\": \"Electrician\", \"icon\": \"lightning-bolt\", \"color\": \"#7c3aed\"},
    \"cleaning\": {\"title\": \"Cleaner\", \"icon\": \"broom\", \"color\": \"#f59e0b\"},
    \"mechanic\": {\"title\": \"Mechanic\", \"icon\": \"wrench\", \"color\": \"#8b5cf6\"},
    \"gardening\": {\"title\": \"Gardener\", \"icon\": \"flower\", \"color\": \"#22c55e\"},
    \"nursing\": {\"title\": \"Nurse\", \"icon\": \"stethoscope\", \"color\": \"#ef4444\"},
    \"babysitting\": {\"title\": \"Babysitter\", \"icon\": \"baby-face\", \"color\": \"#f59e0b\"},
    \"delivery\": {\"title\": \"Delivery Driver\", \"icon\": \"package-variant\", \"color\": \"#0f67ff\"},
}

for k, v in SERVICES.items():
    print(f\"Generating {v['title']} files...\")

print(\"All services ready to generate\")
"