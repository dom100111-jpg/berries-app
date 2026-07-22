#!/usr/bin/env python3
"""Fix register.tsx: add 7 missing services (ambulance, bus, education, logistics, motorcycle, towing, truck)"""

path = "app/company-stack/berries-services/register.tsx"
with open(path, "r") as f:
    content = f.read()

old = '      "Smartphone with GPS",\n    ],\n  },\n];'

new = '''      "Smartphone with GPS",
    ],
  },
  {
    key: "ambulance",
    title: "Ambulance Driver",
    icon: "ambulance",
    color: "#ef4444",
    description: "Provide emergency and non-emergency medical transport.",
    registerPath: "/company-stack/berries-services/ambulance/provider/register",
    requirements: [
      "Valid driver's license",
      "Medical transport certification",
      "First aid & CPR certified",
      "Clean driving record",
    ],
  },
  {
    key: "bus",
    title: "Bus Driver",
    icon: "bus",
    color: "#0891b2",
    description: "Drive buses for routes, charters, and events.",
    registerPath: "/company-stack/berries-services/bus/provider/register",
    requirements: [
      "Commercial driver's license (CDL)",
      "Passenger endorsement",
      "Clean driving record",
      "Customer service skills",
    ],
  },
  {
    key: "education",
    title: "Educator",
    icon: "school-outline",
    color: "#8b5cf6",
    description: "Teach academic subjects, skills, and tutoring.",
    registerPath: "/company-stack/berries-services/education/provider/register",
    requirements: [
      "Teaching certification or degree",
      "Subject expertise",
      "Lesson planning skills",
      "Background check",
    ],
  },
  {
    key: "logistics",
    title: "Logistics Provider",
    icon: "warehouse",
    color: "#7c3aed",
    description: "Manage freight, warehousing, and supply chain.",
    registerPath: "/company-stack/berries-services/logistics/provider/register",
    requirements: [
      "Logistics experience",
      "Warehouse or fleet access",
      "Inventory management skills",
      "Insurance coverage",
    ],
  },
  {
    key: "motorcycle",
    title: "Motorcycle Rider",
    icon: "motorbike",
    color: "#ea580c",
    description: "Fast deliveries and transport on motorcycle.",
    registerPath: "/company-stack/berries-services/motorcycle/provider/register",
    requirements: [
      "Motorcycle license",
      "Own motorcycle",
      "Safety gear",
      "Smartphone with GPS mount",
    ],
  },
  {
    key: "towing",
    title: "Tow Truck Driver",
    icon: "tow-truck",
    color: "#f59e0b",
    description: "Provide towing and roadside assistance.",
    registerPath: "/company-stack/berries-services/towing/provider/register",
    requirements: [
      "Valid driver's license",
      "Tow truck or flatbed",
      "Towing equipment",
      "Roadside assistance experience",
    ],
  },
  {
    key: "truck",
    title: "Truck Driver",
    icon: "truck-outline",
    color: "#475569",
    description: "Haul freight and cargo for businesses.",
    registerPath: "/company-stack/berries-services/truck/provider/register",
    requirements: [
      "Commercial driver's license (CDL)",
      "Heavy vehicle experience",
      "Clean driving record",
      "Cargo handling knowledge",
    ],
  },
];'''

if old in content:
    content = content.replace(old, new, 1)
    with open(path, "w") as f:
        f.write(content)
    print("SUCCESS: Added 7 missing services (17 total)")
else:
    print("Marker not found. Checking...")
    if "Smartphone with GPS" in content:
        idx = content.find("Smartphone with GPS")
        print(f"Found at index {idx}, surrounding: {repr(content[idx:idx+100])}")
    else:
        print("Smartphone with GPS NOT in file")
