import { supabase } from "./supabase";

type SaveProviderVerificationDocumentArgs = {
  registrationId: string;
  documentType: "id" | "certificate" | "license" | "proof" | "selfie" | "other";
  documentPath: string;
  fileName?: string | null;
  mimeType?: string | null;
  fileSizeBytes?: number | null;
  storageBucket?: string | null;
};

export async function saveBerriesProviderVerificationDocument({
  registrationId,
  documentType,
  documentPath,
  fileName,
  mimeType,
  fileSizeBytes,
  storageBucket = "provider-verifications",
}: SaveProviderVerificationDocumentArgs) {
  const { error: rpcError } = await supabase.rpc("berries_save_provider_verification_document", {
    p_registration_id: registrationId,
    p_document_type: documentType,
    p_document_url: documentPath,
    p_file_name: fileName || null,
    p_mime_type: mimeType || null,
    p_file_size_bytes: fileSizeBytes || null,
    p_storage_bucket: storageBucket || "provider-verifications",
  });

  if (!rpcError) return;

  const { error: insertError } = await supabase.from("berries_provider_verifications").insert({
    registration_id: registrationId,
    document_type: documentType,
    document_url: documentPath,
  });

  if (insertError) throw insertError;
}
