import {
  S3Client,
  GetBucketCorsCommand,
  PutBucketCorsCommand,
  DeleteBucketCorsCommand,
  type CORSRule,
} from "@aws-sdk/client-s3";
import { isNoSuchCorsConfiguration } from "../utils/errors.js";

export interface GetCorsResult {
  configured: boolean;
  rules: CORSRule[];
}

/**
 * Reads the CORS configuration for a bucket. If none is configured,
 * returns { configured: false, rules: [] } instead of throwing, since
 * that is an expected, non-error state.
 */
export async function getCors(client: S3Client, bucket: string): Promise<GetCorsResult> {
  try {
    const result = await client.send(new GetBucketCorsCommand({ Bucket: bucket }));
    return { configured: true, rules: result.CORSRules ?? [] };
  } catch (err) {
    if (isNoSuchCorsConfiguration(err)) {
      return { configured: false, rules: [] };
    }
    throw err;
  }
}

/**
 * Creates or updates the CORS configuration for a bucket. Rules are sent
 * exactly as supplied by the caller with no normalization or mutation.
 */
export async function putCors(client: S3Client, bucket: string, rules: CORSRule[]): Promise<void> {
  await client.send(
    new PutBucketCorsCommand({
      Bucket: bucket,
      CORSConfiguration: { CORSRules: rules },
    }),
  );
}

/**
 * Deletes the CORS configuration for a bucket. Treated as idempotent:
 * if no configuration exists, this is still considered a success.
 */
export async function deleteCors(client: S3Client, bucket: string): Promise<void> {
  try {
    await client.send(new DeleteBucketCorsCommand({ Bucket: bucket }));
  } catch (err) {
    if (isNoSuchCorsConfiguration(err)) {
      return;
    }
    throw err;
  }
}
