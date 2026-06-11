// src/lib/transportDebug.ts

export function transportDebug(label: string, data?: any) {
  const time = new Date().toISOString();

  console.log(`🟦 TRANSPORT DEBUG: ${label}`, {
    time,
    data,
  });
}

export function transportError(label: string, error: any) {
  const time = new Date().toISOString();

  console.log(`🟥 TRANSPORT ERROR: ${label}`, {
    time,
    message: error?.message,
    stack: error?.stack,
    error,
  });
}