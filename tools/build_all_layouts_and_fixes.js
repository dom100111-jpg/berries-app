// tools/build_all_layouts_and_fixes.js
// Creates _layout.tsx for all services, adds KeyboardAvoidingView to registration screens.

const fs = require('fs');
const path = require('path');

const APP = path.join(__dirname, '..', 'app', 'company-stack', 'berries-services');

const SERVICES = [
  { key: 'electrician', name: 'Electrician' },
  { key: 'cleaning', name: 'Cleaner' },
  { key: 'mechanic', name: 'Mechanic' },
  { key: 'gardening', name: 'Gardener' },
  { key: 'nursing', name: 'Nurse' },
  { key: 'babysitting', name: 'Babysitter' },
  { key: 'delivery', name: 'DeliveryDriver' },
  { key: 'towing', name: 'Towing' },
  { key: 'truck', name: 'Truck' },
  { key: 'bus', name: 'Bus' },
  { key: 'motorcycle', name: 'Motorcycle' },
  { key: 'ambulance', name: 'Ambulance' },
  { key: 'logistics', name: 'Logistics' },
  { key: 'education', name: 'Education' },
];

function ensureDir(p) {
  if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
}

function writeFile(filepath, content) {
  ensureDir(path.dirname(filepath));
  fs.writeFileSync(filepath, content);
}

SERVICES.forEach(({ key, name }) => {
  const clsName = name.replace(/\s/g, '');

  // 1. Create _layout.tsx
  const layout = '// ' + key + '/_layout.tsx\n' +
    'import { Stack } from "expo-router";\n' +
    'import React from "react";\n' +
    '\n' +
    'export default function ' + clsName + 'Layout() {\n' +
    '  return (\n' +
    '    <Stack\n' +
    '      screenOptions={{\n' +
    '        headerShown: false,\n' +
    '        animation: "none",\n' +
    '        contentStyle: { backgroundColor: "#f7fbff" },\n' +
    '      }}\n' +
    '    >\n' +
    '      <Stack.Screen name="index" />\n' +
    '      <Stack.Screen name="request" />\n' +
    '      <Stack.Screen name="tracking" />\n' +
    '      <Stack.Screen name="provider/register" />\n' +
    '      <Stack.Screen name="provider/dashboard" />\n' +
    '      <Stack.Screen name="provider/profile" />\n' +
    '      <Stack.Screen name="provider/jobs" />\n' +
    '      <Stack.Screen name="provider/earnings" />\n' +
    '      <Stack.Screen name="provider/job" />\n' +
    '      <Stack.Screen name="admin/index" />\n' +
    '      <Stack.Screen name="admin/provider-verification" />\n' +
    '      <Stack.Screen name="admin/live-monitor" />\n' +
    '      <Stack.Screen name="admin/providers" />\n' +
    '      <Stack.Screen name="admin/customers" />\n' +
    '      <Stack.Screen name="admin/requests" />\n' +
    '      <Stack.Screen name="admin/payouts" />\n' +
    '      <Stack.Screen name="admin/wallet" />\n' +
    '      <Stack.Screen name="admin/disputes" />\n' +
    '      <Stack.Screen name="admin/reports" />\n' +
    '      <Stack.Screen name="admin/settings" />\n' +
    '    </Stack>\n' +
    '  );\n' +
    '}\n';

  writeFile(path.join(APP, key, '_layout.tsx'), layout);
  console.log('  Created layout for:', key);

  // 2. Fix register.tsx with KeyboardAvoidingView
  const regPath = path.join(APP, key, 'provider', 'register.tsx');
  if (fs.existsSync(regPath)) {
    let code = fs.readFileSync(regPath, 'utf8');

    if (!code.includes('KeyboardAvoidingView')) {
      // Add import
      code = code.replace(
        'import {',
        'import {\n  KeyboardAvoidingView,'
      );
    }

    if (!code.includes('<KeyboardAvoidingView')) {
      // Wrap the TouchableWithoutFeedback inside a KeyboardAvoidingView
      code = code.replace(
        /(<TouchableWithoutFeedback[^>]*>)/,
        '<KeyboardAvoidingView\n        behavior={Platform.OS === "ios" ? "padding" : "height"}\n        style={styles.flex || s.flex}\n      >\n      $1'
      );
      code = code.replace(
        /(<\/TouchableWithoutFeedback>)/,
        '$1\n      </KeyboardAvoidingView>'
      );
    }

    writeFile(regPath, code);
    console.log('  Fixed register:', key);
  } else {
    console.log('  (no register.tsx for ' + key + ')');
  }
});

console.log('\nDone: All layouts created. Registration screens now have KeyboardAvoidingView.');